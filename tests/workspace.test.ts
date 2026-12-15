import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  Workspace,
  view,
  reset,
  submit,
  decide,
  post,
  setThreshold,
} from "../src/store";
import { initialThreshold, type Journal } from "../src/model";
let db: Workspace;
beforeEach(async () => {
  db = new Workspace(crypto.randomUUID());
  await db.open();
});
afterEach(async () => {
  await db.delete();
});
const journal: Journal = {
  id: "JE-test",
  event: "manual:test:post",
  date: "2026-12-15",
  lines: [
    { account: "1000", debit: 35, credit: 0 },
    { account: "3000", debit: 0, credit: 35 },
  ],
};
describe("workspace", () => {
  it("seeds stable counts and the opening balance", async () => {
    const snapshot = await view(db, "U1");
    expect(snapshot.projects).toHaveLength(8);
    expect(snapshot.employees).toHaveLength(248);
    expect(await db.users.count()).toBe(12);
    expect(await db.catalog.count()).toBe(44);
    expect(
      snapshot.journals
        .flatMap((j) => j.lines)
        .filter((l) => l.account === "1000")
        .reduce((s, l) => s + l.debit - l.credit, 0),
    ).toBe(20_000_000);
  });
  it("scopes employee, manager, and auditor views", async () => {
    const employee = await view(db, "U9");
    expect(employee.employees.map((e) => e.id)).toEqual(["EMP-0042"]);
    expect(employee.journals).toEqual([]);
    expect(employee.projects).toEqual([]);
    const pm = await view(db, "U3");
    expect(pm.projects.map((p) => p.id)).toEqual(["PRJ-001"]);
    expect(pm.journals).toEqual([]);
    await expect(setThreshold(db, "U10", 10)).rejects.toThrow();
    await expect(
      submit(db, "U3", "Cross project", "PRJ-002", 20),
    ).rejects.toThrow();
  });
  it.each([
    [initialThreshold - 1, 3],
    [initialThreshold, 4],
    [initialThreshold + 1, 4],
  ])("locks the stage count at %i cents", async (amount, count) => {
    const id = await submit(db, "U3", "Test", "PRJ-001", amount);
    await setThreshold(db, "U1", 100);
    expect((await db.requests.get(id))?.stages).toHaveLength(count);
    expect((await db.requests.get(id))?.threshold).toBe(initialThreshold);
  });
  it("requires a distinct executive for the fourth stage and rejects stale decisions", async () => {
    const id = await submit(db, "U3", "Award", "PRJ-001", initialThreshold);
    await expect(decide(db, "U3", id, 1, true)).rejects.toThrow();
    await decide(db, "U2", id, 1, true);
    await expect(decide(db, "U6", id, 1, true)).rejects.toThrow(/changed/);
    await decide(db, "U6", id, 2, true);
    await decide(db, "U4", id, 3, true);
    await expect(decide(db, "U2", id, 4, true)).rejects.toThrow(/independent/);
    await decide(db, "U11", id, 4, true);
    expect((await db.requests.get(id))?.status).toBe("Approved");
  });
  it("requires a reason on return and preserves the record across reloads", async () => {
    const id = await submit(db, "U3", "Bridge concrete", "PRJ-001", 1200);
    await expect(decide(db, "U2", id, 1, false)).rejects.toThrow(/reason/);
    await decide(db, "U2", id, 1, false, "Clarify quantity");
    db.close();
    await db.open();
    expect((await db.requests.get(id))?.reason).toBe("Clarify quantity");
  });
  it("blocks unbalanced, unauthorized and closed-period posting", async () => {
    await expect(post(db, "U9", journal)).rejects.toThrow();
    await expect(
      post(db, "U6", { ...journal, date: "2027-01-01" }),
    ).rejects.toThrow();
    await expect(
      post(db, "U6", {
        ...journal,
        lines: [journal.lines[0], { ...journal.lines[1], credit: 250 }],
      }),
    ).rejects.toThrow();
    expect(await db.journals.count()).toBe(2);
    expect(await db.events.count()).toBe(1);
  });
  it("serializes concurrent posting across database handles", async () => {
    const second = new Workspace(db.name);
    try {
      const results = await Promise.allSettled([
        post(db, "U6", journal),
        post(second, "U6", { ...journal, id: "JE-other" }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
      expect(await db.events.count()).toBe(2);
      expect(await db.journals.count()).toBe(3);
    } finally {
      second.close();
    }
  });
  it("restores only the app baseline after authorized confirmation", async () => {
    await submit(db, "U3", "Example", "PRJ-001", 700);
    await expect(reset(db, "U2", "RESET")).rejects.toThrow();
    await expect(reset(db, "U1", "reset")).rejects.toThrow();
    expect(await db.requests.count()).toBe(1);
    await reset(db, "U1", "RESET");
    expect(await db.requests.count()).toBe(0);
    expect(await db.employees.count()).toBe(248);
    expect(await db.journals.count()).toBe(2);
  });
});
