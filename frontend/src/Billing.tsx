import { useEffect, useState } from "react";
import axios from "axios";
import api from "./lib/api";

type Plan = "STARTER" | "GROWTH" | "SCALE";
type Summary = {
  testCheckout: boolean; hasCustomer: boolean;
  plan: Plan; entitlement: Plan; status: string; seatsUsed: number; seatLimit: number;
  sandboxEnabled: boolean; plans: { plan: Plan; seatLimit: number }[];
};
const names: Record<Plan, string> = { STARTER: "Starter", GROWTH: "Growth", SCALE: "Scale" };
const message = (error: unknown) => axios.isAxiosError(error) && typeof error.response?.data?.message === "string"
  ? error.response.data.message : "Could not load or update the subscription.";

export default function Billing({ canChange, version, onChanged }: { canChange: boolean; version: number; onChanged: () => void }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api.get<Summary>("/billing").then(({ data }) => {
      if (active) { setSummary(data); setError(""); }
    }).catch(error => { if (active) setError(message(error)); });
    return () => { active = false; };
  }, [version]);

  async function hosted(plan?:Plan){
    setBusy(true);setError("");
    try{
      const {data}=await api.post("/billing/provider/"+(plan?"checkout":"portal"),plan?{plan}:{});
      const target=new URL(data.url);
      if(!["https://billing.stripe.com","https://checkout.stripe.com"].includes(target.origin))throw new Error();
      window.location.assign(target.href);
    }catch{setError("Could not open test billing. Try the subscription portal.");setBusy(false)}
  }
  async function select(plan: Plan) {
    setBusy(true);
    setError("");
    try {
      await api.patch("/billing/sandbox/plan", { plan });
      onChanged();
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <section id="billing" className="space-y-5 rounded-xl border border-slate-200 p-5">
    <div>
      <h2 className="text-xl font-semibold text-slate-900">Subscription</h2>
      <p className="text-sm text-slate-500">Workspace capacity and plan access</p>
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!summary && !error && <p role="status" className="text-sm text-slate-500">Loading subscription…</p>}
    {summary && <>
      <div className="rounded-xl bg-slate-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{names[summary.entitlement]} plan active</h3>
          <span className="text-sm text-slate-600">{summary.status}</span>
        </div>
        <p className="mt-3 text-sm">{summary.seatsUsed} / {summary.seatLimit} employee seats</p>
        <progress aria-label="Employee seat usage" value={Math.min(summary.seatsUsed, summary.seatLimit)} max={summary.seatLimit} className="mt-2 h-2 w-full accent-indigo-600" />
        {summary.seatsUsed >= summary.seatLimit && <p className="mt-2 text-sm text-amber-800">Seat limit reached. Existing employee records stay accessible.</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {summary.plans.map(({ plan, seatLimit }) => <article key={plan} className={"space-y-3 rounded-xl border p-4 " + (summary.entitlement === plan ? "border-indigo-500 bg-indigo-50" : "border-slate-200")}>
          <h3 className="font-semibold">{names[plan]}</h3>
          <p className="text-2xl font-semibold tabular-nums">{seatLimit} <span className="text-sm font-normal text-slate-600">seats</span></p>
          {summary.entitlement === plan ? <p className="text-sm font-medium text-indigo-700">Current entitlement</p> :
            canChange && summary.sandboxEnabled && <button disabled={busy} onClick={() => void select(plan)} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">Select {names[plan]}</button>}
          {summary.testCheckout&&canChange&&plan!=="STARTER"&&summary.entitlement==="STARTER"&&<button disabled={busy} className="action-button" onClick={()=>hosted(plan)}>Test checkout</button>}
        </article>)}
      </div>
      {summary.testCheckout&&summary.hasCustomer&&canChange&&<button className="action-button" disabled={busy} onClick={()=>hosted()}>Manage test subscription and invoices</button>}
      <p className="text-sm text-slate-500">{summary.testCheckout?"Stripe test mode. No real charges.":summary.sandboxEnabled ? "Demo plans only. No charges or real payments." : "Live billing is not connected. Plan changes are unavailable."}</p>
    </>}
  </section>;
}
