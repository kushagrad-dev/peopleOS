import { useInitialRequest } from "./lib/useInitialRequest";
import Disclosure from "./Disclosure";
import { useState, type FormEvent } from "react";
import axios from "axios";
import api from "./lib/api";

type Leave = {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: string;
  reviewNote: string | null;
};
const emptyForm = {
  leaveType: "CASUAL",
  startDate: "",
  endDate: "",
  reason: "",
};
const fieldClass =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100";

function messageFor(error: unknown, fallback: string) {
  const message = axios.isAxiosError(error)
    ? error.response?.data?.message
    : undefined;
  return Array.isArray(message)
    ? message.join(", ")
    : typeof message === "string"
      ? message
      : fallback;
}

export default function MyLeaveRequests({
  onChanged,
}: {
  onChanged: () => void;
}) {
  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [formError, setFormError] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState(emptyForm);

  async function load(signal?: AbortSignal) {
    try {
      const response = await api.get<{ leaves: Leave[] }>("/leaves/my", { signal });
      setLeaves(response.data.leaves);
      setLoadError("");
    } catch (error) {
      if (signal?.aborted) return;
      setLoadError(messageFor(error, "Unable to load your leave requests."));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useInitialRequest(load);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (form.startDate > form.endDate) {
      setFormError("Start date cannot be after end date.");
      return;
    }
    if (!form.reason.trim()) {
      setFormError("Enter a reason.");
      return;
    }
    setBusy("submit");
    setFormError("");
    try {
      await api.post("/leaves", { ...form, reason: form.reason.trim() });
      setOpen(false);
      setForm(emptyForm);
      setLoading(true);
      await load();
      onChanged();
    } catch (error) {
      setFormError(messageFor(error, "Unable to submit leave."));
    } finally {
      setBusy("");
    }
  }

  async function cancel(id: string) {
    setBusy(id);
    setActionError("");
    try {
      await api.patch(`/leaves/${id}/cancel`);
      setLoading(true);
      await load();
      onChanged();
    } catch (error) {
      setActionError(messageFor(error, "Unable to cancel leave."));
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            My leave requests
          </h2>
          <p className="text-sm text-slate-500">
            Request time off and track your decisions.
          </p>
        </div>
        <button
            type="button"
            disabled={loading || !!busy}
            onClick={() => {
                setLoading(true);
                void load().then(onChanged);
            }}
            className="text-sm font-medium text-indigo-600 disabled:opacity-50"
        >
            Refresh
        </button>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => {
            setOpen(!open);
            setFormError("");
          }}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {open ? "Close" : "Request leave"}
        </button>
      </div>
      <Disclosure open={open}>
        <form
          onSubmit={submit}
          className="grid gap-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-2"
        >
          <label className="text-sm font-medium text-slate-700">
            Leave type
            <select
              className={fieldClass}
              value={form.leaveType}
              onChange={(e) => setForm({ ...form, leaveType: e.target.value })}
            >
              {["CASUAL", "SICK", "EARNED", "UNPAID"].map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">
            Start date
            <input
              className={fieldClass}
              type="date"
              required
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            End date
            <input
              className={fieldClass}
              type="date"
              required
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          </label>
          <label className="text-sm font-medium text-slate-700 sm:col-span-2">
            Reason
            <textarea
              className={fieldClass}
              required
              maxLength={1000}
              rows={3}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </label>
          {formError && (
            <p role="alert" className="text-sm text-red-600 sm:col-span-2">
              {formError}
            </p>
          )}
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={!!busy}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {busy === "submit" ? "Submitting..." : "Submit request"}
            </button>
          </div>
        </form>
      </Disclosure>
      {loadError && (
        <p role="alert" className="text-sm text-red-600">
          {loadError}
        </p>
      )}
      {actionError && (
        <p role="alert" className="text-sm text-red-600">
          {actionError}
        </p>
      )}
      {loading ? (
        <p className="text-sm text-slate-500">Loading requests...</p>
      ) : (
        !loadError &&
        (leaves.length === 0 ? (
          <p className="text-sm text-slate-500">No leave requests yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {leaves.map((leave) => (
              <article
                key={leave.id}
                className="rounded-lg border border-slate-200 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-medium text-slate-900">
                    {leave.leaveType}
                  </h3>
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                    {leave.status}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {leave.startDate.slice(0, 10)} to {leave.endDate.slice(0, 10)}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                  {leave.reason}
                </p>
                {leave.reviewNote && (
                  <p className="mt-2 text-sm text-slate-500">
                    Review note: {leave.reviewNote}
                  </p>
                )}
                {leave.status === "PENDING" && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => void cancel(leave.id)}
                    className="mt-3 text-sm font-medium text-indigo-600 disabled:opacity-50"
                  >
                    {busy === leave.id ? "Cancelling..." : "Cancel request"}
                  </button>
                )}
              </article>
            ))}
          </div>
        ))
      )}
    </section>
  );
}
