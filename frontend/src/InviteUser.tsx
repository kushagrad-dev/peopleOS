import { motion } from "framer-motion";
import { useMotionEffects } from "./lib/motion";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import api from "./lib/api";

type Invitation = {
  delivered: boolean;
  invitationToken: string;
  invitation: { email: string; expiresAt: string };
};

export default function InviteUser({ role }: { role: string }) {
  const { press, reveal } = useMotionEffects();
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    role: "EMPLOYEE",
  });
  const [result, setResult] = useState<Invitation | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<
    { id: string; email: string; role: string }[]
  >([]);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api
      .get("/auth/invitations", { signal: controller.signal })
      .then((r) => setPending(r.data.invitations))
      .catch(() => {
        if (!controller.signal.aborted) setError("Unable to load invitations");
      });
    return () => controller.abort();
  }, [revision]);
  async function revoke(id: string) {
    if (!window.confirm("Revoke this invitation? Its token will stop working."))
      return;
    setBusy(true);
    try {
      await api.post("/auth/invitations/" + id + "/revoke");
      setRevision((v) => v + 1);
      setError("");
    } catch {
      setError(
        "Unable to revoke this invitation. Refresh the page and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const roles =
    role === "OWNER"
      ? ["EMPLOYEE", "MANAGER", "HR_MANAGER", "ADMIN"]
      : role === "ADMIN"
        ? ["EMPLOYEE", "MANAGER", "HR_MANAGER"]
        : ["EMPLOYEE", "MANAGER"];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { data } = await api.post<Invitation>("/auth/invitations", {
        ...form,
        fullName: form.fullName.trim(),
        email: form.email.trim(),
      });
      setResult(data);
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.message
        : null;
      setError(
        Array.isArray(message)
          ? message.join(", ")
          : typeof message === "string"
            ? message
            : "Could not create invitation.",
      );
    } finally {
      setBusy(false);
    }
  }
  const inputClass =
    "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">
        Invite a team member
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Create an invitation for a new workspace user.
      </p>
      {result ? (
        <motion.div {...reveal} className="mt-4 space-y-3" role="status">
          <p className="text-sm text-slate-700">
            Invitation created for {result.invitation.email}. This token is
            shown only once; share it securely with them. {result.delivered?"Email accepted by the configured mail server.":"Email was not delivered."}
          </p>
          <label className="block text-sm font-medium text-slate-700">
            Invitation token
            <textarea
              readOnly
              value={result.invitationToken}
              rows={2}
              className={inputClass}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          <p className="text-xs text-slate-500">
            Expires {new Date(result.invitation.expiresAt).toLocaleString()}
          </p>
          <button
            type="button"
            className="text-sm font-medium text-indigo-600 hover:underline"
            onClick={() => {
              setResult(null);
              setRevision((v) => v + 1);
              setForm({ fullName: "", email: "", role: "EMPLOYEE" });
            }}
          >
            Done
          </button>
        </motion.div>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-medium text-slate-700">
              Full name
              <input
                required
                maxLength={100}
                value={form.fullName}
                onChange={(event) =>
                  setForm({ ...form, fullName: event.target.value })
                }
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Email
              <input
                required
                type="email"
                maxLength={255}
                value={form.email}
                onChange={(event) =>
                  setForm({ ...form, email: event.target.value })
                }
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Role
              <select
                value={form.role}
                onChange={(event) =>
                  setForm({ ...form, role: event.target.value })
                }
                className={inputClass}
              >
                {roles.map((option) => (
                  <option key={option} value={option}>
                    {option.replace("_", " ")}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          <motion.button
            {...press}
            disabled={busy}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? "Creating..." : "Create invitation"}
          </motion.button>
        </form>
      )}
      {!result && pending.length > 0 && (
        <div className="mt-6 space-y-3">
          <h3 className="font-semibold">Pending invitations</h3>
          {pending.map((i) => (
            <div
              className="flex flex-wrap justify-between gap-2 text-sm"
              key={i.id}
            >
              <span>
                {i.email} · {i.role}
              </span>
              <button
                type="button"
                className="text-red-700"
                disabled={busy}
                onClick={() => void revoke(i.id)}
              >
                Revoke
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
