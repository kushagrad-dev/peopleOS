import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import api from "./lib/api";
import { readEmployees } from "./importRows";

type Person = { id: string; fullName: string };
type Correction = { id: string; userId: string; start: string; end: string; reason: string; status: string };
type Team = { pending: Correction[]; people: (Person & {
  shift?: { startedAt: string; endedAt: string | null }; minutes: number;
})[] };
const tasks = ["orientation","paperwork","equipment"] as const;
type Workspace = {
  profile: { fullName: string; email: string; preferredName: string; contactPhone: string;
    employee?: { employeeCode: string; jobTitle: string | null } };
  holidays: { day: string; name: string }[];
  employees: (Person & Record<typeof tasks[number],boolean> & {employeeCode: string})[];
};
const button = "rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50";
const input = "block rounded-lg border border-slate-300 p-2 w-full";
const box = "rounded-xl border border-slate-200 bg-white p-4 open:space-y-4";
const title = "cursor-pointer font-semibold text-slate-900";
const stamp = (s: string) => new Date(s).toLocaleString("en-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
});
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
}
export default function Operations({ hr, review, version, changed }: {
  hr: boolean; review: boolean; version: number; changed: () => void;
}) {
  const [day,setDay] = useState(() => new Date(Date.now()+19800000).toISOString().slice(0,10));
  const [workspace,setWorkspace] = useState<Workspace>();
  const [team,setTeam] = useState<Team>();
  const [mine,setMine] = useState<Correction[]>([]);
  const [revision,setRevision] = useState(0);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [rows,setRows] = useState<Awaited<ReturnType<typeof readEmployees>>>([]);
  const reload = () => setRevision(v => v+1);
  useEffect(() => {
    let current = true;
    Promise.all([
      api.get<Workspace>("/operations/workspace"),
      api.get<Correction[]>("/operations/corrections"),
      review && day ? api.get<Team>("/operations/team",{params:{day}}) : undefined,
    ]).then(([w,m,t]) => {
      if (current) { setWorkspace(w.data); setMine(m.data); setTeam(t?.data); }
    }).catch(() => { if (current) setMessage("Could not load workspace. Please refresh."); });
    return () => { current = false; };
  }, [day,review,revision,version]);
  async function save(path: string, data: unknown, success: string) {
    setBusy(true);
    setMessage("");
    try {
      await api.post("/operations/"+path,data);
      setMessage(success);
      if (path === "import") { setRows([]); changed(); }
      reload();
    } catch (e) {
      const detail = axios.isAxiosError(e) && e.response?.data?.message;
      setMessage(Array.isArray(detail) ? detail.join(" · ") : detail || "Update failed. Please refresh.");
    } finally { setBusy(false); }
  }
  const profile = workspace?.profile;
  return <section id="operations" className="mt-4 space-y-3 text-sm text-slate-700">
    <div className="sticky top-2 z-10 flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-2">
      <p role="status" className="font-medium text-indigo-800">{message}</p>
      <button type="button" className="shrink-0 text-indigo-700" onClick={() => {setMessage("");reload();}}>Refresh workspace</button>
    </div>
    <details className={box}>
      <summary className={title}>Correct my attendance</summary>
      <p>Enter the full shift in IST. Approval replaces the shift on the start date or adds a missing one.</p>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => {
        void save("corrections",fields(e),"Correction submitted.");
      }}>
        <label>Shift start<input required type="datetime-local" name="start" className={input}/></label>
        <label>Shift end<input required type="datetime-local" name="end" className={input}/></label>
        <label>Reason<input required minLength={3} maxLength={300} name="reason" className={input}/></label>
        <button disabled={busy} className={button+" self-end"}>Submit correction</button>
      </form>
      {mine.map(c => <p key={c.id}>{stamp(c.start)} – {stamp(c.end)} · <b>{c.status}</b></p>)}
    </details>
    {review && <details className={box} onToggle={e => { if (e.currentTarget.open) reload(); }}>
      <summary className={title}>Team attendance · {team?.pending.length ?? 0} pending corrections</summary>
      {team?.pending.map(c => <div className="space-y-2 rounded-lg bg-indigo-50 p-3" key={c.id}>
        <strong>{team.people.find(p => p.id===c.userId)?.fullName}</strong>
        <p>{stamp(c.start)} – {stamp(c.end)} IST</p><p>{c.reason}</p>
        {["Approved","Rejected"].map(status => <button key={status} disabled={busy} className={button+" mr-2"}
          onClick={() => void save("corrections/"+c.id,{status},"Correction "+status.toLowerCase()+".")}>
          {status==="Approved" ? "Approve correction" : "Reject correction"}</button>)}
      </div>)}
      <label className="block max-w-xs">Shift date (IST)<input className={input} type="date" value={day}
        onChange={e => {setTeam(undefined);setDay(e.target.value);}}/></label>
      {team?.people.length === 0 && <p>No team members assigned.</p>}
      {team?.people.map(p => <div key={p.id} className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-2">
        <b>{p.fullName}</b><span>{p.shift ? stamp(p.shift.startedAt)+" – "+(p.shift.endedAt ? stamp(p.shift.endedAt) : "Active")+" · "+Math.floor(p.minutes/60)+"h "+p.minutes%60+"m" : "No shift recorded"}</span>
      </div>)}
    </details>}
    {profile && <details className={box}>
      <summary className={title}>My profile</summary>
      <p>{[profile.fullName,profile.email,profile.employee?.employeeCode,profile.employee?.jobTitle].filter(Boolean).join(" · ")}</p>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => void save("profile",fields(e),"Profile saved.")}>
        <label>Preferred name<input name="preferredName" maxLength={80} className={input} defaultValue={profile.preferredName}/></label>
        <label>Contact phone<input name="contactPhone" type="tel" maxLength={24} className={input} defaultValue={profile.contactPhone}/></label>
        <button disabled={busy} className={button}>Save my profile</button>
      </form>
    </details>}
    <details className={box}>
      <summary className={title}>Holiday calendar</summary>
      {hr && <form className="flex flex-wrap items-end gap-3" onSubmit={e => void save("holidays",fields(e),"Holiday added.")}>
        <label>Holiday date<input name="day" required type="date" className={input}/></label>
        <label>Holiday name<input name="name" maxLength={80} required className={input}/></label>
        <button disabled={busy} className={button}>Add holiday</button>
      </form>}
      {workspace?.holidays.length===0 && <p>No holidays scheduled.</p>}
      {workspace?.holidays.map(h => <div className="flex justify-between gap-2" key={h.day}>
        <span>{h.day.slice(0,10)} · {h.name}</span>
        {hr && <button disabled={busy} className="text-red-700" onClick={() => {
          if (confirm("Remove "+h.name+"?")) void save("holidays/"+h.day.slice(0,10)+"/remove",{},"Holiday removed.");
        }}>Remove holiday</button>}
      </div>)}
    </details>
    {hr && <details className={box}>
      <summary className={title}>Onboarding checklist</summary>
      {workspace?.employees.length===0 && <p>Add an employee to begin.</p>}
      {workspace?.employees.map(p => <fieldset key={p.id} className="flex flex-wrap gap-4 border-t border-slate-100 pt-2">
        <legend className="font-semibold">{p.fullName} · {p.employeeCode} · {tasks.filter(t=>p[t]).length}/3</legend>
        {tasks.map(task => <label className="capitalize" key={task}><input type="checkbox" checked={p[task]} disabled={busy}
          onChange={e => void save("checklist/"+p.id,{task,done:e.target.checked},"Checklist saved.")}/> {task}</label>)}
      </fieldset>)}
    </details>}
    {hr && <details className={box}>
      <summary className={title}>Import employees</summary>
      <p>CSV or Excel (.xlsx, first worksheet) · up to 100 employees · 500 KB. Use these column headers in order. Job title is optional.</p>
      <code className="block break-all">employeeCode,fullName,workEmail,jobTitle</code>
      <input type="file" aria-label="Employee file" accept=".csv,.xlsx" disabled={busy} className={input} onChange={async e => {
        const file = e.target.files?.[0];
        setRows([]);setMessage("");
        if (!file) return;
        setBusy(true);
        try { setRows(await readEmployees(file)); }
        catch (err) { setMessage(err instanceof Error ? err.message : "Invalid file."); }
        finally { setBusy(false); }
      }}/>
      {rows.length>0 && <>
        <ul className="max-h-56 overflow-auto">{rows.map((r,i)=><li key={i}>{Object.values(r).join(" · ")}</li>)}</ul>
        <p>Creates directory records only. Invitations are separate.</p>
        <button disabled={busy} className={button} onClick={() => void save("import",{rows},rows.length+(rows.length===1 ? " employee imported." : " employees imported."))}>Import {rows.length} {rows.length===1 ? "record" : "records"}</button>
      </>}
    </details>}
  </section>;
}
