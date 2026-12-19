"""Copy a staged Snap2CDXML build into snap2cdxml/ for GitHub Pages.

usage: python3 _dev/snap2cdxml_publish.py <staged snap2cdxml dir> <version, e.g. 20261219-1>

The model file is split into two scripts (each under 50 MB): the first keeps the tokens and the
encoder graph ("read"), the second adds the decoder graph ("write"). engine.js checks the SHA-256
of both decoded graphs before use. Script URLs get ?v=<version>; the page is noindex until it is
listed on tools.html.
"""
import base64
import hashlib
import re
import shutil
import sys
from pathlib import Path

SHA = {'read': 'd27dd6368f1b19dd0788f805207a07b4a05b1b8164a8d59cc949a9af162891a3',
       'write': '5422d59d8d469bb75d99a46316bca108bf558bee562926b326da8093547400b9'}
LIMIT = 50_000_000

src, version = Path(sys.argv[1]), sys.argv[2]
if not re.fullmatch(r'\d{8}-\d+', version):
    raise SystemExit('version must look like 20261219-1')
out = Path(__file__).resolve().parents[1] / 'snap2cdxml'
if out.exists():
    shutil.rmtree(out)
shutil.copytree(src, out)

model = out / 'assets/molparser-mobile-v2.js'
text = model.read_text(encoding='utf8')
for key in SHA:
    m = re.search(r'^' + key + r':"([^"]*)"', text, re.M)
    if hashlib.sha256(base64.b64decode(m.group(1))).hexdigest() != SHA[key]:
        raise SystemExit('model graph differs: ' + key)
i = text.index('\nwrite:"')
j = text.index('"', i + len('\nwrite:"'))
write = text[i + len('\nwrite:"'):j]
if text[j + 1:].replace(',', '').strip() != '};':
    raise SystemExit('unexpected end of the model file')
model.write_text(text[:i].rstrip().rstrip(',') + '\n};\n', encoding='utf8')
second = out / 'assets/molparser-mobile-v2-write.js'
second.write_text('/* MolParser-Mobile-V2 (CC BY-NC-SA 4.0), second model graph. See molparser-mobile-v2.js and '
                  'licenses/MolParser-Mobile-V2.txt. */\nmodelGraphs.write="' + write + '";\n', encoding='utf8')

notice = out / 'assets/licenses/MolParser-Mobile-V2.txt'
n = notice.read_text(encoding='utf8')
old = 'embedded in assets/molparser-mobile-v2.js are'
if old not in n:
    raise SystemExit('license notice changed')
notice.write_text(n.replace(old, 'embedded in assets/molparser-mobile-v2.js and\nassets/molparser-mobile-v2-write.js are'),
                  encoding='utf8')

page = out / 'index.html'
h = page.read_text(encoding='utf8')
tag = '<script defer src="assets/molparser-mobile-v2.js"></script>'
if h.count(tag) != 1:
    raise SystemExit('model script tag not found')
h = h.replace(tag, tag + '<script defer src="assets/molparser-mobile-v2-write.js"></script>')
h = re.sub(r'src="assets/([a-z0-9-]+\.js)"', lambda m: f'src="assets/{m.group(1)}?v={version}"', h)
h = re.sub(r'\?v=\d{8}-\d+', '?v=' + version, h)
viewport = '<meta name="viewport" content="width=device-width,initial-scale=1">'
h = h.replace(viewport, viewport + '\n<meta name="robots" content="noindex">', 1)
page.write_text(h, encoding='utf8')

big = [p.name for p in out.rglob('*') if p.is_file() and p.stat().st_size >= LIMIT]
if big:
    raise SystemExit('files of 50 MB or more: ' + ', '.join(big))
print('snap2cdxml/ written,', sum(p.stat().st_size for p in out.rglob('*') if p.is_file()) // 1_000_000, 'MB')
