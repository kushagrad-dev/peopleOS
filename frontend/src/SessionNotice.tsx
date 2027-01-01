import { useEffect, useState } from "react";
import { expireSession, refreshSession } from "./lib/api";

export default function SessionNotice() {
  const [warning, setWarning] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let last = Date.now();
    const tick = () => {
      const elapsed = Date.now() - last;
      if (elapsed >= 30 * 60000) expireSession();
      else setWarning(elapsed >= 27 * 60000);
    };
    const activity = () => { last = Date.now(); setWarning(false); };
    const interval = window.setInterval(tick, 5000);
    window.addEventListener("peopleos:activity", activity);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("peopleos:activity", activity);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  if (!warning) return null;
  return <aside role="alert" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-lg">
    <strong>Your session will expire soon.</strong>
    <p>Save your work or extend your session. Unsaved changes will be lost at sign-out.</p>
    <button className="mt-2 rounded-lg bg-slate-900 px-4 py-3 font-medium text-white" disabled={busy}
      onClick={async () => {
        setBusy(true);
        try { await refreshSession(); } catch { expireSession(); } finally { setBusy(false); }
      }}>{busy ? "Checking session…" : "Stay signed in"}</button>
  </aside>;
}
