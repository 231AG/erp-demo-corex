# 02 — Projects, procurement & inventory
| ID | Capability and acceptance |
|---|---|
| PRJ-01 | List/detail search, status filter, create project proposal (title, client, location, dates, manager, budget/currency, justification), validate positive amounts/dates, approval activates stable project code. |
| PRJ-02 | Project workspace tabs for budget/BOQ/tasks/site reports/purchases/documents. Set baseline budget lines and planned milestones. Progress from weighted task completion with defined weights summing 100%, or seeded explicit progress and consistent detail; prevent >100%. |
| PRJ-03 | Site report create with date, project/task, progress, notes and sample evidence; review/return. Do not promise actual upload. |
| PRJ-04 | Budget monitor per line: approved minus actual recognized cost minus outstanding PO reserve minus received-unissued reservation (no double count). Block purchase over available amount; show exception reason. |
| PRO-01 | Requisition draft lines: project/department, budget line, required date, quantity, UOM, currency, unit price, reason. Submit sequential department/budget/procurement review; return/reject with comments; revised drafts versioned. |
| PRO-02 | RFQ for approved request; record 3 fictional quotes (price, delivery, terms), recommendation reason and independent award approval. |
| PRO-03 | PO from approved award; uniquely numbered, line totals and terms, linked to requisition/RFQ/budget, approve then issue. Recheck budget atomically on approval; reserve value once. |
| PRO-04 | Supplier directory/detail and create/edit fictional supplier; active supplier required for award; sample document links. No actual financial account fields needed. |
| INV-01 | GRN against issued PO; accepted + rejected = delivered; accepted ≤ outstanding order; unique source ID. Post accepted stock to lot, create accrual journal, reduce open PO reserve and increase received-unissued reserve. Partial receipts supported; zero accepted no posting. |
| INV-02 | Inventory catalogue/stock ledger by warehouse, lot and item; deterministic FIFO lot cost. Authorized issue linked to project/budget, quantity ≤ on-hand; post Dr project cost Cr inventory, consume reservation for same project, no negative quantity. No transfers/counts in focused demo. |
| PRO-05 | Three-way match approved PO/accepted GRN/invoice quantity, price, currency (and demo tax zero). Reject mismatch with explicit exception; correction and rematch; no payment while unmatched. Supplier invoice recognition and payment in Finance. |

Demo story: PRJ-001 $180,000 budget, $86,400 prior actual; PR-0158 500 cement × $8; supplier B chosen ($4,000, 3 days) vs A $4,250 2 days and C $3,900 10 days. PO-0342, GRN-0281, SI-0045. Mark supplier payment as recorded only, not bank transfer. Start from seeded draft or create a new transaction with unique ID, not both. Use golden test in docs/06. Print PR/PO/GRN from the same data. Statuses distinguish drafts, submitted, under review, returned/rejected, approved, issued, partial/full receipt, posted, paid. Audit every transition and link record IDs. Rejected/cancelled drafts cannot create commitments. No advanced emergency overrides.
