// Extract locally. Only the text approved by HR is sent to PeopleOS.
export async function readPolicy(file: File) {
  if (file.size > 3 * 1024 * 1024)
    throw new Error("Choose a file smaller than 3 MB.");
  let text = "";
  if (/\.pdf$/i.test(file.name)) {
    const [pdf, worker] = await Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]);
    pdf.GlobalWorkerOptions.workerSrc = worker.default;
    const task = pdf.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      stopAtErrors: true,
    });
    try {
      const doc = await task.promise;
      if (doc.numPages > 40)
        throw new Error("Use a document of 40 pages or fewer.");
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        text +=
          content.items
            .map((item) => ("str" in item ? item.str : ""))
            .join(" ") + "\n";
        page.cleanup();
        if (text.length > 12000) break;
      }
    } finally {
      await task.destroy();
    }
  } else if (/\.(txt|md)$/i.test(file.name)) text = await file.text();
  text = text.trim();
  if (!text || text.length > 12000)
    throw new Error("Choose a readable policy with 1 to 12,000 characters.");
  return text;
}
