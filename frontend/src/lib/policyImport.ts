// Extract locally. Only the text approved by HR is sent to PeopleOS.
export async function readPolicy(file: File, progress: (message: string) => void) {
  if (file.size > 3 * 1024 * 1024)
    throw new Error("Choose a file smaller than 3 MB.");
  let text = "";
  if (/\.pdf$/i.test(file.name)) {
    const [pdf, worker] = await Promise.all([
      import("pdfjs-dist/legacy/build/pdf.mjs"),
      import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
    ]);
    pdf.GlobalWorkerOptions.workerSrc = worker.default;
    const task = pdf.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      stopAtErrors: true,
    });
    let reader: import("tesseract.js").Worker | undefined;
    let scans = 0;
    try {
      const doc = await task.promise;
      if (doc.numPages > 40)
        throw new Error("Use a document of 40 pages or fewer.");
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        let pageText = content.items.map((item) => ("str" in item ? item.str : "")).join(" ").trim();
        if (!pageText) {
          if (++scans > 5) throw new Error("Split scans into shorter files.");
          progress("Reading scanned page " + i + " of " + doc.numPages + " on this device…");
          if (!reader) {
            const {createWorker, OEM} = await import("tesseract.js");
            reader = await createWorker("eng", OEM.LSTM_ONLY, {
              workerPath: "/ocr/worker.min.js",
              workerBlobURL: false,
              corePath: "/ocr/tesseract-core-lstm.wasm.js",
              langPath: "/ocr",
              cacheMethod:"none",
            });
          }
          const original=page.getViewport({scale:1});
          const scale=Math.min(3,2000/Math.max(original.width,original.height));
          const viewport=page.getViewport({scale});
          const canvas=document.createElement("canvas");
          canvas.width=Math.ceil(viewport.width);
          canvas.height=Math.ceil(viewport.height);
          try {
            await page.render({canvas,viewport}).promise;
            pageText=(await reader.recognize(canvas)).data.text.trim();
          } finally {
            canvas.width=canvas.height=0;
          }
        }
        text += pageText + "\n";
        page.cleanup();
        if (text.length > 12000) break;
      }
    } finally {
      await reader?.terminate();
      await task.destroy();
    }
  } else if (/\.(txt|md)$/i.test(file.name)) text = await file.text();
  text = text.trim();
  if (!text || text.length > 12000)
    throw new Error("Choose a readable policy with 1 to 12,000 characters.");
  return text;
}
