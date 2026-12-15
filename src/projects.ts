import type { Workspace } from "./store";
import type { Project, User } from "./model";
import { canSeeFinance } from "./model";
export const lines = ["Materials", "Labour", "Other"] as const;
type Allocation = Record<(typeof lines)[number], number>;
export interface Milestone {
  name: string;
  weight: number;
  progress: number;
}
export interface BillItem {
  name: string;
  unit: string;
  quantity: number;
  rate: number;
}
export interface Plan {
  id: string;
  client: string;
  start: string;
  end: string;
  manager: string;
  justification: string;
  currency: "USD" | "LRD";
  rate: number;
  allocation: Allocation;
  originalAllocation?: Allocation;
  milestones: Milestone[];
  bill: BillItem[];
}
export interface Proposal extends Plan {
  title: string;
  area: string;
  author: string;
  status: "Finance review" | "Executive review" | "Approved" | "Returned";
  reviewers: string[];
  threshold: number;
  project?: string;
  reason?: string;
}
export interface Report {
  id: string;
  project: string;
  task: string;
  date: string;
  progress: number;
  author: string;
  notes: string;
  evidence: string;
  status: "Submitted" | "Approved" | "Returned";
  reason?: string;
  reviewer?: string;
}
export interface Reservation {
  id: string;
  project: string;
  line: (typeof lines)[number];
  ordered: number;
  unissued: number;
}
export const evidence = "Site observation sheet (fictional sample)";
export const total = (values: number[]) => values.reduce((a, b) => a + b, 0);
const progressOf = (tasks: Milestone[]) =>
  Math.round(total(tasks.map((t) => t.progress * t.weight)) / 100);
function checkTasks(tasks: Milestone[]) {
  if (
    tasks.length < 1 ||
    tasks.length > 100 ||
    !tasks.every(
      (t) =>
        t.name.trim() &&
        Number.isInteger(t.weight) &&
        t.weight > 0 &&
        Number.isInteger(t.progress) &&
        t.progress >= 0 &&
        t.progress <= 100,
    ) ||
    new Set(tasks.map((t) => t.name.trim())).size !== tasks.length ||
    total(tasks.map((t) => t.weight)) !== 100
  )
    throw Error(
      "Milestones need unique names, valid progress and weights totaling 100%.",
    );
}
function calendar(s: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  );
}
function safeCost(n: number) {
  return Number.isSafeInteger(n) && n >= 0;
}
const note = (db: Workspace, actor: string, record: string, action: string) =>
  db.events.add({ actor, record, action, at: new Date().toISOString() });
export function initialPlan(p: Project): Plan {
  return {
    id: p.id,
    client: "Demo Client " + p.id.slice(-1),
    start: "2026-01-01",
    end: "2027-06-30",
    manager: "U3",
    justification: "Capital works programme",
    currency: "USD",
    rate: 1,
    allocation:
      p.id === "PRJ-001"
        ? { Materials: 9000000, Labour: 6000000, Other: 3000000 }
        : { Materials: 0, Labour: 0, Other: p.budget },
    milestones:
      p.id === "PRJ-001"
        ? [
            { name: "Enabling works", weight: 30, progress: 100 },
            { name: "Structural delivery", weight: 40, progress: 80 },
            { name: "Commissioning", weight: 30, progress: 0 },
          ]
        : [{ name: "Project delivery", weight: 100, progress: p.progress }],
    bill:
      p.id === "PRJ-001"
        ? [{ name: "Cement", quantity: 500, rate: 800, unit: "bag" }]
        : [],
  };
}
async function scoped(db: Workspace, user: string, id: string, edit = false) {
  const u = await db.users.get(user);
  if (
    !u ||
    !(edit
      ? u.role === "Project manager" && u.projects.includes(id)
      : canSeeFinance(u.role) ||
        (["Project manager", "Procurement officer", "Storekeeper"].includes(
          u.role,
        ) &&
          u.projects.includes(id)))
  )
    throw Error("Project is outside your scope.");
  const p = await db.plans.get(id);
  if (!p) throw Error("Project not found.");
  return p;
}
export async function projectDetail(db: Workspace, user: string, id: string) {
  return db.transaction("r", db.tables, async () => {
    const plan = await scoped(db, user, id);
    const costs = (await db.journals.toArray())
      .flatMap((j) => j.lines)
      .filter((l) => l.project === id && ["5000", "5100"].includes(l.account));
    const reservations = await db.reservations
      .where("project")
      .equals(id)
      .toArray();
    const budget = lines.map((line) => {
      const actual = total(
        costs
          .filter(
            (l) =>
              (lines.some((k) => k === l.budgetLine)
                ? l.budgetLine
                : l.account === "5100" && !l.budgetLine
                  ? "Labour"
                  : "Other") === line,
          )
          .map((l) => l.debit - l.credit),
      );
      const selected = reservations.filter((r) => r.line === line);
      const ordered = total(selected.map((r) => r.ordered)),
        unissued = total(selected.map((r) => r.unissued));
      return {
        line,
        approved: plan.allocation[line],
        actual,
        ordered,
        unissued,
        available: plan.allocation[line] - actual - ordered - unissued,
      };
    });
    return {
      plan,
      budget,
      reports: await db.reports.where("project").equals(id).toArray(),
      requests: await db.requests.where("project").equals(id).toArray(),
      purchasing: await db.purchaseRequests
        .where("project")
        .equals(id)
        .toArray(),
      orders: await db.orders.where("project").equals(id).toArray(),
    };
  });
}
export type Draft = Pick<
  Proposal,
  | "title"
  | "area"
  | "client"
  | "start"
  | "end"
  | "manager"
  | "justification"
  | "currency"
  | "allocation"
  | "milestones"
