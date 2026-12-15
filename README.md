# Corex ERP

A browser-based demo for project purchasing, accounting and payroll. All records are fictional. Role selection simulates access. Anyone with access to the browser can inspect its local data.

## Run the foundation

Use Node 24 and npm. Run `npm ci` and `npm run dev` from the repository root. Run `npm test` and `npm run build` to verify the application. For a project subdirectory build use `npm run build -- --base=/erp-demo-corex/`.

Select Project manager and submit an amount in Approvals. Switch to Executive, Finance manager and Procurement officer in order. At USD 500,000 and above, switch to the other Executive for the last review. An Administrator can change the limit for future requests. Under Settings, type RESET to restore the baseline in this browser origin. Each device and origin has its own data.

The foundation includes the role selector, overview, scoped directories, approval register, activity and administrator settings. The full purchasing, accounting and payroll flows are tracked in [the task queue](docs/progress/TASK_QUEUE.md). See [the handoff guide](docs/progress/RESUME.md) before changing machines or running automation.
