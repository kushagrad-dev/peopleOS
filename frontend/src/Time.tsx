import Planning from "./Planning";
import { motion } from "framer-motion";
import { useMotionEffects } from "./lib/motion";
import { useState, useEffect } from "react";
import api from "./lib/api";
type Shift = {
  id: string;
  start: string;
  end: string | null;
  employee?: { fullName: string; employeeCode: string };
};
type Attendance = { linked: boolean; shifts: Shift[] };
type Calendar = {
  region: string;
  workingDays: number[];
  holidays: string[];
  revision: number;
};
const card =
  "rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm";
const primary =
  "rounded-lg bg-indigo-600 text-white font-medium px-4 py-2 text-sm disabled:opacity-50";
const yearNow = new Date().getUTCFullYear();
export function Year({
  value,
  onYear,
  disabled,
}: {
  value: number;
  onYear: (year: number) => void;
  disabled: boolean;
}) {
  return (
    <select
      aria-label="Calendar year"
      className="border rounded-lg px-2 py-1 bg-white text-sm"
      value={value}
      disabled={disabled}
      onChange={(e) => onYear(Number(e.target.value))}
    >
      {Array.from({ length: 81 }, (_, i) => (
        <option key={i}>{2020 + i}</option>
      ))}
    </select>
  );
}
function History({ shifts }: { shifts: Shift[] }) {
  return (
    <ol className="divide-y divide-slate-100 max-h-80 overflow-auto">
      {shifts.length ? (
        shifts.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-center justify-between py-2 gap-2 text-sm text-slate-600"
          >
            {row.employee && (
              <strong className="text-slate-900">
                {row.employee.fullName} · {row.employee.employeeCode}
              </strong>
            )}
            <span>
              {new Date(row.start).toLocaleString()} –{" "}
              {row.end ? new Date(row.end).toLocaleString() : "In progress"}
            </span>
            {row.end && (
              <span>
                {Math.floor(
                  (Date.parse(row.end) - Date.parse(row.start)) / 60000,
                )}{" "}
                min
              </span>
            )}
          </li>
        ))
      ) : (
        <li className="text-sm text-slate-500">No shifts recorded yet.</li>
      )}
    </ol>
  );
}
function WorkCalendar({
  year,
  edit,
  region,
  published,
}: {
  year: number;
  edit: boolean;
  region: string;
  published: () => void;
}) {
  const { press, reveal } = useMotionEffects();
  const [data, set] = useState<Calendar>();
  const [date, setDate] = useState("");
  const [busy, working] = useState(false);
  const [notice, show] = useState("");
  const url =
    "/time/calendar/" + year + "?region=" + encodeURIComponent(region);
  useEffect(() => {
    let active = true;
    api
      .get<Calendar>(url)
      .then((r) => {
        if (active) set(r.data);
      })
      .catch(() => {
        if (active) show("Could not load calendar.");
      });
    return () => {
      active = false;
    };
  }, [url]);
  async function save() {
    if (!data) return;
    working(true);
    try {
      const { workingDays, holidays, revision } = data;
      const saved = await api.post<Calendar>(url, {
        workingDays,
        holidays,
        revision,
      });
      set(saved.data);
      published();
      show(
        "Published for new requests. Pending requests keep their original days.",
      );
    } catch {
      show("Could not publish. Refresh to check for other changes.");
    } finally {
      working(false);
    }
  }
  return (
    <>
      {data && (
        <fieldset disabled={!edit || busy} className="space-y-4">
          <legend className="text-sm text-slate-600">
            {region || data.region || "Workspace"} · Working days ·{" "}
            {data.revision ? "Revision " + data.revision : "Default calendar"}
          </legend>
          <div className="flex gap-2 flex-wrap">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
              (label, i) => {
                const included = data.workingDays.includes(i);
                return (
                  <motion.button
                    {...press}
                    key={i}
                    aria-pressed={included}
                    onClick={() => {
                      show("");
                      set({
                        ...data,
                        workingDays: included
                          ? data.workingDays.filter((d) => d !== i)
                          : [...data.workingDays, i],
                      });
                    }}
                    className={
                      "rounded-lg text-sm font-medium px-3 py-2 " +
                      (included
                        ? "bg-indigo-100 text-indigo-800"
                        : "bg-slate-100 text-slate-600")
                    }
                  >
                    {label}
                  </motion.button>
                );
              },
            )}
          </div>
          <h3 className="text-sm font-semibold">Holidays</h3>
          {edit && (
            <div className="flex gap-2 flex-wrap">
              <input
                aria-label="Holiday date"
                type="date"
                min={year + "-01-01"}
                max={year + "-12-31"}
                className="rounded border px-2 py-1"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
              <button
                className="text-sm text-indigo-700 disabled:text-slate-500"
                disabled={
                  !date.startsWith(year + "-") || data.holidays.includes(date)
                }
                onClick={() => {
                  set({ ...data, holidays: [...data.holidays, date].sort() });
                  setDate("");
                  show("");
                }}
              >
                Add date
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-2 text-sm text-slate-600">
            {data.holidays.length
              ? data.holidays.map((day) => (
                  <span className="bg-slate-50 p-2 rounded" key={day}>
                    {day}{" "}
                    {edit && (
                      <button
                        aria-label={"Remove " + day}
                        onClick={() => {
                          show("");
                          set({
                            ...data,
                            holidays: data.holidays.filter((v) => v !== day),
                          });
                        }}
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))
              : "No holidays scheduled."}
          </div>
          {edit && (
            <motion.button
              {...press}
              className={primary}
              disabled={!data.workingDays.length || !!date}
              onClick={save}
            >
              Publish calendar
            </motion.button>
          )}
        </fieldset>
      )}
      <p role="status" className="text-sm text-slate-600">
        {notice && (
          <motion.span key={notice} {...reveal} className="block">
            {notice}
          </motion.span>
        )}
      </p>
    </>
  );
}
export default function Time({ edit, team }: { edit: boolean; team: boolean }) {
  const { press } = useMotionEffects();
  const [error, show] = useState("");
  const [region, setRegion] = useState("");
  const [regions, setRegions] = useState<string[]>([]);
  const [calendarVersion, reloadRegions] = useState(0);
  useEffect(() => {
    if (!edit) return;
    const controller = new AbortController();
    api
      .get<string[]>("/time/regions", { signal: controller.signal })
      .then((r) => setRegions(r.data))
      .catch(() => {
        if (!controller.signal.aborted) show("Could not load regions.");
      });
    return () => controller.abort();
  }, [edit, calendarVersion]);
  const [mine, setMine] = useState<Attendance>();
  const [rows, update] = useState<Shift[]>([]);
  const [year, select] = useState(yearNow);
  const [version, reload] = useState(0);
  const [busy, working] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<Attendance>("/time/attendance"),
      team ? api.get<Attendance>("/time/team") : null,
    ])
      .then(([self, others]) => {
        if (active) {
          setMine(self.data);
          update(others?.data.shifts ?? []);
        }
      })
      .catch(() => {
        if (active) show("Could not load attendance.");
      });
    return () => {
      active = false;
    };
  }, [version, team]);
  const open = mine?.shifts.find((s) => !s.end);
  async function toggle() {
    working(true);
    show("");
    try {
      await api.post(
        "/time/attendance/" + (open ? open.id + "/end" : "start"),
        {},
      );
    } catch {
      show("Could not record the change. Check your latest shift.");
    } finally {
      reload((n) => n + 1);
      working(false);
    }
  }
  return (
    <div className="space-y-5">
      {error && <p role="alert">{error}</p>}
      {mine?.linked && (
        <section className={card}>
          <div className="flex justify-between items-center">
            <h2 className="font-semibold text-lg">My attendance</h2>
            <motion.button
              {...press}
              className={primary}
              disabled={busy}
              onClick={toggle}
            >
              {open ? "Clock out" : "Clock in"}
            </motion.button>
          </div>
          <History shifts={mine.shifts} />
        </section>
      )}
      <Planning regions={regions} edit={edit} key={version} />
      {team && (
        <section className={card}>
          <div className="flex justify-between">
            <h2 className="font-semibold text-lg">
              {edit ? "Workspace" : "Team"} attendance
            </h2>
            <button
              className="text-sm text-indigo-700"
              onClick={() => reload((n) => n + 1)}
            >
              Refresh
            </button>
          </div>
          <p className="text-sm text-slate-500">
            Latest 100 shifts in your local time
          </p>
          <History shifts={rows} />
        </section>
      )}
      <section className={card}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-lg">Work calendar</h2>
          <Year value={year} onYear={select} disabled={false} />
        </div>
        {edit && (
          <form
            className="work-form"
            onSubmit={(event) => {
              event.preventDefault();
              setRegion(
                String(
                  new FormData(event.currentTarget).get("code"),
                ).toUpperCase(),
              );
            }}
          >
            <label>
              Region code
              <input
                name="code"
                list="calendar-regions"
                pattern="[a-zA-Z0-9\-]{1,24}"
                maxLength={24}
                placeholder="Blank for workspace"
              />
              <datalist id="calendar-regions">
                {regions.map((code) => (
                  <option key={code} value={code} />
                ))}
              </datalist>
            </label>
            <button>Open calendar</button>
            <p>
              Publish a regional calendar, then assign it in Monthly attendance.
              Years without a published region use the workspace calendar.
            </p>
          </form>
        )}
        <WorkCalendar
          year={year}
          edit={edit}
          region={region}
          key={year + region}
          published={() => reloadRegions((n) => n + 1)}
        />
      </section>
    </div>
  );
}
