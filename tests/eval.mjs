// Accuracy test: spoken orders in many Indian languages, mixed with English, clean and with
// background noise, through the same pipeline the app uses (Sarvam speech to text, then
// understanding, then our rules). Writes tests/results/latest.json for the /tested page.
//
//   SARVAM_API_KEY=... node tests/eval.mjs               synthetic voices (Sarvam Bulbul)
//   SARVAM_API_KEY=... node tests/eval.mjs --real DIR     also real recordings: DIR/<id>.(m4a|wav|webm|ogg)
//
// Needs ffmpeg for the noisy copies.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { transcribe, hasKey } from '../server/sarvam.js';
import { understand } from '../server/understand.js';
import { context, draftFrom } from '../server/engine.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const RAW = join(HERE, 'results', 'raw');
const CASES = JSON.parse(readFileSync(join(HERE, 'cases.json'), 'utf8'));
if (!hasKey()) { console.error('Set SARVAM_API_KEY to run the accuracy test.'); process.exit(1); }
mkdirSync(RAW, { recursive: true });

async function tts(text, lang, speaker, file) {
  if (existsSync(file)) return;
  const r = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST', headers: { 'api-subscription-key': process.env.SARVAM_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ text, target_language_code: `${lang}-IN`, model: 'bulbul:v3', speaker }),
  });
  if (!r.ok) throw new Error(`tts ${r.status} ${await r.text()}`);
  writeFileSync(file, Buffer.from((await r.json()).audios[0], 'base64'));
}
// Counter noise: crowd-like pink noise mixed under the voice.
function noisy(src, dst) {
  if (existsSync(dst)) return;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.09', '-filter_complex', '[0][1]amix=inputs=2:duration=first:weights=1 1', '-ar', '16000', '-ac', '1', dst]);
}

const expectStr = (x) => [x.kind, x.mode, x.total ?? x.amount, x.customer].filter((v) => v !== undefined && v !== null).join(' · ');
function check(d, x) {
  const got = { kind: d.kind, mode: d.kind === 'sale' ? d.mode : undefined, total: d.kind === 'sale' ? d.total : undefined, amount: d.kind === 'payment' ? d.amount : undefined, customer: d.account?.name?.split(' ')[0], question: d.parsed?.question };
  let ok = got.kind === x.kind;
  if (x.mode) ok &&= got.mode === x.mode;
  if (x.total !== undefined) ok &&= got.total === x.total;
  if (x.amount !== undefined) ok &&= got.amount === x.amount;
  if (x.customer) ok &&= got.customer === x.customer;
  if (x.question) ok &&= got.question === x.question;
  if (x.needs) ok = d.needs?.type === x.needs;
  const amountOk = x.total !== undefined ? got.total === x.total : x.amount !== undefined ? got.amount === x.amount : ok;
  return { ok, amountOk, got: d.needs ? `asks: ${d.needs.type}` : expectStr({ kind: got.kind, mode: got.mode, total: got.total, amount: got.amount, customer: got.customer }) };
}

const realDir = process.argv.includes('--real') ? process.argv[process.argv.indexOf('--real') + 1] : null;
const rows = []; const times = [];
for (const c of CASES) {
  const clean = join(RAW, `${c.id}.wav`);
  await tts(c.say, c.lang, c.voice, clean);
  const runs = [{ file: clean, noise: false }, { file: join(RAW, `${c.id}-noisy.wav`), noise: true }];
  noisy(clean, runs[1].file);
  if (realDir) {
    const f = readdirSync(realDir).find((n) => n.startsWith(c.id + '.'));
    if (f) runs.push({ file: join(realDir, f), noise: false, real: true });
  }
  for (const run of runs) {
    const db = openDb(':memory:');
    const t0 = Date.now();
    const stt = await transcribe(readFileSync(run.file), run.file.endsWith('.wav') ? 'audio/wav' : 'audio/mp4');
    const parsed = await understand(stt.text, context(db));
    const d = draftFrom(db, parsed, stt.text);
    times.push(Date.now() - t0);
    const r = check(d, c.expect);
    rows.push({ id: c.id, lang: c.lang, say: c.say, heard: stt.text, noise: run.noise, real: !!run.real, expect: c.expect.needs ? `asks: ${c.expect.needs}` : expectStr(c.expect), got: r.got, ok: r.ok, amount_ok: r.amountOk, ms: Date.now() - t0 });
    console.log(`${r.ok ? 'OK ' : 'XX '} ${c.id.padEnd(14)} ${run.noise ? 'noise' : run.real ? 'real ' : 'clean'}  ${stt.text}  ->  ${r.got}`);
  }
}
times.sort((a, b) => a - b);
const out = {
  ran_at: new Date().toISOString(),
  total: rows.length, exact: rows.filter((r) => r.ok).length, amount_ok: rows.filter((r) => r.amount_ok).length,
  median_ms: times[Math.floor(times.length / 2)],
  languages: [...new Set(CASES.map((c) => c.lang))],
  note: `${CASES.length} counter lines spoken by Sarvam voices, each played clean and with background noise${realDir ? ', plus real recordings' : ''}. "Exact" means the type, payment mode, customer and rupee amount all matched. Time is speech to bill, end to end.`,
  rows,
};
mkdirSync(join(HERE, 'results'), { recursive: true });
writeFileSync(join(HERE, 'results', 'latest.json'), JSON.stringify(out, null, 1));
console.log(`\n${out.exact}/${out.total} exact, ${out.amount_ok}/${out.total} amount right, median ${out.median_ms} ms`);
