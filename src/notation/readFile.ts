import { READ_TIMEOUT_MS } from './limits';
import { checkSize, ImportError, type ScoreSummary } from './parse';
import type { ReadReply, ReadRequest } from './read.worker';

/**
 * Reads an untrusted file in its own worker, so that a damaged one can neither freeze nor crash
 * the page: the worker is ended when it takes too long.
 */
export function readScoreSummary(bytes: Uint8Array, fileName: string): Promise<ScoreSummary> {
  return new Promise((resolve, reject) => {
    checkSize(bytes.byteLength, fileName);
    const worker = new Worker(new URL('./read.worker.ts', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => finish(() => reject(new ImportError('timeout', fileName))), READ_TIMEOUT_MS);
    function finish(settle: () => void) {
      clearTimeout(timer);
      worker.terminate();
      settle();
    }
    worker.onmessage = (event: MessageEvent<ReadReply>) => {
      const reply = event.data;
      finish(() => ('summary' in reply ? resolve(reply.summary) : reject(new ImportError(reply.problem, fileName))));
    };
    worker.onerror = () => finish(() => reject(new ImportError('unreadable', fileName)));
    worker.postMessage({ bytes, fileName } satisfies ReadRequest);
  });
}
