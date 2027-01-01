import Brand from "./Brand";
import * as motion from "framer-motion/m";
import { useMotionEffects } from "./lib/motion";
import { useState } from "react";
import axios from "axios";
import api from "./lib/api";

type Props = {
  onBack: () => void;
  onCreated: (user: { tenantId: string; email: string }) => void;
};
const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export default function CreateWorkspace({ onBack, onCreated }: Props) {
  const { press, reveal } = useMotionEffects();
  const [form, setForm] = useState({
    name: "",
    slug: "",
    fullName: "",
    email: "",
    password: "",
    confirm: "",
  });
  const [created, setCreated] = useState<{
    tenantId: string;
    email: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(loading) return;
    setError("");
    if (form.password !== form.confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const payload = {
        name: form.name,
        slug: form.slug,
        fullName: form.fullName,
        email: form.email,
        password: form.password,
      };
      const response = await api.post<{
        tenant: { id: string };
        owner: { email: string };
      }>("/tenants", payload);
      setCreated({
        tenantId: response.data.tenant.id,
        email: response.data.owner.email,
      });
      setForm({
        name: "",
        slug: "",
        fullName: "",
        email: "",
        password: "",
        confirm: "",
      });
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.message
        : null;
      setError(
        Array.isArray(message)
          ? message.join(", ")
          : typeof message === "string"
            ? message
            : "Could not create the workspace.",
      );
    } finally {
      setLoading(false);
    }
  }
  if (created)
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <motion.section
          key="created"
          {...reveal}
          className="w-full max-w-md rounded-2xl bg-white p-8 shadow"
        >
          <div className="mb-5"><Brand /></div>
          <h1 className="text-2xl font-bold">Workspace created</h1>
          <p className="mt-4 text-sm text-slate-600">
            Your company ID is {created.tenantId}. Continue to sign in with your
            owner account.
          </p>
          <motion.button
            {...press}
            type="button"
            onClick={() => onCreated(created)}
            className="mt-6 rounded-lg bg-indigo-600 px-4 py-2 text-white"
          >
            Continue to sign in
          </motion.button>
        </motion.section>
      </main>
    );

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <motion.section
        {...reveal}
        className="w-full max-w-md rounded-2xl bg-white p-8 shadow"
      >
        <div className="mb-5"><Brand /></div>
        <h1 className="text-2xl font-bold">Create your workspace</h1>
        <p className="mt-2 text-sm text-slate-600">
          Set up your company and owner account.
        </p>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">
            Company name
            <input
              className={inputClass}
              required
              maxLength={100}
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Company slug
            <input
              className={inputClass}
              required
              maxLength={50}
              pattern="[a-z0-9-]+"
              value={form.slug}
              onChange={(e) => update("slug", e.target.value)}
            />
          </label>
          <p className="text-xs text-slate-500">
            Use lowercase letters, numbers and hyphens.
          </p>
          <label className="block text-sm font-medium">
            Your name
            <input
              className={inputClass}
              required
              maxLength={100}
              autoComplete="name"
              value={form.fullName}
              onChange={(e) => update("fullName", e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Email
            <input
              className={inputClass}
              type="email"
              required
              maxLength={255}
              autoComplete="email"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              className={inputClass}
              type="password"
              required
              minLength={12}
              maxLength={72}
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
            />
            <span className="text-sm text-slate-600">Use a unique passphrase with at least 12 characters and up to 72 UTF-8 bytes.</span>
          </label>
          <label className="block text-sm font-medium">
            Confirm password
            <input
              className={inputClass}
              type="password"
              required
              minLength={12}
              maxLength={72}
              autoComplete="new-password"
              value={form.confirm}
              onChange={(e) => update("confirm", e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          <motion.button
            {...press}
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50"
          >
            {loading ? "Creating..." : "Create workspace"}
          </motion.button>
          <button
            type="button"
            onClick={onBack}
            className="w-full text-sm text-indigo-600"
          >
            Back to sign in
          </button>
        </form>
      </motion.section>
    </main>
  );
}
