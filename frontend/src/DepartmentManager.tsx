import Disclosure from "./Disclosure";
import { useState, type FormEvent } from "react";
import axios from "axios";
import api from "./lib/api";

type Department = { id: string; name: string };
type Props = {
  departments: Department[];
  loading: boolean;
  onChanged: () => Promise<void>;
};

export default function DepartmentManager({
  departments,
  loading,
  onChanged,
}: Props) {
  const [editing, setEditing] = useState<Department | null>(null);
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function start(department?: Department) {
    setEditing(department ?? null);
    setName(department?.name ?? "");
    setError("");
    setOpen(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a department name.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (editing)
        await api.patch(`/departments/${editing.id}`, { name: trimmed });
      else await api.post("/departments", { name: trimmed });
      setOpen(false);
      await onChanged();
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.message
        : undefined;
      setError(
        Array.isArray(message)
          ? message.join(", ")
          : typeof message === "string"
            ? message
            : "Unable to save department. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="mt-8 border-t border-slate-200 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Departments</h2>
          <p className="text-sm text-slate-500">
            Organize your employees by department
          </p>
        </div>
        <button
          type="button"
          onClick={() => start()}
          disabled={loading || saving}
          className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Add department
        </button>
      </div>
      <Disclosure open={open}>
        <form
          onSubmit={save}
          className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
        >
          <h3 className="font-semibold text-slate-900">
            {editing ? "Edit department" : "New department"}
          </h3>
          <label className="mt-3 block text-sm font-medium text-slate-700">
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </label>
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {error}
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={saving}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      </Disclosure>
      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Loading departments...</p>
      ) : departments.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No departments yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
          {departments.map((department) => (
            <li
              key={department.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <span className="text-sm text-slate-900">{department.name}</span>
              <button
                type="button"
                onClick={() => start(department)}
                disabled={saving}
                className="text-sm font-medium text-indigo-600 disabled:opacity-50"
              >
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
