import { useEffect, useState } from "react";
import api from "./lib/api";

type Balance = {
  id: string;
  leaveType: string;
  year: number;
  allocatedDays: number;
  usedDays: number;
};
const leaveTypes = ["CASUAL", "SICK", "EARNED"];
import { Year } from "./Time";
type Entry = {
  id: string;
  createdAt: string;
  year: number;
  leaveType: string;
  delta: number;
  remaining: number;
  leaveId: string | null;
};

export default function EmployeeLeaveBalances({
  employeeId,
  employeeName,
  onSaved,
}: {
  employeeId: string;
  employeeName: string;
  onSaved: () => void;
}) {
  const [balances, setBalances] = useState<Balance[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [year, setYear] = useState(() => new Date().getUTCFullYear());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get<{ balances: Balance[]; entries: Entry[] }>(
        `/leaves/balances/employee/${employeeId}?year=${year}`,
      )
      .then(({ data }) => {
        if (!active) return;
        setReady(true);
        setEntries(data.entries.filter((x) => x.year === year));
        setBalances(data.balances.filter((item) => item.year === year));
        setDraft(
          Object.fromEntries(
            data.balances
              .filter((item) => item.year === year)
              .map((item) => [item.leaveType, String(item.allocatedDays)]),
          ),
        );
      })
      .catch(() => {
        if (active) setError("Unable to load leave balances.");
      });
    return () => {
      active = false;
    };
  }, [employeeId, year]);

  async function save(leaveType: string) {
    setBusy(true);
    setError("");
    try {
      const response = await api.post<{
        balance: Balance;
        entry: Entry | null;
      }>(`/leaves/balances/employee/${employeeId}`, {
        leaveType,
        year,
        allowanceDays: Number(draft[leaveType] ?? 0),
      });
      setBalances((current) => [
        ...current.filter((item) => item.leaveType !== leaveType),
        response.data.balance,
      ]);
      const entry = response.data.entry;
      if (entry) setEntries((prev) => [entry, ...prev]);
      onSaved();
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } } })
        .response?.data?.message;
      setError(
        typeof message === "string" ? message : "Unable to save this balance.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="mt-3 w-full rounded-lg border border-indigo-100 bg-indigo-50/50 p-3"
      aria-label={`${employeeName} leave balances`}
    >
      <h4 className="text-sm font-semibold text-slate-900">
        Leave allocation ·{" "}
        <Year
          value={year}
          onYear={(v) => {
            setReady(false);
            setDraft({});
            setYear(v);
            setBalances([]);
            setEntries([]);
            setError("");
          }}
          disabled={busy}
        />
      </h4>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {leaveTypes.map((type) => {
          const existing = balances.find((item) => item.leaveType === type);
          return (
            <div key={type} className="flex items-end gap-2">
              <label className="flex-1 text-xs font-medium text-slate-600">
                {type} · {existing?.usedDays ?? 0} pending or used
                <input
                  type="number"
                  min={existing?.usedDays ?? 0}
                  max="366"
                  step="1"
                  value={draft[type] ?? ""}
                  onChange={(event) =>
                    setDraft({ ...draft, [type]: event.target.value })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
              <button
                type="button"
                disabled={
                  !ready ||
                  busy ||
                  !Number.isInteger(Number(draft[type])) ||
                  Number(draft[type]) > 366 ||
                  Number(draft[type]) < (existing?.usedDays ?? 0) ||
                  draft[type] === undefined ||
                  draft[type] === ""
                }
                onClick={() => void save(type)}
                className="rounded border border-indigo-300 px-2 py-1.5 text-xs font-medium text-indigo-700 disabled:opacity-50"
              >
                Save
              </button>
            </div>
          );
        })}
      </div>
      {entries.length > 0 && (
        <details className="text-xs mt-3 text-slate-700">
          <summary>Recent allocation changes</summary>
          {entries.map((x) => (
            <p key={x.id}>
              {new Date(x.createdAt).toLocaleString()} · {x.leaveType}{" "}
              {x.leaveId ? "approval" : "allocation"} · {x.delta > 0 ? "+" : ""}
              {x.delta} · {x.remaining} remaining
            </p>
          ))}
        </details>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
