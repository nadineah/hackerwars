// How does Gemini deliver a design when the reply is streamed: piece by piece, or in one lump at the end?
// Re-sends a saved run's request (the one that was answered with submit_design; pictures left out) to Google's
// streaming address with the key in %USERPROFILE%\.webwhimsy\gemini.key, and prints when each piece arrived and what
// was in it. Costs a few cents a try.
// Run: node scripts/e2e/gemini-stream-probe.mjs bench-out/live/<run> [--args]     (--args: ask for the call's
//      arguments to be streamed as they are written)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = process.argv[2];
const streamArgs = process.argv.includes('--args');
// --text: ask for the CSS as plain text first (text is streamed), then the call without it
const asText = process.argv.includes('--text');
const AS_TEXT = 'Write the complete CSS of the design first, as plain text between a line <css> and a line </css> (it is applied to the page as you write it). Then call submit_design with css left as an empty string: the CSS you wrote is used.';
if (!dir) {
  console.log('Usage: node scripts/e2e/gemini-stream-probe.mjs bench-out/live/<run> [--args]');
  process.exit(2);
}
const key = fs.readFileSync(path.join(os.homedir(), '.webwhimsy', 'gemini.key'), 'utf8').trim();
const calls = JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8'));
const at = calls.findIndex((c) => (c.got?.candidates?.[0]?.content?.parts ?? []).some((p) => p.functionCall?.name === 'submit_design'));
if (at < 0) throw new Error('no request in this run was answered with submit_design');
const { model, body } = calls[at].sent;
// (the saved request has its pictures left out: the parts that held them go)
const noPictures = (parts) => (parts ?? []).filter((p) => !p.inlineData).map((p) => (p.functionResponse?.parts ? { ...p, functionResponse: { ...p.functionResponse, parts: undefined } } : p));
const request = {
  ...body,
  contents: body.contents.map((c, i) => ({ ...c, parts: [...noPictures(c.parts), ...(asText && i === body.contents.length - 1 ? [{ text: AS_TEXT }] : [])] })),
  ...(streamArgs ? { toolConfig: { functionCallingConfig: { mode: 'AUTO', streamFunctionCallArguments: true } } } : {}),
};
const started = Date.now();
const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(request) });
console.log(`${model}${streamArgs ? ' (arguments streamed)' : ''}: status ${res.status}`);
if (!res.ok) {
  console.log((await res.text()).slice(0, 600));
  process.exit(1);
}
const decoder = new TextDecoder();
let buffer = '';
let pieces = 0;
let usage = null;
const seen = [];
for await (const chunk of res.body) {
  buffer += decoder.decode(chunk, { stream: true }).replace(/\r\n/g, '\n');
  let cut;
  while ((cut = buffer.indexOf('\n\n')) >= 0) {
    const event = buffer.slice(0, cut);
    buffer = buffer.slice(cut + 2);
    const line = event.split('\n').find((l) => l.startsWith('data:'));
    if (!line) continue;
    const data = JSON.parse(line.slice(5));
    usage = data.usageMetadata ?? usage;
    pieces++;
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const what = parts.map((p) => {
      if (p.functionCall) return `call ${p.functionCall.name ?? '(more)'} ${JSON.stringify(p.functionCall).length}ch keys:${Object.keys(p.functionCall).join(',')}`;
      if (typeof p.text === 'string') return `${p.thought ? 'thought' : 'text'} ${p.text.length}ch`;
      return Object.keys(p).join(',');
    });
    seen.push(`${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s  ${what.join(' | ') || '(no parts)'}`);
  }
}
const show = seen.length > 24 ? [...seen.slice(0, 12), `      … ${seen.length - 20} more …`, ...seen.slice(-8)] : seen;
console.log(show.join('\n'));
if (asText) console.log('text written:', seen.filter((l) => / text /.test(l)).length, 'pieces');
console.log(`${pieces} pieces in ${((Date.now() - started) / 1000).toFixed(1)} s; usage ${JSON.stringify(usage)}`);
