import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import api from "./lib/api";
import Letters, { display, field, heading, panel, primary, short } from "./Letters";

type FileItem = {id:string; name:string; created:string};
type Exit = {id:string; state:string; note:string; lastDay:string; handover:boolean; access:boolean; settlement:boolean};
type Person = {
  id:string; fullName:string; employeeCode:string; self:boolean; archivedAt:string|null; status:string;
  joiningDate:string|null; jobTitle:string|null; files:FileItem[];
  dates?:{birthday:string|null; probation:string|null};
  assets:{id:string;tag:string;label:string;issued:string;returned:string|null}[];
  exits:Exit[];
};
type Directory = {company:string; today:string; people:Person[]};

function upcoming(data:Directory) {
  const today=short(data.today);
  const entries:{id:string;name:string;day:string;event:string}[]=[];
  for(const p of data.people) {
    if (p.archivedAt || p.status==="EXITED") continue;
    const add=(day:string,event:string)=>{
      if(Date.parse(day)-Date.parse(today)<=30*86400000)
        entries.push({id:p.id,name:p.fullName,day,event});
    };
    if(p.dates?.probation) add(short(p.dates.probation),"Probation review");
    for(const year of [Number(today.slice(0,4)),Number(today.slice(0,4))+1]) {
      const annual=(md:string,event:string)=>{
        const day=year+"-"+md;
        if(day>=today && new Date(day).toISOString().startsWith(day)) add(day,event);
      };
      if(p.dates?.birthday) annual(p.dates.birthday,"Birthday");
      if(p.joiningDate && year>Number(p.joiningDate.slice(0,4))) annual(p.joiningDate.slice(5,10),"Work anniversary");
    }
  }
  return entries.sort((a,b)=>a.day.localeCompare(b.day));
}

