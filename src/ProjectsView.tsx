import { useState, type FormEvent, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./store";
import { money, type Project, type User } from "./model";
import {
  addBill,
  evidence,
  lines,
  projectDetail,
  proposalsFor,
  propose,
  reviewProposal,
  reviewReport,
  submitReport,
  total,
} from "./projects";
const tabs = [
  "Budget",
  "BOQ",
  "Milestones",
  "Site reports",
  "Purchases",
  "Documents",
];
type Run = (f: () => Promise<unknown>, ok: string) => Promise<void>;
type Action = (data: FormData) => Promise<unknown>;
function Form({
  action,
  run,
  success,
  button,
  children,
}: {
  action: Action;
  run: Run;
  success: string;
  button: string;
  children: ReactNode;
}) {
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    void run(async () => {
      await action(data);
      form.reset();
    }, success);
  }
  return (
    <form onSubmit={send}>
      {children}
      <button>{button}</button>
    </form>
  );
}
function Field({
  title,
  name,
  type = "text",
  defaultValue,
  min,
  max,
  step,
  required = true,
}: {
  title: string;
  name: string;
  type?: string;
  defaultValue?: string | number;
  min?: number;
  max?: number;
  step?: string;
  required?: boolean;
}) {
  return (
    <label>
      {title}
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        min={min}
        max={max}
        step={step}
        required={required}
      />
    </label>
  );
}
const val = (d: FormData, k: string) => String(d.get(k) ?? "").trim();
const cents = (d: FormData, k: string) => {
  const v = val(d, k);
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return NaN;
  const [i, f = ""] = v.split(".");
  return Number(i) * 100 + Number(f.padEnd(2, "0"));
};
function Review({
  run,
  action,
}: {
  run: Run;
  action: (approve: boolean, reason: string) => Promise<unknown>;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const approve =
          (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
          "approve";
        void run(
          () => action(approve, val(data, "reason")),
          "Review decision saved.",
        );
      }}
    >
      <Field name="reason" title="Reason for return" required={false} />
      <button value="approve">Approve</button>{" "}
      <button value="return">Return</button>
    </form>
  );
}
export function ProjectProposals({
  user,
  users,
  run,
}: {
  user: User;
  users: User[];
  run: Run;
}) {
  const list = useLiveQuery(() => proposalsFor(db, user), [user.id]);
  return (
    <section className="panel">
      <h2>Project proposals</h2>
      {user.role === "Project manager" && (
        <details>
          <summary>Create project proposal</summary>
          <Form
            action={(d) =>
              propose(db, user.id, {
                title: val(d, "title"),
                client: val(d, "client"),
                area: val(d, "area"),
                start: val(d, "start"),
                end: val(d, "end"),
                justification: val(d, "justification"),
                currency: val(d, "currency") as "USD" | "LRD",
                manager: val(d, "manager"),
                allocation: {
                  Materials: cents(d, "Materials"),
                  Labour: cents(d, "Labour"),
                  Other: cents(d, "Other"),
                },
                milestones: [
                  {
                    name: val(d, "first"),
                    weight: Number(val(d, "weight")),
                    progress: 0,
                  },
                  {
                    name: val(d, "second"),
                    weight: 100 - Number(val(d, "weight")),
                    progress: 0,
                  },
                ],
              })
            }
            run={run}
            success="Proposal submitted to Finance."
            button="Submit proposal"
          >
            <div className="fields">
              <Field name="title" title="Project title" />
              <Field name="client" title="Client" />
              <Field name="area" title="Location" />
              <label>
                Project manager
                <select name="manager">
                  {users
                    .filter((u) => u.role === "Project manager")
                    .map((u) => (
                      <option value={u.id} key={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </label>
              <Field name="start" title="Start date" type="date" />
              <Field name="end" title="Target completion" type="date" />
            </div>
            <Field name="justification" title="Business justification" />
            <label>
              Budget currency
              <select name="currency">
                <option>USD</option>
                <option>LRD</option>
              </select>
            </label>
            <small>
              LRD budgets use the demo rate of 190 LRD per USD. Each budget line
              rounds to the nearest US cent.
            </small>
            <div className="fields">
              {lines.map((l) => (
                <Field
                  key={l}
                  name={l}
                  title={l + " allocation"}
                  type="number"
                  step=".01"
                  min={0}
                  defaultValue={0}
                />
              ))}
            </div>
            <div className="fields">
              <Field
                name="first"
                title="First milestone"
                defaultValue="Delivery"
              />
              <Field
                name="weight"
                title="First milestone weight (%)"
                type="number"
                min={1}
                max={99}
                defaultValue={70}
              />
              <Field
                name="second"
                title="Remaining milestone"
                defaultValue="Commissioning"
              />
            </div>
          </Form>
        </details>
      )}
      {!list?.length && <p>No proposals in your scope.</p>}
      {list?.map((p) => (
        <article key={p.id}>
          <strong>{p.title}</strong>
          <p>
            {p.client} · {p.area} · {p.status}
          </p>
          <small>
            {money(total(Object.values(p.allocation)))} USD · {p.start} to{" "}
            {p.end} · {users.find((u) => u.id === p.manager)?.name}
          </small>
          <p>{p.justification}</p>
          {p.reason && <p>Return reason: {p.reason}</p>}
          {p.project && (
            <a href={"#/Projects/" + p.project}>Open {p.project}</a>
          )}
          {((p.status === "Finance review" &&
            user.role === "Finance manager") ||
            (p.status === "Executive review" &&
              user.role === "Executive" &&
              !p.reviewers.includes(user.id))) && (
            <Review
              run={run}
              action={(ok, reason) =>
                reviewProposal(db, user.id, p.id, ok, reason)
              }
            />
          )}
        </article>
      ))}
    </section>
  );
}
export function ProjectWorkspace({
  user,
  project,
  tab = "Budget",
  run,
}: {
  user: User;
  project: Project;
  tab?: string;
  run: Run;
}) {
  const data = useLiveQuery(
    () => projectDetail(db, user.id, project.id),
    [user.id, project.id],
  );
  if (!data) return <p>Opening project…</p>;
  const { plan, budget, reports, requests } = data;
  const edit =
    user.role === "Project manager" && user.projects.includes(project.id);
  const path = "#/Projects/" + project.id + "/";
  return (
    <>
      <a href="#/Projects">← Project directory</a>
      <section className="panel">
        <div className="projectTitle">
          <div>
            <small>
              {project.id} · {plan.client}
            </small>
            <h2>{project.name}</h2>
          </div>
          <span className="tag">{project.phase}</span>
        </div>
        <p>
          {project.area} · {plan.start} to {plan.end} · {project.progress}%
          complete
        </p>
        <nav className="tabs" aria-label="Project sections">
          {tabs.map((t) => (
            <a
              key={t}
              aria-current={t === tab ? "page" : undefined}
              href={path + encodeURIComponent(t)}
            >
              {t}
            </a>
          ))}
        </nav>
      </section>
      <section className="panel">
        <h2>{tabs.includes(tab) ? tab : "Unknown project section"}</h2>
        {tab === "Budget" && (
          <>
            <p>
              Approved baseline and remaining spending capacity · USD. Legacy
              costs with unknown budget lines appear under Other.
            </p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Budget line",
                      "Approved",
                      "Recognized cost",
                      "Open orders",
                      "Received, unissued",
                      "Available",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {budget.map((b) => (
                    <tr key={b.line}>
                      <th>{b.line}</th>
                      {[
                        b.approved,
                        b.actual,
                        b.ordered,
                        b.unissued,
                        b.available,
                      ].map((n, i) => (
                        <td key={i}>{money(n)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th>Total</th>
                    {(
                      [
                        "approved",
                        "actual",
                        "ordered",
                        "unissued",
                        "available",
                      ] as const
                    ).map((k) => (
                      <td key={k}>{money(total(budget.map((b) => b[k])))}</td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
        {tab === "BOQ" && (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Work item</th>
                    <th>Quantity</th>
                    <th>Unit rate (USD)</th>
                    <th>Amount (USD)</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.bill.map((b, i) => (
                    <tr key={i}>
                      <td>{b.name}</td>
                      <td>
                        {b.quantity} {b.unit}
                      </td>
                      <td>{money(b.rate)}</td>
                      <td>{money(b.quantity * b.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {edit && (
              <details>
                <summary>Add BOQ item</summary>
                <Form
                  run={run}
                  button="Save item"
                  success="BOQ item added."
                  action={(d) =>
                    addBill(db, user.id, project.id, {
                      name: val(d, "name"),
                      quantity: Number(val(d, "quantity")),
                      unit: val(d, "unit"),
                      rate: cents(d, "rate"),
                    })
                  }
                >
                  <div className="fields">
                    <Field name="name" title="Description" />
                    <Field name="unit" title="Unit" />
                    <Field
                      type="number"
                      name="quantity"
                      title="Quantity"
                      min={1}
                    />
                    <Field
                      type="number"
                      name="rate"
                      title="Unit rate (USD)"
                      min={0.01}
                      step=".01"
                    />
                  </div>
                </Form>
              </details>
            )}
          </>
        )}
        {tab === "Milestones" && (
          <>
            <p>
              Overall completion is the sum of each milestone’s progress
              multiplied by its weight.
            </p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Milestone</th>
                    <th>Weight</th>
                    <th>Completion</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.milestones.map((t) => (
                    <tr key={t.name}>
                      <th>{t.name}</th>
                      <td>{t.weight}%</td>
                      <td>{t.progress}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {tab === "Site reports" && (
          <>
            {edit && (
              <details>
                <summary>New site report</summary>
                <Form
                  action={(d) =>
                    submitReport(db, user.id, project.id, {
                      task: val(d, "task"),
                      date: val(d, "date"),
                      notes: val(d, "notes"),
                      progress: Number(val(d, "progress")),
                    })
                  }
                  run={run}
                  success="Site report submitted."
                  button="Submit report"
                >
                  <div className="fields">
                    <label>
                      Milestone
                      <select name="task">
                        {plan.milestones.map((t) => (
                          <option key={t.name}>{t.name}</option>
                        ))}
                      </select>
                    </label>
                    <Field
                      type="date"
                      title="Report date"
                      name="date"
                      defaultValue="2026-12-15"
                    />
                    <Field
                      title="Observed completion (%)"
                      name="progress"
                      type="number"
                      min={0}
                      max={100}
                    />
                  </div>
                  <Field name="notes" title="Site observations" />
                  <p>Attached sample: {evidence}</p>
                </Form>
              </details>
            )}
            {reports.length === 0 && <p>No site reports for this project.</p>}
            {reports.map((r) => (
              <article key={r.id}>
                <strong>
                  {r.task} · {r.progress}%
                </strong>
                <small>
                  {r.date} · {r.status}
                </small>
                <p>{r.notes}</p>
                <a href={path + "Documents"}>{r.evidence}</a>
                {r.reason && <p>{r.reason}</p>}
                {r.status === "Submitted" && user.role === "Executive" && (
                  <Review
                    run={run}
                    action={(ok, reason) =>
                      reviewReport(db, user.id, r.id, ok, reason)
                    }
                  />
                )}
              </article>
            ))}
          </>
        )}
        {tab === "Purchases" &&
          data.purchasing.map((r) => (
            <article key={r.id}>
              <a href={"#/Purchasing/" + r.id}>
                {r.id} · {r.title}
              </a>{" "}
              · {r.status}
            </article>
          ))}
        {tab === "Purchases" &&
          data.orders.map((o) => (
            <article key={o.id}>
              <a href={"#/Purchasing/" + o.id}>{o.id}</a> · {o.status}
            </article>
          ))}
        {tab === "Purchases" &&
          (requests.length
            ? requests.map((r) => (
                <article key={r.id}>
                  <small>General request</small>
                  <strong>{r.title}</strong>
                  <p>
                    {money(r.cents)} USD · {r.status}
                  </p>
                </article>
              ))
            : !data.purchasing.length && (
                <p>No purchase requests for this project.</p>
              ))}
        {tab === "Documents" && (
          <details>
            <summary>{evidence}</summary>
            <article>
              <strong>Field observation record</strong>
              <p>
                Project: {project.id} · {project.name}
              </p>
              <p>
                Sample inspection: record milestone completion, conditions
                observed and outstanding work for supervisor review.
              </p>
            </article>
          </details>
        )}
      </section>
    </>
  );
}
export function ProjectDirectory({
  projects,
  render,
}: {
  projects: Project[];
  render: (rows: Project[]) => ReactNode;
}) {
  const [phase, set] = useState("");
  return (
    <>
      <label>
        Filter by phase
        <select value={phase} onChange={(e) => set(e.target.value)}>
          <option value="">All phases</option>
          {[...new Set(projects.map((p) => p.phase))].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {render(projects.filter((p) => !phase || p.phase === phase))}
    </>
  );
}
