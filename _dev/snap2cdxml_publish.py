"""Copy a staged Snap2CDXML build into snap2cdxml/ for GitHub Pages.

usage: python3 _dev/snap2cdxml_publish.py <staged snap2cdxml dir> <version, e.g. 20261219-1>

The model file is split into two scripts (each under 50 MB): the first keeps the tokens and the
encoder graph ("read"), the second adds the decoder graph ("write"). engine.js checks the SHA-256
of both decoded graphs before use. Script URLs get ?v=<version>; the large files get a hash of their
content instead, so that a new version does not download them again when they have not changed.
"""
import base64
import hashlib
import re
import shutil
import sys
from datetime import datetime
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

# the files that rarely change are named by their content
LARGE = ('data.js', 'molparser-mobile-v2.js', 'molparser-mobile-v2-write.js', 'rdkit.js', 'samples.js')
tags = {n: 'c' + hashlib.sha256((out / 'assets' / n).read_bytes()).hexdigest()[:10] for n in LARGE}

# the Japanese page and the English page use the same assets
for name, up in (('index.html', ''), ('en/index.html', '../')):
    page = out / name
    h = page.read_text(encoding='utf8')
    tag = f'<script defer src="{up}assets/molparser-mobile-v2.js"></script>'
    if h.count(tag) != 1:
        raise SystemExit('model script tag not found: ' + name)
    h = h.replace(tag, tag + f'<script defer src="{up}assets/molparser-mobile-v2-write.js"></script>')
    h = re.sub(rf'src="{re.escape(up)}assets/([a-z0-9-]+\.js)"', lambda m: f'src="{up}assets/{m.group(1)}?v={tags.get(m.group(1), version)}"', h)
    h = re.sub(r'\?v=\d{8}-\d+', '?v=' + version, h)
    # the last line of the page: date and version of this build
    d = datetime.strptime(version[:8], '%Y%m%d')
    when = (f'最終更新 {d.year}年{d.month}月{d.day}日（版 {version}）' if not up
            else f'Last updated: {d:%B} {d.day}, {d.year} (version {version})')
    h, n = re.subn(r'(<span id="updated">)[^<]*(</span>)', lambda m: m.group(1) + when + m.group(2), h)
    if n != 1:
        raise SystemExit('no place for the date of the update: ' + name)
    page.write_text(h, encoding='utf8')

big = [p.name for p in out.rglob('*') if p.is_file() and p.stat().st_size >= LIMIT]
if big:
    raise SystemExit('files of 50 MB or more: ' + ', '.join(big))
print('snap2cdxml/ written,', sum(p.stat().st_size for p in out.rglob('*') if p.is_file()) // 1_000_000, 'MB')
