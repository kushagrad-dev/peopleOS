import { useState, useEffect, type FormEvent } from "react";
import api from "./lib/api";
type Entry = {
  canRedact?: boolean;
  redactedAt?: string;
  id: string;
  kind: string;
  title: string;
  notes: string;
  due: string | null;
  completedAt: string | null;
};
export default function Records({ employeeId }: { employeeId: string }) {
  const path = "/employees/" + employeeId + "/records";
  const [rows, set] = useState<Entry[]>([]);
  const [kind, choose] = useState("Onboarding");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [version, refresh] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    api
      .get<Entry[]>(path, { signal: c.signal })
      .then((r) => set(r.data))
      .catch(() => {
        if (!c.signal.aborted) fail("Cannot load records.");
      });
    return () => c.abort();
  }, [path, version]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body = new FormData(form);
    if (!body.get("due")) body.delete("due");
    wait(true);
    fail("");
    try {
      await api.post(path, body);
      form.reset();
      choose("Onboarding");
      refresh((n) => n + 1);
    } catch {
      fail("Check the fields, document format and open checklists. Uploads require a successful malware scan.");
    } finally {
      wait(false);
    }
  }
  async function action(id: string, download: boolean) {
    wait(true);
    fail("");
    try {
      if (download) {
        const { data } = await api.get(path + "/" + id + "/file", {
          responseType: "blob",
        });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(data);
        a.download = "employee-record.pdf";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      } else {
        await api.post(path + "/" + id + "/complete");
        refresh((n) => n + 1);
      }
    } catch {
      fail("Could not update or download this record.");
    } finally {
      wait(false);
    }
  }
  const checklist = ["Onboarding", "Offboarding"].includes(kind);
  return (
    <div className="mt-5 space-y-3 border-t pt-4 text-sm">
      <h3 className="text-lg font-semibold">HR records</h3>
      <form className="work-form" onSubmit={save}>
        <label>
          Record type
          <select
            name="kind"
            value={kind}
            onChange={(e) => choose(e.target.value)}
          >
            {[
              "Onboarding",
              "Probation",
              "Review",
              "Document",
              "Offer",
              "Experience",
              "Offboarding",
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        {checklist ? (
          <input type="hidden" name="title" value={kind} />
        ) : (
          <label>
            Title
            <input name="title" required maxLength={120} />
          </label>
        )}
        <label>
          Due date
          <input type="date" name="due" required={kind === "Probation"} />
        </label>
        {kind === "Document" && (
          <label>
            Static PDF up to 768 KB and 100 pages. Remove links, forms and password protection.
            <input name="file" type="file" accept=".pdf" required />
          </label>
        )}
        <label className="sm:col-span-2">
          Notes or letter text
          <textarea
            name="notes"
            required={["Offer", "Experience", "Review"].includes(kind)}
            maxLength={5000}
          />
        </label>
        <button disabled={busy}>
          {checklist ? "Start checklist" : "Save record"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {rows.map((r) => (
        <div key={r.id} className="border-t py-3 space-y-1">
          <strong>
            {r.kind} · {r.title}
          </strong>{" "}
          {r.due?.slice(0, 10)}
          <p className="whitespace-pre-wrap">{r.notes}</p>
          {r.canRedact && <button disabled={busy} className="text-red-700" onClick={async()=>{
            if(!window.confirm("Permanently remove this record’s title, notes and file? The audit history remains."))return;
            wait(true);
            try { await api.post(path+"/"+r.id+"/redact"); refresh(n=>n+1); }
            catch { fail("Could not redact record."); } finally {wait(false);}
          }}>Redact expired record</button>}
          {!r.redactedAt && ["Document", "Experience", "Offer"].includes(r.kind) && (
            <button
              className="mr-4 text-indigo-700"
              disabled={busy}
              onClick={() => action(r.id, true)}
            >
              Download PDF
            </button>
          )}
          {r.completedAt ? (
            "Completed " + r.completedAt.slice(0, 10)
          ) : (
            <button
              className="text-indigo-700"
              disabled={busy}
              onClick={() => action(r.id, false)}
            >
              Mark complete
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
