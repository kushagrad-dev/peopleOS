import { Insights, type Person } from "./Insights";

const staff = [
  ["Engineering", "Engineering Lead"], ["Engineering", "Developer"],
  ["Engineering", "Developer"], ["Engineering", "QA Engineer"],
  ["Design", "Product Designer"], ["Design", "UX Researcher"],
  ["Operations", "Operations Lead"], ["Operations", "HR Partner"],
  ["Customer Success", "Account Manager"], ["Customer Success", "Support Specialist"],
];
const people: Person[] = staff.map(([name, jobTitle], i) => ({
  id: String(i), fullName: "Sample employee " + (i + 1), employeeCode: "P" + (i + 1),
  department: { name }, jobTitle, manager: null, status: "ACTIVE",
}));

export default function Preview() {
  return <>
    <p className="text-sm font-semibold uppercase tracking-wider text-indigo-700">Interactive preview</p>
    <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Explore your team</h2>
    <p className="mt-3 mb-6 text-slate-600">Choose a breakdown to explore a sample workspace with 10 employees across four departments.</p>
    <Insights people={people} hr preview counts={[{status:"APPROVED",_count:6},{status:"PENDING",_count:2}]} />
    <p role="status" className="mt-5 text-sm text-slate-600">Sample data only. Sign-in and registration are paused until the workspace service is connected.</p>
  </>;
}
