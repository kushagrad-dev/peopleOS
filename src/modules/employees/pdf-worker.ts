import { parentPort, workerData } from 'node:worker_threads';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFStream } from 'pdf-lib';

const restricted = new Set([
  'AA', 'OpenAction', 'JavaScript', 'JS', 'Launch', 'RichMedia', 'EmbeddedFiles',
  'EmbeddedFile', 'Filespec', 'EF', 'XFA', 'AcroForm', 'SubmitForm', 'ImportData',
  'GoToR', 'GoToE', 'URI', 'Movie', 'Sound', 'Screen', 'Rendition', 'Action',
]);

function passive(item: PDFObject, depth = 0): boolean {
  if (depth > 64) return false;
  if (item instanceof PDFName) return !restricted.has(item.decodeText());
  if (item instanceof PDFStream) return passive(item.dict, depth + 1);
  if (item instanceof PDFArray) return item.asArray().every(entry => passive(entry, depth + 1));
  if (item instanceof PDFDict) return item.entries().every(([key, value]) =>
    passive(key, depth + 1) && passive(value, depth + 1));
  // References are checked separately in the indirect object list.
  return true;
}

async function check(bytes: Uint8Array) {
  if (!Buffer.from(bytes.subarray(-64)).toString('latin1').trimEnd().endsWith('%%EOF')) return false;
  const doc = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
  const count = doc.getPageCount();
  return count > 0 && count <= 100 && doc.context.enumerateIndirectObjects().every(([, value]) => passive(value));
}
if (parentPort) check(workerData).then(result => parentPort?.postMessage(result), () => parentPort?.postMessage(false));
