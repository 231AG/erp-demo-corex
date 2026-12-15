import "fake-indexeddb/auto";
import { beforeEach, afterEach, it, expect } from "vitest";
import { Workspace } from "../src/store";
import { type Order, demoDraft } from "../src/purchasing";
import { projectDetail } from "../src/projects";
import {
  receive,
  issueStock,
  recordInvoice,
  matchInvoice,
  inventoryView,
  type InvoiceInput,
} from "../src/inventory";
let db: Workspace;
const order: Order = {
  id: "PO-0342",
  project: "PRJ-001",
  req: "PR-0158",
  rfq: "RFQ-0158",
  supplier: "Supplier-2",
  currency: "USD",
  rate: 1,
  author: "U4",
  status: "Issued",
  terms: "Net 30",
  lines: demoDraft.lines,
};
const invoice: InvoiceInput = {
  supplier: order.supplier,
  quantity: 500,
  currency: "USD",
  unitPrice: 800,
  date: "2026-12-18",
  due: "2027-01-17",
};
const delivery = (
  id: string,
  accepted: number,
  rejected = 0,
  store = "Store-1",
  date = "2026-12-18",
) =>
  receive(db, "U5", order.id, 0, {
    id,
    accepted,
    rejected,
    delivered: accepted + rejected,
    store,
    date,
  });