export default function Personnel({hr,version}:{hr:boolean;version:number}) {
  const [data,setData]=useState<Directory>();
  const [selected,select]=useState("");
  const [revision,refresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,notify]=useState("");
  useEffect(()=>{
    let active=true;
    const now = Date.now();
    const midnight = window.setTimeout(()=>refresh(v=>v+1),86400000-((now+19800000)%86400000)+1000);
    api.get<Directory>("/personnel").then(r=>{
      if(active) setData(r.data);
    }).catch(()=>{if(active) notify("Unable to load personnel records.");});
    return ()=>{active=false;window.clearTimeout(midnight);};
  },[revision,version]);
  const p=data?.people.find(x=>x.id===selected) ?? data?.people.find(x=>x.self) ?? data?.people[0];
  const base="/personnel/"+p?.id+"/";
  async function save(path:string,body:unknown,message:string,remove=false) {
    setBusy(true);
    try {
      if(remove) await api.delete(base+path);
      else await api.post(base+path,body);
      notify(message);
      refresh(v=>v+1);
    } catch(e) {
      const error=axios.isAxiosError(e) && e.response?.data?.message;
      notify(Array.isArray(error)?error.join(" · "):error || "Could not save. Please refresh.");
    } finally { setBusy(false); }
  }
  async function download(doc:FileItem) {
    try {
      const response=await api.get(base+"files/"+doc.id,{responseType:"blob"});
      const link=document.createElement("a");
      link.href=URL.createObjectURL(response.data);
      link.download=doc.name;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    } catch {notify("Unable to download this file.");}
  }
  function submit(path:string,message:string) {
    return (e:FormEvent<HTMLFormElement>)=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget);
      void save(path,path==="files"?form:Object.fromEntries(form),message);
    };
  }
  const reminders=data?upcoming(data):[];
  const today=data?short(data.today):"";
  const inactive=!!p?.archivedAt || p?.status==="EXITED";
  const open=p?.assets.filter(a=>!a.returned).length ?? 0;
  const pending=data?.people.filter(x=>x.exits.some(e=>e.state==="Pending")) ?? [];
  return <section id="personnel" className="mt-6 space-y-3 text-sm text-slate-700">
    <header className="flex items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">{hr?"Employee records":"My records"}</h2>
      <button onClick={()=>{notify("");refresh(v=>v+1);}} className="text-indigo-700">Refresh records</button>
    </header>
    {message && <p role="status" className="sticky top-1 z-10 rounded-lg bg-indigo-50 p-3 text-indigo-900">{message}</p>}
    <div className={panel}>
      <h3 className={heading}>Reminders · next 30 days</h3>
      {!reminders.length && <p>No upcoming dates.</p>}
      {reminders.map(r=><button disabled={busy} key={r.id+r.event} className="block text-left text-indigo-700" onClick={()=>select(r.id)}>
        {r.day<today?"Overdue · ":""}{display(r.day)} · {r.event} · {r.name}
      </button>)}
      {hr && pending.map(x=><button disabled={busy} key={x.id} className="block text-amber-800" onClick={()=>select(x.id)}>Resignation pending · {x.fullName}</button>)}
    </div>
    {data && !p && <p>No linked employee record.</p>}
    {data && p && <>
      {hr && <label className="block">Employee record<select className={field} value={p.id} disabled={busy} onChange={e=>{select(e.target.value);notify("");}}>
        {data.people.map(x=><option key={x.id} value={x.id}>{x.fullName} · {x.employeeCode}{x.archivedAt?" (archived)":""}</option>)}
      </select></label>}
      <div key={p.id} className="space-y-3">
        {hr && <details className={panel}>
          <summary className={heading+" cursor-pointer"}>Reminder dates</summary>
          <p>Anniversaries use the joining date in the directory. Clear probation after review.</p>
          <form onSubmit={submit("dates","Dates saved.")} className="grid items-end gap-3 sm:grid-cols-3">
            <label>Birthday (MM-DD)<input name="birthday" className={field} placeholder="12-31" defaultValue={p.dates?.birthday||""}/></label>
            <label>Probation ends<input name="probation" type="date" className={field} defaultValue={short(p.dates?.probation||"")}/></label>
            <button className={primary} disabled={busy}>Save dates</button>
          </form>
        </details>}
        <details className={panel}>
          <summary className={heading+" cursor-pointer"}>Documents · {p.files.length}</summary>
          {hr && <form onSubmit={submit("files","PDF saved.")} className="space-y-2">
            <label>Share a PDF with this employee · 2 MiB max<input type="file" accept=".pdf" required name="file" className={field}/></label>
            <button disabled={busy} className={primary}>Upload PDF</button>
          </form>}
          {!p.files.length && <p>No documents shared.</p>}
          {p.files.map(doc=><div key={doc.id} className="flex flex-wrap justify-between gap-2">
            <button className="break-all text-left text-indigo-700" onClick={()=>void download(doc)}>{doc.name} · {display(doc.created)}</button>
            {hr && <button disabled={busy} className="text-red-700" onClick={()=>{if(confirm("Delete "+doc.name+"?")) void save("files/"+doc.id,{},"Document deleted.",true);}}>Delete PDF</button>}
          </div>)}
        </details>
        {hr && <Letters company={data.company} name={p.fullName} job={p.jobTitle||""} joining={short(p.joiningDate||"")} today={today}/>}
        <details className={panel}>
          <summary className={heading+" cursor-pointer"}>Equipment · {open} assigned</summary>
          {hr && !inactive && !p.exits.some(x=>["Accepted","Completed"].includes(x.state)) && <form onSubmit={submit("assets","Asset assigned.")} className="grid items-end gap-3 sm:grid-cols-3">
            <label>Asset tag<input required name="tag" maxLength={40} className={field}/></label>
            <label>Item name<input required name="label" maxLength={100} className={field}/></label>
            <button disabled={busy} className={primary}>Assign asset</button>
          </form>}
          {p.assets.map(a=><div key={a.id} className="flex flex-wrap justify-between gap-2">
            <span>{a.tag} · {a.label} · Issued {display(a.issued)}{a.returned?" · Returned "+display(a.returned):""}</span>
            {hr && !a.returned && <button className="text-indigo-700" disabled={busy} onClick={()=>void save("assets/"+a.id+"/return",{},"Return recorded.")}>Record return</button>}
          </div>)}
        </details>
        <details className={panel}>
          <summary className={heading+" cursor-pointer"}>Resignation and exit checklist</summary>
          {p.self && !inactive && !p.exits.some(x=>x.state!=="Declined") && <form className="space-y-3" onSubmit={e=>{
            e.preventDefault();
            if(confirm("Send this resignation request to HR?")) submit("resign","Resignation submitted.")(e);
          }}>
            <label>Proposed last working day<input type="date" name="lastDay" min={today} required className={field}/></label>
            <label>Note for HR<textarea name="note" maxLength={500} className={field}/></label>
            <button disabled={busy} className={primary}>Submit resignation</button>
          </form>}
          {!p.exits.length && <p>No resignation requests.</p>}
          {p.exits.map(x=><div className="space-y-3 border-t pt-3" key={x.id}>
            <strong>{x.state} · Last day {display(x.lastDay)}</strong><p>{x.note}</p>
            {hr && !p.self && x.state==="Pending" && ["Accepted","Declined"].map(state=>
              <button className={primary+" mr-2"} key={state} disabled={busy} onClick={()=>void save("exits/"+x.id+"/review",{state},"Decision saved.")}>
                {state==="Accepted"?"Accept resignation":"Decline resignation"}
              </button>)}
            {["Accepted","Completed"].includes(x.state) && <>
              <p>Outstanding equipment: {open}. These checks record manual work. They do not change access, payroll or employment status.</p>
              {(["handover","access","settlement"] as const).map((task,i)=><label key={task} className="block">
                <input type="checkbox" checked={x[task]} disabled={busy||!hr||x.state==="Completed"}
                  onChange={e=>void save("exits/"+x.id+"/task",{task,done:e.target.checked},"Exit checklist updated.")}/> {["Handover complete","Access revoked","Settlement confirmed"][i]}
              </label>)}
              {hr && x.state==="Accepted" && <button className={primary} disabled={busy||!!open||!x.handover||!x.access||!x.settlement}
                onClick={()=>void save("exits/"+x.id+"/complete",{},"Exit checklist completed.")}>Complete exit checklist</button>}
            </>}
          </div>)}
        </details>
      </div>
    </>}
  </section>;
}
