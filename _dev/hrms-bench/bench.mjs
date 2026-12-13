// How HRMS Calc's paper-text check reads the HRMS statements in real SI files. Usage:
//   node bench.mjs <hrms-calc dir> <corpus dir> [<records.jsonl>]
// The corpus is the one _dev/coord3d-bench/prepare.sh builds: <corpus dir>/real and /epmc hold
// <name>.<reader>.txt, the text of each SI PDF as that reader gives it.
// Prints one JSON object: { set: { reader: { metric: value } } }.
//   records: statements found (one per "calcd"/"calculated"/"requires" keyword that is read or reported)
//   unparsed: statements reported as unreadable (no formula, no value, ...)
//   ok / warn / error: statements read, by result (error includes values that differ from the recalculation)
//   electron: statements whose stated value matches only without the electron mass (a convention of the paper,
//             not a reading error)
//   files: text files with at least one statement
// With <records.jsonl>, every statement is written as one line, so that two versions can be compared statement
// by statement (run.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [dir, corpus, recordsOut] = process.argv.slice(2);
const { checkText } = await import(pathToFileURL(path.resolve(dir, 'si.js')).href);
const READERS = ['pdfium', 'pdfjs', 'poppler-layout', 'pypdf', 'pdfminer', 'poppler'];
const out = {}, lines = [];
for (const set of ['real', 'epmc', 'drive']) {
  const d = path.join(corpus, set);
  if (!fs.existsSync(d)) continue;
  const names = fs.readdirSync(d).filter(f => f.endsWith('.pdf')).map(f => f.slice(0, -4)).sort();
  out[set] = {};
  for (const rd of READERS) {
    const m = { files: 0, records: 0, unparsed: 0, ok: 0, warn: 0, error: 0, electron: 0 };
    for (const name of names) {
      const p = path.join(d, `${name}.${rd}.txt`);
      if (!fs.existsSync(p)) continue;
      const rs = checkText(fs.readFileSync(p, 'utf8'));
      if (rs.length) m.files++;
      rs.forEach((r, i) => {
        m.records++; m[r.status]++;
        if (r.codes.includes('electron')) m.electron++;
        if (recordsOut) lines.push(JSON.stringify({ set, name, reader: rd, i, status: r.status, codes: r.codes, formula: r.formula, ion: r.ion, stated: r.stated, found: r.found, snippet: r.snippet }));
      });
    }
    out[set][rd] = m;
  }
}
if (recordsOut) fs.writeFileSync(recordsOut, lines.join('\n') + '\n');
console.log(JSON.stringify(out));
