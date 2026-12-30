import {useState,useEffect} from "react";
import api from "./lib/api";
import {primary,panel,field,heading} from "./Letters";

function Notices(){
 return <details className="text-sm text-slate-600">
 <summary className="cursor-pointer">Private beta · privacy and terms</summary>
 <p className="my-2">Use synthetic records only. Your workspace stores profile, attendance, leave, document, payroll preview and expense data in PostgreSQL. Access depends on role. Feedback goes to your workspace owner. Contact your workspace owner for corrections, access and deletion requests.</p>
 <p>When enabled, email addresses and messages go to Resend. Opt-in AI questions and excerpts or letter types go to OpenAI. Stripe handles test checkout. Do not submit real payment details or sensitive information.</p>
 <p className="mt-2">Only use a workspace you are authorised to access. Keep credentials private. Review generated text and pay calculations before relying on them. Payments, final settlements and access removal remain manual. This private preview may change or be withdrawn.</p>
 </details>
}
export function Welcome({tenantId,email,start}:{tenantId:string;email:string;start:()=>void}){
 const [msg,set]=useState("");
 async function request(){
   try{await api.post("/recovery/request",{tenantId:tenantId.trim(),email:email.trim()});set("If eligible, check your email for a 15-minute code.")}
   catch{set("Check the workspace ID and email. Recovery requires a configured mail provider.")}
 }
 return <div className="my-5 space-y-3 text-sm">
 <details className="rounded-xl bg-indigo-50 p-4 text-indigo-950">
 <summary className="cursor-pointer font-semibold">Explore PeopleOS · plans and pricing</summary>
 <p className="my-3">Run attendance, leave, expenses and employee records in one workspace.</p>
 <ul className="space-y-2"><li>Starter · 50 seats · Free during beta</li><li>Growth · 250 seats · 14-day trial, then Starter unless upgraded</li><li>Scale · 1,000 seats · Preview only</li></ul>
 <p className="my-3">No live charges. Test pricing appears in hosted checkout when configured.</p>
 <button className={primary} onClick={start}>Create your workspace</button>
 </details>
 <Notices/>
 <details>
 <summary className="cursor-pointer font-medium text-indigo-700">Forgot password?</summary>
 <p className="py-2">Enter your workspace ID and email in the sign-in fields below first.</p>
 <button className="font-medium text-indigo-700" onClick={()=>void request()}>Request reset code</button>
 <form className="mt-2 space-y-2" onSubmit={async e=>{
  e.preventDefault();const form=e.currentTarget;
  try{await api.post("/recovery/reset",{tenantId:tenantId.trim(),...Object.fromEntries(new FormData(form))});form.reset();set("Password changed. Sign in below.")}
  catch{set("Check your code, workspace and new password.")}
 }}>
 <input aria-label="Recovery code" className={field} name="code" required placeholder="Recovery code"/>
 <input aria-label="New password" className={field} name="password" required minLength={10} maxLength={72} type="password" autoComplete="new-password" placeholder="New password (10 or more characters)"/>
 <button className={primary}>Reset password</button></form>
 <p role="status">{msg}</p></details></div>
}
type Info={config?:{logo?:string;trialEnd?:string;paidThrough?:string};checkoutEnabled:boolean;feedback:{id:string;message:string}[]};
export function WorkspaceTools({owner,changed}:{owner:boolean;changed:()=>void}){
 const [data,setData]=useState<Info>(),[msg,set]=useState(""),[rev,reload]=useState(0),[busy,lock]=useState(false);
 useEffect(()=>{let current=true;api.get<Info>("/launch").then(r=>{if(current)setData(r.data)}).catch(()=>{if(current)set("Settings unavailable.")});return ()=>{current=false}},[rev]);
 async function post(path:string,body:object={}){
   lock(true);
   try{const result=await api.post("/launch/"+path,body);
     if(path==="checkout"){window.location.assign(result.data.url);return}
     reload(v=>v+1);set(path==="feedback"?"Feedback received.":"Workspace updated.");if(path==="trial"||path==="sync")changed();
   }catch{set("Unable to complete this action. Check the configuration and try again.")}
   finally{lock(false)}
 }
 return <div className="mt-5 space-y-3 text-sm">
 {data?.config?.logo&&<img className="h-14 max-w-48 object-contain" src={data.config.logo} alt="Company logo"/>}
 <details className={panel} id="setup">
 <summary className={heading+" cursor-pointer"}>{owner?"Workspace setup and feedback":"Workspace feedback"}</summary>
 {owner&&<>
 <ol className="list-inside list-decimal space-y-2">
 <li><a href="#people">Create a department and add employees</a></li>
 <li><a href="#operations">Import records or complete onboarding tasks</a></li>
 <li><a href="#leave">Set leave allowances and reporting managers</a></li>
 <li><a href="#desk">Review attendance and expenses</a></li></ol>
 <label className="block">Company logo · PNG under 58 KB
 <input className={field} type="file" accept="image/png" disabled={busy} onChange={e=>{
   const file=e.target.files?.[0];if(!file)return;
   if(file.type!=="image/png"||file.size>58000){set("Choose a PNG under 58 KB.");return}
   const reader=new FileReader();reader.onload=()=>void post("logo",{logo:reader.result});reader.readAsDataURL(file);
 }}/></label>
 {data?.config?.logo&&<button onClick={()=>void post("logo",{logo:""})}>Remove logo</button>}
 <div className="flex flex-wrap gap-3">
 {data?.config?.trialEnd?<span>Growth trial ends {new Date(data.config.trialEnd).toLocaleDateString("en-IN")}</span>:
 data&&!data.config?.paidThrough&&<button className={primary} disabled={busy} onClick={()=>void post("trial")}>Start 14-day Growth trial</button>}
 {data?.checkoutEnabled&&<>
 <button className={primary} disabled={busy} onClick={()=>void post("checkout")}>Growth test checkout</button>
 <button disabled={busy} onClick={()=>void post("sync")}>Sync test subscription</button></>}
 </div>
 {data?.feedback.map(x=><p className="break-words rounded-lg bg-slate-50 p-2" key={x.id}>{x.message}</p>)}
 </>}
 <form className="space-y-2" onSubmit={e=>{e.preventDefault();void post("feedback",Object.fromEntries(new FormData(e.currentTarget)))}}>
 <label>Feedback for workspace owner<textarea name="message" required className={field} minLength={3} maxLength={600}/></label>
 <button disabled={busy} className={primary}>Send feedback</button></form>
 <p role="status">{msg}</p><Notices/>
 </details></div>
}
