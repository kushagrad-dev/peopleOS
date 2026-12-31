import { useState } from "react";
import axios from "axios";
import api from "./lib/api";

type Props = {
  id: string;
  name: string;
  status: string;
  disabled: boolean;
  onUpdated: (status: string) => void;
};

export default function EmployeeStatusEditor({
  id,
  name,
  status,
  disabled,
  onUpdated,
}: Props) {
  const [selected, setSelected] = useState(status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function updateStatus() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.patch(`/employees/${id}/status`, { status: selected });
      onUpdated(selected);
      setNotice("Employee status updated.");
    } catch (error) {
      setError(axios.isAxiosError(error) && error.response?.status === 403
        ? "You cannot change access for this account. Check with a workspace owner."
        : "Could not update employee status. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h3 className="font-semibold text-slate-900">Employee status: {name}</h3>
      <p className="mt-1 text-xs text-slate-500">
        Exiting suspends linked login access and signs out all sessions. Only the
        owner can restore access by reactivating an exited employee. Leave requests stay unchanged.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-slate-700">
          Status
          <select
            aria-label="Employee status"
            value={selected}
            disabled={busy || disabled}
            onChange={(event) => {
              setSelected(event.target.value);
              setError("");
              setNotice("");
            }}
            className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="ACTIVE">Active</option>
            <option value="ON_LEAVE">On leave</option>
            <option value="EXITED">Exited</option>
          </select>
        </label>
        <button
          type="button"
          disabled={busy || disabled || selected === status}
          onClick={updateStatus}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Updating..." : "Update status"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-2 text-sm text-green-700">
          {notice}
        </p>
      )}
    </div>
  );
}
