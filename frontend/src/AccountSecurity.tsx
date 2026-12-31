import { useEffect, useState, type FormEvent } from "react";
import api from "./lib/api";
import axios from "axios";
const field =
  "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2";
const button =
  "rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:opacity-50";
type Security = {
  overview?: {administrators:number;enrolled:number;activeSessions:number;alerts:number;legacy:number;scannerConfigured:boolean};
  owner?:boolean; privilegedMfa?:boolean;
  emailNotices?:boolean;
  otherSessions: number;
  enabled: boolean;
  configured: boolean;
  recoveryCodes: number;
};
export default function AccountSecurity() {
  const [status, setStatus] = useState<Security>();
  const [secret, setSecret] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api
      .get<Security>("/auth/security", { signal: controller.signal })
      .then((r) => setStatus(r.data))
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Unable to load security settings.");
      });
    return () => controller.abort();
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const action = form.name;
    const values = action==="require-mfa" ? {password:new FormData(form).get("password"),required:!status?.privilegedMfa} : Object.fromEntries(new FormData(form));
    setError("");
    setBusy(true);
    try {
      const { data } = await api.post("/auth/security/" + action, values);
      form.reset();
      if(action==="require-mfa" && status) setStatus({...status,...data});
      if (action === "setup") setSecret(data.secret);
      if (action === "sign-out-others" && status)
        setStatus({ ...status, otherSessions: 0 });
      if (action === "confirm" || action === "codes") {
        setCodes(data.codes);
        setSecret("");
        setStatus({
          ...status,
          emailNotices:status?.emailNotices,
          otherSessions: action === "codes" ? (status?.otherSessions ?? 0) : 0,
          enabled: true,
          configured: true,
          recoveryCodes: data.codes.length,
        });
      }
      if (action === "password") window.location.reload();
    } catch (err) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      setError(
        typeof msg === "string" ? msg : "Check your entries and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-sm">
      <h2 className="text-lg font-semibold">Account security</h2>
      {status?.overview && <section aria-label="Workspace security" className="space-y-3 border-b pb-4">
        <h3 className="font-semibold text-lg">Workspace security</h3>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Admins with MFA",status.overview.enrolled+" / "+status.overview.administrators],
            ["Active sessions",status.overview.activeSessions],
            ["Sign-in alerts · 24h",status.overview.alerts],
            ["Legacy records",status.overview.legacy],
          ].map(([label,value])=><div key={label} className="rounded-lg bg-slate-50 p-3"><dt>{label}</dt><dd className="text-xl font-semibold">{value}</dd></div>)}
        </dl>
        <p>Attachment scanner {status.overview.scannerConfigured?"configured. Each file requires a successful scan.":"unconfigured. Enable scanning before using employee documents."}</p>
        {status.overview.legacy>0 && <p>Rotate legacy records into encrypted storage.</p>}
      </section>}
      {status?.enabled ? (
        <p>
          Two-step sign-in is on. You have {status.recoveryCodes} recovery codes
          left.
        </p>
      ) : (
        status?.configured &&
        (secret ? (
          <form name="confirm" onSubmit={submit} className="space-y-3">
            <p>
              Add this setup key to your authenticator app within 10 minutes.
              Choose a time-based code.
            </p>
            <code className="block break-all rounded bg-slate-100 p-3">
              {secret}
            </code>
            <label className="block">
              Authenticator code
              <input
                className={field}
                required
                name="code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
              />
            </label>
            <button disabled={busy} className={button}>
              Verify and enable
            </button>
            <button
              type="button"
              className="ml-4"
              onClick={() => setSecret("")}
            >
              Start over
            </button>
          </form>
        ) : (
          <details>
            <summary>Set up two-step sign-in</summary>
            <form name="setup" onSubmit={submit} className="mt-3 space-y-3">
              <p>
                Use an authenticator app and save your recovery codes. Enabling
                this signs out your other devices.
              </p>
              <label className="block">
                Current password
                <input
                  name="password"
                  className={field}
                  required
                  type="password"
                  autoComplete="current-password"
                />
              </label>
              <button disabled={busy} className={button}>
                Get setup key
              </button>
            </form>
          </details>
        ))
      )}
      {status?.owner && status.enabled && (
        <form name="require-mfa" onSubmit={submit} className="space-y-2 border-t pt-4">
          <h3 className="font-semibold">Workspace two-step sign-in</h3>
          <p>Owners, administrators and HR managers {status.privilegedMfa ? "must enroll before accessing workspace data." : "can currently choose whether to enroll."}</p>
          <label>Confirm your password<input className={field} name="password" type="password" autoComplete="current-password" required /></label>
          <button className={button} disabled={busy}>{status.privilegedMfa ? "Make enrollment optional" : "Require enrollment"}</button>
        </form>
      )}
      {!!status?.otherSessions && (
        <form name="sign-out-others" onSubmit={submit} className="space-y-2">
          <p>Other active sessions · {status.otherSessions}</p>
          <button disabled={busy} className={button}>
            Sign out other sessions
          </button>
        </form>
      )}
      {status?.enabled && !codes.length && (
        <details>
          <summary>Replace recovery codes</summary>
          <form name="codes" className="mt-3 space-y-3" onSubmit={submit}>
            <p>
              All earlier codes will stop working. Save the new set immediately.
            </p>
            <label className="block">
              Current password
              <input
                name="password"
                className={field}
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <label className="block">
              Authenticator or recovery code
              <input
                name="code"
                className={field}
                required
                autoComplete="one-time-code"
              />
            </label>
            <button disabled={busy} className={button}>
              Replace all recovery codes
            </button>
          </form>
        </details>
      )}
      {codes.length > 0 && (
        <div role="status" className="space-y-3">
          <p>
            Save these codes now. Each works once to sign in or reset your
            password.
          </p>
          <pre className="overflow-auto rounded bg-slate-50 p-3">
            {codes.join("\n")}
          </pre>
          <button className={button} onClick={() => setCodes([])}>
            I saved my codes
          </button>
        </div>
      )}
      <details>
        <summary>Change password</summary>
        <form name="password" onSubmit={submit} className="mt-3 space-y-3">
          <label className="block">
            Current password
            <input
              name="password"
              required
              type="password"
              autoComplete="current-password"
              className={field}
            />
          </label>
          <label className="block">
            New password
            <input
              name="newPassword"
              required
              minLength={12}
              maxLength={72}
              type="password"
              autoComplete="new-password"
              className={field}
            />
          </label>
          <button className={button} disabled={busy}>
            Change password and sign out everywhere
          </button>
        </form>
      </details>
      {status&&<label className="flex gap-2 items-center text-sm">
        <input type="checkbox" checked={!!status.emailNotices} disabled={busy} onChange={async e=>{
          setBusy(true);
          try{const {data}=await api.post("/auth/security/notices",{emailNotices:e.target.checked});setStatus({...status,...data})}
          catch{setError("Could not save notification preference.")}finally{setBusy(false)}
        }}/>Email leave decisions and a daily reminder for unread notices
      </label>}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
