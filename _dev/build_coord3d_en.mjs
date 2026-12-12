// Write the text of Coord3D into its HTML and make the English page.
//
//   node _dev/build_coord3d_en.mjs           fill coord3d/index.html (Japanese) and write coord3d/en/index.html
//   node _dev/build_coord3d_en.mjs --check   exit 1 if either file is out of date (used by the tests)
//
// The strings are in coord3d/text.js. Every element with data-t="key" gets the text the page script would
// put in, so the initial HTML that search engines read is complete
// in each language. Edit coord3d/index.html (structure) and text.js (text), then run this script.
// Do not edit coord3d/en/index.html by hand.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'coord3d');
const { strings } = await import(pathToFileURL(path.join(dir, 'text.js')).href);
const BASE = 'https://yosuke-matsuo.github.io/coord3d/';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// end of the element whose start tag ends at `from` (same tag name nested inside is counted)
function closeOf(html, tag, from) {
  const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, 'gi');
  re.lastIndex = from; let depth = 1, m;
  while ((m = re.exec(html))) {
    if (m[0][1] === '/') { if (--depth === 0) return m.index; } else depth++;
  }
  throw new Error(`no </${tag}> after ${from}`);
}

function fillText(html, lang) {
  const re = /<(\w+)\b[^>]*\sdata-t="(\w+)"[^>]*>/g; let out = '', last = 0, m;
  while ((m = re.exec(html))) {
    const [open, tag, key] = m, start = m.index + open.length, end = closeOf(html, tag, start);
    const v = strings[lang][key];
    out += html.slice(last, start) + (typeof v === 'string' ? (tag.toLowerCase() === 'option' ? esc(v) : v) : html.slice(start, end));
    last = end; re.lastIndex = end;
  }
  return out + html.slice(last);
}

function page(lang) {
  const src = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const t = strings[lang], en = lang === 'en';
  let h = fillText(src, lang);
  h = h.replace(/aria-label="[^"]*" data-t-label="(\w+)"/g, (m0, k) => {
    if (typeof strings[lang][k] !== 'string') throw new Error(`no string: ${k}`);
    return `aria-label="${esc(strings[lang][k])}" data-t-label="${k}"`;
  });
  h = h.replace(/title="[^"]*" data-t-title="(\w+)"/g, (m0, k) => `title="${esc(strings[lang][k])}" data-t-title="${k}"`);
  h = h.replace(/alt="[^"]*" data-t-alt="(\w+)"/g, (m0, k) => `alt="${esc(strings[lang][k])}" data-t-alt="${k}"`);
  h = h.replace(/placeholder="[^"]*" data-t-placeholder="(\w+)"/g, (m0, k) => `placeholder="${esc(strings[lang][k]).replace(/\n/g, '&#10;')}" data-t-placeholder="${k}"`);
  const set = (re, value) => { if (!re.test(h)) throw new Error(`not found: ${re}`); h = h.replace(re, (m0, a, b) => a + value + b); };
  set(/(<html lang=")[a-z]+(">)/, lang);
  set(/(<title>)[^<]*(<\/title>)/, esc(t.title));
  set(/(<meta name="description" content=")[^"]*(">)/, esc(t.metaDescription));
  set(/(<meta property="og:title" content=")[^"]*(">)/, esc(t.title));
  set(/(<meta property="og:description" content=")[^"]*(">)/, esc(t.metaDescription));
  set(/("description": ")[^"]*(",)/, t.metaDescription.replace(/"/g, '\\"'));
  set(/(<meta property="og:locale" content=")[^"]*(">)/, en ? 'en_US' : 'ja_JP');
  set(/(<link rel="canonical" href=")[^"]*(">)/, BASE + (en ? 'en/' : ''));
  set(/(<meta property="og:url" content=")[^"]*(">)/, BASE + (en ? 'en/' : ''));
  set(/(<meta property="og:image" content="https:\/\/yosuke-matsuo\.github\.io\/images\/og\/coord3d-)[a-z]+(\.png">)/, en ? 'en' : 'ja');
  set(/(<button type="button" id="langJa" lang="ja" aria-pressed=")[a-z]+(")/, String(!en));
  set(/(<button type="button" id="langEn" lang="en" aria-pressed=")[a-z]+(")/, String(en));
  if (en) {
    h = h.replace('<!doctype html>\n', '<!doctype html>\n<!-- English page generated from ../index.html and ../text.js by _dev/build_coord3d_en.mjs. Do not edit by hand. -->\n');
    h = h.replace(`"url": "${BASE}",`, `"url": "${BASE}en/",`);
    h = h.replace('<meta property="og:site_name" content="Yosuke Matsuo（松尾洋介）">', '<meta property="og:site_name" content="Yosuke Matsuo">');
    h = h.replace('2.5.5（<a href="vendor/3Dmol-LICENSE.txt">BSD 3-Clause License</a>、同梱の部品 <a href="vendor/3Dmol-third-party-LICENSES.txt">pako・UPNG.js・netcdfjs・iobuffer</a> は MIT License ほか）', '2.5.5 (<a href="vendor/3Dmol-LICENSE.txt">BSD 3-Clause License</a>; the bundled parts <a href="vendor/3Dmol-third-party-LICENSES.txt">pako, UPNG.js, netcdfjs and iobuffer</a> are under the MIT License and others)');
    // one folder deeper: files of Coord3D are in ../, the personal pages in ../../en/
    h = h.replace(/\b(href|src)="(?!https?:|#|\.\.\/|\/)([^"]+)"/g, (m0, a, v) => `${a}="../${v}"`);
    h = h.replace(/\bhref="\.\.\/(index|research|publications|tools)\.html"/g, (m0, f) => `href="../../en/${f}.html"`);
  }
  return h;
}

const check = process.argv.includes('--check');
fs.mkdirSync(path.join(dir, 'en'), { recursive: true });
const stale = [];
for (const [lang, file] of [['ja', 'index.html'], ['en', 'en/index.html']]) {
  const out = page(lang), dest = path.join(dir, file);
  if (check) { if (!fs.existsSync(dest) || fs.readFileSync(dest, 'utf8') !== out) stale.push('coord3d/' + file); }
  else fs.writeFileSync(dest, out);
}
if (stale.length) { console.log(`out of date: ${stale.join(', ')} (run node _dev/build_coord3d_en.mjs)`); process.exit(1); }
console.log(check ? 'Coord3D pages are up to date' : 'wrote coord3d/index.html and coord3d/en/index.html');
