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
