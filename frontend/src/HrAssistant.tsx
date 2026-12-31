import { useEffect, useState, type FormEvent } from "react";
import { Sparkles } from "lucide-react";
import axios from "axios";
import api from "./lib/api";
import PolicyManager from "./PolicyManager";

type Evidence = { revision: number; id: string; title: string; excerpt: string };
type Answer = { quotaReached?: boolean; answer: string; sources: Evidence[]; mode: string };
type Settings = { enabled: boolean; configured: boolean };
type Draft = { id: string; leaveType: string; startDate: string; endDate: string; reason: string; expiresAt: string };
type Summary = { summary: { status: string; count: number }[] } | { employees: number; departments: number; pendingLeaves: number };
const original = { leaveType: "CASUAL", startDate: "", endDate: "", reason: "" };
const field = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
const button = "rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const secondary = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50";
function errorText(error: unknown) {
  const message = axios.isAxiosError(error) ? error.response?.data?.message : null;
  return Array.isArray(message) ? message.join(", ") : typeof message === "string" ? message : "Unable to complete the action. Try again.";
}

export default function HrAssistant({ role, onSubmitted }: { role: string; onSubmitted: () => void }) {
  const HR = ["OWNER", "ADMIN", "HR_MANAGER"].includes(role);
  const [history,remember]=useState<{question:string;answer:Answer}[]>([]);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [settings, setSettings] = useState<Settings>({ enabled: false, configured: false });
  const [useModel, setUseModel] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [form, setForm] = useState(original);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api.get<Settings>("/assistant/settings").then(({ data }) => { if (active) setSettings(data); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  async function run(action: string, work: () => Promise<void>) {
    setBusy(action); setError(""); setNotice("");
    try { await work(); } catch (err) { setError(errorText(err)); }
    finally { setBusy(""); }
  }

  function ask(event: FormEvent) {
    event.preventDefault();
    setAnswer(null);
    void run("ask", async () => {
      const reply=(await api.post<Answer>("/assistant/ask", { question: question.trim(), useModel })).data;
      setAnswer(reply);setUseModel(false);
      remember(old=>[{question,answer:reply},...old].slice(0,15));
    });
  }
  function read(kind: "my-leave" | "team-summary") {
    setSummary(null);
    void run("read", async () => { setSummary((await api.get<Summary>("/assistant/" + kind)).data); });
  }
  function preview(event: FormEvent) {
    event.preventDefault();
    void run("draft", async () => {
      setDraft((await api.post<{ draft: Draft }>("/assistant/drafts", form)).data.draft);
      setNotice("Draft ready. No leave request has been submitted.");
    });
  }
  function resolveDraft(action: "confirm" | "discard") {
    if (!draft) return;
    void run(action, async () => {
      await api.patch("/assistant/drafts/" + draft.id + "/" + action);
      setDraft(null); setForm(original);
      setNotice(action === "confirm" ? "Leave request submitted for review." : "Draft discarded.");
      if (action === "confirm") onSubmitted();
    });
  }

  return (
    <section id="assistant" className="mt-10 border-t border-slate-200 pt-8 space-y-5">
      <div className="flex items-center gap-2"><Sparkles size={21} className="text-indigo-600" /><h2 className="text-xl font-semibold">HR assistant</h2></div>
      <p className="text-sm text-slate-600">Ask about published company policies, check approved read tools, or prepare a leave request for your own confirmation.</p>
      {role === "OWNER" && <div className="rounded-lg border border-slate-200 p-3 text-sm">
        <label className="flex gap-2 items-center"><input type="checkbox" checked={settings.enabled} disabled={!!busy || !settings.configured}
          onChange={e => {
            const enabled = e.target.checked;
            if (enabled && !window.confirm("Allow optional external AI synthesis of employee-visible policy excerpts and questions?")) return;
            void run("settings", async () => { setSettings((await api.patch<Settings>("/assistant/settings", { enabled })).data); setUseModel(false); });
          }} /> Allow optional AI synthesis</label>
        <p className="mt-1 text-xs text-slate-500">{settings.configured ? "Only opt-in questions and policy excerpts are sent to the AI provider." : "AI synthesis is not configured on the server. Policy search still works."}</p>
      </div>}
      <form onSubmit={ask} className="space-y-3 rounded-xl border border-slate-200 p-4">
        <label className="block text-sm font-medium">Policy question
          <input className={field} required maxLength={600} placeholder="What is our leave policy?" value={question} onChange={e => setQuestion(e.target.value)} />
        </label>
        {settings.enabled && settings.configured && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={useModel} onChange={e => setUseModel(e.target.checked)} /> Use external AI summary for this question (avoid private information)</label>}
        <button disabled={!!busy} className={button}>{busy === "ask" ? "Searching..." : "Ask HR assistant"}</button>
      </form>
      {!!history.length&&<details className="text-sm"><summary>Recent questions on this page</summary>
        {history.map((row,i)=><button className="block py-2 text-left underline" type="button" key={i} onClick={()=>{setQuestion(row.question);setAnswer(row.answer)}}>{row.question}</button>)}
        <button type="button" onClick={()=>{remember([]);setAnswer(null);setQuestion("")}}>Clear history</button></details>}
      {answer && <div aria-live="polite" className="space-y-3 rounded-xl bg-slate-50 p-4">
        <p className="text-xs font-medium text-indigo-700">{answer.mode === "generated" ? "AI-generated summary — verify against sources" : "Policy search — source excerpts"}</p>
        {answer.quotaReached&&<p>Monthly AI limit reached. Showing policy excerpts.</p>}
        <p className="whitespace-pre-wrap text-sm text-slate-800">{answer.answer}</p>
        {answer.sources.map(source => <article key={source.id} className="rounded-lg border border-slate-200 bg-white p-3"><h3 className="font-medium text-slate-900">{source.title}</h3><small>Revision {source.revision}</small><p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{source.excerpt}</p></article>)}
      </div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondary} disabled={!!busy} onClick={() => read("my-leave")}>My leave summary</button>
        {HR && <button className={secondary} disabled={!!busy} type="button" onClick={()=>run("report", async()=>{
          const {data}=await api.get<Summary>("/assistant/team-summary");
          const content=Object.entries(data).map(([key,value])=>key+","+value).join("\n");
          const link=document.createElement("a");
          link.href=URL.createObjectURL(new Blob(["Metric,Count\n"+content],{type:"text/csv"}));
          link.download="hr-summary.csv";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
        })}>Export HR summary</button>}
        {HR && <button type="button" className={secondary} disabled={!!busy} onClick={() => read("team-summary")}>Team summary</button>}
      </div>
      {summary && <dl className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-3">
        {("summary" in summary ? summary.summary.map(item => [item.status, item.count] as const) : Object.entries(summary)).map(([label, value]) => <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="font-semibold">{value}</dd></div>)}
        {"summary" in summary && !summary.summary.length && <p className="text-sm text-slate-500">No leave requests yet.</p>}
      </dl>}
      <div className="rounded-xl border border-slate-200 p-4">
        <h3 className="font-semibold">Prepare a leave request</h3>
        {!draft ? <form onSubmit={preview} className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Draft leave type<select className={field} value={form.leaveType} onChange={e => setForm({ ...form, leaveType: e.target.value })}>{["CASUAL", "SICK", "EARNED", "UNPAID"].map(type => <option key={type}>{type}</option>)}</select></label>
          <label className="text-sm font-medium">Draft start date<input className={field} type="date" required value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} /></label>
          <label className="text-sm font-medium">Draft end date<input className={field} type="date" required min={form.startDate} value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} /></label>
          <label className="text-sm font-medium">Draft reason<input className={field} required maxLength={1000} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /></label>
          <button disabled={!!busy} className={button}>Preview leave request</button>
        </form> : <div className="mt-3 space-y-3 rounded-lg bg-indigo-50 p-3">
          <h4 className="font-medium">Review before submitting</h4>
          <p className="text-sm">{draft.leaveType} · {draft.startDate.slice(0,10)} to {draft.endDate.slice(0,10)}</p>
          <p className="break-words text-sm">{draft.reason}</p>
          <p className="text-xs text-slate-600">Expires {new Date(draft.expiresAt).toLocaleTimeString()}. This request will remain pending until reviewed.</p>
          <div className="flex gap-2"><button type="button" disabled={!!busy} className={button} onClick={() => resolveDraft("confirm")}>Confirm and submit leave</button><button type="button" disabled={!!busy} className={secondary} onClick={() => resolveDraft("discard")}>Discard draft</button></div>
        </div>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
      {HR && <PolicyManager onChanged={() => setAnswer(null)} />}
    </section>
  );
}
