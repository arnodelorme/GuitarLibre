import { ImportError, summarize, type ImportProblem, type ScoreSummary } from './parse';

export interface ReadRequest {
  bytes: Uint8Array;
  fileName: string;
}
export type ReadReply = { summary: ScoreSummary } | { problem: ImportProblem };

self.addEventListener('message', (event: MessageEvent<ReadRequest>) => {
  let reply: ReadReply;
  try {
    reply = { summary: summarize(event.data.bytes, event.data.fileName) };
  } catch (error) {
    reply = { problem: error instanceof ImportError ? error.problem : 'unreadable' };
  }
  self.postMessage(reply);
});
