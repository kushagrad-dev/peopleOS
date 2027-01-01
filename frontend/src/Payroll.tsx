import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import api from "./lib/api";

type Amounts = { currency: string; baseMinor: number; allowanceMinor: number; deductionMinor: number };
type Salary = Amounts & { effectiveMonth: string };
type Adjustment = { bonus:number; reimbursement:number; correction:number; deduction:number; payableDays:number|null; reason:string };
type Person = { adjustment?:Adjustment; id: string; fullName: string; employeeCode: string; salary: Salary | null };
type Item = Amounts & { id: string; employeeName: string; employeeCode: string; grossMinor: number; netMinor: number };
type RunSummary = { id: string; period: string; status: "DRAFT" | "APPROVED"; revision: number };
type Preview = { run: RunSummary & { items: Item[] }; totals: { currency: string; grossMinor: number; deductionMinor: number; netMinor: number }[] };
type Payslip = Item & { run: { period: string; approvedAt: string }; tenant: { name: string } };
const panel = "space-y-4 rounded-xl border border-slate-200 bg-white p-5";
const field = "min-w-0 max-w-full rounded-lg border border-slate-300 p-2 text-sm";
const button = "rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50";
const secondary = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50";
const monthPattern = /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/;
const empty = { currency: "INR", base: "", allowance: "0", deduction: "0" };

function errorMessage(error: unknown) {
  const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
  return Array.isArray(message) ? message.join(", ") : typeof message === "string" ? message : error instanceof Error ? error.message : "Unable to complete the request.";
}
function money(minor: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "code" }).format(minor / 100);
}
function minor(value: string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) throw new Error("Enter non-negative amounts with at most two decimal places.");
  const [whole, fraction = ""] = value.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (result > 1_000_000_000) throw new Error("Amount exceeds the supported limit.");
  return result;
}

