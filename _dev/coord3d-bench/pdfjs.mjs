// Text as Firefox's viewer (PDF.js) gives it when the whole page is selected: items in order, line ends at hasEOL.
//   node pdfjs.mjs <dir with PDFs> <node_modules with pdfjs-dist>  ->  <name>.pdfjs.txt
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [dir, modules] = process.argv.slice(2);
const { getDocument } = await import(pathToFileURL(path.join(modules, 'pdfjs-dist/legacy/build/pdf.mjs')).href);
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.pdf')).sort()) {
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(dir, f))), verbosity: 0 }).promise;
  let text = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    for (const it of tc.items) { text += it.str; if (it.hasEOL) text += '\n'; }
    text += '\n';
  }
  fs.writeFileSync(path.join(dir, `${f.slice(0, -4)}.pdfjs.txt`), text);
}
