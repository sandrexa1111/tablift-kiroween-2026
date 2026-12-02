import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
const requests = createInterface({ input: process.stdin });
const send = result => process.stdout.write(JSON.stringify(result) + '\n');

for await (const line of requests) {
  let request;
  try {
    if (Buffer.byteLength(line) > 16000) continue;
    request = JSON.parse(line);
  } catch { continue; }
  if (request?.jsonrpc !== '2.0' || !('id' in request)) continue;
  const envelope = { jsonrpc: '2.0', id: request.id };
  if (request.method === 'initialize') {
    send({ ...envelope, result: { protocolVersion: '2025-11-25', serverInfo: { name: 'tablift-guardian-evidence', version: '0.1.0' },
      capabilities: { tools: {} } } });
  } else if (request.method === 'tools/list') {
    send({ ...envelope, result: { tools: [{ name: 'workshop_results', description: 'Read the four actual workshop browser outcomes and their frozen contract identity.',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} } }] } });
  } else if (request.method === 'tools/call' && request.params?.name === 'workshop_results'
    && !Object.keys(request.params?.arguments ?? {}).length) {
    try {
      const file = new URL('../../../docs/cases/controlled/guardian.json', import.meta.url);
      const data = await readFile(file, 'utf8');
      if (Buffer.byteLength(data) > 100_000) throw new Error('Artifact exceeds size cap.');
      const proof = JSON.parse(data);
      const evidence = proof.receipts.map(({ variant, status, contractHash, appRevision, runnerVersion }) =>
        ({ variant, status, contractHash, appRevision, runnerVersion }));
      send({ ...envelope, result: { content: [{ type: 'text', text: JSON.stringify(evidence) }] } });
    } catch { send({ ...envelope, result: { isError: true, content: [{ type: 'text', text: 'Recorded evidence is unavailable.' }] } }); }
  } else if (request.method === 'ping') {
    send({ ...envelope, result: {} });
  } else {
    send({ ...envelope, error: { code: -32601, message: 'Method or tool unavailable' } });
  }
}
