import { useEffect, useState, type FormEvent } from "react";
import api from "./lib/api";
import axios from "axios";
type Period = {
  id: string;
  start: string;
  end: string;
  status: string;
  reason: string;
  revision: number;
};
type Row = {
  id: string;
  fullName: string;
  own: boolean;
  region: string;
  monthlyCredit: number;
  creditStart: string | null;
  scheduled: number;
  worked: number;
  extra: number | null;
  shifts: Period[];
  timePlans: Period[];
};
function localValue(iso: string) {
  const date = new Date(iso);
  return new Date(+date - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
const stamp = (s: string) => new Date(s).toLocaleString();
const hours = (n: number) => (n / 60).toFixed(2);
export default function Planning({
  edit,
  regions,
}: {
  edit: boolean;
  regions: string[];
}) {
  const [month, select] = useState(() => new Date().toISOString().slice(0, 7));
  const [people, set] = useState<Row[]>([]);
  const [version, refresh] = useState(0);
  const [message, show] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    if (!month) return;
    const c = new AbortController();
    api
      .get<Row[]>("/planning/" + month, { signal: c.signal })
      .then((r) => set(r.data))
      .catch(() => {
        if (!c.signal.aborted) show("Could not load schedule.");
      });
    return () => c.abort();
  }, [month, version]);
  async function post(path: string, data: object) {
    wait(true);
    show("");
    try {
      await api.post("/planning/" + path, data);
      refresh((n) => n + 1);
      show("Saved.");
    } catch (e) {
      show(
        axios.isAxiosError(e)
          ? String(e.response?.data.message ?? "Check the details.")
          : "Unable to save.",
      );
    } finally {
      wait(false);
    }
  }
  function range(
    e: FormEvent<HTMLFormElement>,
    path: string,
    revision?: number,
  ) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    void post(path, {
      ...values,
      revision,
      start: new Date(String(values.start)).toISOString(),
      end: new Date(String(values.end)).toISOString(),
    });
  }
  const list = (
    <label>
      Employee
      <select required name="employeeId">
        <option value="">Choose a person</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.fullName}
          </option>
        ))}
      </select>
    </label>
  );
  const rangeFields = (period?: Period) => (
    <>
      <label>
        From
        <input
          required
          type="datetime-local"
          name="start"
          defaultValue={period && localValue(period.start)}
        />
      </label>
      <label>
        Until
        <input
          required
          type="datetime-local"
          name="end"
          defaultValue={period && localValue(period.end)}
        />
      </label>
      <label>
        Reason or shift name
        <input
          required
          name="reason"
          maxLength={300}
          defaultValue={period?.reason}
        />
      </label>
    </>
  );
  return (
    <section className="panel space-y-4 text-sm">
      <h2 className="text-lg font-semibold">Monthly attendance</h2>
      <label>
        Report month (UTC){" "}
        <input
          type="month"
          value={month}
          onChange={(e) => {
            select(e.target.value);
            set([]);
            show("");
          }}
        />
      </label>
      <p>
        Times display locally. Extra hours compare completed and scheduled hours
        for the month.
      </p>
      {edit && (
        <>
          <details>
            <summary>Schedule a shift</summary>
            <form
              className="work-form mt-4"
              onSubmit={(e) => range(e, "shift")}
            >
              {list}
              {rangeFields()}
              <button disabled={busy}>Schedule</button>
            </form>
          </details>
          <details>
            <summary>Credit earned leave</summary>
            <form
              className="work-form mt-4"
              onSubmit={(e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget);
                void post("credit", {
                  employeeId: v.get("employeeId"),
                  year: Number(month.slice(0, 4)),
                  month: v.get("kind") === "carry" ? 0 : Number(month.slice(5)),
                  days: Number(v.get("days")),
                });
              }}
            >
              {list}
              <label>
                Credit
                <select name="kind">
                  <option>Monthly accrual</option>
                  <option value="carry">
                    Transfer unused days from last year
                  </option>
                </select>
              </label>
              <label>
                Days
                <input type="number" name="days" min="1" max="366" required />
              </label>
              <button disabled={busy || !month}>Post credit for {month}</button>
            </form>
          </details>
        </>
      )}
      {message && <p role="status">{message}</p>}
      {!people.length && <p>No linked profiles to report.</p>}
      {people.map((p) => (
        <details className="border-t pt-3" key={p.id}>
          <summary>
            {p.fullName} · {hours(p.worked)} h worked · {hours(p.scheduled)} h
            scheduled ·{" "}
            {p.extra === null ? "No schedule" : hours(p.extra) + " h extra"}
          </summary>
          {edit && (
            <details className="mt-3">
              <summary>
                Calendar and monthly credits · {p.region || "Workspace"} ·{" "}
                {p.monthlyCredit
                  ? p.monthlyCredit + " days from " + p.creditStart
                  : "Off"}
              </summary>
              <form
                className="work-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void post("region/" + p.id, {
                    region: new FormData(event.currentTarget).get("region"),
                  });
                }}
              >
                <label>
                  Calendar
                  <select key={p.region} name="region" defaultValue={p.region}>
                    <option value="">Workspace</option>
                    {Array.from(new Set([...regions, p.region]))
                      .filter(Boolean)
                      .map((code) => (
                        <option key={code}>{code}</option>
                      ))}
                  </select>
                </label>
                <button disabled={busy}>Assign calendar</button>
              </form>
              <form
                className="work-form"
                key={String(p.creditStart) + p.monthlyCredit}
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  void post("recurrence/" + p.id, {
                    start: form.get("start"),
                    days: Number(form.get("days")),
                  });
                }}
              >
                <label>
                  Start month (UTC)
                  <input
                    required
                    name="start"
                    type="month"
                    defaultValue={p.creditStart ?? month}
                  />
                </label>
                <label>
                  Earned days per month
                  <input
                    required
                    name="days"
                    type="number"
                    min="0"
                    max="31"
                    defaultValue={p.monthlyCredit}
                  />
                </label>
                <button disabled={busy}>Save monthly rule</button>
                <p>
                  Set an earned leave allowance first. Posts once per month
                  through December of the selected year. Set zero to stop. Past
                  months are unchanged.
                </p>
              </form>
            </details>
          )}
          {p.timePlans.map((t) => (
            <div key={t.id} className="py-2">
              {t.status} · {t.reason} · {stamp(t.start)} – {stamp(t.end)}
              {edit && t.status === "SCHEDULED" && (
                <details key={t.revision}>
                  <summary>Edit or cancel shift</summary>
                  <form
                    className="work-form"
                    onSubmit={(event) =>
                      range(event, "shift/" + t.id + "/edit", t.revision)
                    }
                  >
                    {rangeFields(t)}
                    <button disabled={busy}>Save shift</button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Cancel this scheduled shift for " +
                              p.fullName +
                              "?",
                          )
                        )
                          void post("shift/" + t.id + "/cancel", {
                            revision: t.revision,
                          });
                      }}
                    >
                      Cancel shift
                    </button>
                  </form>
                </details>
              )}
              {edit &&
                !p.own &&
                t.status === "PENDING" &&
                ["APPROVED", "REJECTED"].map((status) => (
                  <button
                    disabled={busy}
                    className="ml-3 underline"
                    key={status}
                    onClick={() => post("review/" + t.id, { status })}
                  >
                    {status === "APPROVED" ? "Approve" : "Reject"}
                  </button>
                ))}
            </div>
          ))}
          {p.own &&
            p.shifts.map((t) => (
              <details key={t.id}>
                <summary>
                  Correct {stamp(t.start)} – {stamp(t.end)}
                </summary>
                <form
                  className="work-form"
                  onSubmit={(e) => range(e, "correction/" + t.id)}
                >
                  {rangeFields()}
                  <button disabled={busy}>Request correction</button>
                </form>
              </details>
            ))}
        </details>
      ))}
    </section>
  );
}
