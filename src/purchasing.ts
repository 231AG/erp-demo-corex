import type { Workspace } from "./store";
import { lines, projectDetail, total, type Reservation } from "./projects";
import { type Role } from "./model";
export type PurchaseLine = {
  item: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  budgetLine: Reservation["line"];
};
export type PurchaseInput = {
  title: string;
  project: string;
  department: string;
  need: string;
  currency: "USD" | "LRD";
  reason: string;
  lines: PurchaseLine[];
};
export interface Quote {
  supplier: string;
  prices: number[];
  days: number;
  terms: string;
}
export interface Requisition extends PurchaseInput {
  id: string;
  author: string;
  revision: number;
  version: number;
  status:
    | "Draft"
    | "Review"
    | "Returned"
    | "Rejected"
    | "Approved"
    | "RFQ"
    | "Award review"
    | "Awarded"
    | "Ordered";
  stages: Role[];
  votes: string[];
  threshold: number;
  rate: number;
  revisions: PurchaseInput[];
  comment: string;
  quotes: Quote[];
  chosen?: string;
  recommendedBy?: string;
  recommendation?: string;
  awardBy?: string;
  rfq?: string;
  awardVotes?: string[];
}
export interface Order {
  id: string;
  req: string;
  rfq: string;
  project: string;
  supplier: string;
  currency: "USD" | "LRD";
  rate: number;
  lines: PurchaseLine[];
  author: string;
  status: "Draft" | "Approved" | "Issued";
  terms: string;
  approvedBy?: string;
}
export interface Supplier {
  id: string;
  name: string;
  category: string;
  active: boolean;
}
const audit = (db: Workspace, actor: string, record: string, action: string) =>
  db.events.add({ actor, record, action, at: new Date().toISOString() });
