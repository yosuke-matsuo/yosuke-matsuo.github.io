"""Write a release copy of a web tool for its own repository (archived by Zenodo on each GitHub Release).

    python3 _dev/release_tool.py <tool> <output folder> <version> <release date YYYY-MM-DD>

<tool> is hrms-calc, coord3d or snap2cdxml.

Copies the tool folder as published on the site, points the links that leave the tool folder (the site's top page and
tool list) at the live site, adds the tool's tests (none for snap2cdxml), and writes README.md, CITATION.cff, package.json and LICENSE from
_dev/release/<tool>/ with the version and date filled in. The output folder must be empty or missing.
"""
import re, shutil, sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
LIVE = 'https://yosuke-matsuo.github.io/'
TOOLS = {'hrms-calc': {'tests': ['unit.test.mjs', 'features.test.mjs'], 'license': 'LICENSE.txt'},
         'coord3d': {'tests': ['coord3d.test.mjs'], 'license': 'LICENSE.txt'},
         # developed in a separate repository; its MIT License is kept with the release files
         'snap2cdxml': {'tests': [], 'license': '../_dev/release/snap2cdxml/LICENSE'}}


def main(tool, out, version, date):
    if tool not in TOOLS: sys.exit(f'unknown tool: {tool}')
    if not re.fullmatch(r'\d+\.\d+\.\d+', version): sys.exit('version must look like 1.0.0')
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date): sys.exit('date must look like 2026-12-20')
    out = Path(out).resolve()
    if out.exists() and any(p.name != '.git' for p in out.iterdir()): sys.exit(f'{out} is not empty')
    src, conf = SITE / tool, TOOLS[tool]
    shutil.copytree(src, out / tool, dirs_exist_ok=True)
    # links that leave the tool folder go to the live site
    for page in (out / tool).rglob('*.html'):
        depth = len(page.relative_to(out / tool).parts) - 1
        up = '../' * (depth + 1)
        t = page.read_text(encoding='utf-8')
        t = re.sub(r'(href|src)="' + re.escape(up) + r'([^"]*)"', lambda m: f'{m[1]}="{LIVE}{m[2]}"', t)
        if re.search(r'(href|src)="' + re.escape(up), t): sys.exit(f'link outside the tool left in {page}')
        page.write_text(t, encoding='utf-8')
    if conf['tests']: (out / 'tests').mkdir(exist_ok=True)
    for f in conf['tests']: shutil.copy2(SITE / '_dev' / 'tests' / f, out / 'tests' / f)
    shutil.copy2(src / conf['license'], out / 'LICENSE')
    # package.json declares the .js files as ES modules, so that Node.js reads them as such in the tests
    for f in ('README.md', 'CITATION.cff', 'package.json'):
        t = (SITE / '_dev' / 'release' / tool / f).read_text(encoding='utf-8')
        (out / f).write_text(t.replace('{{VERSION}}', version).replace('{{DATE}}', date), encoding='utf-8')
    print(f'{tool} {version} ({date}) written to {out}')


if __name__ == '__main__':
    if len(sys.argv) != 5: sys.exit(__doc__)
    main(*sys.argv[1:])
