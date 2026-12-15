# 05 — Shared platform, permissions and workflow
## Ten roles (simulation)
| Role | Allowed scope | Restrictions |
|---|---|---|
| Super administrator | All module dashboards, settings, role config, authorized read/write as simulated role grants | Cannot erase audit, approve own requests or bypass lifecycle; use explicit role switching for scenario execution |
| Executive | Company overview, final authorization, acting department head/supervisor in fictional matrix | Cannot approve own submission; no direct posting unless separately authorized |
| Project manager | Assigned projects, BOQ, tasks, reports, requisitions, assigned supervisor checks | No self approval or ledger post |
| Procurement officer | Approved requisitions, suppliers, RFQ, award recommendation, PO draft/issue | No final self approval/payment |
| Storekeeper | Goods receipt, stock issue, inventory | No accounting journal or payroll edits |
| Finance manager | Budget review, accounting, invoices, payments, reports | Cannot finalize own request where independent review required; use executive approval |
| HR officer | Employee records, contracts, leave, salary review, HR payroll review | No payroll final approval |
| Payroll officer | Salary data as authorized, payroll calculation and preparation | Cannot self-finalize payroll |
| Employee | Own profile, attendance, leave and approved payslip | No other staff or company financial records |
| Internal auditor | Read-only approved records/audit, appropriately scoped exports | No writes, no salary detail by default |

For ten roles without a separate department head, executive is a sample delegated reviewer, project manager is sample supervisor; ensure distinct actual demo user IDs per transaction. Finance journal created by Finance manager requires Executive approval before Finance post; same actor may not both submit and approve final. Use simulated service-layer deny-by-default action+record scope; hidden navigation AND route/action check. Local data is inspectable and role switch is public; never call it security. Show Demo banner and avoid real login/password entry; login uses fake account/passcode or account tiles only. Clear role on logout. Global search scope and exports must respect same filters. Admin reset uses explicit typed confirmation; do not clear other browser storage. Sample documents local static fictional files only; no file upload, no outside URLs that expose records.

## Sequential approvals
Template per workflow and version: stages array, reviewer role, scope, optional min/max USD (base converted), rule version and effective date. The default sequence is Executive, Finance and Procurement. At USD 500,000 or more, add a second, distinct Executive. Snapshot template and record version at submission. Draft → submitted → staged review → approved / returned / rejected; on return edit version and restart approvals. Reject retains reason. Approved locked; revision creates new version, not silent mutation. Capture actor, role, decision, timestamp, comment, record version and before/after status. Budget rechecked before reservation, invoice verified before payment, period open before posting. Notification generated locally; in-app only, read/unread. Workflow changes affect future submissions only. No parallel/delegation/escalation beyond simple overdue alert.

## Reporting and admin
Company overview: derived project count, cash, project cost, payroll selected batch, headcount, approvals; no false health claims. Department dashboards query same repositories. Central report filters date/project/department/status/currency as relevant; drill down source IDs. Shared approvals, notifications, users/roles, workflow settings, settings (rate and workspace), audit, docs, reset, reports. Auditor read-only; simulated audit append-only through app, not tamper resistant. No real auth, MFA, production access logs or client data.
