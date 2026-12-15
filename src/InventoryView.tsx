import { useState, type FormEvent } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./store";
import { money, type User } from "./model";
import {
  inventoryView,
  receive,
  issueStock,
  recordInvoice,
  matchInvoice,
  type MatchedInvoice,
  type InvoiceInput,
} from "./inventory";
import { type Order, type Supplier } from "./purchasing";
import { total } from "./projects";
type Run = (fn: () => Promise<unknown>, success: string) => Promise<void>;
const base = "#/Inventory/";
function val(d: FormData, key: string) {
  return String(d.get(key) ?? "").trim();
}
function num(d: FormData, key: string) {
  return Number(val(d, key));
}
function field(
  name: string,
  label: string,
  type: string,
  initial: string | number,
  min?: number,
  step?: string,
) {
  return (
    <label>
      {label}
      <input
        required
        name={name}
        type={type}
        defaultValue={initial}
        min={min}
        step={step}
      />
    </label>
  );
}
function form(
  fn: (d: FormData) => Promise<unknown>,
  run: Run,
  message: string,
) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    void run(() => fn(d), message);
  };
}
function InvoiceForm({
  po,
  inv,
  user,
  suppliers,
  run,
}: {
  po: Order;
  inv?: MatchedInvoice;
  user: User;
  suppliers: Supplier[];
  run: Run;
}) {
  const [idx, set] = useState(inv?.line ?? 0);
  const line = po.lines[idx];
  return (
    <form
      onSubmit={form(
        async (d) => {
          const price = val(d, "price");
          if (!/^\d+(\.\d{1,2})?$/.test(price))
            throw Error("Enter a unit price with at most two decimals.");
          const [integer, fraction = ""] = price.split(".");
          const input: InvoiceInput = {
            quantity: num(d, "qty"),
            unitPrice: Number(integer) * 100 + Number(fraction.padEnd(2, "0")),
            supplier: val(d, "supplier"),
            currency: val(d, "currency") as "USD" | "LRD",
            date: val(d, "date"),
            due: val(d, "due"),
          };
          const id = await recordInvoice(
            db,
            user.id,
            po.id,
            idx,
            inv?.id ?? val(d, "ref"),
            input,
            inv?.version,
          );
          location.hash = base + id;
        },
        run,
        "Invoice sent for independent matching.",
      )}
    >
      <div className="fields">
        {!inv &&
          field(
            "ref",
            "Supplier invoice reference",
            "text",
            po.id === "PO-0342" ? "SI-0045" : "",
          )}
        <label>
          PO line
          <select
            disabled={!!inv}
            value={idx}
            onChange={(e) => set(Number(e.target.value))}
          >
            {po.lines.map((l, i) => (
              <option value={i} key={i}>
                {i + 1} · {l.item}
              </option>
            ))}
          </select>
        </label>
        <label>
          Invoice supplier
          <select name="supplier" defaultValue={inv?.supplier ?? po.supplier}>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Invoice currency
          <select name="currency" defaultValue={inv?.currency ?? po.currency}>
            <option>USD</option>
            <option>LRD</option>
          </select>
        </label>
        <div key={idx}>
          {field(
            "qty",
            "Invoice quantity",
            "number",
            inv?.quantity ?? line.quantity,
            1,
          )}
        </div>
        <div key={"price" + idx}>
          {field(
            "price",
            "Invoice unit price",
            "number",
            (inv?.unitPrice ?? line.unitPrice) / 100,
            0.01,
            ".01",
          )}
        </div>
        {field("date", "Invoice date", "date", inv?.date ?? "2026-12-18")}
        {field("due", "Payment due", "date", inv?.due ?? "2027-01-17")}
      </div>
      <button>{inv ? "Submit correction" : "Submit for matching"}</button>
    </form>
  );
}
export function InventoryView({
  user,
  id,
  run,
}: {
  user: User;
  id?: string;
  run: Run;
}) {
  const data = useLiveQuery(() => inventoryView(db, user.id), [user.id]);
  const [idx, setIdx] = useState(0);
  if (!data) return <p>Opening stock records…</p>;
  const { orders, lots, receipts, issues, invoices, stores, suppliers } = data;
  const po = orders.find((o) => o.id === id),
    grn = receipts.find((g) => g.id === id),
    issue = issues.find((i) => i.id === id),
    invoice = invoices.find((i) => i.id === id);
  const store = user.role === "Storekeeper",
    finance = user.role === "Finance manager";
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? id;
  const label = (o: Order, index: number) => {
    const accepted = total(
      receipts
        .filter((r) => r.order === o.id && r.line === index)
        .map((r) => r.accepted),
    );
    return o.lines[index].quantity - accepted;
  };
  const line = po?.lines[idx];
  const anyMatch = !!(po || grn || issue || invoice);
  return (
    <>
      <nav className="tabs noPrint" aria-label="Inventory sections">
        {[
          ["", "Receiving"],
          ["stock", "Stock ledger"],
          ["match", "Invoice matching"],
          ["catalog", "Item catalogue"],
        ].map(([k, v]) => (
          <a key={k} href={base + k}>
            {v}
          </a>
        ))}
      </nav>
      {!id && (
        <section className="panel">
          <h2>Issued purchase orders</h2>
          {orders.map((o) => (
            <article key={o.id}>
              <a href={base + o.id}>{o.id}</a> · {o.project} ·{" "}
              {o.lines.every((_, i) => label(o, i) === 0)
                ? "Fully received"
                : o.lines.some((l, i) => label(o, i) < l.quantity)
                  ? "Part received"
                  : "Awaiting delivery"}
            </article>
          ))}
          {orders.length === 0 && <p>No issued orders in your scope.</p>}
          <h3>Goods receipt notes</h3>
          {receipts.map((g) => (
            <article key={g.id}>
              <a href={base + g.id}>{g.id}</a> · {g.date} · {g.accepted}{" "}
              accepted · {g.rejected} rejected
            </article>
          ))}
        </section>
      )}
      {po && line && (
        <section className="panel">
          <a href={"#/Purchasing/" + po.id}>Purchase order {po.id}</a>
          <h2>Receive goods</h2>
          <p>
            Record one order line per goods receipt note. Use a separate GRN
            reference for each line or partial delivery.
          </p>
          <p>
            {po.project} · {suppliers.find((s) => s.id === po.supplier)?.name}
          </p>
          <label>
            Order line
            <select
              value={idx}
              onChange={(e) => setIdx(Number(e.target.value))}
            >
              {po.lines.map((l, i) => (
                <option key={i} value={i}>
                  {i + 1} · {l.item}
                </option>
              ))}
            </select>
          </label>
          <p>
            {label(po, idx)} {line.unit} outstanding · {po.currency}{" "}
            {(line.unitPrice / 100).toFixed(2)} per {line.unit}
          </p>
          {store && label(po, idx) > 0 && (
            <form
              key={idx}
              onSubmit={form(
                async (d) => {
                  const id = await receive(db, user.id, po.id, idx, {
                    id: val(d, "ref"),
                    date: val(d, "date"),
                    store: val(d, "store"),
                    delivered: num(d, "delivered"),
                    accepted: num(d, "accepted"),
                    rejected: num(d, "rejected"),
                  });
                  location.hash = base + id;
                },
                run,
                "Goods receipt recorded.",
              )}
            >
              <div className="fields">
                {field(
                  "ref",
                  "GRN reference",
                  "text",
                  po.id === "PO-0342" &&
                    !receipts.some((r) => r.id === "GRN-0281")
                    ? "GRN-0281"
                    : "",
                )}
                {field("date", "Receipt date", "date", "2026-12-18")}
                <label>
                  Receiving store
                  <select name="store">
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                {field("delivered", "Delivered", "number", label(po, idx), 1)}
                {field("accepted", "Accepted", "number", label(po, idx), 0)}
                {field("rejected", "Rejected", "number", 0, 0)}
              </div>
              <button>Record receipt</button>
            </form>
          )}
          {finance && (
            <>
              <h3>Record supplier invoice</h3>
              <p>
                The demo matches one PO line per invoice reference. For a
                multi-line order, use a separate fictional invoice for each
                line.
              </p>
              <InvoiceForm
                po={po}
                user={user}
                suppliers={suppliers}
                run={run}
              />
            </>
          )}
          {receipts
            .filter((g) => g.order === po.id)
            .map((g) => (
              <article key={g.id}>
                <a href={base + g.id}>{g.id}</a> · {g.date} · {g.accepted}{" "}
                accepted
              </article>
            ))}
        </section>
      )}
      {grn && (
        <section className="panel printRecord">
          <small>Goods receipt note</small>
          <h2>{grn.id}</h2>
          <p>
            {grn.date} · {storeName(grn.store)} · {grn.project}
          </p>
          <p>
            Order <a href={base + grn.order}>{grn.order}</a> · Line{" "}
            {grn.line + 1} ·{" "}
            {orders.find((o) => o.id === grn.order)?.lines[grn.line]?.item}
          </p>
          <dl>
            <dt>Delivered</dt>
            <dd>{grn.delivered}</dd>
            <dt>Accepted</dt>
            <dd>{grn.accepted}</dd>
            <dt>Rejected</dt>
            <dd>{grn.rejected}</dd>
            <dt>Inventory value (USD)</dt>
            <dd>{money(grn.cost)}</dd>
          </dl>
          <button onClick={() => window.print()}>Print GRN</button>
        </section>
      )}
      {id === "stock" && (
        <section className="panel">
          <h2>Stock ledger</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Receipt lot</th>
                  <th>Project / store</th>
                  <th>Item</th>
                  <th>On hand</th>
                  <th>Carrying cost (USD)</th>
                </tr>
              </thead>
              <tbody>
                {lots.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <a href={base + l.id}>{l.id}</a>
                    </td>
                    <td>
                      {l.project} · {storeName(l.store)}
                    </td>
                    <td>{l.item}</td>
                    <td>
                      {l.remaining} {l.unit}
                    </td>
                    <td>{money(l.remainingCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {store && lots.some((l) => l.remaining > 0) && (
            <>
              <h3>Issue project stock</h3>
              <form
                onSubmit={form(
                  async (d) => {
                    const id = await issueStock(
                      db,
                      user.id,
                      val(d, "lot"),
                      val(d, "ref"),
                      num(d, "qty"),
                      val(d, "date"),
                    );
                    location.hash = base + id;
                  },
                  run,
                  "Stock issued at FIFO cost.",
                )}
              >
                <div className="fields">
                  <label>
                    Stock selection
                    <select name="lot">
                      {lots
                        .filter((l) => l.remaining > 0)
                        .map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.project} · {storeName(l.store)} · {l.item} ·{" "}
                            {l.budgetLine} · {l.unit}
                          </option>
                        ))}
                    </select>
                  </label>
                  {field(
                    "ref",
                    "Issue reference",
                    "text",
                    issues.length ? "" : "ISS-0001",
                  )}
                  {field("qty", "Quantity to issue", "number", "", 1)}
                  {field("date", "Issue date", "date", "2026-12-18")}
                </div>
                <button>Issue stock</button>
              </form>
            </>
          )}
          <h3>Stock issues</h3>
          {issues.map((i) => (
            <article key={i.id}>
              <a href={base + i.id}>{i.id}</a> · {i.date} · {i.quantity}{" "}
              {i.unit} · {money(i.cost)}
            </article>
          ))}
        </section>
      )}
      {issue && (
        <section className="panel">
          <small>Stock issue</small>
          <h2>{issue.id}</h2>
          <p>
            {issue.project} · {storeName(issue.store)} · {issue.date}
          </p>
          <p>
            {issue.quantity} {issue.unit} of {issue.item} · {money(issue.cost)}{" "}
            USD recognized
          </p>
          {issue.allocations.map((a) => (
            <article key={a.lot}>
              <a href={base + a.lot}>{a.lot}</a> · {a.qty} {issue.unit} ·{" "}
              {money(a.cost)}
            </article>
          ))}
        </section>
      )}
      {id === "match" && (
        <section className="panel">
          <h2>Invoice matching</h2>
          {finance &&
            orders.map((o) => (
              <p key={o.id}>
                <a href={base + o.id}>Record invoice for {o.id}</a>
              </p>
            ))}
          {invoices.map((i) => (
            <article key={i.id}>
              <a href={base + i.id}>{i.id}</a> · {i.order} · {i.status}
            </article>
          ))}
          {!invoices.length && <p>No supplier invoices registered.</p>}
        </section>
      )}
      {invoice && (
        <section className="panel">
          <small>
            Supplier invoice · {invoice.status} · Version {invoice.version}
          </small>
          <h2>{invoice.id}</h2>
          <p>
            {suppliers.find((s) => s.id === invoice.supplier)?.name} · Order{" "}
            <a href={base + invoice.order}>{invoice.order}</a> ·{" "}
            {invoice.project}
          </p>
          <p>
            PO line {invoice.line + 1} ·{" "}
            {
              orders.find((o) => o.id === invoice.order)?.lines[invoice.line]
                ?.item
            }{" "}
            · Invoice date {invoice.date} · Due {invoice.due} ·{" "}
            {invoice.quantity} units × {invoice.currency}{" "}
            {(invoice.unitPrice / 100).toFixed(2)}
          </p>
          {invoice.reason && <p className="notice">{invoice.reason}</p>}
          {invoice.status === "Matched" && (
            <>
              <p>Recognized payable: {money(invoice.cost!)} USD</p>
              {invoice.receipts?.map((id) => (
                <p key={id}>
                  <a href={base + id}>{id}</a>
                </p>
              ))}
            </>
          )}
          {invoice.status === "Review" &&
            invoice.author !== user.id &&
            (finance || user.role === "Executive") && (
              <button
                onClick={() =>
                  void run(
                    () =>
                      matchInvoice(db, user.id, invoice.id, invoice.version),
                    "Match decision recorded.",
                  )
                }
              >
                Run three-way match
              </button>
            )}
          {invoice.status === "Exception" && invoice.author === user.id && (
            <InvoiceForm
              po={orders.find((o) => o.id === invoice.order)!}
              inv={invoice}
              user={user}
              suppliers={suppliers}
              run={run}
            />
          )}
          {invoice.history.length > 0 && (
            <details>
              <summary>Correction history</summary>
              {invoice.history.map((h) => (
                <p key={h.version}>
                  Version {h.version} · {h.input.quantity} units · {h.reason}
                </p>
              ))}
            </details>
          )}
        </section>
      )}
      {id === "catalog" && (
        <section className="panel">
          <h2>Item catalogue</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Reference</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i.id}>
                    <th>{i.name}</th>
                    <td>{i.id}</td>
                  </tr>
                ))}
                {[...new Set(lots.map((l) => l.item))]
                  .filter((name) => !data.items.some((i) => i.name === name))
                  .map((name) => (
                    <tr key={name}>
                      <th>{name}</th>
                      <td>Purchase item</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {id && !anyMatch && !["stock", "catalog", "match"].includes(id) && (
        <p>Inventory record unavailable.</p>
      )}
    </>
  );
}
