# 14 — Screen inventory and mapping
All references are static; each may use a shared form/detail/report route. Render numbers from the domain model, not screenshots. Implement controls named in mock-up, or clearly remove if not applicable.

| Module | Screen | View type | Functional intention |
|---|---|---|---|
| shared | Company overview | dashboard | Company-wide performance and operational exceptions |
| projects | Projects & Procurement | dashboard | Projects, purchasing and inventory at a glance |
| finance | Finance & Accounting | dashboard | Monitor balances, project costs and journal activity |
| hr | HR & Payroll | dashboard | Workforce, attendance, leave and payroll |
| projects | Projects | table | Track all projects and their delivery status |
| projects | New project | form | Create a project proposal for review |
| projects | Commercial Building | detail | PRJ-001 · Demo Client A · Monrovia |
| projects | Project budget | table | PRJ-001 · Baseline 1 · USD |
| projects | Bill of quantities | table | PRJ-001 · Work package estimates |
| projects | Tasks & milestones | timeline | PRJ-001 · Baseline versus progress |
| projects | Site progress reports | table | PRJ-001 · Field updates and evidence |
| projects | New site report | form | Record an update for an assigned project |
| projects | Purchase requisitions | table | Request, review and track procurement needs |
| projects | New purchase requisition | form | Request materials against an approved budget |
| projects | Purchase requisition PR-0158 | detail | Cement for structural works · PRJ-001 |
| projects | Requests for quotation | table | Record sourcing requests and supplier responses |
| projects | Supplier comparison | table | RFQ-0042 · Select and justify award recommendation |
| projects | Purchase orders | table | Monitor approvals, commitments and deliveries |
| projects | Purchase order PO-0342 | detail | RFQ-0042 · Demo Supplier B · Sample order |
| projects | Goods received notes | table | Track accepted and rejected delivery quantities |
| projects | Receive goods | form | PO-0342 · Record actual accepted quantities |
| projects | Inventory & stock ledger | table | Stock on hand by item and warehouse |
| projects | Stock issue | form | Allocate received materials to a project |
| projects | Suppliers | table | Manage supplier directory and status |
| projects | Demo Supplier B | detail | SUP-002 · Construction materials |
| finance | Chart of accounts | table | Account structure and posting permissions |
| finance | General ledger | table | Posted journal lines and source references |
| finance | Journal entries | table | Create drafts, review and trace posted entries |
| finance | New journal entry | form | Record a balanced journal draft |
| finance | Accounts receivable | table | Customer invoices and outstanding amounts |
| finance | New client invoice | form | Bill an approved project milestone |
| finance | Invoice INV-00124 | detail | Demo Client A · Commercial Building |
| finance | Accounts payable | table | Supplier invoices and unpaid obligations |
| finance | Three-way invoice matching | match | SI-0045 · Compare PO, accepted GRN and invoice |
| finance | Payment / receipt entry | form | Record a supplier payment or customer receipt |
| finance | Bank & cash accounts | table | Balances and transaction activity |
| finance | Bank reconciliation | table | Match sample bank statement lines to ledger entries |
| finance | Trial balance | report | FIN-01 · December 2026 · USD |
| finance | Income statement | report | FIN-02 · December 2026 · Golden scenario final state |
| finance | Balance sheet | report | FIN-03 · As at 31 December 2026 · Final state |
| finance | Cash flow statement | report | FIN-04 · December 2026 · Direct method |
| finance | Receivable / payable aging | report | FIN-05/06 · Outstanding by due date |
| hr | Employee directory | table | Manage employees, assignments and status |
| hr | Add employee | form | Create a fictional employee record |
| hr | Daniel K. Johnson | detail | EMP-0042 · Project engineer · Projects |
| hr | Departments & positions | table | Company structure and role assignments |
| hr | Attendance register | table | Daily attendance and approved overtime |
| hr | Record attendance | form | Manual entry with audit history |
| hr | Leave management | table | Employee requests, balances and approvals |
| hr | Leave request | form | Submit leave for supervisor and HR review |
| hr | Salary structures | form | EMP-0042 · Fictional configurable earnings and deductions |
| hr | Payroll periods | table | Review payroll batches and processing status |
| hr | Payroll processing | table | PAY-DEC-01 · Selected sample employee batch |
| hr | Payroll review | detail | PAY-DEC-01 · Independent HR and Finance verification |
| hr | Employee payslip | report | EMP-0042 · December 2026 · Confidential demo record |
| hr | My workspace | detail | Employee portal · EMP-0042 |
| shared | Sign in | login | Corex ERP · Fictional demo only |
| shared | Choose demo role | roles | Switch between sample employee workspaces |
| shared | Approval centre | table | Review items assigned to the current demo role |
| shared | Review PR-0158 | detail | Purchase requisition · Assigned approver |
| shared | Users & roles | table | Manage simulated accounts and role assignments |
| shared | Roles & permissions | table | Simulated access matrix · Explicit deny by default |
| shared | Workflow configuration | table | Sequential approval templates · Sample limits only |
| shared | Organization & demo settings | form | Configure workspace and fictional currency rates |
| shared | Audit log | table | Trace actions and record references |
| shared | Report centre | table | Standard reports with filters and exports |
| shared | Notifications | table | Role-scoped alerts and upcoming tasks |
| shared | Sample documents | table | Preview supplied fictional records; no real uploads |
| shared | Reset demo data | detail | Restore the deterministic fictional dataset |
