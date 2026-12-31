import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

let active = 0;

// Keep document parsing off the API event loop and reject on any parser failure.
export async function screenPdf(bytes: Uint8Array) {
  if (active >= 2) throw new ServiceUnavailableException('Document checks are busy. Try again shortly.');
  active++;
  try {
    const accepted = await new Promise<boolean>((resolve) => {
      const worker = new Worker(join(__dirname, 'pdf-worker.js'), {
        workerData: bytes,
        resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16 },
      });
      const timeout = setTimeout(() => finish(false), 2500);
      function finish(ok: boolean) {
        clearTimeout(timeout);
        resolve(ok);
        void worker.terminate();
      }
      worker.once('message', result => finish(result === true));
      worker.once('error', () => finish(false));
      worker.once('exit', () => { clearTimeout(timeout); resolve(false); });
    });
    if (!accepted) throw new BadRequestException('Use a static, unencrypted PDF of up to 100 pages without forms, attachments or actions.');
  } finally {
    active--;
  }
}
