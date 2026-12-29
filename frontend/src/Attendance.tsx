import { useCallback, useEffect, useRef, useState } from "react";
import api from "./lib/api";

type Shift = { day: string; startedAt: string; endedAt: string | null; minutes: number };
type History = { today: string; shifts: Shift[] };
const time = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
});
const date = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
});

export default function Attendance() {
  const [data, setData] = useState<History>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const response = await api.get<History>("/attendance/me");
      if (id === request.current) {
        setData(response.data);
        setError("");
      }
    } catch {
      if (id === request.current) setError("Could not refresh attendance. Retry to check your status.");
    }
  }, []);

  useEffect(() => {
    if (busy) return;
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    return () => { request.current++; window.clearInterval(timer); };
  }, [load, busy]);

  const latest = data?.shifts[0];
  const active = latest?.endedAt === null;
  const finished = !!latest && !active && latest.day === data?.today;

  async function record() {
    setBusy(true);
    try {
      await api.post(active ? "/attendance/clock-out" : "/attendance/clock-in");
      setData(undefined);
    } catch {
      setError("Could not confirm the change. Checking your current shift…");
      window.alert("Attendance update could not be confirmed. Check the refreshed shift before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="attendance" className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">My attendance</h2>
          <p className="text-sm text-slate-600">One shift per day · India Standard Time</p>
        </div>
        <button type="button" disabled={busy || (!error && (!data || finished))}
          onClick={() => void (error ? load() : record())}
          className="rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white disabled:opacity-60">
          {busy ? "Saving…" : error ? "Retry" : !data ? "Loading…" : active ? "Clock out" : finished ? "Completed today" : "Clock in"}
        </button>
      </div>
      <p role="status" className="mt-3 text-sm text-slate-600">
        {error || (data && (active ? "On shift · Time updates every minute" : finished ? "Clocked out" : "No active shift"))}
      </p>
      {data && data.shifts.length > 0 && (
        <ul aria-label="Last seven shifts" className="mt-3 divide-y divide-slate-100">
          {data.shifts.map(s => (
            <li key={s.day} className="flex flex-wrap justify-between gap-2 py-3 text-sm text-slate-700">
              <strong>{date.format(new Date(s.day))}</strong>
              <span>{time.format(new Date(s.startedAt))} – {s.endedAt ? time.format(new Date(s.endedAt)) : "In progress"}</span>
              <span className="font-medium tabular-nums">{Math.floor(s.minutes / 60)}h {s.minutes % 60}m</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