>;
export async function propose(db: Workspace, user: string, draft: Draft) {
  return db.transaction("rw", db.tables, async () => {
    const me = await db.users.get(user),
      manager = await db.users.get(draft.manager);
    if (me?.role !== "Project manager" || manager?.role !== "Project manager")
      throw Error("Choose an authorized project manager.");
    if (
      ![draft.title, draft.area, draft.client, draft.justification].every((s) =>
        s.trim(),
      ) ||
      !calendar(draft.start) ||
      !calendar(draft.end) ||
      draft.start > draft.end
    )
      throw Error("Complete all proposal fields and validate project dates.");
    if (
      !["USD", "LRD"].includes(draft.currency) ||
      !lines.every((l) => safeCost(draft.allocation[l])) ||
      !safeCost(total(Object.values(draft.allocation))) ||
      total(Object.values(draft.allocation)) <= 0
    )
      throw Error("Enter a positive budget in USD or LRD.");
    checkTasks(draft.milestones);
    if (draft.milestones.some((t) => t.progress !== 0))
      throw Error("New projects start at zero progress.");
    const rate = draft.currency === "USD" ? 1 : 190;
    const allocation = Object.fromEntries(
      lines.map((l) => [l, Math.round(draft.allocation[l] / rate)]),
    ) as Allocation;
    if (total(Object.values(allocation)) <= 0)
      throw Error("Converted budget must be at least USD 0.01.");
    const id = "PROP-" + crypto.randomUUID();
    await db.proposals.add({
      ...draft,
      allocation,
      originalAllocation: { ...draft.allocation },
      threshold: (await db.settings.get("approvalThreshold"))!.value,
      rate,
      id,
      author: user,
      status: "Finance review",
      reviewers: [],
      bill: [],
    });
    await note(db, user, id, "Submitted project proposal");
    return id;
  });
}
export async function reviewProposal(
  db: Workspace,
  user: string,
  id: string,
  approve: boolean,
  reason = "",
) {
  return db.transaction("rw", db.tables, async () => {
    const p = await db.proposals.get(id);
    const u = await db.users.get(user);
    if (
      !p ||
      !u ||
      !(
        (p.status === "Finance review" && u.role === "Finance manager") ||
        (p.status === "Executive review" && u.role === "Executive")
      ) ||
      p.author === user ||
      p.reviewers.includes(user)
    )
      throw Error("This proposal requires an independent eligible reviewer.");
    if (!approve && !reason.trim()) throw Error("Enter a return reason.");
    let project: string | undefined;
    const additionalExecutive =
      total(Object.values(p.allocation)) >= p.threshold;
    if (
      approve &&
      p.status === "Executive review" &&
      (!additionalExecutive || p.reviewers.length >= 2)
    ) {
      const existing = await db.projects.toCollection().primaryKeys();
      project =
        "PRJ-" +
        String(
          Math.max(
            0,
            ...existing.map((k) => Number(k.match(/^PRJ-(\d+)$/)?.[1] ?? 0)),
          ) + 1,
        ).padStart(3, "0");
      await db.projects.add({
        id: project,
        name: p.title,
        area: p.area,
        phase: "Planning",
        progress: 0,
        budget: total(Object.values(p.allocation)),
      });
      const {
        id: _id,
        status: _s,
        reviewers: _r,
        author: _a,
        title: _t,
        area: _l,
        ...plan
      } = p;
      await db.plans.add({ ...plan, id: project });
      const manager = await db.users.get(p.manager);
      if (!manager) throw Error("Manager unavailable.");
      await db.users.update(manager.id, {
        projects: [...manager.projects, project],
      });
    }
    await db.proposals.update(id, {
      reviewers: [...p.reviewers, user],
      status: !approve ? "Returned" : project ? "Approved" : "Executive review",
      reason: approve ? undefined : reason,
      project,
    });
    await note(
      db,
      user,
      id,
      approve
        ? project
          ? "Activated " + project
          : p.status === "Finance review"
            ? "Approved project budget"
            : "First executive approval recorded"
        : "Returned proposal: " + reason,
    );
    return project;
  });
}
export async function proposalsFor(db: Workspace, u: User) {
  const current = await db.users.get(u.id);
  return (await db.proposals.toArray()).filter(
    (p) => current && (canSeeFinance(current.role) || p.author === current.id),
  );
}
export async function addBill(
  db: Workspace,
  user: string,
  id: string,
  item: BillItem,
) {
  await db.transaction("rw", db.tables, async () => {
    const plan = await scoped(db, user, id, true);
    if (
      !item.name.trim() ||
      !item.unit.trim() ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0 ||
      !safeCost(item.rate) ||
      item.rate <= 0 ||
      !safeCost(item.quantity * item.rate)
    )
      throw Error("Enter an item, unit, positive whole quantity and rate.");
    await db.plans.update(id, { bill: [...plan.bill, item] });
    await note(db, user, id, "Added bill of quantities item");
  });
}
export async function submitReport(
  db: Workspace,
  user: string,
  id: string,
  input: Pick<Report, "date" | "task" | "progress" | "notes">,
) {
  return db.transaction("rw", db.tables, async () => {
    const p = await scoped(db, user, id, true);
    if (
      !calendar(input.date) ||
      input.date < p.start ||
      input.date > p.end ||
      !p.milestones.some((t) => t.name === input.task) ||
      !Number.isInteger(input.progress) ||
      input.progress < 0 ||
      input.progress > 100 ||
      !input.notes.trim()
    )
      throw Error(
        "Check report date, task, progress (0–100) and observations.",
      );
    const rid = "SITE-" + crypto.randomUUID();
    await db.reports.add({
      ...input,
      id: rid,
      project: id,
      author: user,
      evidence,
      status: "Submitted",
    });
    await note(db, user, id, "Submitted site report " + rid);
    return rid;
  });
}
export async function reviewReport(
  db: Workspace,
  user: string,
  id: string,
  approve: boolean,
  reason = "",
) {
  await db.transaction("rw", db.tables, async () => {
    const r = await db.reports.get(id);
    const u = await db.users.get(user);
    if (
      !r ||
      r.status !== "Submitted" ||
      u?.role !== "Executive" ||
      user === r.author
    )
      throw Error("Executive review required for an open site report.");
    if (!approve && !reason.trim()) throw Error("Enter a return reason.");
    if (approve) {
      const plan = await scoped(db, user, r.project);
      const later = await db.reports
        .where("project")
        .equals(r.project)
        .filter(
          (other) =>
            other.status === "Approved" &&
            other.task === r.task &&
            other.date > r.date,
        )
        .count();
      if (later)
        throw Error("A later approved report already sets this milestone.");
      const milestones = plan.milestones.map((t) =>
        t.name === r.task ? { ...t, progress: r.progress } : t,
      );
      checkTasks(milestones);
      await db.plans.update(r.project, { milestones });
      await db.projects.update(r.project, { progress: progressOf(milestones) });
    }
    await db.reports.update(id, {
      status: approve ? "Approved" : "Returned",
      reviewer: user,
      reason,
    });
    await note(
      db,
      user,
      r.project,
      (approve ? "Accepted" : "Returned") +
        " site report " +
        id +
        (reason ? " · " + reason : ""),
    );
  });
}
