// Where a live run's money went, request by request, read from its transcript.json (scripts/e2e/live.mjs).
// Run: node scripts/e2e/cost-breakdown.mjs bench-out/live/<run> [<run> ...]
// Prices per million tokens as in server/src/core/money.ts (Gemini 3.8 Flash until 2027-01-01; Haiku 5.5 for prompts
// up to 100,000 tokens).
import fs from 'node:fs';
import path from 'node:path';

const PRICES = {
  'gemini-3.8-flash': { input: 0.75, cached: 0.075, write: 0.75, output: 3.75 },
  'claude-sonnet-5-5': { input: 2, cached: 0.1, write: 2.5, output: 10 },
  'claude-haiku-5-5': { input: 0.1, cached: 0.01, write: 0.125, output: 0.5 },
  'claude-opus-5-5': { input: 4, cached: 0.2, write: 5, output: 20 },
};
const usd = (n) => `$${n.toFixed(4)}`;
const totals = { runs: 0, requests: 0, fresh: 0, cached: 0, output: 0, usd: 0, byTool: {} };

/** One request as numbers, whichever provider answered it: tokens (fresh, cached, written to cache, output) and what it did. */
function read(c) {
  if (c.got?.usageMetadata) {
    const u = c.got.usageMetadata;
    const cached = u.cachedContentTokenCount ?? 0;
    const parts = c.got.candidates?.[0]?.content?.parts ?? [];
    return {
      fresh: (u.promptTokenCount ?? 0) - cached,
      cached,
      write: 0,
      output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
      calls: parts.filter((p) => p.functionCall).map((p) => ({ name: p.functionCall.name, chars: JSON.stringify(p.functionCall.args ?? {}).length })),
      words: parts.some((p) => p.text?.trim()),
    };
  }
  if (c.got?.claude) {
    const u = c.got.usage ?? {};
    return { fresh: u.input_tokens ?? 0, cached: u.cache_read_input_tokens ?? 0, write: u.cache_creation_input_tokens ?? 0, output: u.output_tokens ?? 0, calls: c.got.calls ?? [], words: (c.got.words ?? 0) > 0 };
  }
  return null;
}

for (const dir of process.argv.slice(2)) {
  const report = JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8'));
  const model = report.designer?.model ?? 'gemini-3.8-flash';
  const price = PRICES[model] ?? PRICES['gemini-3.8-flash'];
  const calls = JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8')).map(read).filter(Boolean);
  console.log(`\n${path.basename(dir)}: ${calls.length} requests (${model})`);
  console.log('  #   prompt  cached   fresh   write  output     cost  what it did');
  let run = 0;
  calls.forEach((r, i) => {
    const cost = (r.fresh * price.input + r.cached * price.cached + r.write * price.write + r.output * price.output) / 1e6;
    run += cost;
    const did = r.calls.map((f) => `${f.name}(${f.chars}ch)`);
    if (!did.length) did.push(r.words ? 'words' : '-');
    for (const f of r.calls) {
      const t = (totals.byTool[f.name] ??= { calls: 0, chars: 0 });
      t.calls++;
      t.chars += f.chars;
    }
    Object.assign(totals, { requests: totals.requests + 1, fresh: totals.fresh + r.fresh + r.write, cached: totals.cached + r.cached, output: totals.output + r.output });
    console.log(`  ${String(i + 1).padStart(2)} ${String(r.fresh + r.cached + r.write).padStart(7)} ${String(r.cached).padStart(7)} ${String(r.fresh).padStart(7)} ${String(r.write).padStart(7)} ${String(r.output).padStart(7)} ${usd(cost)}  ${did.join(' ')}`);
  });
  totals.runs++;
  totals.usd += run;
  console.log(`  total ${usd(run)}`);
}

if (totals.runs > 1) {
  console.log(`\nALL ${totals.runs} runs: ${totals.requests} requests (${(totals.requests / totals.runs).toFixed(1)} a run), ${usd(totals.usd)} (${usd(totals.usd / totals.runs)} a run)`);
  console.log(`  input not from cache ${totals.fresh} tokens; from cache ${totals.cached}; output ${totals.output}`);
  console.log('  tool calls:', Object.entries(totals.byTool).sort((a, b) => b[1].chars - a[1].chars).map(([k, v]) => `${k} x${v.calls} (${v.chars}ch)`).join(', '));
}