export async function userFor(
  db: Workspace,
  id: string,
  roles: Role[],
  project?: string,
) {
  const u = await db.users.get(id);
  if (
    !u ||
    !roles.includes(u.role) ||
    (project &&
      ["Project manager", "Procurement officer", "Storekeeper"].includes(
        u.role,
      ) &&
      !u.projects.includes(project))
  )
    throw Error("This action is outside your assigned role or project.");
  return u;
}
const readers: Role[] = [
  "Project manager",
  "Procurement officer",
  "Storekeeper",
  "Finance manager",
  "Executive",
  "Internal auditor",
  "Administrator",
];
const valid = (n: number) => Number.isSafeInteger(n) && n > 0;
export function lineValue(l: PurchaseLine, rate: number) {
  if (
    !valid(l.quantity) ||
    !valid(l.unitPrice) ||
    !valid(l.quantity * l.unitPrice) ||
    !valid(rate)
  )
    throw Error("Enter a valid positive line quantity and unit price.");
  const amount = Math.round((l.quantity * l.unitPrice) / rate);
  if (!valid(amount)) throw Error("Line amount is below USD 0.01.");
  return amount;
}
function validate(d: PurchaseInput) {
  if (
    ![d.title, d.project, d.department, d.reason].every((s) => s.trim()) ||
    !/^\d{4}-\d\d-\d\d$/.test(d.need) ||
    !Number.isFinite(Date.parse(d.need)) ||
    new Date(d.need).toISOString().slice(0, 10) !== d.need ||
    !["USD", "LRD"].includes(d.currency) ||
    !d.lines.length
  )
    throw Error(
      "Complete the request, including a valid required date and currency.",
    );
  const rate = d.currency === "USD" ? 1 : 190;
  for (const l of d.lines) {
    if (!l.item.trim() || !l.unit.trim() || !lines.includes(l.budgetLine))
      throw Error("Complete each requisition line.");
    lineValue(l, rate);
  }
  if (!valid(total(d.lines.map((l) => lineValue(l, rate)))))
    throw Error("Request amount is outside the supported range.");
  return rate;
}
async function next(db: Workspace, key: string, start: number, prefix: string) {
  const value = (await db.settings.get(key))?.value ?? start;
  await db.settings.put({ id: key, value: value + 1 });
  return prefix + String(value).padStart(4, "0");
}
function snapshot(r: PurchaseInput): PurchaseInput {
  return {
    title: r.title,
    project: r.project,
    department: r.department,
    need: r.need,
    currency: r.currency,
    reason: r.reason,
    lines: r.lines.map((l) => ({ ...l })),
  };
}
export const demoDraft: PurchaseInput = {
  title: "Cement for structural works",
  project: "PRJ-001",
  department: "Construction",
  need: "2026-12-18",
  currency: "USD",
  reason: "Supply structural works at Harbour Works.",
  lines: [
    {
      item: "Cement",
      quantity: 500,
      unit: "bag",
      unitPrice: 800,
      budgetLine: "Materials",
    },
  ],
};
export async function seedPurchasing(db: Workspace) {
  const catalog = await db.catalog.where("kind").equals("Supplier").toArray();
  await db.suppliers.bulkAdd(
    catalog.map((s, i) => ({
      id: s.id,
      name: ["Atlas Materials", "Beacon Supply", "Cedar Trading"][i] ?? s.name,
      category: "Building materials",
      active: true,
    })),
  );
  await db.purchaseRequests.add({
    ...demoDraft,
    id: "PR-0158",
    author: "U3",
    revision: 1,
    version: 1,
    status: "Draft",
    stages: [],
    votes: [],
    threshold: 0,
    rate: 1,
    revisions: [],
    quotes: [],
    comment: "",
  });
}
export async function purchaseView(db: Workspace, user: string) {
  return db.transaction("r", db.tables, async () => {
    const u = await userFor(db, user, readers);
    const visible = (r: { project: string }) =>
      !["Project manager", "Procurement officer", "Storekeeper"].includes(
        u.role,
      ) || u.projects.includes(r.project);
    return {
      requests: (await db.purchaseRequests.toArray()).filter(visible),
      orders: (await db.orders.toArray()).filter(visible),
      suppliers: await db.suppliers.toArray(),
    };
  });
}
export async function saveSupplier(
  db: Workspace,
  user: string,
  input: Omit<Supplier, "id">,
  id?: string,
) {
  return db.transaction("rw", db.tables, async () => {
    await userFor(db, user, ["Procurement officer"]);
    if (!input.name.trim() || !input.category.trim())
      throw Error("Enter supplier name and category.");
    if (id && !(await db.suppliers.get(id))) throw Error("Unknown supplier.");
    const key = id ?? "SUP-" + crypto.randomUUID();
    await db.suppliers.put({ ...input, id: key });
    await audit(db, user, key, id ? "Updated supplier" : "Created supplier");
    return key;
  });
}
async function current(db: Workspace, id: string, revision: number) {
  const r = await db.purchaseRequests.get(id);
  if (!r || r.revision !== revision)
    throw Error("This request changed. Reload before acting.");
  return r;
}
export async function saveDraft(
  db: Workspace,
  user: string,
  data: PurchaseInput,
  id?: string,
  revision = 0,
) {
  return db.transaction("rw", db.tables, async () => {
    await userFor(db, user, ["Project manager"], data.project);
    if (!(await db.projects.get(data.project))) throw Error("Unknown project.");
    const rate = validate(data);
    if (id) {
      const r = await current(db, id, revision);
      if (r.author !== user || !["Returned", "Draft"].includes(r.status))
        throw Error("Only the author can revise a draft or return.");
      await db.purchaseRequests.update(id, {
        ...snapshot(data),
        rate,
        status: "Draft",
        version: r.version + (r.status === "Returned" ? 1 : 0),
        revision: r.revision + 1,
        revisions:
          r.status === "Returned" ? [...r.revisions, snapshot(r)] : r.revisions,
        votes: [],
        stages: [],
      });
      await audit(db, user, id, "Revised request");
      return id;
    }
    const key = await next(db, "nextPR", 159, "PR-");
    await db.purchaseRequests.add({
      ...snapshot(data),
      id: key,
      author: user,
      version: 1,
      revision: 1,
      status: "Draft",
      stages: [],
      votes: [],
      rate,
      threshold: 0,
      revisions: [],
      quotes: [],
      comment: "",
    });
    await audit(db, user, key, "Created requisition draft");
    return key;
  });
}
export async function submitPurchase(
  db: Workspace,
  user: string,
  id: string,
  revision: number,
) {
  await db.transaction("rw", db.tables, async () => {
    const r = await current(db, id, revision);
    await userFor(db, user, ["Project manager"], r.project);
    if (r.author !== user || r.status !== "Draft")
      throw Error("Only an owned draft can be submitted.");
    validate(r);
    const threshold = (await db.settings.get("approvalThreshold"))!.value;
    const stages: Role[] = [
      "Executive",
      "Finance manager",
      "Procurement officer",
    ];
    if (total(r.lines.map((l) => lineValue(l, r.rate))) >= threshold)
      stages.push("Executive");
    await db.purchaseRequests.update(id, {
      threshold,
      stages,
      votes: [],
      status: "Review",
      revision: revision + 1,
    });
    await audit(db, user, id, "Submitted requisition v" + r.version);
  });
}
export async function votePurchase(
  db: Workspace,
  user: string,
  id: string,
  revision: number,
  decision: "Approve" | "Return" | "Reject",
  reason = "",
) {
  await db.transaction("rw", db.tables, async () => {
    const r = await current(db, id, revision);
    if (r.status !== "Review" || r.author === user || r.votes.includes(user))
      throw Error("Independent review of the current stage is required.");
    await userFor(db, user, [r.stages[r.votes.length]], r.project);
    if (decision !== "Approve" && !reason.trim()) throw Error("Give a reason.");
    const votes = [...r.votes, user];
    await db.purchaseRequests.update(id, {
      votes,
      status:
        decision === "Return"
          ? "Returned"
          : decision === "Reject"
            ? "Rejected"
            : votes.length === r.stages.length
              ? "Approved"
              : "Review",
      revision: revision + 1,
      comment: reason,
    });
    await audit(
      db,
      user,
      id,
      decision + " requisition v" + r.version + (reason ? " · " + reason : ""),
    );
  });
}
export async function openRfq(
  db: Workspace,
  user: string,
  id: string,
  revision: number,
) {
  await db.transaction("rw", db.tables, async () => {
    const r = await current(db, id, revision);
    await userFor(db, user, ["Procurement officer"], r.project);
    if (r.status !== "Approved")
      throw Error("An approved requisition is required.");
    const rfq = "RFQ-" + id.slice(3);
    await db.purchaseRequests.update(id, {
      rfq,
      status: "RFQ",
      revision: revision + 1,
    });
    await audit(db, user, id, "Opened " + rfq);
  });
}
export async function recommend(
  db: Workspace,
  user: string,
  id: string,
  revision: number,
  quotes: Quote[],
  chosen: string,
  reason: string,
) {
  await db.transaction("rw", db.tables, async () => {
    const r = await current(db, id, revision);
    await userFor(db, user, ["Procurement officer"], r.project);
    if (
      r.status !== "RFQ" ||
      !reason.trim() ||
      quotes.length !== 3 ||
      new Set(quotes.map((q) => q.supplier)).size !== 3 ||
      !quotes.some((q) => q.supplier === chosen)
    )
      throw Error(
        "Compare three distinct suppliers and justify the selection.",
      );
    for (const q of quotes) {
      if (
        !valid(q.days) ||
        !q.terms.trim() ||
        !(await db.suppliers.get(q.supplier))?.active ||
        q.prices.length !== r.lines.length ||
        !valid(
          total(
            q.prices.map((price, i) =>
              lineValue({ ...r.lines[i], unitPrice: price }, r.rate),
            ),
          ),
        )
      )
        throw Error(
          "Each active supplier needs prices, delivery and payment terms.",
        );
    }
    await db.purchaseRequests.update(id, {
      quotes,
      chosen,
      recommendedBy: user,
      recommendation: reason,
      status: "Award review",
      revision: revision + 1,
      awardVotes: [],
    });
    await audit(db, user, id, "Recommended supplier " + chosen);
  });
}
export async function approveAward(
  db: Workspace,
  user: string,
  id: string,
  revision: number,
) {
  await db.transaction("rw", db.tables, async () => {
    const r = await current(db, id, revision);
    await userFor(db, user, ["Executive"], r.project);
    if (
      r.status !== "Award review" ||
      r.recommendedBy === user ||
      r.author === user ||
      r.awardVotes?.includes(user) ||
      !(await db.suppliers.get(r.chosen!))?.active
    )
      throw Error(
        "Independent award approval and an active supplier are required.",
      );
    const quote = r.quotes.find((q) => q.supplier === r.chosen)!;
    const amount = total(
      r.lines.map((l, i) =>
        lineValue({ ...l, unitPrice: quote.prices[i] }, r.rate),
      ),
    );
    const votes = [...(r.awardVotes ?? []), user];
    const ready = amount < r.threshold || votes.length >= 2;
    await db.purchaseRequests.update(id, {
      status: ready ? "Awarded" : "Award review",
      awardVotes: votes,
      awardBy: ready ? user : undefined,
      revision: revision + 1,
    });
    await audit(db, user, id, "Award review approved");
  });
}
export async function draftOrder(
  db: Workspace,
  user: string,
  id: string,
  revision: number,
) {
  return db.transaction("rw", db.tables, async () => {
    const r = await current(db, id, revision);
    await userFor(db, user, ["Procurement officer"], r.project);
    if (r.status !== "Awarded")
      throw Error("An independently approved award is required.");
    const q = r.quotes.find((q) => q.supplier === r.chosen)!;
    if (!(await db.suppliers.get(q.supplier))?.active)
      throw Error("Supplier inactive.");
    const number =
      id === "PR-0158" ? "PO-0342" : await next(db, "nextPO", 343, "PO-");
    await db.orders.add({
      id: number,
      req: id,
      rfq: r.rfq!,
      project: r.project,
      supplier: q.supplier,
      currency: r.currency,
      rate: r.rate,
      lines: r.lines.map((l, i) => ({ ...l, unitPrice: q.prices[i] })),
      terms: q.terms,
      author: user,
      status: "Draft",
    });
    await db.purchaseRequests.update(id, {
      status: "Ordered",
      revision: revision + 1,
    });
    await audit(db, user, number, "Drafted purchase order from " + id);
    return number;
  });
}
export async function approveOrder(db: Workspace, user: string, id: string) {
  await db.transaction("rw", db.tables, async () => {
    const po = await db.orders.get(id);
    if (!po || po.status !== "Draft" || po.author === user)
      throw Error("Independent approval of a draft PO is required.");
    await userFor(db, user, ["Finance manager"]);
    if (!(await db.suppliers.get(po.supplier))?.active)
      throw Error("Supplier inactive.");
    const { budget } = await projectDetail(db, user, po.project);
    for (const b of budget) {
      const required = total(
        po.lines
          .filter((l) => l.budgetLine === b.line)
          .map((l) => lineValue(l, po.rate)),
      );
      if (!required) continue;
      if (required > b.available)
        throw Error(b.line + " budget would be exceeded.");
      await db.reservations.add({
        id: id + "-" + b.line,
        line: b.line,
        project: po.project,
        ordered: required,
        unissued: 0,
      });
    }
    await db.orders.update(id, { status: "Approved", approvedBy: user });
    await audit(db, user, id, "Approved and reserved PO budget");
  });
}
export async function issueOrder(db: Workspace, user: string, id: string) {
  await db.transaction("rw", db.tables, async () => {
    const po = await db.orders.get(id);
    if (!po || po.status !== "Approved")
      throw Error("Approve the PO before issue.");
    await userFor(db, user, ["Procurement officer"], po.project);
    if (!(await db.suppliers.get(po.supplier))?.active)
      throw Error("Supplier inactive.");
    await db.orders.update(id, { status: "Issued" });
    await audit(db, user, id, "Issued purchase order");
  });
}
