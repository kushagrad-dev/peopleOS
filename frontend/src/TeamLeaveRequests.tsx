import { useInitialRequest } from "./lib/useInitialRequest";
import { useState } from "react";
import axios from "axios";
import api from "./lib/api";

type TeamLeave = {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: string;
  reviewNote: string | null;
  employee: { fullName: string; employeeCode: string; workEmail: string };
};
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

export default function TeamLeaveRequests({
  onChanged,
}: {
  onChanged: () => void;
}) {
  const [leaves, setLeaves] = useState<TeamLeave[]>([]);
  const [ownIds, setOwnIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function load(signal?: AbortSignal) {

    try {
      const [team, mine] = await Promise.all([
        api.get<{ leaves: TeamLeave[] }>("/leaves", { signal }),
        api
          .get<{ leaves: { id: string }[] }>("/leaves/my", { signal })
          .catch((error: unknown) => {
            if (axios.isAxiosError(error) && error.response?.status === 404)
              return { data: { leaves: [] as { id: string }[] } };
            throw error;
          }),
      ]);
      setLeaves(team.data.leaves);
      setOwnIds(mine.data.leaves.map((leave) => leave.id));
      setError("");
    } catch (error) {
      if (signal?.aborted) return;
      setError(messageFor(error, "Unable to load team leave requests."));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useInitialRequest(load);

  async function review(id: string, status: "APPROVED" | "REJECTED") {
    setBusy(id);
    setError("");
    try {
      await api.patch(`/leaves/${id}/review`, {
        status,
        reviewNote: notes[id]?.trim() || undefined,
      });
      setNotes((current) => ({ ...current, [id]: "" }));
      await load();
      onChanged();
    } catch (error) {
      setError(messageFor(error, "Unable to review leave."));
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Team leave requests
          </h2>
          <p className="text-sm text-slate-500">
            Review pending requests. You cannot review your own leave.
          </p>
        </div>
        <button
          type="button"
          disabled={loading || !!busy}
          onClick={() => void load()}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {loading ? (
        <p className="text-sm text-slate-500">Loading requests...</p>
      ) : leaves.length === 0 ? (
        !error && (
          <p className="text-sm text-slate-500">No team leave requests yet.</p>
        )
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {leaves.map((leave) => (
            <article
              key={leave.id}
              className="rounded-lg border border-slate-200 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-medium text-slate-900">
                    {leave.employee.fullName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {leave.employee.employeeCode} · {leave.employee.workEmail}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                  {leave.status}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                {leave.leaveType} · {leave.startDate.slice(0, 10)} to{" "}
                {leave.endDate.slice(0, 10)}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                {leave.reason}
              </p>
              {leave.reviewNote && (
                <p className="mt-2 text-sm text-slate-500">
                  Review note: {leave.reviewNote}
                </p>
              )}
              {leave.status === "PENDING" &&
                (ownIds.includes(leave.id) ? (
                  <p className="mt-3 text-sm text-slate-500">Your request</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    <label className="block text-sm font-medium text-slate-700">
                      Review note (optional)
                      <textarea
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        maxLength={500}
                        rows={2}
                        value={notes[leave.id] || ""}
                        onChange={(e) =>
                          setNotes({ ...notes, [leave.id]: e.target.value })
                        }
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => void review(leave.id, "APPROVED")}
                        className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={!!busy}
                        onClick={() => void review(leave.id, "REJECTED")}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
                      >
                        Reject
                      </button>
                      {busy === leave.id && (
                        <span className="text-sm text-slate-500">
                          Saving...
                        </span>
                      )}
                    </div>
                  </div>
                ))}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
