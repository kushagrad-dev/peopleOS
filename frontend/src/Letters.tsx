import api from "./lib/api";
import { useState, type FormEvent } from "react";
import { createPortal } from "react-dom";

export const field = "block w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2 text-slate-900";
export const primary = "rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50";
export const panel = "space-y-3 rounded-xl border border-slate-200 bg-white p-4";
export const heading = "text-base font-semibold text-slate-900";
export const short = (iso:string) => iso.slice(0,10);
export function display(iso:string) {
  return new Date(iso).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
}
type Props = { company:string; name:string; job:string; joining:string; today:string };
export default function Letters({company,name,job,joining,today}:Props) {
  const [kind,setKind] = useState("Offer letter");
  const [draft,setDraft] = useState("");
  const [help,setHelp]=useState("");
  async function suggest(){
    setHelp("Drafting…");
    const r=await api.post<{template:string|null}>("/assistant/letter",{kind}).catch(()=>null);
    setHelp(r?.data.template||"AI unavailable. Your editable draft is still ready.");
  }
  const offer = kind==="Offer letter";
  function generate(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (key:string)=>String(form.get(key)||"").trim();
    const role=value("position"), start=value("from"), end=value("until"), signer=value("signer");
    if(!role || !signer || (offer && !value("terms"))) { window.alert("Complete all fields before generating."); return; }
    if(!offer && end<start) { setDraft(""); window.alert("End date must follow the start date."); return; }
    const period = offer ? "" : "from "+display(start)+" to "+display(end);
    const text = offer
      ? "Dear "+name+",\n\nWe are pleased to offer you the position of "+role+" at "+company+", starting "+display(start)+".\n\n"+value("terms")+"\n\nPlease confirm your acceptance in writing."
      : kind==="Experience letter"
        ? "To whom it may concern,\n\nThis letter confirms that "+name+" worked at "+company+" as "+role+" "+period+".\n\nWe wish "+name+" every success in the future."
        : "This certifies that "+name+" completed an internship at "+company+" as "+role+" "+period+".\n\nWe appreciate their contribution and wish them success in their career.";
    setDraft(text+"\n\n"+signer+"\n"+company);
  }
  const page = <article className="space-y-6 bg-white p-6 text-slate-900">
    <header className="flex justify-between gap-3 border-b-2 border-indigo-600 pb-5"><strong>{company}</strong><span>{display(today)}</span></header>
    <h3 className="text-2xl font-bold">{kind}</h3>
    <p className="whitespace-pre-wrap break-words leading-7">{draft}</p>
  </article>;
  return <details className={panel}>
    <summary className={heading+" cursor-pointer"}>Letters and certificates</summary>
    <form onSubmit={generate} onChange={()=>{setDraft("");setHelp("")}} className="grid gap-3 sm:grid-cols-2">
      <label>Document type<select className={field} value={kind} onChange={e=>setKind(e.target.value)}>
        <option>Offer letter</option><option>Experience letter</option><option>Internship certificate</option>
      </select></label>
      <label>Position<input required pattern={".*\\S.*"} className={field} name="position" defaultValue={job}/></label>
      <label>Start date<input required className={field} type="date" name="from" defaultValue={joining} max={offer?undefined:today}/></label>
      {offer ? <label>Compensation and terms<textarea required name="terms" className={field}/></label>
        : <label>End date<input required className={field} type="date" name="until" max={today}/></label>}
      <label>Authorised signatory<input required className={field} name="signer"/></label>
      <button className={primary+" self-end"}>Generate preview</button>
    </form>
    {draft && <>
      <label>Review and edit before printing<textarea className={field} rows={8} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
      <button className="text-indigo-700" disabled={help==="Drafting…"} onClick={()=>void suggest()}>Suggest an AI closing</button>
      {help&&<p>{help}</p>}
      {help&&!help.startsWith("AI unavailable")&&help!=="Drafting…"&&<button onClick={()=>{setDraft(d=>d.slice(0,d.lastIndexOf("\n\n"))+"\n\n"+help+d.slice(d.lastIndexOf("\n\n")));setHelp("")}}>Insert before signature</button>}
      {page}
      <button className="mr-3 text-indigo-700" onClick={()=>setDraft("")}>Close preview</button>
      <button className={primary} onClick={()=>window.print()}>Print or save as PDF</button>
      {createPortal(<div id="personnel-print" style={{display:"none"}}>
        <style>{"@media print {body > *:not(#personnel-print){display:none!important} #personnel-print{display:block!important} @page{margin:18mm}}"}</style>
        {page}
      </div>,document.body)}
    </>}
  </details>;
}
