export const roles = [
  "Administrator",
  "Executive",
  "Project manager",
  "Procurement officer",
  "Storekeeper",
  "Finance manager",
  "HR officer",
  "Payroll officer",
  "Employee",
  "Internal auditor",
] as const;
export type Role = (typeof roles)[number];
export interface User {
  id: string;
  name: string;
  role: Role;
  employeeId: string;
  projects: string[];
}
export interface Project {
  id: string;
  name: string;
  area: string;
  progress: number;
  budget: number;
  phase: string;
}
export interface Employee {
  id: string;
  name: string;
  department: string;
}
export interface Line {
  account: string;
  debit: number;
  credit: number;
  project?: string;
  budgetLine?: string;
}
export interface Journal {
  id: string;
  event: string;
  date: string;
  lines: Line[];
}
export interface Request {
  id: string;
  title: string;
  project: string;
  cents: number;
  author: string;
  stages: Role[];
  decisions: string[];
  threshold: number;
  version: number;
  status: "Review" | "Approved" | "Returned";
  reason?: string;
}
export interface Event {
  seq?: number;
  actor: string;
  record: string;
  action: string;
  at: string;
}
export const accounts = [
  "1000",
  "1010",
  "1100",
  "1200",
  "2000",
  "2010",
  "2100",
  "2110",
  "3000",
  "4000",
  "5000",
  "5100",
  "5200",
];
export const initialThreshold = 50_000_000;
export const money = (cents: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
export const canSeeFinance = (r: Role) =>
  [
    "Administrator",
    "Executive",
    "Internal auditor",
    "Finance manager",
  ].includes(r);
