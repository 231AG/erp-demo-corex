# 10 — QA, test matrix and evidence
Gate commands must be reproducible: install lockfile, lint, typecheck, unit/integration tests, production static build, Playwright on local and Pages base path, axe and performance check. Record command, timestamp, environment, exit code, counts, screenshot/test path and commit. Do not claim production load/security certification. Target 0 uncaught runtime errors, 0 broken visible navigation, zero serious/critical axe violations in core pages; keyboard and contrast manual check. Lighthouse target ≥85 performance and ≥90 accessibility on representative desktop/mobile simulated run (document hardware/throttling, not guarantee); measure seed load, filters and 248 employees list. Capture desktop 1440×900, tablet 768px, mobile 390px; no outer horizontal overflow; tables locally scrollable. Check every visible primary route including direct deep links/reloads, basePath assets, exports, reset. User can navigate with keyboard and focus not trapped. All errors understandable.

| Test | Expected result |
|---|---|
| T01 | First open deterministic seed, reset same counts; refresh preserves a saved record; browser origin isolation explained. |
| T02 | Ten roles login/switch; deny forbidden routes/actions and filtered export; employee cannot view another payslip; admin no audit erase. |
| T03 | Create valid project and approve, invalid dates/negative budget fail, task progress 0–100. |
| T04 | Submit PR, reject/return with reason, resubmit version; self-approval blocked. |
| T05 | RFQ comparison -> award -> PO; budget reserved once, concurrent duplicate action fails, overspend blocked. |
| T06 | Partial/full GRN; over-receipt fails; correct stock and GRNI; stock issue consumes reservation, no negative stock. |
| T07 | Mismatch quantity/price/currency blocked, verified invoice posts once; overpayment blocked; payment no duplicate cost. |
| T08 | Journal balanced, invalid/closed-period rejected, source unique; reverse authorized journal and retain audit. |
| T09 | LRD snapshot and conversion exact; unsupported differing-rate settlement rejected. |
| T10 | Invoice and partial receipt, AR correct; bank matching unmatched visible, no artificial posting. |
| T11 | Employee unique ID, attendance duplicate and leave overlap blocked; approved leave balance update once. |
| T12 | Payroll salary snapshot and gross 775/net 710, invalid net/duplicate/closed period fail; HR/Finance/Executive stages, journal balanced. |
| T13 | All golden numbers docs/06 exactly; dashboard and exports reconcile, supplier paid and cost allocation correct. |
| T14 | PDF/XLSX open and include filters/currency/totals; print no nav and readable page breaks; scope enforced. |
| T15 | Role-scoped search/notifications/audit; sample docs only; no actual uploads or real credentials; no secrets or client brief in git/build. |
| T16 | Mobile controls, forms, keyboard, contrast, empty/error/loading; table scroll within region. |
| T17 | Production static build path test, preview URL verified, refresh every route, no 404 assets. |
| T18 | Retry/idempotence and cross-tab race; atomic failure rollback; no partial ledger/stock changes. |
| T19 | Native/fallback recovery dry run, limit eligibility, no overlap, restart checkpoint, stop terminal states. |
| T20 | Final release rehearsal from reset, record actual video and playback, verify final URL/domain if authorized, disable schedules. |

SENTINEL must independently inspect ledger computations and source IDs, not just UI. Test data reset between tests. Verify PDF/XLSX actual content not file existence only; use parser or manual open. No real sensitive data anywhere. Up to three fix/re-audit cycles per phase. Any critical/high business integrity or security-simulation defect blocks gate. Minor deferred items require explicit acceptance and honest limitation; no hidden fake controls. Record findings as observed not assumed. Production requirements deferred listed separately.