function PayrollAdmin({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [people, setPeople] = useState<Person[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [employee, setEmployee] = useState("");
  const [salary, setSalary] = useState(empty);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadedPeriod, setLoadedPeriod] = useState("");
  const loading = monthPattern.test(period) && period !== loadedPeriod;

  useEffect(() => {
    let active = true;
    if (!monthPattern.test(period)) return;
    Promise.all([
      api.get<{ employees: Person[] }>("/payroll/salaries", { params: { period } }),
      api.get<{ runs: RunSummary[] }>("/payroll/runs"),
    ]).then(([salaries, history]) => {
      if (active) { setError(""); setPeople(salaries.data.employees); setRuns(history.data.runs); }
    }).catch(err => { if (active) setError(errorMessage(err)); })
      .finally(() => { if (active) setLoadedPeriod(period); });
    return () => { active = false; };
  }, [period, version]);

  const selected = people.find(p=>p.id===employee);
  const change = selected?.adjustment;
  function selectEmployee(id: string) {
    setEmployee(id);
    const current = people.find(p => p.id === id)?.salary;
    setSalary(current ? { currency: current.currency, base: (current.baseMinor / 100).toFixed(2),
      allowance: (current.allowanceMinor / 100).toFixed(2), deduction: (current.deductionMinor / 100).toFixed(2) } : empty);
  }

  async function saveSalary(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      await api.patch("/payroll/salaries/" + employee, { effectiveMonth: period, currency: salary.currency,
        baseMinor: minor(salary.base), allowanceMinor: minor(salary.allowance), deductionMinor: minor(salary.deduction) });
      setNotice("Salary structure saved.");
      onChanged();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function runAction(action: "preview" | "refresh" | "approve" | "open", id?: string) {
    if (action === "approve" && !window.confirm("Approve this reviewed snapshot and publish payslips? This cannot be undone and does not send payments.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { data } = action === "preview"
        ? await api.post<Preview>("/payroll/runs", { period })
        : action === "open"
          ? await api.get<Preview>("/payroll/runs/" + id)
          : await api.patch<Preview>("/payroll/runs/" + preview!.run.id + "/" + action, { revision: preview!.run.revision });
      setPreview(data);
      if (action === "open") { setPeriod(data.run.period); setEmployee(""); setSalary(empty); }
      if (action === "approve") setNotice("Payroll approved. Payslips published; no payment sent.");
      if (action === "refresh") setNotice("Payroll snapshot refreshed.");
      onChanged();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return <section className={panel}>
    <h2 className="text-lg font-semibold">Payroll administration</h2>
    <p className="text-sm text-slate-500">Monthly preview only. Enter reviewed amounts manually. Base pay can be prorated by calendar days. Taxes and payments are external.</p>
    <label className="flex flex-wrap items-center gap-2 text-sm">Payroll period
      <input className={field} type="month" min="2000-01" max="2100-12" value={period} disabled={busy}
        onChange={e => { setPeriod(e.target.value); setEmployee(""); setSalary(empty); setPreview(null); setPeople([]); }} />
    </label>
    <form onSubmit={saveSalary} className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
      <h3 className="font-semibold sm:col-span-2">Salary structure</h3>
      <label className="grid gap-1 text-sm">Payroll employee
        <select className={field} required value={employee} disabled={loading || busy} onChange={e => selectEmployee(e.target.value)}>
          <option value="">Choose employee</option>{people.map(p => <option key={p.id} value={p.id}>{p.fullName} — {p.salary ? "configured" : "missing"}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Currency<select className={field} value={salary.currency} onChange={e => setSalary({ ...salary, currency: e.target.value })}>
        {["INR", "USD", "EUR", "GBP"].map(c => <option key={c}>{c}</option>)}
      </select></label>
      {([{ key: "base", label: "Monthly base pay" }, { key: "allowance", label: "Monthly allowances" }, { key: "deduction", label: "Monthly deductions" }] as const).map(({ key, label }) =>
        <label key={key} className="grid gap-1 text-sm">{label}<input className={field} required inputMode="decimal" value={salary[key]} onChange={e => setSalary({ ...salary, [key]: e.target.value })}/></label>)}
      <div className="flex items-end"><button className={button} disabled={busy || loading || !employee || !monthPattern.test(period)}>Save salary structure</button></div>
      <p className="text-xs text-slate-500 sm:col-span-2">Effective from the selected month; later months use the latest applicable structure. Approved snapshots never change.</p>
    </form>
    {selected?.salary && <details className="rounded-lg border p-4 text-sm">
      <summary>Adjust {selected.fullName} for {period} · {selected.salary.currency}</summary>
      <form key={employee+period+version} className="work-form mt-4" onSubmit={async e=>{
        e.preventDefault();const data=new FormData(e.currentTarget);
        setBusy(true);setError("");
        try{
          const correction=String(data.get("correction"));
          const result=await api.patch("/payroll/adjustments/"+employee,{
            period,currency:selected.salary?.currency,reason:data.get("reason"),
            payableDays:data.get("days")?Number(data.get("days")):null,
            bonus:minor(String(data.get("bonus"))), reimbursement:minor(String(data.get("reimbursement"))),
            correction:minor(correction.replace(/^-/,""))*(correction.startsWith("-")?-1:1),
            deduction:minor(String(data.get("deduction")))
          });
          if(result.data.run)setPreview(result.data);
          setNotice("Monthly adjustment saved.");onChanged();
        }catch(err){setError(errorMessage(err))}finally{setBusy(false)}
      }}>
        {(["bonus","reimbursement","correction","deduction"] as const).map(key=><label key={key} className="capitalize">{key}<input required name={key} defaultValue={((change?.[key]??0)/100).toFixed(2)}/></label>)}
        <label>Payable calendar days (blank for full base)<input type="number" min="0" max={new Date(Date.UTC(Number(period.slice(0,4)), Number(period.slice(5)), 0)).getUTCDate()} name="days"  defaultValue={change?.payableDays??""}/></label>
        <label>Reason<input name="reason" required maxLength={240} defaultValue={change?.reason}/></label>
        <button disabled={busy}>Save one-time amounts</button>
      </form>
    </details>}
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-slate-600">{loading ? "Loading employees..." : people.filter(p => p.salary).length + " of " + people.length + " employees configured"}</p>
      <button className={button} disabled={busy || loading || !monthPattern.test(period)} onClick={() => void runAction("preview")}>Open payroll preview</button>
    </div>
    {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
    {notice && <p className="text-sm text-green-700" role="status">{notice}</p>}
    {preview && <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Payroll {preview.run.period}</h3>
        <span className="rounded bg-slate-100 px-2 py-1 text-sm">{preview.run.status} · Revision {preview.run.revision}</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">{preview.totals.map(t => <article key={t.currency} className="rounded-lg bg-slate-50 p-3">
        <p className="text-xs text-slate-600">{t.currency} total net pay · {preview.run.items.filter(item => item.currency === t.currency).length} payslips</p><p className="text-lg font-semibold">{money(t.netMinor, t.currency)}</p>
        <p className="text-xs text-slate-500">Gross {money(t.grossMinor, t.currency)} · Deductions {money(t.deductionMinor, t.currency)}</p>
      </article>)}</div>
      <div role="region" aria-label="Payroll amounts by employee" tabIndex={0} className="overflow-x-auto"><table className="w-full text-left text-sm">
        <caption className="sr-only">Salary breakdown for {preview.run.period}</caption><thead><tr className="border-b border-slate-200"><th className="p-2">Employee</th><th className="p-2">Base</th><th className="p-2">Allowances</th><th className="p-2">Deductions</th><th className="p-2">Net pay</th></tr></thead>
        <tbody>{preview.run.items.map(item => <tr key={item.id} className="border-b border-slate-100">
          <td className="p-2">{item.employeeName}<span className="block text-xs text-slate-500">{item.employeeCode}</span></td>
          {[item.baseMinor, item.allowanceMinor, item.deductionMinor, item.netMinor].map((n, i) => <td key={i} className="whitespace-nowrap p-2">{money(n, item.currency)}</td>)}
        </tr>)}</tbody>
      </table></div>
      {preview.run.status === "DRAFT" ? <div className="flex flex-wrap gap-3">
        <button className={secondary} disabled={busy} onClick={() => void runAction("refresh")}>Refresh draft snapshot</button>
        <button className={button} disabled={busy} onClick={() => void runAction("approve")}>Approve payroll</button>
      </div> : <p className="text-sm text-slate-500">Approved and locked. No payment has been initiated.</p>}
    </div>}
    <div><h3 className="font-semibold">Payroll history</h3>
      {runs.length ? <ul className="mt-2 space-y-1">{runs.map(run => <li key={run.id} className="flex items-center justify-between rounded-lg bg-slate-50 p-2 text-sm">
        <span>{run.period} · {run.status}</span><button className="font-medium text-indigo-600" disabled={busy} onClick={() => void runAction("open", run.id)}>View {run.period}</button>
      </li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No payroll runs yet.</p>}
    </div>
  </section>;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
function downloadPayslip(slip: Payslip) {
  const rows = [["Base pay", slip.baseMinor], ["Allowances", slip.allowanceMinor], ["Gross pay", slip.grossMinor], ["Deductions", slip.deductionMinor], ["Net pay", slip.netMinor]] as const;
  const content = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Payslip ${escapeHtml(slip.run.period)}</title>
  <style>body{font:16px system-ui;max-width:720px;margin:48px auto;padding:24px;color:#172033}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:12px;border-bottom:1px solid #ddd}td{text-align:right}@media print{body{margin:0}}</style>
  <h1>Payslip — ${escapeHtml(slip.run.period)}</h1><p>${escapeHtml(slip.tenant.name)}</p><p>${escapeHtml(slip.employeeName)} · ${escapeHtml(slip.employeeCode)}</p>
  <table>${rows.map(([label, amount]) => `<tr><th>${label}</th><td>${escapeHtml(money(amount, slip.currency))}</td></tr>`).join("")}</table>
  <p>Approved payroll snapshot. Not proof of payment.</p></html>`;
  const url = URL.createObjectURL(new Blob([content], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = "payslip-" + slip.run.period + ".html"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function MyPayslips({ version }: { version: number }) {
  const [slips, setSlips] = useState<Payslip[]>([]);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    api.get<{ payslips: Payslip[] }>("/payroll/payslips/my")
      .then(({ data }) => { if (active) { setSlips(data.payslips); setError(""); } })
      .catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [version, refresh]);
  async function downloadPdf(slip: Payslip) {
    try {
      const { data } = await api.get<Blob>("/payroll/payslips/my/" + slip.id + "/pdf", { responseType: "blob" });
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      link.download = "payslip-" + slip.run.period + ".pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError("Could not download payslip."); }
  }
  return <section className={panel}>
    <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">My payslips</h2>
      <button className={secondary} onClick={() => setRefresh(v => v + 1)}>Refresh payslips</button></div>
    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : !slips.length && <p className="text-sm text-slate-500">No approved payslips yet.</p>}
    {slips.map(slip => <article key={slip.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
      <div><h3 className="font-medium">{slip.run.period}</h3><p className="text-sm text-slate-500">Net pay: {money(slip.netMinor, slip.currency)}</p></div>
      <button className={secondary} onClick={() => downloadPayslip(slip)}>Download payslip</button>
      <button className={secondary} onClick={() => void downloadPdf(slip)}>Download PDF</button>
    </article>)}
    {!!slips.length && <p className="text-xs text-slate-500">Download a printable HTML payslip. It contains private salary information.</p>}
  </section>;
}

export default function Payroll({ canManage, version, onChanged }: { canManage: boolean; version: number; onChanged: () => void }) {
  return <div id="payroll" className="mt-8 space-y-4">
    {canManage && <PayrollAdmin version={version} onChanged={onChanged} />}
    <MyPayslips version={version} />
  </div>;
}
