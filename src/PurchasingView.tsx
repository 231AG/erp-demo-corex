import { useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./store";
import { money, type Project, type User } from "./model";
import { lines, total } from "./projects";
import {
  approveAward,
  approveOrder,
  demoDraft,
  draftOrder,
  issueOrder,
  lineValue,
  openRfq,
  purchaseView,
  recommend,
  saveDraft,
  saveSupplier,
  submitPurchase,
  votePurchase,
  type PurchaseInput,
  type PurchaseLine,
  type Requisition,
  type Supplier,
} from "./purchasing";
type Run = (fn: () => Promise<unknown>, message: string) => Promise<void>;
const value = (d: FormData, k: string) => String(d.get(k) ?? "").trim();
function cents(d: FormData, k: string) {
  const v = value(d, k);
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return NaN;
  const [integer, fraction = ""] = v.split(".");
  return Number(integer) * 100 + Number(fraction.padEnd(2, "0"));
}
function form(
  action: (d: FormData) => Promise<unknown>,
  run: Run,
  success: string,
) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    void run(() => action(d), success);
  };
}
function Field({
  name,
  label,
  initial,
  type = "text",
  step,
}: {
  name: string;
  label: string;
  initial?: string | number;
  type?: string;
  step?: string;
}) {
  return (
    <label>
      {label}
      <input
        required
        name={name}
        defaultValue={initial}
        type={type}
        min={type === "number" ? (step ?? 1) : undefined}
        step={step}
      />
    </label>
  );
}
function LineTable({
  items,
  currency,
  rate,
}: {
  items: PurchaseLine[];
  currency: string;
  rate: number;
}) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Budget line</th>
            <th>Ordered</th>
            <th>Price ({currency})</th>
            <th>Subtotal (USD)</th>
          </tr>
        </thead>
        <tbody>
          {items.map((l, i) => (
            <tr key={i}>
              <th>{l.item}</th>
              <td>{l.budgetLine}</td>
              <td>
                {l.quantity} {l.unit}
              </td>
              <td>{(l.unitPrice / 100).toFixed(2)}</td>
              <td>{money(lineValue(l, rate))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={4}>Order value (USD)</th>
            <td>{money(total(items.map((l) => lineValue(l, rate))))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
function DraftForm({
  request,
  user,
  projects,
  run,
}: {
  request?: Requisition;
  user: User;
  projects: Project[];
  run: Run;
}) {
  const [count, setCount] = useState(request?.lines.length ?? 1);
  const r = request;
  return (
    <form
      onSubmit={form(
        async (d) => {
          const lines = Array.from({ length: count }, (_, i) => ({
            item: value(d, "item" + i),
            quantity: Number(value(d, "qty" + i)),
            unit: value(d, "unit" + i),
            unitPrice: cents(d, "price" + i),
            budgetLine: value(d, "budget" + i) as PurchaseLine["budgetLine"],
          }));
          const data: PurchaseInput = {
            title: value(d, "title"),
            project: value(d, "project"),
            department: value(d, "department"),
            need: value(d, "need"),
            reason: value(d, "reason"),
            currency: value(d, "currency") as "USD" | "LRD",
            lines,
          };
          const id = await saveDraft(db, user.id, data, r?.id, r?.revision);
          location.hash = "/Purchasing/" + id;
        },
        run,
        "Draft saved.",
      )}
    >
      <div className="fields">
        <Field name="title" label="Request title" initial={r?.title} />
        <label>
          Project
          <select name="project" defaultValue={r?.project}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <Field
          name="department"
          label="Department"
          initial={r?.department ?? "Construction"}
        />
        <Field
          name="need"
          type="date"
          label="Required date"
          initial={r?.need ?? "2026-12-18"}
        />
        <label>
          Currency
          <select name="currency" defaultValue={r?.currency}>
            <option>USD</option>
            <option>LRD</option>
          </select>
        </label>
        <Field name="reason" label="Justification" initial={r?.reason} />
      </div>
      {Array.from({ length: count }, (_, i) => {
        const l = r?.lines[i];
        return (
          <fieldset key={i}>
            <legend>Line {i + 1}</legend>
            <div className="fields">
              <Field
                name={"item" + i}
                label="Item description"
                initial={l?.item}
              />
              <label>
                Budget line
                <select name={"budget" + i} defaultValue={l?.budgetLine}>
                  {lines.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <Field
                name={"qty" + i}
                label="Quantity"
                type="number"
                initial={l?.quantity}
              />
              <Field name={"unit" + i} label="Unit" initial={l?.unit} />
              <Field
                name={"price" + i}
                label="Unit price"
                type="number"
                step=".01"
                initial={l ? l.unitPrice / 100 : undefined}
              />
            </div>
          </fieldset>
        );
      })}
      <button type="button" onClick={() => setCount(count + 1)}>
        Add line
      </button>{" "}
      {count > 1 && (
        <button type="button" onClick={() => setCount(count - 1)}>
          Remove last line
        </button>
      )}{" "}
      <button>Save draft</button>
    </form>
  );
}
function QuoteForm({
  r,
  suppliers,
  user,
  run,
}: {
  r: Requisition;
  suppliers: Supplier[];
  user: User;
  run: Run;
}) {
  const active = suppliers.filter((s) => s.active);
  return (
    <form
      onSubmit={form(
        (d) => {
          const quotes = [0, 1, 2].map((i) => ({
            supplier: value(d, "supplier" + i),
            days: Number(value(d, "days" + i)),
            terms: value(d, "terms" + i),
            prices: r.lines.map((_, j) => cents(d, "price" + i + "_" + j)),
          }));
          return recommend(
            db,
            user.id,
            r.id,
            r.revision,
            quotes,
            quotes[Number(value(d, "choice"))].supplier,
            value(d, "why"),
          );
        },
        run,
        "Recommendation sent for award approval.",
      )}
    >
      <h3>Quotation comparison</h3>
      {[0, 1, 2].map((i) => (
        <fieldset key={i}>
          <legend>Quotation {i + 1}</legend>
          <div className="fields">
            <label>
              Supplier
              <select name={"supplier" + i} defaultValue={active[i]?.id}>
                {active.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <Field
              name={"days" + i}
              type="number"
              label="Delivery (days)"
              initial={[2, 3, 10][i]}
            />
            <Field name={"terms" + i} label="Payment terms" initial="Net 30" />
            {r.lines.map((l, j) => (
              <Field
                key={j}
                name={"price" + i + "_" + j}
                type="number"
                step=".01"
                label={l.item + " unit price (" + r.currency + ")"}
                initial={
                  r.id === "PR-0158" &&
                  r.currency === demoDraft.currency &&
                  l.item === "Cement"
                    ? [8.5, 8, 7.8][i]
                    : l.unitPrice / 100
                }
              />
            ))}
          </div>
        </fieldset>
      ))}
      <label>
        Recommended quotation
        <select name="choice" defaultValue="1">
          {[0, 1, 2].map((i) => (
            <option key={i} value={i}>
              Quotation {i + 1}
            </option>
          ))}
        </select>
      </label>
      <Field name="why" label="Recommendation reason" />
      <button>Submit recommendation</button>
    </form>
  );
}
function SupplierForm({
  user,
  s,
  run,
}: {
  user: User;
  s?: Supplier;
  run: Run;
}) {
  return (
    <form
      onSubmit={form(
        (d) =>
          saveSupplier(
            db,
            user.id,
            {
              name: value(d, "name"),
              category: value(d, "category"),
              active: d.get("active") === "on",
            },
            s?.id,
          ),
        run,
        "Supplier saved.",
      )}
    >
      <div className="fields">
        <Field name="name" label="Supplier name" initial={s?.name} />
        <Field name="category" label="Category" initial={s?.category} />
      </div>
      <label>
        Active supplier
        <input
          type="checkbox"
          name="active"
          defaultChecked={s?.active ?? true}
        />
      </label>
      <button>Save supplier</button>
    </form>
  );
}
export function PurchasingView({
  user,
  projects,
  id,
  run,
}: {
  user: User;
  projects: Project[];
  id?: string;
  run: Run;
}) {
  const data = useLiveQuery(() => purchaseView(db, user.id), [user.id]);
  if (!data) return <p>Opening purchasing records…</p>;
  const { requests, orders, suppliers } = data;
  const buyer = user.role === "Procurement officer",
    manager = user.role === "Project manager";
  const r = requests.find((r) => r.id === id),
    po = orders.find((o) => o.id === id),
    s = suppliers.find((s) => s.id === id);
  const href = (id: string) => "#/Purchasing/" + id;
  const action = (
    label: string,
    fn: () => Promise<unknown>,
    message: string,
  ) => <button onClick={() => void run(fn, message)}>{label}</button>;
  return (
    <>
      <nav className="tabs noPrint" aria-label="Purchasing sections">
        <a href="#/Purchasing">Requisitions</a>
        <a href={href("orders")}>Purchase orders</a>
        <a href={href("suppliers")}>Suppliers</a>
      </nav>
      {!id && (
        <section className="panel">
          <h2>Purchase requisitions</h2>
          {manager && <a href={href("new")}>New requisition</a>}
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Project</th>
                  <th>Required</th>
                  <th>Status</th>
                  <th>Estimate (USD)</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <a href={href(r.id)}>{r.id}</a>
                      <small>{r.title}</small>
                    </td>
                    <td>{r.project}</td>
                    <td>{r.need}</td>
                    <td>{r.status}</td>
                    <td>
                      {money(total(r.lines.map((l) => lineValue(l, r.rate))))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {id === "new" && manager && (
        <section className="panel">
          <h2>New requisition</h2>
          <DraftForm user={user} projects={projects} run={run} />
        </section>
      )}
      {id === "orders" && (
        <section className="panel">
          <h2>Purchase orders</h2>
          {orders.length ? (
            orders.map((o) => (
              <article key={o.id}>
                <a href={href(o.id)}>{o.id}</a> · {o.project} · {o.status}
              </article>
            ))
          ) : (
            <p>No purchase orders yet.</p>
          )}
        </section>
      )}
      {id === "suppliers" && (
        <section className="panel">
          <h2>Supplier directory</h2>
          {buyer && (
            <details>
              <summary>New supplier</summary>
              <SupplierForm user={user} run={run} />
            </details>
          )}
          {suppliers.map((s) => (
            <article key={s.id}>
              <a href={href(s.id)}>{s.name}</a> · {s.category} ·{" "}
              {s.active ? "Active" : "Inactive"}
            </article>
          ))}
        </section>
      )}
      {s && (
        <section className="panel">
          <h2>{s.name}</h2>
          <p>
            {s.id} · {s.category} · {s.active ? "Active" : "Inactive"}
          </p>
          <details>
            <summary>Sample supplier profile</summary>
            <p>
              Fictional supplier record for {s.category.toLowerCase()}{" "}
              purchasing in the Corex demo.
            </p>
          </details>
          {buyer && (
            <details>
              <summary>Edit supplier</summary>
              <SupplierForm user={user} s={s} run={run} />
            </details>
          )}
        </section>
      )}
      {r && (
        <section className="panel printRecord">
          <small>
            {r.id} · Version {r.version} · {r.status}
          </small>
          <h2>{r.title}</h2>
          <p>
            {r.project} · {r.department} · Required {r.need}
          </p>
          <p>{r.reason}</p>
          <LineTable items={r.lines} currency={r.currency} rate={r.rate} />
          <button className="noPrint" onClick={() => window.print()}>
            Print requisition
          </button>
          {r.comment && <p>Reviewer comment: {r.comment}</p>}
          {r.revisions.length > 0 && (
            <details>
              <summary>Earlier versions</summary>
              {r.revisions.map((v, i) => (
                <article key={i}>
                  Version {i + 1}: {v.title} · {v.need}
                  <LineTable
                    items={v.lines}
                    currency={v.currency}
                    rate={v.currency === "USD" ? 1 : 190}
                  />
                </article>
              ))}
            </details>
          )}
          {manager &&
            r.author === user.id &&
            ["Draft", "Returned"].includes(r.status) && (
              <details className="noPrint">
                <summary>
                  {r.status === "Returned"
                    ? "Revise returned request"
                    : "Edit draft"}
                </summary>
                <DraftForm
                  key={r.revision}
                  user={user}
                  projects={projects}
                  request={r}
                  run={run}
                />
              </details>
            )}
          {manager &&
            r.author === user.id &&
            r.status === "Draft" &&
            action(
              "Submit requisition",
              () => submitPurchase(db, user.id, r.id, r.revision),
              "Requisition submitted.",
            )}
          {r.status === "Review" && (
            <p>
              Next reviewer: {r.stages[r.votes.length]} · {r.votes.length} of{" "}
              {r.stages.length} stages complete
            </p>
          )}
          {r.status === "Review" &&
            r.stages[r.votes.length] === user.role &&
            !r.votes.includes(user.id) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const decision = (
                    e.nativeEvent as SubmitEvent
                  ).submitter?.getAttribute("value") as
                    "Approve" | "Return" | "Reject";
                  const reason = value(new FormData(e.currentTarget), "reason");
                  void run(
                    () =>
                      votePurchase(
                        db,
                        user.id,
                        r.id,
                        r.revision,
                        decision,
                        reason,
                      ),
                    "Review recorded.",
                  );
                }}
              >
                <label>
                  Reason for return or rejection
                  <input name="reason" />
                </label>
                {["Approve", "Return", "Reject"].map((v) => (
                  <button key={v} value={v}>
                    {v}
                  </button>
                ))}
              </form>
            )}
          {r.status === "Approved" &&
            buyer &&
            action(
              "Open RFQ",
              () => openRfq(db, user.id, r.id, r.revision),
              "RFQ opened.",
            )}
          {r.rfq && <h3>{r.rfq}</h3>}
          {r.status === "RFQ" && buyer && (
            <QuoteForm r={r} user={user} suppliers={suppliers} run={run} />
          )}
          {r.quotes.map((q) => (
            <article key={q.supplier}>
              <strong>
                {suppliers.find((s) => s.id === q.supplier)?.name}
              </strong>{" "}
              ·{" "}
              {money(
                total(
                  q.prices.map((price, j) =>
                    lineValue({ ...r.lines[j], unitPrice: price }, r.rate),
                  ),
                ),
              )}{" "}
              USD · {q.days} days · {q.terms}
              {q.supplier === r.chosen && (
                <p>Recommended · {r.recommendation}</p>
              )}
            </article>
          ))}
          {r.status === "Award review" &&
            user.role === "Executive" &&
            !r.awardVotes?.includes(user.id) &&
            action(
              "Approve award",
              () => approveAward(db, user.id, r.id, r.revision),
              "Award review saved.",
            )}
          {r.status === "Awarded" &&
            buyer &&
            action(
              "Create purchase order",
              async () => {
                const id = await draftOrder(db, user.id, r.id, r.revision);
                location.hash = "/Purchasing/" + id;
              },
              "Draft PO created.",
            )}
          {r.status === "Ordered" &&
            orders
              .filter((o) => o.req === r.id)
              .map((o) => (
                <a key={o.id} href={href(o.id)}>
                  {o.id} · {o.status}
                </a>
              ))}
        </section>
      )}
      {po && (
        <section className="panel printRecord">
          <small>Purchase order · {po.status}</small>
          <h2>{po.id}</h2>
          <p>
            {suppliers.find((s) => s.id === po.supplier)?.name} · {po.terms}
          </p>
          <p>
            {po.project} · <a href={href(po.req)}>{po.req}</a> · {po.rfq}
          </p>
          {po.status === "Issued" && (
            <p>
              <a href={"#/Inventory/" + po.id}>Receipts and invoice matching</a>
            </p>
          )}
          <LineTable items={po.lines} currency={po.currency} rate={po.rate} />
          <button className="noPrint" onClick={() => window.print()}>
            Print PO
          </button>{" "}
          {po.status === "Draft" &&
            user.role === "Finance manager" &&
            action(
              "Approve and reserve",
              () => approveOrder(db, user.id, po.id),
              "Budget reserved.",
            )}{" "}
          {po.status === "Approved" &&
            buyer &&
            action(
              "Issue order",
              () => issueOrder(db, user.id, po.id),
              "Purchase order issued.",
            )}
        </section>
      )}
      {id &&
        !po &&
        !r &&
        !s &&
        !["new", "orders", "suppliers"].includes(id) && (
          <p>Purchasing record unavailable.</p>
        )}
    </>
  );
}
