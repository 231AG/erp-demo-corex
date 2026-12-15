import type { Receipt, Lot, Issue, MatchedInvoice } from "./inventory";
import {
  seedPurchasing,
  type Requisition,
  type Order,
  type Supplier,
} from "./purchasing";
import {
  lines,
  initialPlan,
  type Plan,
  type Proposal,
  type Report,
  type Reservation,
} from "./projects";
import Dexie, { type Table } from "dexie";
import {
  type Employee,
  type Event,
  type Journal,
  type Project,
  type Request,
  type User,
  type Role,
  roles,
  initialThreshold,
  accounts,
  canSeeFinance,
} from "./model";
export class Workspace extends Dexie {
  users!: Table<User, string>;
  projects!: Table<Project, string>;
  employees!: Table<Employee, string>;
  journals!: Table<Journal, string>;
  requests!: Table<Request, string>;
  events!: Table<Event, number>;
  catalog!: Table<{ id: string; kind: string; name: string }, string>;
  settings!: Table<{ id: string; value: number }, string>;
  plans!: Table<Plan, string>;
  proposals!: Table<Proposal, string>;
  reports!: Table<Report, string>;
  reservations!: Table<Reservation, string>;
  purchaseRequests!: Table<Requisition, string>;
  orders!: Table<Order, string>;
  suppliers!: Table<Supplier, string>;
  receipts!: Table<Receipt, string>;
  lots!: Table<Lot, string>;
  issues!: Table<Issue, string>;
  invoices!: Table<MatchedInvoice, string>;
  constructor(name = "corex-workspace") {
    super(name);
    this.version(1).stores({
      users: "id,role",
      projects: "id",
      employees: "id,department",
      journals: "id,&event",
      requests: "id,project",
      events: "++seq,record",
      catalog: "id,kind",
      settings: "id",
    });
    this.version(2)
      .stores({
        plans: "id",
        proposals: "id,author,status",
        reports: "id,project,status",
        reservations: "id,project",
      })
      .upgrade(async (tx) => {
        const projects: Project[] = await tx.table("projects").toArray();
        await tx.table("plans").bulkAdd(projects.map(initialPlan));
      });
    this.version(3)
      .stores({
        purchaseRequests: "id,project,status",
        orders: "id,&req,project",
        suppliers: "id",
      })
      .upgrade(async (tx) => {
        await seedPurchasing(tx.db as Workspace);
      });
    this.version(4).stores({
      receipts: "id,order,project",
      lots: "id,project,store",
      issues: "id,project",
      invoices: "id,order,project,status",
    });
    this.on("populate", () => seed(this));
  }
}
const projectNames = [
  "Harbour Works",
  "East Ridge Housing",
  "Northgate Warehouse",
  "Westbank Drainage",
  "Central Market",
  "Riverway Bridge",
  "Hillcrest Clinics",
  "Southport Yard",
];
const areas = [
  "Coastal district",
  "Eastern district",
  "Northern district",
  "Western district",
];
const departments = [
  "Construction",
  "Engineering",
  "Operations",
  "Procurement",
  "Finance",
  "People",
  "Commercial",
  "Leadership",
];
const names = [
  "Morgan Reed",
  "Alex Rowan",
  "Sam Blake",
  "Emery Cole",
  "Avery Quinn",
  "Casey Lane",
  "Jordan Hart",
  "Riley Gray",
  "Daniel K. Johnson",
  "Cameron Vale",
  "Taylor Wells",
  "Drew Ellis",
];
async function seed(db: Workspace) {
  const users: User[] = names.map((name, i) => ({
    id: "U" + (i + 1),
    name,
    role: roles[i] ?? (i === 10 ? "Executive" : "Finance manager"),
    employeeId: i === 8 ? "EMP-0042" : "EMP-" + String(i + 1).padStart(4, "0"),
    projects: ["PRJ-001"],
  }));
  await db.users.bulkAdd(users);
  const projects = projectNames.map((name, i) => ({
    id: "PRJ-" + String(i + 1).padStart(3, "0"),
    name,
    area: areas[i % 4],
    phase: ["Delivery", "Planning", "Mobilisation", "Closeout"][i % 4],
    progress: [62, 15, 26, 93, 47, 18, 35, 87][i],
    budget: i === 0 ? 18000000 : 0,
  }));
  await db.projects.bulkAdd(projects);
  await db.plans.bulkAdd(projects.map(initialPlan));
  const staff: Employee[] = [];
  [72, 48, 36, 28, 24, 18, 12, 10].forEach((count, i) => {
    for (let n = 0; n < count; n++) {
      const id = "EMP-" + String(staff.length + 1).padStart(4, "0");
      staff.push({
        id,
        name:
          users.find((u) => u.employeeId === id)?.name ??
          "Team member " + (staff.length + 1),
        department: departments[i],
      });
    }
  });
  await db.employees.bulkAdd(staff);
  for (const [kind, count] of [
    ["Supplier", 12],
    ["Item", 30],
    ["Store", 2],
  ] as const)
    await db.catalog.bulkAdd(
      Array.from({ length: count }, (_, i) => ({
        id: kind + "-" + (i + 1),
        kind,
        name: kind + " " + String(i + 1).padStart(2, "0"),
      })),
    );
  await seedPurchasing(db);
  await db.settings.add({ id: "approvalThreshold", value: initialThreshold });
  await db.journals.bulkAdd([
    {
      id: "JE-0001",
      event: "opening:capital",
      date: "2026-12-01",
      lines: [
        { account: "1000", debit: 28640000, credit: 0 },
        { account: "3000", credit: 28640000, debit: 0 },
      ],
    },
    {
      id: "JE-0002",
      event: "opening:costs",
      date: "2026-12-01",
      lines: [
        ...(
          [
            ["Materials", 4000000],
            ["Labour", 3000000],
            ["Other", 1640000],
          ] as const
        ).map(([budgetLine, debit]) => ({
          account: "5000",
          debit,
          credit: 0,
          project: "PRJ-001",
          budgetLine,
        })),
        { account: "1000", debit: 0, credit: 8640000 },
      ],
    },
  ]);
  await db.events.add({
    actor: "System",
    record: "Workspace",
    action: "Opened December reporting period",
    at: "2026-12-01T09:00:00Z",
  });
}
export const db = new Workspace();
async function actor(db: Workspace, id: string) {
  const user = await db.users.get(id);
  if (!user) throw Error("Choose a demo account.");
  return user;
}
async function requireRole(db: Workspace, id: string, allowed: Role[]) {
  const u = await actor(db, id);
  if (!allowed.includes(u.role))
    throw Error("Your role cannot perform this action.");
  return u;
}
const audit = (db: Workspace, actor: string, record: string, action: string) =>
  db.events.add({ actor, record, action, at: new Date().toISOString() });
