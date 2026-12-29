import { unzipSync, strFromU8 } from "fflate";

function csv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i+1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n" || c === "\r")) {
      row.push(field);
      field = "";
      if (c !== ",") {
        rows.push(row);
        row = [];
        if (c === "\r" && text[i+1] === "\n") i++;
      }
    } else field += c;
  }
  if (quoted) throw Error("Close all quoted fields.");
  return [...rows, [...row, field]];
}

function excel(bytes: Uint8Array) {
  let budget = 4000000;
  const files = unzipSync(bytes, { filter: entry => {
    if (!["xl/sharedStrings.xml","xl/worksheets/sheet1.xml"].includes(entry.name)) return false;
    budget -= entry.originalSize;
    if (budget < 0) throw Error("Workbook too large.");
    return true;
  } });
  function xml(path: string) {
    if (!files[path]) throw Error("Use a standard workbook with data on Sheet1.");
    const source = strFromU8(files[path]);
    if (/<!DOCTYPE/i.test(source)) throw Error("Unsupported workbook.");
    const doc = new DOMParser().parseFromString(source,"application/xml");
    if (doc.querySelector("parsererror")) throw Error("Invalid Excel file.");
    return doc;
  }
  const shared = files["xl/sharedStrings.xml"] ?
    Array.from(xml("xl/sharedStrings.xml").querySelectorAll("si"), n => n.textContent || "") : [];
  return Array.from(xml("xl/worksheets/sheet1.xml").querySelectorAll("sheetData row"), row => {
    const values = ["","","",""];
    for (const cell of row.querySelectorAll("c")) {
      if (cell.querySelector("f")) throw Error("Paste formulas as values first.");
      const ref = cell.getAttribute("r") || "";
      const value = cell.querySelector("v, is")?.textContent || "";
      if (!value) continue;
      if (!/^[A-D]\d+$/.test(ref)) throw Error("Only columns A through D are supported.");
      values[ref.charCodeAt(0)-65] = cell.getAttribute("t")==="s" ? shared[Number(value)] || "" : value;
    }
    return values;
  });
}

export async function readEmployees(file: File) {
  if (file.size > 512000) throw Error("File limit is 500 KB.");
  const rows = /\.xlsx$/i.test(file.name) ? excel(new Uint8Array(await file.arrayBuffer())) : csv(await file.text());
  const [head, ...data] = rows.filter(row => row.some(s => s.trim())).map(row => row.map(s => s.trim()));
  if (!head || !/^employeeCode,fullName,workEmail(,jobTitle|,)?$/i.test(head.join(",")))
    throw Error("Use the header shown above in the same order.");
  if (!data.length || data.length > 100) throw Error("Choose 1–100 employees.");
  return data.map(([employeeCode, fullName, workEmail, jobTitle = "", ...extra], i) => {
    if (!employeeCode || !fullName || !workEmail || extra.length)
      throw Error("Check data row " + (i+1) + " for missing or extra fields.");
    return { employeeCode, fullName, workEmail, jobTitle };
  });
}
