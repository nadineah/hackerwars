// Where a live run's money went, request by request, read from its transcript.json (scripts/e2e/live.mjs).
// Run: node scripts/e2e/cost-breakdown.mjs bench-out/live/<run> [<run> ...]
// Gemini 3.8 Flash prices per million tokens (server/src/core/money.ts): input 0.75, cached 0.075, output 3.75.
import fs from 'node:fs';
import path from 'node:path';

const PRICE = { input: 0.75, cached: 0.075, output: 3.75 };
const usd = (n) => `$${n.toFixed(4)}`;
const totals = { runs: 0, requests: 0, fresh: 0, cached: 0, output: 0, thoughts: 0, usd: 0, byTool: {} };

for (const dir of process.argv.slice(2)) {
  const calls = JSON.parse(fs.readFileSync(path.join(dir, 'transcript.json'), 'utf8')).filter((c) => c.got?.usageMetadata);
  console.log(`\n${path.basename(dir)}: ${calls.length} requests`);
  console.log('  #   prompt  cached   fresh  output thought     cost  what it did');
  let run = 0;
  calls.forEach((c, i) => {
    const u = c.got.usageMetadata;
    const prompt = u.promptTokenCount ?? 0;
    const cached = u.cachedContentTokenCount ?? 0;
    const output = u.candidatesTokenCount ?? 0;
    const thoughts = u.thoughtsTokenCount ?? 0;
    const cost = ((prompt - cached) * PRICE.input + cached * PRICE.cached + (output + thoughts) * PRICE.output) / 1e6;
    run += cost;
    const parts = c.got.candidates?.[0]?.content?.parts ?? [];
    const did = parts.filter((p) => p.functionCall).map((p) => `${p.functionCall.name}(${JSON.stringify(p.functionCall.args ?? {}).length}ch)`);
    if (!did.length) did.push(parts.some((p) => p.text?.trim()) ? 'words' : '-');
    for (const p of parts.filter((p) => p.functionCall)) {
      const t = (totals.byTool[p.functionCall.name] ??= { calls: 0, chars: 0 });
      t.calls++;
      t.chars += JSON.stringify(p.functionCall.args ?? {}).length;
    }
    Object.assign(totals, { requests: totals.requests + 1, fresh: totals.fresh + prompt - cached, cached: totals.cached + cached, output: totals.output + output, thoughts: totals.thoughts + thoughts });
    console.log(`  ${String(i + 1).padStart(2)} ${String(prompt).padStart(7)} ${String(cached).padStart(7)} ${String(prompt - cached).padStart(7)} ${String(output).padStart(7)} ${String(thoughts).padStart(7)} ${usd(cost)}  ${did.join(' ')}`);
  });
  totals.runs++;
  totals.usd += run;
  console.log(`  total ${usd(run)}`);
}

if (totals.runs > 1) {
  const share = (n, price) => usd((n * price) / 1e6);
  console.log(`\nALL ${totals.runs} runs: ${totals.requests} requests (${(totals.requests / totals.runs).toFixed(1)} a run), ${usd(totals.usd)} (${usd(totals.usd / totals.runs)} a run)`);
  console.log(`  fresh input ${totals.fresh} tokens = ${share(totals.fresh, PRICE.input)}; cached input ${totals.cached} = ${share(totals.cached, PRICE.cached)}; output ${totals.output} + thinking ${totals.thoughts} = ${share(totals.output + totals.thoughts, PRICE.output)}`);
  console.log('  tool calls:', Object.entries(totals.byTool).sort((a, b) => b[1].chars - a[1].chars).map(([k, v]) => `${k} x${v.calls} (${v.chars}ch)`).join(', '));
}
