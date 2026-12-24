// Reads a PDF off the main thread, so a hostile file can be stopped without stalling the server.
import { parentPort, workerData } from 'node:worker_threads';
import { getDocumentProxy } from 'unpdf';

const { bytes, maxPages, maxChars } = workerData;
const pdf = await getDocumentProxy(bytes, { verbosity: 0, isEvalSupported: false });

let text = '';
for (let n = 1; n <= Math.min(pdf.numPages, maxPages) && text.length < maxChars; n += 1) {
  const { items } = await (await pdf.getPage(n)).getTextContent();
  for (const item of items) text += (item.str ?? '') + (item.hasEOL ? '\n' : '');
  text += '\n';
}
parentPort.postMessage(text.slice(0, maxChars * 2));
