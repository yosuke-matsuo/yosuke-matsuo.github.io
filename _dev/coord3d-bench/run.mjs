// Compare the reading accuracy of Coord3D versions on the same corpus, and record the result.
//   node _dev/coord3d-bench/run.mjs --corpus <dir> [--ref <git ref>]... [--record <label>]
// Each --ref is a commit whose coord3d/ is taken with git archive; the working tree is always measured last
// ("work"). Without --ref, the commit last recorded in results.tsv is the baseline.
// --record appends the working tree's numbers to results.tsv (date in JST, commit, label); with --record-refs the
// --ref commits are recorded too, with the same label. Only a committed coord3d/ is recorded, so every recorded
// commit can be measured again as a baseline.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '..', '..');
const RESULTS = path.join(here, 'results.tsv');
const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const corpus = opt('--corpus'), label = opt('--record');
if (!corpus) { console.error('usage: node run.mjs --corpus <dir> [--ref <ref>]... [--record <label>]'); process.exit(2); }
const refs = args.flatMap((a, i) => (a === '--ref' ? [args[i + 1]] : []));
const recorded = fs.existsSync(RESULTS) ? fs.readFileSync(RESULTS, 'utf8').trim().split('\n').slice(1).map(l => l.split('\t')) : [];
if (!refs.length && recorded.length) refs.push(recorded[recorded.length - 1][1]);

const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
const measure = dir => JSON.parse(execFileSync(process.execPath, [path.join(here, 'bench.mjs'), dir, corpus], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const runs = [];
for (const ref of refs) {
  const sha = git('rev-parse', '--short', `${ref}^{commit}`), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'coord3d-'));
  execFileSync('sh', ['-c', `git archive ${sha} coord3d | tar -x -C "${tmp}"`], { cwd: repo });
  runs.push({ name: sha, m: measure(path.join(tmp, 'coord3d')) });
  fs.rmSync(tmp, { recursive: true, force: true });
}
const head = git('rev-parse', '--short', 'HEAD'), dirty = git('status', '--porcelain', '--', 'coord3d') !== '';
if (label && dirty) { console.error('coord3d/ has uncommitted changes: commit them before --record'); process.exit(2); }
runs.push({ name: dirty ? `${head}+work` : head, shown: 'work tree', m: measure(path.join(repo, 'coord3d')) });

const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : '-');
const cell = (set, m) => (set === 'syn' || m.structs
  ? `${m.files_ok}/${m.files} files, ${m.structs_ok}/${m.structs} structures (${pct(m.structs_ok, m.structs)}), extra ${m.extra}`
  : `atoms ${m.atoms}/${m.triples} (${pct(m.atoms, m.triples)}), suspect ${m.suspect}/${m.read}`) + (m.missing ? `, MISSING ${m.missing} samples` : '');
for (const set of Object.keys(runs[runs.length - 1].m)) {
  console.log(`\n== ${set}`);
  for (const rd of Object.keys(runs[runs.length - 1].m[set])) {
    console.log(rd);
    for (const r of runs) if (r.m[set]?.[rd]) console.log(`  ${(r.shown || r.name).padEnd(14)} ${cell(set, r.m[set][rd])}`);
  }
}

if (label) {
  const recordRuns = args.includes('--record-refs') ? runs : [runs[runs.length - 1]], jst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  const lines = [];
  for (const run of recordRuns) for (const [set, readers] of Object.entries(run.m))
    for (const [rd, m] of Object.entries(readers))
      lines.push([jst, run.name, label, set, rd, m.files, m.files_ok, m.structs, m.structs_ok, m.extra, m.atoms, m.triples, m.suspect, m.read, m.missing].join('\t'));
  if (!fs.existsSync(RESULTS)) fs.writeFileSync(RESULTS, 'date_jst\tcommit\tlabel\tset\treader\tfiles\tfiles_ok\tstructs\tstructs_ok\textra\tatoms\ttriples\tsuspect\tread\tmissing\n');
  fs.appendFileSync(RESULTS, lines.join('\n') + '\n');
  console.log(`\nrecorded ${lines.length} rows in ${path.relative(repo, RESULTS)}`);
}
