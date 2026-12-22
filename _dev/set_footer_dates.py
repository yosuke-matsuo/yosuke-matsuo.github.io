#!/usr/bin/env python3
"""Set each personal page's footer date ("最終更新") from its sitemap lastmod.

Usage: python3 _dev/set_footer_dates.py [--check]
404.html is not in the sitemap and keeps its own date.
Run python3 _dev/build_en.py afterwards to update en/.
"""
import re, sys, pathlib, datetime
ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = 'https://yosuke-matsuo.github.io/'
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
FOOT = re.compile(r'<p data-ja="最終更新：[^"]*" data-en="Last updated: [^"]*" class="copyright">最終更新：[^<]*</p>')

def footer(d):
    ja = f'最終更新：{d.year}年{d.month}月{d.day}日'
    en = f'Last updated: {MONTHS[d.month - 1]} {d.day}, {d.year}'
    return f'<p data-ja="{ja}" data-en="{en}" class="copyright">{ja}</p>'

def main():
    check = '--check' in sys.argv
    sm = (ROOT / 'sitemap.xml').read_text(encoding='utf-8')
    stale = []
    for loc, day in re.findall(r'<loc>([^<]+)</loc><lastmod>([\d-]+)</lastmod>', sm):
        rel = loc[len(BASE):]
        if rel.startswith(('en/', 'hrms-calc/', 'coord3d/', 'snap2cdxml/')):
            continue
        f = ROOT / (rel + 'index.html' if rel == '' or rel.endswith('/') else rel)
        s = f.read_text(encoding='utf-8')
        new = FOOT.sub(footer(datetime.date.fromisoformat(day)), s)
        if new != s:
            stale.append(str(f.relative_to(ROOT)))
            if not check:
                f.write_text(new, encoding='utf-8')
    if check and stale:
        print('footer date differs from sitemap lastmod: ' + ', '.join(stale)); sys.exit(1)
    print('footer dates match sitemap lastmod' if check else f'updated {len(stale)} pages')

main()
