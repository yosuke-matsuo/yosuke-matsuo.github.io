// Reading accuracy of Coord3D on PDF copies. Usage:
//   node bench.mjs <coord3d dir> <corpus dir>
// <corpus dir>/syn: synthetic PDFs with truth.json; <corpus dir>/real and /epmc: SI PDFs of corpus.tsv and
// corpus_epmc.tsv; /drive and /drive2: SI PDFs of corpus_drive.tsv and corpus_drive2.tsv (truth.json optional).
// Each <name>.<reader>.txt is the text of <name>.pdf as that reader gives it (extract.py, pdfjs.mjs).
// Prints one JSON object: { set: { reader: { metric: value } } }.
//   files_ok / files: files whose every structure matches the truth (same order, elements, coordinates within 2e-4 A)
//   structs_ok / structs: truth structures found among the structures read (elements and coordinates)
//   extra: structures read that match no truth structure
//   atoms / triples: atoms read / lines of three decimals in the text (real SI without truth; not 100% at best)
//   suspect: structures that fall apart into bonded fragments, have atoms < 0.5 A apart, or have <= 2 atoms
//            (multi-molecule structures such as complexes also count)
//   missing: expected samples (truth.json; for real/ also corpus.tsv) without this reader's text; their truth
//            structures count as not found, so an incomplete corpus does not raise the rates
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [dir, corpus] = process.argv.slice(2);
const { parseCoordinates } = await import(pathToFileURL(path.resolve(dir, 'parse.js')).href);
const { findBonds } = await import(pathToFileURL(path.resolve(dir, 'analyze.js')).href);
export const READERS = ['pdfium', 'pdfjs', 'poppler-layout', 'pypdf', 'pdfminer', 'poppler'];
const TOL = 2e-4;

const same = (w, s) => w.atoms.length === s.atoms.length &&
  w.atoms.every((a, i) => a[0] === s.atoms[i].sym && Math.abs(a[1] - s.atoms[i].x) <= TOL && Math.abs(a[2] - s.atoms[i].y) <= TOL && Math.abs(a[3] - s.atoms[i].zc) <= TOL);
const fragments = atoms => {
  const root = atoms.map((a, i) => i), find = i => (root[i] === i ? i : (root[i] = find(root[i])));
  // contacts of group 1 and 2 metals (K+ with O) link the pieces too, as bonds did before they were told apart
  const found = findBonds(atoms);
  for (const [p, q] of [...found.bonds, ...(found.contacts || [])]) root[find(p)] = find(q);
  return new Set(atoms.map((a, i) => find(i))).size;
};
const triples = t => t.split('\n').reduce((n, l) => n + Math.floor((l.match(/[-−–]?\d+\.\d{3,}/g) || []).length / 3), 0);

const out = {};
const LISTS = { real: 'corpus.tsv', epmc: 'corpus_epmc.tsv', drive: 'corpus_drive.tsv', drive2: 'corpus_drive2.tsv' };
for (const set of ['syn', 'real', 'epmc', 'drive', 'drive2']) {
  const d = path.join(corpus, set);
  if (!fs.existsSync(d)) continue;
  const truth = fs.existsSync(path.join(d, 'truth.json')) ? JSON.parse(fs.readFileSync(path.join(d, 'truth.json'), 'utf8')) : {};
  const list = LISTS[set] && path.join(path.dirname(new URL(import.meta.url).pathname), LISTS[set]);
  const listed = list && fs.existsSync(list) ? fs.readFileSync(list, 'utf8')
    .split('\n').filter(l => l && !l.startsWith('#')).map(l => `${l.split('\t')[0]}_SI`) : [];
  const names = [...new Set([...fs.readdirSync(d).filter(f => f.endsWith('.pdf')).map(f => f.slice(0, -4)), ...Object.keys(truth), ...listed])].sort();
  out[set] = {};
  for (const rd of READERS) {
    const m = { files: 0, files_ok: 0, structs: 0, structs_ok: 0, extra: 0, atoms: 0, triples: 0, suspect: 0, read: 0, missing: 0 };
    for (const name of names) {
      const p = path.join(d, `${name}.${rd}.txt`);
      if (!fs.existsSync(p)) {
        m.missing++;
        if (truth[name]) { m.files++; m.structs += truth[name].length; }
        continue;
      }
      const text = fs.readFileSync(p, 'utf8'), r = parseCoordinates(text);
      m.read += r.structures.length;
      for (const s of r.structures) {
        m.atoms += s.atoms.length;
        if (s.atoms.length <= 2 || (s.atoms.length <= 400 && (fragments(s.atoms) > 1 || findBonds(s.atoms).close.length))) m.suspect++;
      }
      m.triples += triples(text);
      const want = truth[name];
      if (!want) continue;
      m.files++;
      if (want.length === r.structures.length && want.every((w, k) => same(w, r.structures[k]))) m.files_ok++;
      const used = new Set();
      for (const w of want) {
        m.structs++;
        const k = r.structures.findIndex((s, j) => !used.has(j) && same(w, s));
        if (k >= 0) { used.add(k); m.structs_ok++; }
      }
      m.extra += r.structures.length - used.size;
    }
    out[set][rd] = m;
  }
}
console.log(JSON.stringify(out));
