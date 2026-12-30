import {useState,useEffect} from "react";
import api from "./lib/api";
import {panel,primary,field,heading} from "./Letters";

type Data={claims:{id:string;self:boolean;name:string;spent:string;description:string;amount:number;status:string}[];
 stats?:{corrections:number;exits:number;reviews:number;employees:number;present:number;leave:number;missing:number;pendingLeave:number;pendingExpenses:number;payroll?:number;stage?:string;holidays:{day:string;name:string}[]}};
const money=(n:number)=>"₹"+(n/100).toLocaleString("en-IN",{minimumFractionDigits:2});
export default function Desk({version}:{version:number}){
 const today=new Date(Date.now()+19800000).toISOString().slice(0,10);
 const [month,setMonth]=useState(today.slice(0,7)),[data,setData]=useState<Data>(),[rev,setRev]=useState(0);
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState("");
 useEffect(()=>{
   let active=true;
   api.get<Data>("/desk",{params:{month}}).then(r=>{if(active)setData(r.data)}).catch(()=>{if(active)setMsg("Refresh to retry.")});
   return ()=>{active=false};
 },[month,version,rev]);
 const s=data?.stats;
 async function save(path:string,body:unknown,form?:HTMLFormElement){
   setBusy(true);
   try{await api.post("/desk/expenses"+path,body);if(body instanceof FormData)setMonth(String(body.get("spent")).slice(0,7));
     form?.reset();setMsg("Expense saved.");setRev(v=>v+1);
   }catch{setMsg("Check the expense details or refresh to see its latest status.");}finally{setBusy(false)}
 }
 async function receipt(id:string){
   try{const r=await api.get("/desk/expenses/"+id,{responseType:"blob"});
   const a=document.createElement("a");a.href=URL.createObjectURL(r.data);a.download="receipt.pdf";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
   catch{setMsg("Receipt unavailable.")}
 }
 function report(){
   if(!data)return;
   const rows=[["Date","Employee","Expense","INR","Status"],...data.claims.map(c=>[c.spent.slice(0,10),c.name,c.description,(c.amount/100).toFixed(2),c.status])];
   if(s)rows.push([],["Month","Net payroll INR","Stage"],[month,s.payroll===undefined?"":(s.payroll/100).toFixed(2),s.stage||"No run"]);
   const csv=rows.map(r=>r.map(x=>'"'+String(x).replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(",")).join("\r\n");
   const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="PeopleOS-"+month+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 return <section id="desk" className={panel+" mt-6 text-sm"}>
 <div className="flex flex-wrap items-center justify-between gap-3"><h2 className={heading}>{s?"Founder dashboard":"My expenses"}</h2>
 <button onClick={()=>setRev(v=>v+1)}>Refresh desk</button></div>
 {s&&<>
 <div className="rounded-xl bg-indigo-50 p-4"><b>Daily briefing · {today}</b>
 <p>{s.pendingLeave+s.pendingExpenses+s.corrections+s.exits} pending requests across the workspace. {s.reviews} probation reviews due by next week.</p>
 <a href="#operations" className="text-indigo-700">{s.corrections} attendance corrections</a> · <a href="#personnel" className="text-indigo-700">{s.exits} resignations</a></div>
 <p>Today in India · {s.employees} employees</p>
 {[["Present",s.present],["On leave",s.leave],["No punch or leave",s.missing]].map(([label,n])=><div key={label} className="grid grid-cols-2 items-center"><span>{label} · {n}</span><progress className="w-full accent-indigo-600" max={s.employees||1} value={n}/></div>)}
 <p>Pending across all months · {s.pendingLeave} leave requests · {s.pendingExpenses} expenses</p>
 <p>Upcoming holidays · {s.holidays.map(h=>h.day.slice(0,10)+" "+h.name).join(" · ")||"None scheduled"}</p>
 </>}
 <div className="flex flex-wrap gap-3"><label>Report month <input type="month" value={month} onChange={e=>{if(e.target.value){setData(undefined);setMonth(e.target.value)}}}/></label>
 <button disabled={!data} className="text-indigo-700" onClick={report}>Download monthly CSV</button></div>
 {s&&<p>Net payroll · {s.payroll===undefined?"No run":money(s.payroll)+" · "+s.stage}</p>}
 <p>Approved expenses · {money(data?.claims.filter(c=>c.status==="Approved").reduce((n,c)=>n+c.amount,0)||0)}</p>
 <details><summary className="cursor-pointer font-semibold">Submit expense</summary>
 <form className="grid gap-3 py-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void save("",new FormData(e.currentTarget),e.currentTarget)}}>
 <label>Expense description<input required className={field} name="description" minLength={2} maxLength={140}/></label>
 <label>Amount in INR<input required className={field} type="number" min=".01" step=".01" name="amount"/></label>
 <label>Expense date<input required className={field} type="date" max={today} name="spent"/></label>
 <label>Receipt PDF · 2 MiB<input required className={field} type="file" name="receipt" accept=".pdf"/></label>
 <button className={primary} disabled={busy}>Submit for reimbursement</button></form></details>
 <p role="status">{msg}</p>
 {data?.claims.map(c=><div key={c.id} className="flex flex-wrap gap-3 border-t py-2">
 <span>{c.spent.slice(0,10)} · {c.name} · {c.description} · {money(c.amount)} · {c.status}</span>
 <button className="text-indigo-700" onClick={()=>void receipt(c.id)}>Receipt</button>
 {s&&!c.self&&c.status==="Pending"&&["Approved","Rejected"].map(status=><button disabled={busy} key={status} className={primary} onClick={()=>void save("/"+c.id,{status})}>{status==="Approved"?"Approve expense":"Reject expense"}</button>)}
 </div>)}</section>
}