beforeEach(async () => {
  db = new Workspace(crypto.randomUUID());
  await db.open();
  await db.orders.add(order);
  await db.reservations.add({
    id: order.id + "-Materials",
    line: "Materials",
    project: order.project,
    ordered: 400000,
    unissued: 0,
  });
});
afterEach(() => db.delete());
it("moves each accepted quantity between budget buckets and avoids posting rejected units", async () => {
  await delivery("GRN-Z", 0, 50);
  expect(await db.journals.count()).toBe(2);
  expect(await db.lots.count()).toBe(0);
  await delivery("GRN-A", 200, 3);
  expect(
    (await projectDetail(db, "U3", order.project)).budget[0],
  ).toMatchObject({
    ordered: 240000,
    unissued: 160000,
    available: 4600000,
    actual: 4000000,
  });
  await delivery("GRN-B", 300);
  await expect(delivery("GRN-C", 1)).rejects.toThrow(/outstanding/);
  await expect(delivery("GRN-B", 0, 1)).rejects.toThrow();
  expect(await db.receipts.count()).toBe(3);
});
it("prevents concurrent overreceipts and rolls back journal conflicts", async () => {
  const tasks = await Promise.allSettled([
    delivery("GRN-A", 400),
    delivery("GRN-B", 400),
  ]);
  expect(tasks.filter((t) => t.status === "fulfilled")).toHaveLength(1);
  await db.journals.add({
    id: "JE-CONFLICT",
    event: "GRN:GRN-C:post",
    date: invoice.date,
    lines: [],
  });
  await expect(delivery("GRN-C", 100)).rejects.toThrow();
  expect(await db.receipts.count()).toBe(1);
  expect(await db.lots.count()).toBe(1);
  expect((await db.reservations.get("PO-0342-Materials"))?.ordered).toBe(80000);
});
it("issues same-day FIFO by recorded sequence, preserves store isolation and rejects retries", async () => {
  await delivery("GRN-Z", 200);
  await delivery("GRN-A", 150);
  await delivery("GRN-B", 150, 0, "Store-2");
  await expect(
    issueStock(db, "U5", "GRN-A", "ISS-A", 351, invoice.date),
  ).rejects.toThrow(/Insufficient/);
  await issueStock(db, "U5", "GRN-A", "ISS-A", 300, invoice.date);
  expect((await db.issues.get("ISS-A"))?.allocations).toEqual([
    { lot: "GRN-Z", qty: 200, cost: 160000 },
    { lot: "GRN-A", qty: 100, cost: 80000 },
  ]);
  await expect(
    issueStock(db, "U5", "GRN-B", "ISS-A", 1, invoice.date),
  ).rejects.toThrow();
  expect((await db.lots.get("GRN-B"))?.remaining).toBe(150);
});
it("records mismatch, corrected version and actual GRN-to-invoice links; prevents double invoicing", async () => {
  await delivery("GRN-0281", 200);
  await recordInvoice(db, "U6", order.id, 0, "SI-0045", {
    ...invoice,
    quantity: 210,
    unitPrice: 850,
  });
  await expect(matchInvoice(db, "U6", "SI-0045", 1)).rejects.toThrow();
  expect(await matchInvoice(db, "U2", "SI-0045", 1)).toBe("Exception");
  expect((await db.invoices.get("SI-0045"))?.reason).toContain("Unit price");
  await recordInvoice(
    db,
    "U6",
    order.id,
    0,
    "SI-0045",
    { ...invoice, quantity: 200 },
    1,
  );
  expect(await matchInvoice(db, "U2", "SI-0045", 2)).toBe("Matched");
  expect((await db.invoices.get("SI-0045"))?.history).toHaveLength(1);
  await delivery("GRN-0282", 300);
  await recordInvoice(db, "U6", order.id, 0, "SI-0046", {
    ...invoice,
    quantity: 300,
  });
  expect(await matchInvoice(db, "U12", "SI-0046", 1)).toBe("Matched");
  expect((await db.invoices.get("SI-0046"))?.receipts).toEqual(["GRN-0282"]);
  await recordInvoice(db, "U6", order.id, 0, "SI-0047", {
    ...invoice,
    quantity: 1,
  });
  expect(await matchInvoice(db, "U2", "SI-0047", 1)).toBe("Exception");
});
it("reconciles the complete golden receiving, recognition and stock issue journals", async () => {
  await delivery("GRN-0281", 500);
  await recordInvoice(db, "U6", order.id, 0, "SI-0045", invoice);
  await matchInvoice(db, "U2", "SI-0045", 1);
  await issueStock(db, "U5", "GRN-0281", "ISS-0001", 500, invoice.date);
  const balances = new Map<string, number>();
  for (const j of await db.journals.toArray()) {
    expect(j.lines.reduce((a, l) => a + l.debit - l.credit, 0)).toBe(0);
    for (const l of j.lines)
      balances.set(
        l.account,
        (balances.get(l.account) ?? 0) + l.debit - l.credit,
      );
  }
  expect(balances.get("2010")).toBe(0);
  expect(balances.get("1200")).toBe(0);
  expect(balances.get("2000")).toBe(-400000);
  expect(balances.get("5000")).toBe(9040000);
  expect(
    (await projectDetail(db, "U3", order.project)).budget.reduce(
      (sum, l) => sum + l.available,
      0,
    ),
  ).toBe(8960000);
});
it("prevents forbidden record access and enforces a valid December date", async () => {
  await expect(inventoryView(db, "U9")).rejects.toThrow();
  await expect(
    delivery("GRN-X", 500, 0, "Store-1", "2026-11-30"),
  ).rejects.toThrow();
  await expect(
    receive(db, "U3", order.id, 0, {
      id: "GRN-X",
      store: "Store-1",
      date: invoice.date,
      accepted: 1,
      delivered: 1,
      rejected: 0,
    }),
  ).rejects.toThrow();
});
it("splits LRD rounding differences without leaving residual GRNI, stock cost or reserves", async () => {
  await db.orders.update(order.id, {
    currency: "LRD",
    rate: 190,
    lines: [{ ...order.lines[0], quantity: 3, unitPrice: 100 }],
  });
  await db.reservations.update("PO-0342-Materials", { ordered: 2 });
  await delivery("GRN-A", 1);
  await delivery("GRN-B", 2);
  await issueStock(db, "U5", "GRN-A", "ISS-A", 3, invoice.date);
  for (const [id, quantity] of [
    ["SI-A", 2],
    ["SI-B", 1],
  ] as const) {
    await recordInvoice(db, "U6", order.id, 0, id, {
      ...invoice,
      quantity,
      currency: "LRD",
      unitPrice: 100,
    });
    await matchInvoice(db, "U2", id, 1);
  }
  expect(await db.reservations.get("PO-0342-Materials")).toMatchObject({
    ordered: 0,
    unissued: 0,
  });
  expect((await db.issues.get("ISS-A"))?.cost).toBe(2);
  expect(
    (await db.invoices.toArray()).reduce((sum, i) => sum + i.cost!, 0),
  ).toBe(2);
});
it("rejects cross-order backdating that would rewrite previously posted FIFO cost", async () => {
  await delivery("GRN-FIRST", 500);
  await issueStock(db, "U5", "GRN-FIRST", "ISS-FIRST", 500, invoice.date);
  const newer = {
    ...order,
    id: "PO-1000",
    req: "PR-1000",
    lines: [{ ...order.lines[0], unitPrice: 900 }],
  };
  await db.orders.add(newer);
  await db.reservations.add({
    id: "PO-1000-Materials",
    project: order.project,
    line: "Materials",
    ordered: 450000,
    unissued: 0,
  });
  await expect(
    receive(db, "U5", newer.id, 0, {
      id: "GRN-BACK",
      date: "2026-12-17",
      store: "Store-1",
      accepted: 500,
      delivered: 500,
      rejected: 0,
    }),
  ).rejects.toThrow(/later stock issue/);
  expect((await db.issues.get("ISS-FIRST"))?.cost).toBe(400000);
  expect(await db.receipts.get("GRN-BACK")).toBeUndefined();
});
it("tracks quantities and prices separately for every line of a multi-line order", async () => {
  await db.orders.update(order.id, {
    lines: [
      ...order.lines,
      {
        ...order.lines[0],
        item: "Steel",
        quantity: 10,
        unit: "ton",
        unitPrice: 2000,
      },
    ],
  });
  await db.reservations.update("PO-0342-Materials", { ordered: 420000 });
  await delivery("GRN-L1", 500);
  await receive(db, "U5", order.id, 1, {
    id: "GRN-L2",
    date: invoice.date,
    store: "Store-1",
    accepted: 10,
    delivered: 10,
    rejected: 0,
  });
  await recordInvoice(db, "U6", order.id, 1, "SI-L2", {
    ...invoice,
    quantity: 10,
    unitPrice: 2000,
  });
  expect(await matchInvoice(db, "U2", "SI-L2", 1)).toBe("Matched");
  expect((await db.invoices.get("SI-L2"))?.receipts).toEqual(["GRN-L2"]);
  await recordInvoice(db, "U6", order.id, 0, "SI-L1", invoice);
  expect(await matchInvoice(db, "U2", "SI-L1", 1)).toBe("Matched");
  expect((await db.invoices.get("SI-L1"))?.receipts).toEqual(["GRN-L1"]);
  expect((await db.invoices.toArray()).map((i) => i.cost)).toEqual([
    400000, 20000,
  ]);
});