export async function reset(db: Workspace, user: string, confirmation: string) {
  await db.transaction("rw", db.tables, async () => {
    await requireRole(db, user, ["Administrator"]);
    if (confirmation !== "RESET")
      throw Error("Type RESET to restore the demo.");
    for (const t of db.tables) await t.clear();
    await seed(db);
    await audit(db, user, "Workspace", "Restored demo baseline");
  });
}
export async function setThreshold(db: Workspace, user: string, cents: number) {
  await db.transaction("rw", [db.users, db.settings, db.events], async () => {
    await requireRole(db, user, ["Administrator"]);
    if (!Number.isSafeInteger(cents) || cents <= 0)
      throw Error("Enter a positive USD amount.");
    await db.settings.put({ id: "approvalThreshold", value: cents });
    await audit(db, user, "Workflow", "Updated extra approval threshold");
  });
}
export async function submit(
  db: Workspace,
  user: string,
  title: string,
  project: string,
  cents: number,
) {
  return db.transaction(
    "rw",
    [db.users, db.settings, db.events, db.projects, db.requests],
    async () => {
      const u = await requireRole(db, user, ["Project manager"]);
      if (!u.projects.includes(project) || !(await db.projects.get(project)))
        throw Error("Choose an assigned project.");
      if (!title.trim() || !Number.isSafeInteger(cents) || cents <= 0)
        throw Error("Enter a title and positive amount.");
      const threshold = (await db.settings.get("approvalThreshold"))!.value;
      const stages: Role[] = [
        "Executive",
        "Finance manager",
        "Procurement officer",
      ];
      if (cents >= threshold) stages.push("Executive");
      const id = "REQ-" + crypto.randomUUID();
      await db.requests.add({
        id,
        title: title.trim(),
        project,
        cents,
        author: user,
        threshold,
        version: 1,
        stages,
        decisions: [],
        status: "Review",
      });
      await audit(db, user, id, "Submitted for review");
      return id;
    },
  );
}
export async function decide(
  db: Workspace,
  user: string,
  id: string,
  version: number,
  approve: boolean,
  reason = "",
) {
  await db.transaction("rw", [db.users, db.requests, db.events], async () => {
    const r = await db.requests.get(id);
    if (!r || r.version !== version || r.status !== "Review")
      throw Error("This request has changed. Refresh before reviewing.");
    await requireRole(db, user, [r.stages[r.decisions.length]]);
    if (r.author === user || r.decisions.includes(user))
      throw Error("An independent reviewer is required.");
    if (!approve && !reason.trim())
      throw Error("Give a reason for returning the request.");
    const decisions = [...r.decisions, user];
    await db.requests.update(id, {
      decisions,
      version: r.version + 1,
      status: !approve
        ? "Returned"
        : decisions.length === r.stages.length
          ? "Approved"
          : "Review",
      reason: approve ? undefined : reason.trim(),
    });
    await audit(
      db,
      user,
      id,
      approve ? "Approved review stage" : "Returned: " + reason.trim(),
    );
  });
}
export async function post(db: Workspace, user: string, j: Journal) {
  await db.transaction(
    "rw",
    [db.users, db.projects, db.journals, db.events],
    async () => {
      await requireRole(db, user, ["Finance manager"]);
      if (
        !/^2026-12-(0[1-9]|[12][0-9]|3[01])$/.test(j.date) ||
        !j.id.trim() ||
        !j.event.trim() ||
        j.lines.length < 2
      )
        throw Error("Choose an open date and valid posting source.");
      let dr = 0,
        cr = 0;
      for (const l of j.lines) {
        if (
          !accounts.includes(l.account) ||
          ![l.debit, l.credit].every(
            (v) => Number.isSafeInteger(v) && v >= 0,
          ) ||
          l.debit > 0 === l.credit > 0
        )
          throw Error("Invalid journal line.");
        if (
          (["4000", "5000", "5100"].includes(l.account) && !l.project) ||
          (l.project && !(await db.projects.get(l.project)))
        )
          throw Error("A valid project is required.");
        if (
          ["5000", "5100"].includes(l.account) &&
          l.budgetLine !== undefined &&
          !lines.some((k) => k === l.budgetLine)
        )
          throw Error("Unknown project budget line.");
        dr += l.debit;
        cr += l.credit;
      }
      if (dr !== cr || !Number.isSafeInteger(dr))
        throw Error("Journal must balance.");
      await db.journals.add(j);
      await audit(db, user, j.id, "Posted journal");
    },
  );
}
export async function view(db: Workspace, id: string) {
  return db.transaction("r", db.tables, async () => {
    const u = await actor(db, id);
    const finance = canSeeFinance(u.role);
    const projects = finance
      ? await db.projects.toArray()
      : ["Project manager", "Storekeeper", "Procurement officer"].includes(
            u.role,
          )
        ? await db.projects
            .bulkGet(u.projects)
            .then((rows) => rows.filter((p): p is Project => !!p))
        : [];
    const journals = finance ? await db.journals.toArray() : [];
    const employees = [
      "HR officer",
      "Payroll officer",
      "Executive",
      "Administrator",
    ].includes(u.role)
      ? await db.employees.toArray()
      : await db.employees.where("id").equals(u.employeeId).toArray();
    const requests = (await db.requests.toArray()).filter(
      (r) =>
        r.author === id ||
        r.decisions.includes(id) ||
        finance ||
        u.role === "Procurement officer",
    );
    const projectIds = new Set(projects.map((p) => p.id));
    const purchasingReviews = (await db.purchaseRequests.toArray()).filter(
      (r) =>
        projectIds.has(r.project) &&
        ["Review", "Award review"].includes(r.status),
    );
    const orderReviews = (await db.orders.toArray()).filter(
      (o) => projectIds.has(o.project) && o.status === "Draft",
    );
    const events = (await db.events.orderBy("seq").reverse().toArray()).filter(
      (e) =>
        ["Administrator", "Internal auditor", "Executive"].includes(u.role) ||
        e.actor === id ||
        requests.some((r) => r.id === e.record),
    );
    return {
      u,
      projects,
      employees,
      journals,
      requests,
      purchasingReviews,
      orderReviews,
      events,
      threshold:
        u.role === "Administrator"
          ? (await db.settings.get("approvalThreshold"))!.value
          : null,
      finance,
    };
  });
}
