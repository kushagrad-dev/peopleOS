import { useState, useEffect } from "react";
import axios from "axios";
import api from "./lib/api";
const button =
  "rounded-lg bg-indigo-600 text-sm text-white font-medium px-4 py-2 disabled:opacity-50";
function Download({ type }: { type: "directory" | "self" }) {
  const [error, show] = useState(false);
  const [busy, wait] = useState(false);
  async function download() {
    show(false);
    wait(true);
    try {
      const response = await api.post(
        "/employees/data/" + type,
        {},
        { responseType: "blob" },
      );
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "peopleos-" + type + ".json";
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      show(true);
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      <button
        className="text-sm font-medium text-indigo-700"
        disabled={busy}
        onClick={download}
      >
        {type === "self" ? "Download my records" : "Export directory"} · JSON
      </button>
      {error && (
        <p role="alert" className="text-red-700">
          Download failed. Please try again.
        </p>
      )}
    </div>
  );
}
export function PersonalTransfer({
  owner,
  onLink,
}: {
  owner: boolean;
  onLink: () => void;
}) {
  const [unlinked, set] = useState(false);
  const [message, show] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    if (!owner) return;
    let active = true;
    api
      .get("/leaves/balances/my")
      .then((r) => {
        if (active) set(r.data.profileRequired === true);
      })
      .catch(() => {
        if (active) show("Could not verify your profile.");
      });
    return () => {
      active = false;
    };
  }, [owner]);
  async function link() {
    wait(true);
    try {
      await api.post("/employees/data/link-owner", {});
      set(false);
      show("Your employee profile is linked.");
      onLink();
    } catch {
      show(
        "Check available seats and your existing employee profile before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel text-sm space-y-3">
      <h2 className="font-semibold text-lg">My records</h2>
      {unlinked && (
        <>
          <p>
            Link an employee profile with your sign-in email to use leave and
            attendance. If none exists, this creates one and uses a seat.
          </p>
          <button disabled={busy} className={button} onClick={link}>
            Link my employee profile
          </button>
        </>
      )}
      {message && <p role="status">{message}</p>}
      <Download type="self" />
    </section>
  );
}
type Preview = {
  previewId?: string;
  count?: number;
  imported?: number;
  errors?: { row: number; fields: string[] }[];
};
const template = "employeeCode,fullName,workEmail,jobTitle,joiningDate";
export function DirectoryTransfer({
  owner,
  onImport,
}: {
  owner: boolean;
  onImport: () => void;
}) {
  const [csv, set] = useState("");
  const [report, result] = useState<Preview>();
  const [busy, wait] = useState(false);
  const [message, show] = useState("");
  async function load(file?: File) {
    set("");
    result(undefined);
    show("");
    if (!file) return;
    if (file.size > 40000) {
      show("Choose a UTF-8 CSV file up to 40 KB.");
      return;
    }
    wait(true);
    try {
      set(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
      );
    } catch {
      show("Could not read the file as UTF-8.");
    } finally {
      wait(false);
    }
  }
  async function submit() {
    wait(true);
    show("");
    try {
      const { data } = await api.post<Preview>("/employees/data/import", {
        csv,
        previewId: report?.previewId,
      });
      result(data);
      if (data.imported) {
        show(
          "Imported " +
            data.imported +
            (data.imported === 1 ? " employee." : " employees."),
        );
        set("");
        onImport();
      }
    } catch (e) {
      const error = axios.isAxiosError(e) ? e.response?.data?.message : null;
      if (axios.isAxiosError(e) && e.response?.status === 409)
        result(undefined);
      show(
        typeof error === "string"
          ? error
          : "Could not process this file. Try again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="panel text-sm flex flex-wrap gap-4 justify-between items-start">
      <details className="flex-1 min-w-48 space-y-3">
        <summary className="font-semibold text-indigo-700">
          Import employees from CSV
        </summary>
        <p>
          Up to 100 new employees. Use UTF-8 and YYYY-MM-DD dates. The last two
          fields can be empty. No invitations are sent.
        </p>
        <a
          className="block text-indigo-700 underline"
          download="peopleos-template.csv"
          href={
            "data:text/csv;charset=utf-8," + encodeURIComponent(template + "\n")
          }
        >
          Download CSV header
        </a>
        <input
          className="block file:bg-slate-100 file:rounded file:px-3 file:py-2 file:mr-2"
          aria-label="Employee CSV"
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          onChange={(e) => void load(e.target.files?.[0])}
        />
        {report?.errors?.map((issue) => (
          <p key={issue.row} className="text-red-700">
            Row {issue.row} · {issue.fields.join(", ")}
          </p>
        ))}
        {csv && (
          <button
            className={button}
            disabled={busy || !!report?.errors?.length}
            onClick={submit}
          >
            {report?.previewId
              ? "Confirm import of " +
                report.count +
                (report.count === 1 ? " employee" : " employees")
              : "Validate file"}
          </button>
        )}
        {message && <p role="status">{message}</p>}
      </details>
      {owner && <Download type="directory" />}
    </div>
  );
}
