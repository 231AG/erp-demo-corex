import "fake-indexeddb/auto";
import { beforeEach, afterEach, expect, it } from "vitest";
import { Workspace, view } from "../src/store";
import { projectDetail } from "../src/projects";
import {
  demoDraft,
  saveDraft,
  submitPurchase,
  votePurchase,
  openRfq,
  recommend,
  approveAward,
  draftOrder,
  approveOrder,
  issueOrder,
  saveSupplier,
  purchaseView,
  type Quote,
  type Order,
} from "../src/purchasing";
let db: Workspace;
const id = "PR-0158";
beforeEach(async () => {
  db = new Workspace(crypto.randomUUID());
  await db.open();
});
afterEach(() => db.delete());
const get = async () => (await db.purchaseRequests.get(id))!;
const quotes: Quote[] = [
  { supplier: "Supplier-1", prices: [850], days: 2, terms: "30 days" },
  { supplier: "Supplier-2", prices: [800], days: 3, terms: "30 days" },
  { supplier: "Supplier-3", prices: [780], days: 10, terms: "30 days" },
];
async function approvePR() {
  await submitPurchase(db, "U3", id, (await get()).revision);
  for (const u of ["U2", "U6", "U4"])
    await votePurchase(db, u, id, (await get()).revision, "Approve");
}
async function toPO() {
  await approvePR();
  await openRfq(db, "U4", id, (await get()).revision);
  await recommend(
    db,
    "U4",
    id,
    (await get()).revision,
    quotes,
    quotes[1].supplier,
    "Delivery fits programme.",
  );
  await approveAward(db, "U2", id, (await get()).revision);
  return draftOrder(db, "U4", id, (await get()).revision);
}
it("reconciles the linked golden purchase to a single budget reservation without journal", async () => {
  const po = await toPO();
  expect(po).toBe("PO-0342");
  expect((await db.orders.get(po))?.req).toBe(id);
  const parallel = await Promise.allSettled([
    approveOrder(db, "U6", po),
    approveOrder(db, "U12", po),
  ]);
  expect(parallel.filter((p) => p.status === "fulfilled")).toHaveLength(1);
  await issueOrder(db, "U4", po);
  await expect(issueOrder(db, "U4", po)).rejects.toThrow();
  expect((await db.orders.get(po))?.status).toBe("Issued");
  const { budget, purchasing, orders } = await projectDetail(
    db,
    "U3",
    "PRJ-001",
  );
  expect(purchasing.map((r) => r.id)).toEqual([id]);
  expect(orders.map((o) => o.id)).toEqual([po]);
  expect(budget.reduce((s, l) => s + l.available, 0)).toBe(8960000);
  expect(await db.journals.count()).toBe(2);
  expect(await db.reservations.count()).toBe(1);
});
it("invalidates stale reviewers and retains an editable returned version; rejection is final", async () => {
  await submitPurchase(db, "U3", id, 1);
  await expect(votePurchase(db, "U2", id, 1, "Approve")).rejects.toThrow(
    /changed/,
  );
  await expect(votePurchase(db, "U2", id, 2, "Return")).rejects.toThrow(
    /reason/,
  );
  await votePurchase(db, "U2", id, 2, "Return", "Update required date");
  await saveDraft(db, "U3", { ...demoDraft, need: "2026-12-25" }, id, 3);
  expect((await get()).revisions[0].need).toBe("2026-12-18");
  expect((await get()).version).toBe(2);
  await submitPurchase(db, "U3", id, 4);
  expect((await get()).votes).toEqual([]);
  await votePurchase(db, "U2", id, 5, "Reject", "Project deferred");
  await expect(saveDraft(db, "U3", demoDraft, id, 6)).rejects.toThrow();
  await expect(openRfq(db, "U4", id, 6)).rejects.toThrow();
});
it.each([
  [49999999, 3],
  [50000000, 4],
  [50000001, 4],
])("snapshots the inclusive threshold at %i", async (amount, stages) => {
  const key = await saveDraft(db, "U3", {
    ...demoDraft,
    lines: [{ ...demoDraft.lines[0], quantity: 1, unitPrice: amount }],
  });
  await submitPurchase(db, "U3", key, 1);
  expect((await db.purchaseRequests.get(key))?.stages).toHaveLength(stages);
});
it("rechecks supplier status and enforces independent awards", async () => {
  await approvePR();
  await openRfq(db, "U4", id, (await get()).revision);
  await expect(
    recommend(
      db,
      "U4",
      id,
      (await get()).revision,
      [quotes[0], quotes[0], quotes[1]],
      quotes[1].supplier,
      "Compare",
    ),
  ).rejects.toThrow();
  await recommend(
    db,
    "U4",
    id,
    (await get()).revision,
    quotes,
    quotes[1].supplier,
    "Recommended",
  );
  await expect(
    approveAward(db, "U4", id, (await get()).revision),
  ).rejects.toThrow();
  await saveSupplier(
    db,
    "U4",
    { name: "Beacon Supply", category: "Construction", active: false },
    quotes[1].supplier,
  );
  await expect(
    approveAward(db, "U2", id, (await get()).revision),
  ).rejects.toThrow();
  await expect(
    draftOrder(db, "U4", id, (await get()).revision),
  ).rejects.toThrow();
});
it("rolls back all reservations if a later budget line exceeds available funds", async () => {
  const key = await toPO();
  const po = (await db.orders.get(key))!;
  await db.orders.update(key, {
    lines: [
      ...po.lines,
      { ...po.lines[0], quantity: 999999, budgetLine: "Labour" },
    ],
  });
  await expect(approveOrder(db, "U6", key)).rejects.toThrow(/Labour/);
  expect(await db.reservations.count()).toBe(0);
  expect((await db.orders.get(key))?.status).toBe("Draft");
});
it("serializes competing orders against a shared budget", async () => {
  const key = await toPO();
  const po = (await db.orders.get(key))!;
  const revised: Order = { ...po, lines: [{ ...po.lines[0], quantity: 6000 }] };
  await db.orders.put(revised);
  await db.orders.add({ ...revised, id: "PO-0343", req: "PR-0159" });
  const other = new Workspace(db.name);
  try {
    const result = await Promise.allSettled([
      approveOrder(db, "U6", key),
      approveOrder(other, "U12", "PO-0343"),
    ]);
    expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.reservations.count()).toBe(1);
  } finally {
    other.close();
  }
});
it("rejects invalid inputs and restricts unassigned projects and supplier management", async () => {
  await expect(purchaseView(db, "U9")).rejects.toThrow();
  await expect(
    saveDraft(db, "U3", { ...demoDraft, project: "PRJ-002" }),
  ).rejects.toThrow();
  await expect(
    saveDraft(db, "U3", { ...demoDraft, need: "2026-02-30" }),
  ).rejects.toThrow();
  await expect(
    saveSupplier(db, "U3", {
      name: "Supplier",
      category: "Goods",
      active: true,
    }),
  ).rejects.toThrow();
  await submitPurchase(db, "U3", id, 1);
  expect((await view(db, "U9")).purchasingReviews).toHaveLength(0);
  expect((await view(db, "U2")).purchasingReviews).toHaveLength(1);
});
