import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import api from "./lib/api";

const field = "rounded-lg border border-slate-300 p-2 text-sm";
const button = "rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50";
const panel = "space-y-4 rounded-xl border border-slate-200 bg-white p-5";
const types = ["CASUAL", "SICK", "EARNED"];
function errorMessage(error: unknown) {
  const message = axios.isAxiosError(error) ? error.response?.data?.message : undefined;
  return Array.isArray(message) ? message.join(", ") : typeof message === "string" ? message : "Unable to complete the request.";
}
type Balance = { leaveType: string; allowanceDays: number | null; pendingDays: number; approvedDays: number; remainingDays: number | null };
type Person = { id: string; fullName: string; userId: string | null; managerUserId: string | null };
type Notice = { id: string; event: string; createdAt: string; readAt: string | null };

export function LeaveBalances({ version }: { version: number }) {
  const [year, setYear] = useState(() => new Date().getUTCFullYear());
  const [rows, setRows] = useState<Balance[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    api.get<{ balances: Balance[] }>("/leaves/balances/my", { params: { year } })
      .then(({ data }) => { if (active) { setRows(data.balances); setError(""); } })
      .catch(err => { if (active) setError(errorMessage(err)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [year, version]);
  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">My leave balances</h2>
      <label className="flex items-center gap-2 text-sm">Balance year
        <select className={field} value={year} onChange={e => { setLoading(true); setRows([]); setYear(Number(e.target.value)); }}>
          {Array.from({ length: 101 }, (_, i) => i + 2000).map(y => <option key={y}>{y}</option>)}
        </select>
      </label>
    </div>
    <p className="text-sm text-slate-500">Calendar days. Pending requests reserve days; rejected or cancelled requests release them.</p>
    {loading ? <p role="status">Loading balances...</p> : error ? <p className="text-sm text-slate-600">{error}</p> :
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{rows.map(row =>
        <article key={row.leaveType} className="rounded-lg border border-slate-200 p-3">
          <h3 className="text-sm font-medium">{row.leaveType}</h3>
          <p className="mt-2 text-lg font-semibold">{row.remainingDays === null ? (row.leaveType === "UNPAID" ? "No cap" : "Not configured") : row.remainingDays + (row.remainingDays === 1 ? " day left" : " days left")}</p>
          <p className="text-xs text-slate-500">{row.pendingDays} pending · {row.approvedDays} approved{row.allowanceDays !== null && " · " + row.allowanceDays + " allowance"}</p>
        </article>)}</div>}
  </section>;
}

export function LeaveSettings({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [year, setYear] = useState(() => new Date().getUTCFullYear());
  const [type, setType] = useState("CASUAL");
  const [days, setDays] = useState("0");
  const [policies, setPolicies] = useState<Balance[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [managers, setManagers] = useState<Person[]>([]);
  const [employee, setEmployee] = useState("");
  const [manager, setManager] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api.get<{ policies: Balance[] }>("/leaves/policies", { params: { year } })
      .then(({ data }) => { if (active) setPolicies(data.policies); })
      .catch(err => { if (active) setError(errorMessage(err)); });
    api.get<{ employees: Person[]; managers: Person[] }>("/leaves/reporting")
      .then(({ data }) => { if (active) { setPeople(data.employees); setManagers(data.managers); } })
      .catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [year, version]);
  async function save(event: FormEvent, kind: "policy" | "manager") {
    event.preventDefault();
    setError(""); setNotice(""); setBusy(true);
    try {
      if (kind === "policy") {
        await api.patch("/leaves/policies", { year, leaveType: type, allowanceDays: Number(days) });
        setNotice("Leave allowance saved.");
      } else {
        await api.patch("/leaves/reporting/" + employee, { managerUserId: manager || null });
        setNotice("Reporting manager saved.");
      }
      onChanged();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }
  return <section className={panel}>
    <h2 className="text-lg font-semibold">Leave settings</h2>
    <p className="text-sm text-slate-500">Set workspace allowances per calendar year. Unconfigured types are not capped; unpaid leave has no cap.</p>
    <form onSubmit={e => void save(e, "policy")} className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Allowance year<input className={field} type="number" min="2000" max="2100" required value={year} onChange={e => { setPolicies([]); setYear(Number(e.target.value)); }}/></label>
      <label className="grid gap-1 text-sm">Allowance type<select className={field} value={type} onChange={e => setType(e.target.value)}>{types.map(t => <option key={t}>{t}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Allowance days<input className={field} type="number" min="0" max="366" required value={days} onChange={e => setDays(e.target.value)}/></label>
      <button className={button} disabled={busy}>Save allowance</button>
    </form>
    <ul className="flex flex-wrap gap-3 text-sm">{types.map(t => <li key={t} className="rounded-lg bg-slate-50 p-2">{t}: {policies.find(p => p.leaveType === t)?.allowanceDays ?? "Not configured"}</li>)}</ul>
    <form onSubmit={e => void save(e, "manager")} className="flex flex-wrap items-end gap-3 border-t border-slate-200 pt-4">
      <label className="grid gap-1 text-sm">Reporting employee<select className={field} required value={employee} onChange={e => { setEmployee(e.target.value); setManager(people.find(p => p.id === e.target.value)?.managerUserId ?? ""); }}>
        <option value="">Choose employee</option>{people.map(p => <option key={p.id} value={p.id}>{p.fullName}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm">Reporting manager<select className={field} value={manager} onChange={e => setManager(e.target.value)}>
        <option value="">No manager</option>{managers.filter(p => p.id !== employee).map(p => <option key={p.id} value={p.userId!}>{p.fullName}</option>)}
      </select></label>
      <button className={button} disabled={busy || !employee}>Save reporting manager</button>
    </form>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
  </section>;
}

export function LeaveNotifications({ version }: { version: number }) {
  const [items, setItems] = useState<Notice[]>([]);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    let active = true;
    api.get<{ notifications: Notice[] }>("/leaves/notifications").then(({ data }) => {
      if (active) { setItems(data.notifications); setError(""); }
    }).catch(err => { if (active) setError(errorMessage(err)); });
    return () => { active = false; };
  }, [version, refresh]);
  async function read(id: string) {
    setBusy(id);
    try { await api.patch(id === "all" ? "/leaves/notifications/read-all" : "/leaves/notifications/" + id + "/read"); setRefresh(v => v + 1); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(""); }
  }
  return <section id="notifications" className={panel}>
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Leave notifications ({items.filter(n => !n.readAt).length} unread)</h2>
      <button className="text-sm font-medium text-indigo-600" onClick={() => setRefresh(v => v + 1)}>Refresh notifications</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {items.some(n => !n.readAt) && <button disabled={!!busy} className="text-sm font-medium text-indigo-600" onClick={() => void read("all")}>Mark all as read</button>}
    {!items.length && !error && <p className="text-sm text-slate-500">No notifications yet.</p>}
    <ul className="space-y-2">{items.map(n => <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
      <div><p className="text-sm font-medium">Leave request {n.event.toLowerCase()}</p><p className="text-xs text-slate-500">{new Date(n.createdAt).toLocaleString()}</p></div>
      {n.readAt ? <span className="text-xs text-slate-500">Read</span> : <button disabled={!!busy} className="text-sm font-medium text-indigo-600" onClick={() => void read(n.id)}>Mark as read</button>}
    </li>)}</ul>
  </section>;
}
