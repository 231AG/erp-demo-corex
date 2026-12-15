import { InventoryView } from "./InventoryView";
import { PurchasingView } from "./PurchasingView";
import {
  ProjectWorkspace,
  ProjectDirectory,
  ProjectProposals,
} from "./ProjectsView";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useLiveQuery } from "dexie-react-hooks";
import { db, view, submit, decide, reset, setThreshold } from "./store";
import { money, type User } from "./model";
import "./style.css";

type Page =
  | "Inventory"
  | "Purchasing"
  | "Overview"
  | "Projects"
  | "Approvals"
  | "People"
  | "Activity"
  | "Settings";
const icons: Record<string, string> = {
  Overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Inventory: "M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10",
  Purchasing: "M3 3h3l3 12h10l3-9H7 M10 20h1 M18 20h1",
  Projects: "M3 6h7l2 2h9v12H3z",
  Approvals: "M4 12l5 5L20 6",
  People:
    "M8 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M2 21v-2a6 6 0 0 1 12 0v2 M16 5a4 4 0 0 1 0 8 M18 15a5 5 0 0 1 4 5",
  Activity: "M2 12h5l3-8 4 16 3-8h5",
  Settings: "M4 7h16 M4 17h16 M9 4v6 M15 14v6",
};
function Icon({ name }: { name: string }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
function Mark() {
  return (
    <div className="brand">
      <b aria-hidden="true">C</b>Corex <small>ERP</small>
    </div>
  );
}
function useRoute() {
  const read = () => {
    try {
      return decodeURI(location.hash.slice(2));
    } catch {
      return "Unavailable";
    }
  };
  const [route, change] = useState(read);
  useEffect(() => {
    const cb = () => change(read());
    window.addEventListener("hashchange", cb);
    return () => window.removeEventListener("hashchange", cb);
  }, []);
  return route;
}
function Login({
  users,
  choose,
}: {
  users: User[];
  choose: (u: string) => void;
}) {
  return (
    <main className="login">
      <Mark />
      <h1>Choose your workspace role</h1>
      <p>Explore the December 2026 demo using a fictional account.</p>
      <div className="accounts">
        {users.map((u) => (
          <button key={u.id} onClick={() => choose(u.id)}>
            <strong>{u.role}</strong>
            <span>{u.name}</span>
          </button>
        ))}
      </div>
    </main>
  );
}
function App() {
  const [user, setUser] = useState(sessionStorage.getItem("corex-user") || "");
  const users = useLiveQuery(() => db.users.toArray(), []);
  const state = useLiveQuery(() => (user ? view(db, user) : undefined), [user]);
  const route = useRoute();
  const [filter, setFilter] = useState("");
  const [notice, msg] = useState("");
  const [open, menu] = useState(false);
  useEffect(() => {
    setFilter("");
    msg("");
    menu(false);
  }, [route, user]);
  const choose = (id: string) => {
    setUser(id);
    if (id) sessionStorage.setItem("corex-user", id);
    else sessionStorage.removeItem("corex-user");
    location.hash = "/Overview";
  };
  const run = async (f: () => Promise<unknown>, ok: string) => {
    try {
      await f();
      msg(ok);
    } catch (e) {
      msg(e instanceof Error ? e.message : "Operation failed.");
    }
  };
  if (!users) return <main>Opening workspace…</main>;
  if (!user || !users.some((u) => u.id === user))
    return <Login users={users} choose={choose} />;
  if (!state || state.u.id !== user) return <main>Loading records…</main>;
  const { u, projects, employees, journals, events, requests, threshold } =
    state;
  const pages: Page[] = [
    "Overview",
    ...(projects.length
      ? ["Projects" as Page, "Purchasing" as Page, "Inventory" as Page]
      : []),
    ...([
      "Administrator",
      "Executive",
      "Project manager",
      "Finance manager",
      "Procurement officer",
      "Internal auditor",
    ].includes(u.role)
      ? ["Approvals" as Page]
      : []),
    "People",
    "Activity",
    ...(threshold !== null ? ["Settings" as Page] : []),
  ];
  const [page = "Overview", projectId, tab] = (route || "Overview").split("/");
  const allowed = pages.includes(page as Page);
  const balance = (account: string) =>
    journals
      .flatMap((j) => j.lines)
      .filter((l) => l.account === account)
      .reduce((s, l) => s + l.debit - l.credit, 0);
  const cards = [
    { name: "Projects in scope", value: projects.length, to: "Projects" },
    { name: "Cash at bank", value: money(balance("1000")), to: null },
    {
      name: employees.length === 1 ? "My profile" : "Workforce",
      value: employees.length,
      to: "People",
    },
    {
      name: "Requests in review",
      value:
        requests.filter((r) => r.status === "Review").length +
        state.purchasingReviews.length +
        state.orderReviews.length,
      to: "Approvals",
    },
  ].filter((c) => (c.to ? pages.includes(c.to as Page) : state.finance));
  const visibleProjects = projects.filter((p) =>
    (p.name + " " + p.id + " " + p.area)
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  const projectTable = (rows: typeof projects) => (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Project</th>
            <th>District</th>
            <th>Phase</th>
            <th>Delivery progress</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <strong>
                  <a href={"#/Projects/" + p.id}>{p.name}</a>
                </strong>
                <small>{p.id}</small>
              </td>
              <td>{p.area}</td>
              <td>
                <span className="tag">{p.phase}</span>
              </td>
              <td>
                <div className="progress">
                  <progress value={p.progress} max={100} />
                  {p.progress}%
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No matching projects.</p>}
    </div>
  );
  const activity = events.length ? (
    <ol className="events">
      {events.slice(0, page === "Overview" ? 4 : 100).map((e) => (
        <li key={e.seq}>
          <strong>{e.action}</strong>
          <small>
            {e.record} ·{" "}
            {e.actor === "System"
              ? "System"
              : users.find((u) => u.id === e.actor)?.name}
          </small>
        </li>
      ))}
    </ol>
  ) : (
    <p>No activity in your scope yet.</p>
  );
  return (
    <div className="layout">
      <aside className={open ? "open" : ""}>
        <Mark />
        <div className="scope">WORKSPACE</div>
        <nav aria-label="Workspace">
          {pages.map((p) => (
            <a
              key={p}
              href={"#/" + p}
              aria-current={page === p ? "page" : undefined}
            >
              <Icon name={p} />
              {p}
            </a>
          ))}
        </nav>
        <div className="identity">
          <strong>{u.name}</strong>
          <small>{u.role}</small>
          <button onClick={() => choose("")}>Switch account</button>
        </div>
      </aside>
      <div className="body">
        <header>
          <button
            className="hamburger"
            aria-expanded={open}
            onClick={() => menu(!open)}
          >
            Menu
          </button>
          <span>Operations workspace</span>
          <span className="demo">Demo</span>
        </header>
        <main>
          <div className="heading">
            <div>
              <div className="eyebrow">COREX / {page.toUpperCase()}</div>
              <h1>
                {allowed
                  ? page === "Overview"
                    ? "Workspace overview"
                    : page
                  : "Page unavailable"}
              </h1>
            </div>
            <span className="period">December 2026</span>
          </div>
          {!allowed && (
            <p>
              Your account can open the views listed in the workspace
              navigation.
            </p>
          )}
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
          {page === "Overview" && (
            <>
              <div className="metrics">
                {cards.map((c) => (
                  <section className="metric" key={c.name}>
                    <span>{c.name}</span>
                    <strong>{c.value}</strong>
                    {c.to && <a href={"#/" + c.to}>View details →</a>}
                  </section>
                ))}
              </div>
              <div className="overview">
                {projects.length > 0 && (
                  <section className="panel">
                    <h2>Project portfolio</h2>
                    {projectTable(visibleProjects)}
                  </section>
                )}
                <section className="panel">
                  <h2>Recent activity</h2>
                  {activity}
                </section>
              </div>
            </>
          )}
          {allowed &&
            page === "Projects" &&
            (projectId ? (
              projects.some((p) => p.id === projectId) ? (
                <ProjectWorkspace
                  project={projects.find((p) => p.id === projectId)!}
                  user={u}
                  tab={tab}
                  run={run}
                />
              ) : (
                <p>Project unavailable in this account.</p>
              )
            ) : (
              <>
                <section className="panel">
                  <Search
                    value={filter}
                    change={setFilter}
                    label="Search projects"
                  />
                  <ProjectDirectory
                    projects={visibleProjects}
                    render={projectTable}
                  />
                </section>
                <ProjectProposals user={u} users={users} run={run} />
              </>
            ))}
          {allowed && page === "Inventory" && (
            <InventoryView key={projectId} user={u} id={projectId} run={run} />
          )}
          {allowed && page === "Purchasing" && (
            <PurchasingView
              user={u}
              projects={projects}
              id={projectId}
              run={run}
            />
          )}
          {allowed && page === "People" && (
            <section className="panel">
              <Search value={filter} change={setFilter} label="Search people" />
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Reference</th>
                      <th>Department</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees
                      .filter((e) =>
                        (e.name + e.department + e.id)
                          .toLowerCase()
                          .includes(filter.toLowerCase()),
                      )
                      .map((e) => (
                        <tr key={e.id}>
                          <td>{e.name}</td>
                          <td>{e.id}</td>
                          <td>{e.department}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {allowed && page === "Activity" && (
            <section className="panel">
              <h2>Workspace events</h2>
              {activity}
            </section>
          )}
          {allowed && page === "Approvals" && (
            <>
              {u.role === "Project manager" && (
                <form
                  className="panel"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const d = new FormData(form);
                    void run(async () => {
                      await submit(
                        db,
                        user,
                        String(d.get("title")),
                        String(d.get("project")),
                        toCents(d.get("amount")),
                      );
                      form.reset();
                    }, "Request submitted for review.");
                  }}
                >
                  <h2>Submit a request</h2>
                  <label>
                    Request title
                    <input required name="title" maxLength={120} />
                  </label>
                  <label>
                    Assigned project
                    <select name="project">
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Amount (USD)
                    <input
                      name="amount"
                      required
                      type="number"
                      min=".01"
                      step=".01"
                    />
                  </label>
                  <button>Submit request</button>
                </form>
              )}
              <section className="panel">
                <h2>Approval register</h2>
                {state.purchasingReviews.map((r) => (
                  <article key={r.id}>
                    <a href={"#/Purchasing/" + r.id}>
                      {r.id} · {r.title}
                    </a>{" "}
                    · {r.status}
                  </article>
                ))}
                {state.orderReviews.map((o) => (
                  <article key={o.id}>
                    <a href={"#/Purchasing/" + o.id}>{o.id}</a> · Order approval
                  </article>
                ))}
                {requests.length === 0
                  ? !state.purchasingReviews.length &&
                    !state.orderReviews.length && (
                      <p>No requests in your scope.</p>
                    )
                  : requests.map((r) => (
                      <article key={r.id}>
                        <strong>{r.title}</strong>
                        <p>
                          {money(r.cents)} USD · {r.project} · {r.status}
                        </p>
                        <small>
                          {r.status === "Review"
                            ? "Next reviewer: " + r.stages[r.decisions.length]
                            : r.reason}{" "}
                          · {r.decisions.length}/{r.stages.length} stages
                        </small>
                        {r.status === "Review" &&
                          r.stages[r.decisions.length] === u.role &&
                          !r.decisions.includes(user) && (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const d = new FormData(e.currentTarget);
                                const approve =
                                  (e.nativeEvent as SubmitEvent).submitter
                                    ?.textContent === "Approve";
                                void run(
                                  () =>
                                    decide(
                                      db,
                                      user,
                                      r.id,
                                      r.version,
                                      approve,
                                      String(d.get("reason")),
                                    ),
                                  "Review decision recorded.",
                                );
                              }}
                            >
                              <label>
                                Return reason
                                <input name="reason" />
                              </label>
                              <button>Approve</button> <button>Return</button>
                            </form>
                          )}
                      </article>
                    ))}
              </section>
            </>
          )}
          {allowed && page === "Settings" && threshold !== null && (
            <>
              <form
                className="panel"
                onSubmit={(e) => {
                  e.preventDefault();
                  const amount = new FormData(e.currentTarget).get("amount");
                  void run(
                    () => setThreshold(db, user, toCents(amount)),
                    "Threshold updated for new requests.",
                  );
                }}
              >
                <h2>Approval policy</h2>
                <p>
                  New requests at or above the threshold require a second
                  executive reviewer.
                </p>
                <label>
                  Extra approval threshold (USD)
                  <input
                    name="amount"
                    required
                    type="number"
                    min=".01"
                    step=".01"
                    defaultValue={threshold / 100}
                  />
                </label>
                <button>Save policy</button>
              </form>
              <form
                className="panel"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const confirmation = String(
                    new FormData(form).get("confirmation"),
                  );
                  void run(async () => {
                    await reset(db, user, confirmation);
                    form.reset();
                  }, "Demo baseline restored.");
                }}
              >
                <h2>Restore demo baseline</h2>
                <p>
                  This replaces the demo records in this browser. Type RESET to
                  continue.
                </p>
                <label>
                  Confirmation
                  <input name="confirmation" required />
                </label>
                <button>Restore baseline</button>
              </form>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
function toCents(value: FormDataEntryValue | null) {
  const s = String(value);
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const [whole, fraction = ""] = s.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
function Search({
  value,
  change,
  label,
}: {
  value: string;
  change: (v: string) => void;
  label: string;
}) {
  return (
    <label>
      {label}
      <input
        type="search"
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
