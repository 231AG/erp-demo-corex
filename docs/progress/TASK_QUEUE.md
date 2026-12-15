# Task queue

- P0 complete. Requirements review, independent plan audit, Git push proof and owner approval.
- P1 Cloud checks passed. Host verification remains open. Establish persistence, roles, atomic posting, workflow snapshots, static shell and recovery gates. Verify host-dependent scheduling after handoff.
- P2A next. Projects, purchasing and stock.
- P3 pending. Finance, matching and financial statements.
- P4 pending. HR and payroll.
- P5 pending. Integrated scenario, four dashboards and exports.
- P6 pending. Responsive, accessibility and release QA.
- P7 pending. Commercial hosting authorization, final deployment, presentation and scheduler shutdown.

## P2 implementation notes

APOLLO reviewed the foundation model on 2026-12-15. Before P2 coding, check these dependencies against the accepted P1 SHA.

1. Extend the database with a migration that preserves existing requests. Separate an approval vote's concurrency revision from a returned document's business version. Add project proposals, budgets, weighted milestones, BOQ and site review.
2. Link requisition lines, quotes, award and PO. A generic amount-only approval cannot authorize a PO. Snapshot the applicable base-currency limit and reviewers. Reserve once in the PO approval transaction. Test USD 499,999.99, 500,000 and 500,000.01.
3. In one transaction, move an accepted receipt's value from the open PO reservation to received-unissued stock. When 200 of 500 units arrive at USD 8, the two reserves are USD 2,400 and USD 1,600. Rejected units do not consume accepted quantity. Stock issue consumes project-specific FIFO lots and recognizes cost once.
4. Match invoices against the cumulative accepted and previously invoiced quantity, supplier, currency and unit price. Require independent review. Preserve mismatch and correction history. P3 will exercise the payable, settlement and ledger drill-through.
5. Reconcile the USD 4,000 order, including partial delivery, simultaneous receipt attempts, duplicate event keys, stock shortages and audit failure rollback. Verify relevant screens, printouts and direct links from the public-safe screen inventory before phase acceptance.

P2A · Verified. Next work — P2B line-level purchasing and PO reservations.

## P3 finance handoff

APOLLO reviewed the P1 and P2 data contracts. Reuse the receipt and issue journals from P2. Verify P2 records before enabling settlement.

- P3A. Keep journal validation inside each posting transaction. Manual journals require a Finance draft, independent Executive review and Finance posting. Preserve original amounts, source keys, locked rates, and linked reversals. Block integrated reversals without a domain inverse.
- P3B. Recognize matched supplier invoices once, pay against outstanding balances and available funds, issue approved client invoices and accept partial receipts. Reconcile each statement row once by signed amount, date and reference.
- P3C. Derive reports from dated postings and outstanding balances at the requested cutoff. Reconcile the filtered screen, printable version and parsed exports. Before payroll the golden scenario has bank USD 231,000, AR USD 15,000, costs USD 90,400, budget available USD 89,600, assets and equity USD 246,000, trial balance USD 336,400 per side and operating cash flow negative USD 55,400. The payroll-inclusive targets are in docs/06.

P2B · Verified. Next work — P2C receipts, FIFO issues and three-way matching.

## P4 and P5 acceptance sequence

APOLLO reviewed employee, journal and permission dependencies. Migrate the current directory in place, preserving employee IDs and existing activity.

1. P4A verifies profiles, contract and assignment dates, unique attendance and reviewed corrections. Test overlapping leave, weekday counts and atomic balance deductions with supervisor and HR approval.
2. P4B snapshots effective salary, approved overtime, deductions and project allocation. Keep each employee unique per payroll period across all batches.
3. P4C uses distinct Payroll, HR, Finance and Executive actors. Test the selected employee separately from the 248-person directory. Approval recognizes USD 775 cost, USD 710 net payable and USD 65 deductions. Net payment leaves the deduction liability in place. Test self-service access through links, search and exports.
4. P5 connects four dashboards, scoped approval details and alerts, audit, roles, sample documents and exports. Track all 69 references. Reconcile the filtered screen, PDF, XLSX and print view against source journal entries. Exercise the three golden stories from a clean browser reset and repeat the separate currency checks on an isolated fixture.

P2C · Verified. Next work — P3A finance journal lifecycle and currency.
