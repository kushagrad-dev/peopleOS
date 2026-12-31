import { useEffect, useState } from "react";
import api from "./lib/api";

type AuditEvent = {
  id: string;
  actorId: string;
  entityId: string;
  entityType: string;
  action: string;
  changedFields: string[];
  createdAt: string;
};

export default function AuditLog({ version }: { version: number }) {
  const [next, setNext] = useState<string|null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.get<{ events: AuditEvent[];next:string|null }>("/audit").then(({ data }) => {
      if (active) { setEvents(data.events);setNext(data.next); setError(""); }
    }).catch(() => {
      if (active) { setEvents([]); setError("Unable to load audit history."); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [version, refresh]);

  return (
    <section id="audit" className="mt-10 border-t border-slate-200 pt-8">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-slate-900">Audit history</h2>
        <button type="button" disabled={loading} onClick={() => { setLoading(true); setRefresh(n => n + 1); }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50">
          Refresh audit history
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-500">Workspace changes, newest first. Up to 100 per page.</p>
      {loading ? <p role="status" className="mt-4 text-sm text-slate-500">Loading audit history...</p>
        : error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>
        : !events.length ? <p className="mt-4 text-sm text-slate-500">No audit events yet.</p>
        : <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
          {events.map(event => (
            <li key={event.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-slate-900">{event.entityType} · {event.action.replaceAll("_", " ")}</p>
                <time dateTime={event.createdAt} className="text-xs text-slate-500">{new Date(event.createdAt).toLocaleString()}</time>
              </div>
              <p className="mt-1 text-sm text-slate-600">Changed fields: {event.changedFields.join(", ") || "New record"}</p>
              <p className="break-all text-xs text-slate-500">Record: {event.entityId}</p>
              <p className="break-all text-xs text-slate-500">Actor: {event.actorId}</p>
            </li>
          ))}
        </ul>}
      {next && !loading && !error && <button className="mt-4 underline" onClick={async()=>{
        setLoading(true);
        try {
          const {data}=await api.get<{events:AuditEvent[];next:string|null}>("/audit",{params:{before:next}});
          setEvents(old=>[...old,...data.events]);setNext(data.next);
        }catch {setError("Unable to load older events.");} finally {setLoading(false);}
      }}>Load older changes</button>}
    </section>
  );
}
