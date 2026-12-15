import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, it, beforeEach, afterEach } from "vitest";
import { Workspace, post, setThreshold } from "../src/store";
import {
  propose,
  reviewProposal,
  projectDetail,
  submitReport,
  reviewReport,
  addBill,
  type Draft,
} from "../src/projects";
let db: Workspace;
beforeEach(async () => {
  db = new Workspace(crypto.randomUUID());
  await db.open();
});
afterEach(() => db.delete());
const draft: Draft = {
  title: "District clinic",
  area: "North",
  client: "Demo Health",
  start: "2026-12-01",
  end: "2027-06-30",
  manager: "U3",
  justification: "Clinic extension",
  currency: "USD",
  allocation: { Materials: 700000, Labour: 600000, Other: 100000 },
  milestones: [
    { name: "Build", weight: 70, progress: 0 },
    { name: "Finish", weight: 30, progress: 0 },
  ],
};
it("migrates P1 records without replacing projects, users or requests", async () => {
  const name = crypto.randomUUID();
  const old = new Dexie(name);
  old.version(1).stores({
    users: "id,role",
    projects: "id",
    employees: "id,department",
    journals: "id,&event",
    requests: "id,project",
    events: "++seq,record",
    catalog: "id,kind",
    settings: "id",
  });
  await old.table("projects").add({
    id: "PRJ-090",
    name: "Custom project",
    area: "East",
    budget: 100000,
    progress: 17,
    phase: "Planning",
  });
  await old.table("requests").add({ id: "custom", project: "PRJ-090" });
  await old.table("users").add({ id: "me", name: "Original" });
  old.close();
  const upgraded = new Workspace(name);
  try {
    await upgraded.open();
    expect((await upgraded.plans.get("PRJ-090"))?.allocation.Other).toBe(
      100000,
    );
    expect((await upgraded.projects.get("PRJ-090"))?.name).toBe(
      "Custom project",
    );
    expect(await upgraded.requests.count()).toBe(1);
    expect(await upgraded.users.count()).toBe(1);
  } finally {
    await upgraded.delete();
  }
});
it("rejects invalid calendar dates, weights, allocations and role", async () => {
  for (const changes of [
    { end: "2026-02-30" },
    { start: "2030-01-01" },
    { allocation: { Materials: -1, Labour: 0, Other: 100 } },
    { milestones: [{ name: "Delivery", weight: 30, progress: 0 }] },
  ])
    await expect(propose(db, "U3", { ...draft, ...changes })).rejects.toThrow();
  await expect(propose(db, "U2", draft)).rejects.toThrow();
  expect(await db.proposals.count()).toBe(0);
});
it("locks USD conversion and activates a unique project only after independent reviews", async () => {
  const id = await propose(db, "U3", {
    ...draft,
    currency: "LRD",
    allocation: { Materials: 1900000, Labour: 0, Other: 0 },
  });
  await expect(reviewProposal(db, "U2", id, true)).rejects.toThrow();
  await reviewProposal(db, "U6", id, true);
  const results = await Promise.allSettled([
    reviewProposal(db, "U2", id, true),
    reviewProposal(db, "U11", id, true),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const project = (await db.proposals.get(id))!.project!;
  const { plan } = await projectDetail(db, "U3", project);
  expect(plan.allocation.Materials).toBe(10000);
  expect(plan.originalAllocation?.Materials).toBe(1900000);
  expect(plan.rate).toBe(190);
  expect(await db.projects.count()).toBe(9);
});
it("requires extra independent executive review when a proposal reaches its snapshotted threshold", async () => {
  const id = await propose(db, "U3", {
    ...draft,
    allocation: { Materials: 50000000, Labour: 0, Other: 0 },
  });
  await setThreshold(db, "U1", 60000000);
  await reviewProposal(db, "U6", id, true);
  expect(await reviewProposal(db, "U2", id, true)).toBeUndefined();
  await expect(reviewProposal(db, "U2", id, true)).rejects.toThrow();
  expect(await reviewProposal(db, "U11", id, true)).toBe("PRJ-009");
});
it("derives the budget by line and separates open from received-unissued commitments", async () => {
  const snapshot = () => projectDetail(db, "U3", "PRJ-001");
  const base = (await snapshot()).budget;
  expect(base.map((b) => b.available)).toEqual([5000000, 3000000, 1360000]);
  await db.reservations.add({
    id: "PO-test",
    project: "PRJ-001",
    line: "Materials",
    ordered: 100000,
    unissued: 300000,
  });
  expect((await snapshot()).budget[0].available).toBe(4600000);
  await expect(projectDetail(db, "U9", "PRJ-001")).rejects.toThrow();
});
it("keeps BOQ estimates distinct from spending", async () => {
  const input = { name: "Rebar", unit: "ton", quantity: 2, rate: 65000 };
  await expect(addBill(db, "U3", "PRJ-002", input)).rejects.toThrow();
  await expect(
    addBill(db, "U3", "PRJ-001", { ...input, quantity: -1 }),
  ).rejects.toThrow();
  await addBill(db, "U3", "PRJ-001", input);
  const { plan, budget } = await projectDetail(db, "U3", "PRJ-001");
  expect(plan.bill.at(-1)).toEqual(input);
  expect(budget[0].actual).toBe(4000000);
});
it("updates weighted progress once on independent review and keeps returned observations", async () => {
  const report = {
    task: "Commissioning",
    date: "2026-12-15",
    progress: 50,
    notes: "Installed and checked first wing.",
  };
  await expect(
    submitReport(db, "U3", "PRJ-001", { ...report, progress: 101 }),
  ).rejects.toThrow();
  const id = await submitReport(db, "U3", "PRJ-001", report);
  await expect(reviewReport(db, "U3", id, true)).rejects.toThrow();
  await reviewReport(db, "U2", id, true);
  expect((await db.projects.get("PRJ-001"))?.progress).toBe(77);
  await expect(reviewReport(db, "U2", id, true)).rejects.toThrow();
  const second = await submitReport(db, "U3", "PRJ-001", {
    ...report,
    date: "2026-12-14",
  });
  await expect(reviewReport(db, "U2", second, true)).rejects.toThrow(/later/);
  await reviewReport(db, "U2", second, false, "Use the latest inspection.");
  expect((await db.reports.get(second))?.status).toBe("Returned");
});

it("accounts for legacy project costs with unknown lines and rejects new unknown lines", async () => {
  const journal = {
    id: "OLD",
    event: "legacy:unknown-line",
    date: "2026-12-02",
    lines: [
      {
        account: "5000",
        project: "PRJ-001",
        budgetLine: "Unallocated",
        debit: 10000,
        credit: 0,
      },
      { account: "1000", debit: 0, credit: 10000 },
    ],
  };
  await expect(post(db, "U6", journal)).rejects.toThrow(/budget line/);
  await db.journals.add(journal);
  const { budget } = await projectDetail(db, "U6", "PRJ-001");
  expect(budget.map((b) => b.actual)).toEqual([4000000, 3000000, 1650000]);
});
