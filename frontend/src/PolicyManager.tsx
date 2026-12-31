import { useInitialRequest } from "./lib/useInitialRequest";
import { useState, type FormEvent } from "react";
import api from "./lib/api";
import axios from "axios";

type Policy = { id: string; title: string; content: string };
const field = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export default function PolicyManager({ onChanged }: { onChanged: () => void }) {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  async function load(signal?: AbortSignal) {
    try { setPolicies((await api.get<{ policies: Policy[] }>("/assistant/policies", { signal })).data.policies); }
    catch { if (signal?.aborted) return; setError("Unable to load policies."); }
  }
  useInitialRequest(load);
  function clear() { setEditing(null); setTitle(""); setContent(""); }
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const body = { title: title.trim(), content: content.trim() };
      if (editing) await api.patch("/assistant/policies/" + editing, body);
      else await api.post("/assistant/policies", body);
      clear(); await load(); onChanged();
    } catch (err) {
      const message = axios.isAxiosError(err) ? err.response?.data?.message : null;
      setError(typeof message === "string" ? message : "Unable to save policy.");
    } finally { setBusy(false); }
  }
  async function archive(policy: Policy) {
    if (!window.confirm("Archive " + policy.title + "? It will no longer appear in assistant answers.")) return;
    setBusy(true); setError("");
    try { await api.patch("/assistant/policies/" + policy.id + "/archive"); clear(); await load(); onChanged(); }
    catch { setError("Unable to archive policy."); }
    finally { setBusy(false); }
  }
  return (
    <section className="mt-6 rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold text-slate-900">Published policies</h3>
      <p className="mt-1 text-sm text-slate-500">Add employee-visible policy text only. Do not include private employee or payroll information.</p>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <p className="text-sm mt-2">Up to five scanned PDF pages can be read in English on this device. Verify each page before publishing.</p>
      {progress && <p role="status">{progress}</p>}
      <label className="block mt-4 text-sm">Import for review (PDF, Markdown or plain text)
        <input className={field} type="file" disabled={busy} accept=".pdf,.txt,.md" onChange={async e=>{
          const file=e.target.files?.[0];e.target.value="";
          if(!file || (content && !window.confirm("Replace the draft text?")))return;
          setBusy(true);setError("");
          try{
            const {readPolicy}=await import("./lib/policyImport");
            setContent(await readPolicy(file,setProgress));
            if(!title)setTitle(file.name.replace(/\.[^.]+$/,"").slice(0,160));
          }catch{setError("Use a readable PDF, TXT or Markdown file up to 3 MB, 40 pages and 12,000 characters.")}
          finally{setProgress("");setBusy(false)}
        }}/>
      </label>
      <form onSubmit={save} className="mt-4 space-y-3">
        <label className="block text-sm font-medium">Policy title
          <input disabled={busy} className={field} required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">Policy text
          <textarea disabled={busy} className={field} rows={5} required maxLength={12000} value={content} onChange={e => setContent(e.target.value)} />
        </label>
        <div className="flex gap-2">
          <button disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{editing ? "Save policy changes" : "Publish policy"}</button>
          {editing && <button type="button" onClick={clear} disabled={busy} className="rounded-lg border px-3 py-2 text-sm">Cancel edit</button>}
        </div>
      </form>
      {policies.length ? <ul className="mt-4 divide-y rounded-lg border border-slate-200">
        {policies.map(policy => <li key={policy.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
          <span className="text-sm font-medium">{policy.title}</span>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => { setEditing(policy.id); setTitle(policy.title); setContent(policy.content); }} className="text-sm text-indigo-700">Edit policy</button>
            <button type="button" disabled={busy} onClick={() => void archive(policy)} className="text-sm text-slate-600">Archive policy</button>
          </div>
        </li>)}
      </ul> : <p className="mt-3 text-sm text-slate-500">No published policies yet.</p>}
    </section>
  );
}
