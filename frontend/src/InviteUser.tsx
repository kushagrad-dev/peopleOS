import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import api from "./lib/api";

type Invitation = {
  invitationToken: string;
  invitation: { email: string; expiresAt: string };
};

export default function InviteUser({ role }: { role: string }) {
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    role: "EMPLOYEE",
  });
  const [result, setResult] = useState<Invitation | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
        <div className="mt-4 space-y-3" role="status">
          <p className="text-sm text-slate-700">
            Invitation created for {result.invitation.email}. This token is
            shown only once; share it securely with them. No email is sent
            automatically.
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
              setForm({ fullName: "", email: "", role: "EMPLOYEE" });
            }}
          >
            Done
          </button>
        </div>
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
          <button
            disabled={busy}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? "Creating..." : "Create invitation"}
          </button>
        </form>
      )}
    </section>
  );
}
