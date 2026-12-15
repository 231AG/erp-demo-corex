# 06 — Data model and deterministic golden scenario
## Storage and entities
Use Dexie/IndexedDB schema version, seeded on first open; deterministic IDs, timestamps and PRNG seed, explicit schema migrations; reset transactionally, confirm before clearing only app DB. All writes (event, journal, stock, audit, status) atomic in a multi-store transaction; duplicate key protection. One workspace, one browser origin. Tabs concurrency test and transaction-level guards. No synchronization across devices or between localhost, Pages and Vercel origins. All dates demo clock fixed Dec 2026; reports as-at controls; actual audit timestamp distinct from business date.

| Domain | Entities & relations |
|---|---|
| identity | User(id,roleId,employeeId,scopeIds), Role, Permission, Department, Position |
| project | Client, Project(id,clientId,managerId,status,contract,progress), BudgetLine(projectId,amount), Task(projectId,weight,progress), SiteReport(projectId,taskId), Document |
| procurement | Supplier, Requisition(projectId,budgetLineId), RequisitionLine, RFQ(requisitionId), Quote(rfqId,supplierId), Award, PO(awardId,projectId), POLine, GRN(poId), GRNLine(poLineId), InventoryItem, Warehouse, StockLot(grnLineId), StockMovement(lotId,projectId,qty,cost,eventKey) |
| finance | Account, FiscalPeriod, ExchangeRate, Journal(sourceType,sourceId,eventKey,status,periodId), JournalLine(accountId,baseDebit,baseCredit,currency,originalAmount,rateSnapshot,projectId,costCentreId), ClientInvoice, SupplierInvoice(poId,grnId), Receipt(invoiceId), Payment(invoiceId), StatementLine, Reconciliation |
| HR/payroll | Employee(departmentId,positionId,supervisorId,projectAllocation), Contract, Attendance(employeeId,date), LeaveRequest, LeaveBalance, SalaryStructure(effectiveDate), PayrollPeriod, Batch, PayrollLine(employeeId,batchId,ruleSnapshot), Payslip, PayrollPayment |
| shared | ApprovalTemplate(version), ApprovalInstance(recordType,id,version), ApprovalDecision, Notification, AuditEvent, ReportDefinition, SeedVersion |

IDs stable unique; nonnullable FKs checked service-side, no orphan deletes. Money exact decimals/integers, ISO dates, enumerated statuses; all business references explicit. Seed realistic but not bloated: 248 fictional employee records, 8 departments with headcounts 72+48+36+28+24+18+12+10=248, 8 projects, 12 demo users (10 roles, extra independent actor as needed), 12 fictional suppliers, 30 inventory items, 2 stores. Generate supporting records consistently; don't produce random separate dashboard totals. Financial baseline scenario below is isolated and authoritative; optional extra financial history needs balanced journal/stock/payroll generation and separate fixture, never contaminate golden assertions. All screens show sample checkpoint state, not one simultaneous dataset. Mock-up UI values may differ from fixture; ledger is authority.

## Golden scenario — isolated USD test fixture
Open period December 2026; PRJ-001 $250,000 contract, approved $180,000 budget; materials $90,000, labour $60,000, other $30,000. Opening capital journal JE-0001 Dr Bank 286,400 Cr Capital 286,400. Historical project costs JE-0002 Dr project cost 86,400 Cr Bank 86,400 (allocate materials 40,000; labour 30,000; other 16,400). Starting cash 200,000, actual 86,400, available 93,600. No existing AP/AR/inventory on golden project. No tax. All dollar values exact. Use one selected employee batch.

| Event | Journal debit | Journal credit | Amount |
|---|---|---|---:|
| PO approval | None | None | 4,000 reserve only |
| Accept 500 × $8 | Inventory | GRNI | 4,000 |
| Verify supplier invoice | GRNI | AP | 4,000 |
| Issue all cement | Project material cost | Inventory | 4,000 |
| Record supplier payment | AP | Bank | 4,000 |
| Approve and post payroll | Project payroll cost | Net payroll payable 710 + deductions payable 65 | 775 |
| Record net payroll payment | Payroll payable | Bank | 710 |
| Post client milestone invoice | AR | Project revenue | 50,000 |
| Record partial receipt | Bank | AR | 35,000 |

Budget: after PO reserve 4,000 and available 89,600; receipt shifts open PO reserve into unissued stock reserve (total 4,000), invoice no budget change; issue converts reserve to actual 90,400; payroll makes actual 91,175 and available 88,825. Payment does not create costs. Cash ending 230,290; AR 15,000; inventory/AP/GRNI/net payroll payable 0; deduction payable 65; project revenue 50,000; expenses 91,175; loss 41,175; assets 245,290 = liabilities 65 + equity 245,225; TB ending debits 336,465 = credits 336,465 (bank 230,290 + AR 15,000 + expenses 91,175; capital 286,400 + revenue 50,000 + deduction liability 65). Direct cash flow operating -56,110 (35,000 −86,400 −4,000 −710); financing 286,400; ending 230,290. Project profitability is accrued revenue less recognized project costs, not contract value less cash. Label baseline vs final.

Negative cases: over-budget PO blocked, GRN 501 accepted blocked, invoice 510 bags or $8.50 flagged, insufficient stock/overpayment blocked, duplicate event rejected without mutation, unbalanced journal rejected, leave overlap blocked, payroll negative net blocked, employee unauthorized data excluded, repeat refresh preserves changes, reset returns baseline. Add one LRD transaction in separate currency test and confirm USD 100 from LRD 19,000 at sample rate 190. Do not combine test mutations with golden run unless reset.

Machine-readable acceptance oracle: `golden-scenario.json`. Monetary values in this file are major units; convert explicitly into the application precision representation.
