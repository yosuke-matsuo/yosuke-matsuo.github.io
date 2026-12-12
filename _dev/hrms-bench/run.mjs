// Compare how HRMS Calc versions read the HRMS statements of the same SI corpus, and record the result.
//   node _dev/hrms-bench/run.mjs --corpus <dir> [--ref <git ref>]... [--record <label>] [--changes <n>]
// The corpus is built by _dev/coord3d-bench/prepare.sh. Each --ref is a commit whose hrms-calc/ is taken with
// git archive; the working tree is measured last. Without --ref, the commit last recorded in results.tsv is the
// baseline. The statements read differently by the baseline (the first version) and the working tree are listed
// for the PDFium and PDF.js text (up to --changes, default 40), so that each change can be checked by hand.
// --record appends the working tree's numbers to results.tsv (date in JST, commit, label); with --record-refs the
// --ref commits are recorded too, with the same label. Only a committed hrms-calc/ is recorded.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '..', '..');
const RESULTS = path.join(here, 'results.tsv');
const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const corpus = opt('--corpus'), label = opt('--record'), maxChanges = Number(opt('--changes') ?? 40);
if (!corpus) { console.error('usage: node run.mjs --corpus <dir> [--ref <ref>]... [--record <label>]'); process.exit(2); }
const refs = args.flatMap((a, i) => (a === '--ref' ? [args[i + 1]] : []));
const recorded = fs.existsSync(RESULTS) ? fs.readFileSync(RESULTS, 'utf8').trim().split('\n').slice(1).map(l => l.split('\t')) : [];
if (!refs.length && recorded.length) refs.push(recorded[recorded.length - 1][1]);

const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hrms-bench-'));
const measure = (dir, name) => {
  const rec = path.join(tmpRoot, `${name}.jsonl`);
  const m = JSON.parse(execFileSync(process.execPath, [path.join(here, 'bench.mjs'), dir, corpus, rec], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  return { m, recs: fs.readFileSync(rec, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) };
};
const runs = [];
for (const ref of refs) {
  const sha = git('rev-parse', '--short', `${ref}^{commit}`), tmp = fs.mkdtempSync(path.join(tmpRoot, 'src-'));
  execFileSync('sh', ['-c', `git archive ${sha} hrms-calc | tar -x -C "${tmp}"`], { cwd: repo });
  runs.push({ name: sha, ...measure(path.join(tmp, 'hrms-calc'), sha) });
}
const head = git('rev-parse', '--short', 'HEAD'), dirty = git('status', '--porcelain', '--', 'hrms-calc') !== '';
if (label && dirty) { console.error('hrms-calc/ has uncommitted changes: commit them before --record'); process.exit(2); }
runs.push({ name: dirty ? `${head}+work` : head, shown: 'work tree', ...measure(path.join(repo, 'hrms-calc'), 'work') });

const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : '-');
const cell = m => `${m.records} statements: read ${m.records - m.unparsed} (${pct(m.records - m.unparsed, m.records)}), ok ${m.ok}, warn ${m.warn}, error ${m.error} (electron ${m.electron}), unreadable ${m.unparsed}`;
const last = runs[runs.length - 1];
for (const set of Object.keys(last.m)) {
  console.log(`\n== ${set}`);
  for (const rd of Object.keys(last.m[set])) {
    console.log(rd);
    for (const r of runs) if (r.m[set]?.[rd]) console.log(`  ${(r.shown || r.name).padEnd(14)} ${cell(r.m[set][rd])}`);
  }
}

if (runs.length > 1) {
  const key = r => [r.status, r.codes.join(','), r.formula, r.ion, r.stated, r.found].join(' | ');
  const group = recs => { const g = new Map(); for (const r of recs) if (r.reader === 'pdfium' || r.reader === 'pdfjs') { const k = `${r.set}/${r.name}.${r.reader}`; if (!g.has(k)) g.set(k, []); g.get(k).push(r); } return g; };
  const a = group(runs[0].recs), b = group(last.recs);
  let shown = 0, total = 0;
  console.log(`\n== statements read differently (${runs[0].name} -> work tree; PDFium and PDF.js)`);
  for (const k of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const left = (a.get(k) || []).map(key), right = (b.get(k) || []).map(key);
    const only = (x, y) => { const c = new Map(); for (const v of y) c.set(v, (c.get(v) || 0) + 1); return x.filter(v => (c.get(v) || 0) > 0 ? (c.set(v, c.get(v) - 1), false) : true); };
    const gone = only(left, right), added = only(right, left);
    if (!gone.length && !added.length) continue;
    total += gone.length + added.length;
    if (shown >= maxChanges) continue;
    console.log(k);
    for (const v of gone) if (shown++ < maxChanges) console.log(`  - ${v}`);
    for (const v of added) if (shown++ < maxChanges) console.log(`  + ${v}`);
  }
  console.log(`${total} lines differ${total > shown ? ` (first ${maxChanges} shown)` : ''}`);
}

if (label) {
  const jst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' '), lines = [];
  for (const run of args.includes('--record-refs') ? runs : [last]) for (const [set, readers] of Object.entries(run.m))
    for (const [rd, m] of Object.entries(readers))
      lines.push([jst, run.name, label, set, rd, m.files, m.records, m.unparsed, m.ok, m.warn, m.error, m.electron].join('\t'));
  if (!fs.existsSync(RESULTS)) fs.writeFileSync(RESULTS, 'date_jst\tcommit\tlabel\tset\treader\tfiles\trecords\tunparsed\tok\twarn\terror\telectron\n');
  fs.appendFileSync(RESULTS, lines.join('\n') + '\n');
  console.log(`\nrecorded ${lines.length} rows in ${path.relative(repo, RESULTS)}`);
}
fs.rmSync(tmpRoot, { recursive: true, force: true });
