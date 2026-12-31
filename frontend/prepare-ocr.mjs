import { copyFileSync, mkdirSync } from 'node:fs';

// Keep model data, language files and worker code on this origin.
mkdirSync('public/ocr', {recursive:true});
for (const [target,source] of Object.entries({
  'worker.min.js':'tesseract.js/dist/worker.min.js',
  'worker.min.js.LICENSE.txt':'tesseract.js/dist/worker.min.js.LICENSE.txt',
  'tesseract-core-lstm.wasm.js':'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'LICENSE.md':'tesseract.js/LICENSE.md',
  'LICENSE.txt':'tesseract.js-core/LICENSE',
  'eng.traineddata.gz':'@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
})) copyFileSync('node_modules/'+source, 'public/ocr/'+target);
