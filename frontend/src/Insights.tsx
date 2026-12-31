import { useRef, useState } from "react";
import { Search, Sun, Moon, X } from "lucide-react";
import { motion } from "framer-motion";
import { useMotionReduced } from "./lib/motion";

export type Person = {
  id: string;
  fullName: string;
  employeeCode: string;
  status: string;
  jobTitle: string | null;
  department: { name: string } | null;
  manager: { id: string; fullName: string } | null;
};

export function Tools({
  dark,
  toggle,
  pages,
  people,
}: {
  dark: boolean;
  toggle: () => void;
  pages: { key: string; title: string }[];
  people: Person[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, search] = useState("");
  const options = [
    ...pages,
    ...people.map((p) => ({
      key: "people/" + p.id,
      title:
        p.fullName +
        " · " +
        p.employeeCode +
        " · " +
        (p.department?.name ?? "Unassigned"),
    })),
  ].filter((p) => p.title.toLowerCase().includes(query.toLowerCase().trim()));
  return (
    <>
      <button
        aria-label="Search workspace"
        className="flex items-center gap-2 rounded-lg border border-slate-200 p-2"
        onClick={() => {
          search("");
          dialog.current?.showModal();
        }}
      >
        <Search size={17} />
        <span className="hidden md:inline">Search</span>
      </button>
      <button aria-label="Dark mode" aria-pressed={dark} onClick={toggle}>
        {dark ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      <dialog
        ref={dialog}
        className="m-auto w-[min(92vw,32rem)] rounded-2xl bg-white p-5 shadow-xl backdrop:bg-slate-950/50"
        aria-label="Workspace search"
      >
        <div className="flex gap-3">
          <input
            aria-label="Search pages and people"
            placeholder="Find a page or person"
            className="flex-1 rounded-lg border p-3"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <div className="mt-3 max-h-80 overflow-auto">
          {options.slice(0, 30).map((o) => (
            <a
              key={o.key}
              href={"#" + o.key}
              onClick={() => dialog.current?.close()}
              className="block rounded-lg p-3 hover:bg-indigo-50"
            >
              {o.title}
            </a>
          ))}
          {!options.length && <p>No matches found.</p>}
        </div>
      </dialog>
    </>
  );
}

export function Insights({
  people,
  counts,
  hr,
}: {
  people: Person[];
  counts: { status: string; _count: number }[];
  hr: boolean;
}) {
  const [mode, select] = useState(hr ? "Departments" : "Leave");
  const reduced = useMotionReduced();
  const totals = new Map<string, number>();
  if (mode === "Leave") counts.forEach((r) => totals.set(r.status, r._count));
  else
    for (const p of people) {
      const label =
        mode === "Managers"
          ? (p.manager?.fullName ?? "No manager")
          : (p.department?.name ?? "Unassigned");
      if (p.status !== "EXITED")
        totals.set(label, (totals.get(label) ?? 0) + 1);
    }
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  return (
    <section className="panel">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-lg font-semibold">
          {mode === "Leave" ? "Leave requests by status" : "Team breakdown"}
        </h2>
        {hr && (
          <select
            className="rounded-lg border border-slate-200 p-2 text-sm"
            aria-label="Breakdown"
            value={mode}
            onChange={(e) => select(e.target.value)}
          >
            <option>Departments</option>
            <option>Managers</option>
            <option>Leave</option>
          </select>
        )}
      </div>
      {!sum ? (
        <p className="py-3 text-sm text-slate-600">
          {mode === "Leave"
            ? "Submitted leave requests will appear here."
            : "Add people to see your team distribution."}
        </p>
      ) : (
        <ul className="mt-4 space-y-3 max-h-60 overflow-auto">
          {[...totals]
            .sort((a, b) => b[1] - a[1])
            .map(([label, value], i) => (
              <li
                key={label}
                className="grid grid-cols-[minmax(6rem,26%)_1fr_auto] items-center gap-4 text-sm"
              >
                <span>{label}</span>
                <div className="rounded-full h-3 bg-slate-100">
                  <motion.div
                    className="rounded-full h-full"
                    initial={false}
                    animate={{ width: (100 * value) / sum + "%" }}
                    transition={{ duration: reduced ? 0 : 0.24 }}
                    style={{
                      background: ["#6253d9", "#0e9488", "#dc8838", "#4386cd"][
                        i % 4
                      ],
                    }}
                  />
                </div>
                <strong className="tabular-nums">
                  {value} · {Math.round((100 * value) / sum)}%
                </strong>
              </li>
            ))}
        </ul>
      )}
    {hr && mode === "Managers" && <details className="mt-5 text-sm"><summary>Reporting structure</summary>
      {[...new Set(people.map(p=>p.manager?.id))].map(id=>
        <div key={id??"unassigned"} className="mt-3"><strong>{people.find(p=>p.manager?.id===id)?.manager?.fullName??"No manager"}</strong>
          <ul className="ml-3 border-l pl-4">{people.filter(p=>p.manager?.id===id).map(p=><li key={p.id}><a className="text-indigo-700" href={"#people/"+p.id}>{p.fullName} · {p.employeeCode}</a></li>)}</ul>
        </div>)}
    </details>}
    </section>
  );
}
