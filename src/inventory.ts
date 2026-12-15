import type { Workspace } from "./store";
import type { Journal, Role } from "./model";
import { userFor, type Order, type PurchaseLine } from "./purchasing";
import { total } from "./projects";
export interface Receipt {
  sequence: number;
  id: string;
  order: string;
  project: string;
  line: number;
  store: string;
  date: string;
  delivered: number;
  accepted: number;
  rejected: number;
  cost: number;
  actor: string;
}
export interface Lot {
  sequence: number;
  id: string;
  order: string;
  project: string;
  line: number;
  item: string;
  unit: string;
  budgetLine: PurchaseLine["budgetLine"];
  store: string;
  date: string;
  qty: number;
  cost: number;
  remaining: number;
  remainingCost: number;
}
export interface Issue {
  id: string;
  project: string;
  store: string;
  item: string;
  unit: string;
  budgetLine: PurchaseLine["budgetLine"];
  date: string;
  quantity: number;
  cost: number;
  allocations: { lot: string; qty: number; cost: number }[];
  actor: string;
}
export interface InvoiceInput {
  supplier: string;
  currency: "USD" | "LRD";
  quantity: number;
  unitPrice: number;
  date: string;
  due: string;
}
export interface MatchedInvoice extends InvoiceInput {
  id: string;
  order: string;
  project: string;
  line: number;
  author: string;
  status: "Review" | "Exception" | "Matched";
  reason: string;
  version: number;
  history: { version: number; input: InvoiceInput; reason: string }[];
  matchedBy?: string;
  cost?: number;
  rate: number;
  receipts?: string[];
}
const readRoles: Role[] = [
  "Storekeeper",
  "Procurement officer",
  "Project manager",
  "Finance manager",
  "Executive",
  "Internal auditor",
  "Administrator",
];
function ref(id: string) {
  const key = id.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(key))
    throw Error(
      "Use a unique document reference of 2–40 letters, digits or hyphens.",
    );
  return key;
}
const qty = (v: number) => Number.isSafeInteger(v) && v >= 0;
function dateValid(v: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v
  );
}
function openDate(d: string) {
  if (!dateValid(d) || !d.startsWith("2026-12-"))
    throw Error("Choose a date in the open December 2026 period.");
}
function orderLine(order: Order | undefined, index: number) {
  if (
    !order ||
    order.status !== "Issued" ||
    !Number.isInteger(index) ||
    !order.lines[index]
  )
    throw Error("An issued PO and valid line are required.");
  return order.lines[index];
}
function value(q: number, price: number, rate: number) {
  return Math.round((q * price) / rate);
}
async function availableRef(db: Workspace, id: string) {
  if (
    (await db.orders.get(id)) ||
    (await db.receipts.get(id)) ||
    (await db.invoices.get(id)) ||
    (await db.issues.get(id))
  )
    throw Error("Document reference already exists.");
}
async function audit(db: Workspace, actor: string, id: string, action: string) {
  await db.events.add({
    actor,
    record: id,
    action,
    at: new Date().toISOString(),
  });
}
async function journal(
  db: Workspace,
  type: string,
  id: string,
  date: string,
  debit: string,
  credit: string,
  amount: number,
  project: string,
  budgetLine?: string,
) {
  if (amount === 0) return;
  if (!qty(amount)) throw Error("Invalid journal value.");
  const entry: Journal = {
    id: "JE-" + type + "-" + id,
    event: type + ":" + id + ":post",
    date,
    lines: [
      { account: debit, debit: amount, credit: 0, project, budgetLine },
      { account: credit, debit: 0, credit: amount, project },
    ],
  };
  await db.journals.add(entry);
}
export async function receive(
  db: Workspace,
  user: string,
  orderId: string,
  index: number,
  input: Pick<
    Receipt,
    "id" | "store" | "date" | "delivered" | "accepted" | "rejected"
  >,
) {
  return db.transaction("rw", db.tables, async () => {
    const po = await db.orders.get(orderId),
      line = orderLine(po, index);
    await userFor(db, user, ["Storekeeper"], po!.project);
    openDate(input.date);
    const id = ref(input.id);
    await availableRef(db, id);
    if ((await db.catalog.get(input.store))?.kind !== "Store")
      throw Error("Select a valid store.");
    if (
      ![input.delivered, input.accepted, input.rejected].every(qty) ||
      input.delivered < 1 ||
      input.accepted + input.rejected !== input.delivered
    )
      throw Error("Delivered must equal accepted plus rejected.");
    const receipts = (
      await db.receipts.where("order").equals(orderId).toArray()
    ).filter((r) => r.line === index);
    if (receipts.some((r) => r.date > input.date))
      throw Error("A later receipt exists for this line.");
    const prev = total(receipts.map((r) => r.accepted));
    if (prev + input.accepted > line.quantity)
      throw Error("Accepted quantity exceeds the outstanding order.");
    const cost =
      value(prev + input.accepted, line.unitPrice, po!.rate) -
      value(prev, line.unitPrice, po!.rate);
    if (
      input.accepted &&
      (await db.issues.where("project").equals(po!.project).toArray()).some(
        (i) =>
          i.date > input.date &&
          i.store === input.store &&
          i.item === line.item &&
          i.unit === line.unit &&
          i.budgetLine === line.budgetLine,
      )
    )
      throw Error("A later stock issue already used this inventory group.");
    const sequence =
      ((await db.settings.get("receiptSequence"))?.value ?? 0) + 1;
    await db.settings.put({ id: "receiptSequence", value: sequence });
    await db.receipts.add({
      sequence,
      ...input,
      id,
      order: orderId,
      project: po!.project,
      line: index,
      cost,
      actor: user,
    });
    if (input.accepted) {
      const key = orderId + "-" + line.budgetLine;
      const reservation = await db.reservations.get(key);
      if (!reservation || reservation.ordered < cost)
        throw Error("Insufficient open purchase reservation.");
      await db.reservations.update(key, {
        ordered: reservation.ordered - cost,
        unissued: reservation.unissued + cost,
      });
      await db.lots.add({
        sequence,
        id,
        order: orderId,
        project: po!.project,
        line: index,
        item: line.item,
        unit: line.unit,
        budgetLine: line.budgetLine,
        store: input.store,
        date: input.date,
        qty: input.accepted,
        cost,
        remaining: input.accepted,
        remainingCost: cost,
      });
      await journal(
        db,
        "GRN",
        id,
        input.date,
        "1200",
        "2010",
        cost,
        po!.project,
      );
    }
    await audit(db, user, id, "Recorded receipt against " + orderId);
    return id;
  });
}
export async function issueStock(
  db: Workspace,
  user: string,
  sampleLot: string,
  idInput: string,
  quantity: number,
  date: string,
) {
  return db.transaction("rw", db.tables, async () => {
    const source = await db.lots.get(sampleLot);
    if (!source) throw Error("Choose a stock lot.");
    await userFor(db, user, ["Storekeeper"], source.project);
    openDate(date);
    const id = ref(idInput);
    await availableRef(db, id);
    if (!qty(quantity) || quantity < 1)
      throw Error("Enter a positive whole issue quantity.");
    const group = {
      project: source.project,
      store: source.store,
      item: source.item,
      unit: source.unit,
      budgetLine: source.budgetLine,
    };
    const alike = (l: typeof group) =>
      Object.entries(group).every(([k, v]) => l[k as keyof typeof group] === v);
    const newer = (
      await db.issues.where("project").equals(source.project).toArray()
    ).some((i) => alike(i) && i.date > date);
    if (newer) throw Error("A later stock issue exists for this item.");
    const lots = (
      await db.lots.where("project").equals(source.project).toArray()
    )
      .filter((l) => alike(l) && l.date <= date && l.remaining > 0)
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.sequence - b.sequence ||
          a.id.localeCompare(b.id),
      );
    if (total(lots.map((l) => l.remaining)) < quantity)
      throw Error(
        "Insufficient project stock at this store on the issue date.",
      );
    let left = quantity,
      cost = 0;
    const allocations: Issue["allocations"] = [];
    for (const lot of lots) {
      if (!left) break;
      const take = Math.min(left, lot.remaining);
      const remaining = lot.remaining - take;
      const remainingCost =
        lot.cost -
        Number(
          (2n * BigInt(lot.cost) * BigInt(lot.qty - remaining) +
            BigInt(lot.qty)) /
            (2n * BigInt(lot.qty)),
        );
      const consumed = lot.remainingCost - remainingCost;
      const key = lot.order + "-" + lot.budgetLine;
      const reserve = await db.reservations.get(key);
      if (!reserve || reserve.unissued < consumed)
        throw Error("Received-stock reservation cannot cover issue.");
      await db.reservations.update(key, {
        unissued: reserve.unissued - consumed,
      });
      await db.lots.update(lot.id, { remaining, remainingCost });
      allocations.push({ lot: lot.id, qty: take, cost: consumed });
      left -= take;
      cost += consumed;
    }
    await db.issues.add({
      ...group,
      id,
      date,
      quantity,
      cost,
      allocations,
      actor: user,
    });
    await journal(
      db,
      "ISSUE",
      id,
      date,
      "5000",
      "1200",
      cost,
      source.project,
      source.budgetLine,
    );
    await audit(
      db,
      user,
      id,
      "Issued project stock from " + allocations.map((a) => a.lot).join(", "),
    );
    return id;
  });
}
function invoiceFields(input: InvoiceInput): InvoiceInput {
  return {
    supplier: input.supplier,
    currency: input.currency,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    date: input.date,
    due: input.due,
  };
}
export async function recordInvoice(
  db: Workspace,
  user: string,
  order: string,
  line: number,
  reference: string,
  input: InvoiceInput,
  correctVersion?: number,
) {
  return db.transaction("rw", db.tables, async () => {
    const po = await db.orders.get(order);
    orderLine(po, line);
    await userFor(db, user, ["Finance manager"]);
    openDate(input.date);
    if (
      !dateValid(input.due) ||
      input.due < input.date ||
      !qty(input.quantity) ||
      input.quantity <= 0 ||
      !qty(input.unitPrice) ||
      input.unitPrice <= 0 ||
      !Number.isSafeInteger(input.quantity * input.unitPrice) ||
      !["USD", "LRD"].includes(input.currency) ||
      !(await db.suppliers.get(input.supplier))
    )
      throw Error(
        "Validate invoice quantity, currency, unit price, due date and supplier.",
      );
    const id = ref(reference),
      old = await db.invoices.get(id);
    if (old) {
      if (
        old.author !== user ||
        old.status !== "Exception" ||
        old.version !== correctVersion ||
        old.order !== order ||
        old.line !== line
      )
        throw Error(
          "Only the original preparer can correct the current exception.",
        );
      await db.invoices.update(id, {
        ...invoiceFields(input),
        status: "Review",
        version: old.version + 1,
        reason: "",
        history: [
          ...old.history,
          {
            version: old.version,
            input: invoiceFields(old),
            reason: old.reason,
          },
        ],
      });
    } else {
      await availableRef(db, id);
      if (correctVersion !== undefined) throw Error("Invoice unavailable.");
      await db.invoices.add({
        ...invoiceFields(input),
        id,
        order,
        project: po!.project,
        line,
        author: user,
        status: "Review",
        reason: "",
        version: 1,
        history: [],
        rate: po!.rate,
      });
    }
    await audit(
      db,
      user,
      id,
      old
        ? "Corrected invoice for rematch"
        : "Prepared invoice for three-way match",
    );
    return id;
  });
}
export async function matchInvoice(
  db: Workspace,
  user: string,
  id: string,
  version: number,
) {
  return db.transaction("rw", db.tables, async () => {
    const inv = await db.invoices.get(id);
    if (
      !inv ||
      inv.status !== "Review" ||
      inv.version !== version ||
      inv.author === user
    )
      throw Error("A current invoice and independent reviewer are required.");
    await userFor(db, user, ["Finance manager", "Executive"]);
    const po = await db.orders.get(inv.order),
      line = orderLine(po, inv.line);
    openDate(inv.date);
    const receipts = (
      await db.receipts.where("order").equals(inv.order).toArray()
    ).filter(
      (r) => r.line === inv.line && r.date <= inv.date && r.accepted > 0,
    );
    const matched = (
      await db.invoices.where("order").equals(inv.order).toArray()
    ).filter((i) => i.line === inv.line && i.status === "Matched");
    const previous = total(matched.map((i) => i.quantity));
    const reasons = [];
    if (matched.some((i) => i.date > inv.date))
      reasons.push("A later invoice is already matched");
    if (inv.supplier !== po!.supplier) reasons.push("Supplier differs from PO");
    if (inv.currency !== po!.currency) reasons.push("Currency differs from PO");
    if (inv.unitPrice !== line.unitPrice)
      reasons.push("Unit price differs from award");
    if (previous + inv.quantity > total(receipts.map((r) => r.accepted)))
      reasons.push("Cumulative invoice quantity exceeds accepted goods");
    if (reasons.length) {
      const reason = reasons.join(". ");
      await db.invoices.update(id, { status: "Exception", reason });
      await audit(db, user, id, "Invoice match exception: " + reason);
      return "Exception";
    }
    const cost =
      value(previous + inv.quantity, line.unitPrice, po!.rate) -
      value(previous, line.unitPrice, po!.rate);
    let accumulated = 0;
    const linkedReceipts = receipts
      .sort((a, b) => a.date.localeCompare(b.date) || a.sequence - b.sequence)
      .filter((r) => {
        const start = accumulated;
        accumulated += r.accepted;
        return start < previous + inv.quantity && accumulated > previous;
      })
      .map((r) => r.id);
    await db.invoices.update(id, {
      status: "Matched",
      matchedBy: user,
      cost,
      receipts: linkedReceipts,
    });
    await journal(db, "MATCH", id, inv.date, "2010", "2000", cost, inv.project);
    await audit(
      db,
      user,
      id,
      "Matched invoice to " + inv.order + " and accepted receipts",
    );
    return "Matched";
  });
}
export async function inventoryView(db: Workspace, user: string) {
  return db.transaction("r", db.tables, async () => {
    const u = await userFor(db, user, readRoles);
    const visible = (r: { project: string }) =>
      !["Project manager", "Procurement officer", "Storekeeper"].includes(
        u.role,
      ) || u.projects.includes(r.project);
    return {
      orders: (await db.orders.toArray()).filter(
        (o) => o.status === "Issued" && visible(o),
      ),
      receipts: (await db.receipts.toArray()).filter(visible),
      lots: (await db.lots.toArray()).filter(visible),
      issues: (await db.issues.toArray()).filter(visible),
      invoices: (await db.invoices.toArray()).filter(visible),
      stores: await db.catalog.where("kind").equals("Store").toArray(),
      suppliers: await db.suppliers.toArray(),
      items: await db.catalog.where("kind").equals("Item").toArray(),
    };
  });
}
