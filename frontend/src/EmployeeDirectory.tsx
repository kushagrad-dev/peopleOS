import { useInitialRequest } from "./lib/useInitialRequest";
import Records from "./Records";
import EmployeeLeaveBalances from "./EmployeeLeaveBalances";
import Disclosure from "./Disclosure";
import EmployeeStatusEditor from "./EmployeeStatusEditor";
import { useState } from "react";
import axios from "axios";
import api from "./lib/api";
import DepartmentManager from "./DepartmentManager";

type Employee = {
  id: string;
  employeeCode: string;
  fullName: string;
  workEmail: string;
  departmentId: string | null;
  jobTitle: string | null;
  joiningDate: string | null;
  status: string;
  archivedAt: string | null;
};
type Department = { id: string; name: string };
type EmployeeForm = {
  employeeCode: string;
  fullName: string;
  workEmail: string;
  departmentId: string;
  jobTitle: string;
  joiningDate: string;
};
const blankForm: EmployeeForm = {
  employeeCode: "",
  fullName: "",
  workEmail: "",
  departmentId: "",
  jobTitle: "",
  joiningDate: "",
};
const inputClass =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100";

export default function EmployeeDirectory({
  onChanged, selected,
}: {
  selected?: string;
  onChanged: () => void;
}) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [archived, setArchived] = useState<Employee[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [archiveError, setArchiveError] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [query, setQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [editing, setEditing] = useState<Employee | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<EmployeeForm>(blankForm);
  async function load(signal?: AbortSignal) {
    try {
      const [people, depts, archive] = await Promise.all([
        api.get<{ employees: Employee[] }>("/employees", { signal }),
        api.get<{ departments: Department[] }>("/departments", { signal }),
        api.get<{ employees: Employee[] }>("/employees/archived", { signal }),
      ]);
      setError("");
      setEmployees(people.data.employees);
      setArchived(archive.data.employees);
      setDepartments(depts.data.departments);
    } catch { if (signal?.aborted) return;
      setError("Unable to load employees and departments. Please try again.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useInitialRequest(load);
  function startCreate() {
    setEditing(null);
    setForm(blankForm);
    setFormError("");
    setShowForm(true);
  }
  function startEdit(employee: Employee) {
    setEditing(employee);
    setForm({
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      workEmail: employee.workEmail,
      departmentId: employee.departmentId ?? "",
      jobTitle: employee.jobTitle ?? "",
      joiningDate: employee.joiningDate?.slice(0, 10) ?? "",
    });
    setFormError("");
    setShowForm(true);
  }
  function change(field: keyof EmployeeForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }
  const [page,setPage]=useState(0);
  const filtered = (showArchived ? archived : employees).filter((employee) => {
    const term = query.trim().toLowerCase();
    return (
      (!departmentFilter || employee.departmentId === departmentFilter) &&
      [
        employee.fullName,
        employee.employeeCode,
        employee.workEmail,
        employee.jobTitle ?? "",
      ].some((value) => value.toLowerCase().includes(term))
    );
  });
  const pages=Math.ceil(filtered.length/25);
  const currentPage=Math.min(page,Math.max(pages-1,0));

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setSaving(true);
    const payload = {
      employeeCode: form.employeeCode.trim(),
      fullName: form.fullName.trim(),
      workEmail: form.workEmail.trim(),
      jobTitle: form.jobTitle.trim(),
      ...(form.departmentId ? { departmentId: form.departmentId } : {}),
      ...(form.joiningDate ? { joiningDate: form.joiningDate } : {}),
    };
    try {
      if (editing) {
        await api.patch(`/employees/${editing.id}`, payload);
      } else {
        await api.post("/employees", payload);
      }
      setShowForm(false);
      await load();
      onChanged();
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.message
        : undefined;
      setFormError(
        Array.isArray(message)
          ? message.join(", ")
          : typeof message === "string"
            ? message
            : "Unable to save employee. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }
  async function changeArchive(employee: Employee) {
    const action = showArchived ? "restore" : "archive";
    if (!window.confirm(`${action === "restore" ? "Restore" : "Archive"} ${employee.fullName}? This only changes the employee directory, not account access.`)) return;
    setSaving(true);
    setArchiveError("");
    try {
      await api.patch(`/employees/${employee.id}/${action}`);
      setShowForm(false);
      await load();
      onChanged();
    } catch {
      setArchiveError(`Unable to ${action} employee. Refresh and try again.`);
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="mt-10 border-t border-slate-200 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Employees</h2>
          <p className="text-sm text-slate-500">
            Manage your company directory
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setError("");
              void load();
            }}
            disabled={loading || saving}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => { setShowArchived(false); startCreate(); }}
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Add employee
          </button>
        </div>
      </div>
      <div className="mt-4 flex gap-2" aria-label="Employee directory view">
        {[false, true].map((value) => (
          <button key={String(value)} type="button" aria-pressed={showArchived === value}
            disabled={saving} onClick={() => { setPage(0); setShowArchived(value); setShowForm(false); setArchiveError(""); }}
            className={`rounded-lg border px-3 py-2 text-sm ${showArchived === value ? "border-indigo-600 bg-indigo-50 text-indigo-700" : "border-slate-300"}`}>
            {value ? "Archived employees" : "Current employees"}
          </button>
        ))}
      </div>
      {showArchived && <p className="mt-2 text-sm text-slate-500">Restoring a record keeps its exited status until you update it.</p>}
      {archiveError && <p role="alert" className="mt-2 text-sm text-red-700">{archiveError}</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium text-slate-700">
          Search
          <input
            className={inputClass}
            value={query}
            onChange={(event) => {setPage(0);setQuery(event.target.value)}}
            placeholder="Name, code, email or title"
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Department
          <select
            className={inputClass}
            value={departmentFilter}
            onChange={(event) => {setPage(0);setDepartmentFilter(event.target.value)}}
          >
            <option value="">All departments</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {selected && employees.filter(person => person.id === selected).map(person =>
        <article key={person.id} className="panel space-y-2">
          <a className="text-indigo-700 float-right" href="#people">Close profile</a>
          <h2 className="text-xl font-bold">{person.fullName}</h2>
          <p>{person.employeeCode} · {person.status} · {person.jobTitle}</p>
          <p>{person.workEmail}</p>
          <p>{departments.find(x => x.id===person.departmentId)?.name ?? "No department"} · Joined {person.joiningDate?.slice(0,10) ?? "—"}</p>
          <Records employeeId={person.id} />
        </article>)}
      {filtered.length>25 && <div className="flex items-center gap-3 mt-3">
        <button disabled={page===0} onClick={()=>setPage(Math.max(0,currentPage-1))}>Previous</button>
        <span>Page {currentPage+1} of {pages}</span>
        <button disabled={(page+1)*25>=filtered.length} onClick={()=>setPage(page+1)}>Next</button>
      </div>}
      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Loading employees...</p>
      ) : error ? (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      ) : filtered.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">
          No employees match your search.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
          {filtered.slice(currentPage*25,(currentPage+1)*25).map((employee) => (
            <li
              key={employee.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div>
                <p className="font-semibold text-slate-900">
                  {employee.fullName}{" "}
                  <span className="text-xs font-normal text-slate-500">
                    ({employee.employeeCode})
                  </span>
                </p>
                <p className="text-sm text-slate-600">{employee.workEmail}</p>
                <p className="text-xs text-slate-500">
                  {employee.jobTitle || "No title"} ·{" "}
                  {departments.find(
                    (department) => department.id === employee.departmentId,
                  )?.name || "No department"}{" "}
                  · {employee.status}
                </p>
              </div>
              <div className="flex gap-2">
              {!showArchived && <a className="rounded-lg border px-3 py-1.5 text-sm" href={"#people/"+employee.id}>Profile</a>}
              {!showArchived && <button
                type="button"
                onClick={() => startEdit(employee)}
                disabled={saving}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium disabled:opacity-50"
              >
                Edit
              </button>}
              {(showArchived || employee.status === "EXITED") && (
                <button type="button" disabled={saving} onClick={() => void changeArchive(employee)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium disabled:opacity-50">
                  {showArchived ? "Restore" : "Archive"}
                </button>
              )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Disclosure open={showForm}>
        <form
          onSubmit={save}
          className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4"
        >
          <h3 className="font-semibold text-slate-900">
            {editing ? "Edit employee" : "Add employee"}
          </h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">
              Employee code
              <input
                className={inputClass}
                required
                maxLength={30}
                value={form.employeeCode}
                onChange={(event) => change("employeeCode", event.target.value)}
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Full name
              <input
                className={inputClass}
                required
                maxLength={100}
                value={form.fullName}
                onChange={(event) => change("fullName", event.target.value)}
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Work email
              <input
                className={inputClass}
                type="email"
                required
                maxLength={255}
                value={form.workEmail}
                onChange={(event) => change("workEmail", event.target.value)}
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Job title
              <input
                className={inputClass}
                maxLength={100}
                value={form.jobTitle}
                onChange={(event) => change("jobTitle", event.target.value)}
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Department
              <select
                className={inputClass}
                value={form.departmentId}
                onChange={(event) => change("departmentId", event.target.value)}
              >
                <option value="" disabled={Boolean(editing?.departmentId)}>
                  No department
                </option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-700">
              Joining date
              <input
                className={inputClass}
                type="date"
                required={Boolean(editing?.joiningDate)}
                value={form.joiningDate}
                onChange={(event) => change("joiningDate", event.target.value)}
              />
            </label>
          </div>
          {editing && (
            <p className="mt-3 text-xs text-slate-500">
              Existing department and joining date cannot be cleared with the
              current API.
            </p>
          )}
          {formError && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {formError}
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save employee"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      </Disclosure>
      {showForm && editing && (
        <>
        <EmployeeLeaveBalances key={editing.id} employeeId={editing.id} employeeName={editing.fullName} onSaved={onChanged} />
        <EmployeeStatusEditor
          key={editing.id}
          id={editing.id}
          name={editing.fullName}
          status={editing.status}
          disabled={saving}
          onUpdated={(status) => {
            setEmployees((current) =>
              current.map((employee) =>
                employee.id === editing.id ? { ...employee, status } : employee,
              ),
            );
            setEditing((current) =>
              current?.id === editing.id ? { ...current, status } : current,
            );
            onChanged();
          }}
        />
        </>
      )}
      {!error && (
        <DepartmentManager
          departments={departments}
          loading={loading}
          onChanged={async () => {
            setLoading(true);
            await load();
            onChanged();
          }}
        />
      )}
    </section>
  );
}
