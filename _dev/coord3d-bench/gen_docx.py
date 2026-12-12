# Word-style SI: tab-separated paragraphs and a Word table, converted to PDF with LibreOffice; ground truth added to truth.json
import json, os, re, sys, subprocess
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_TAB_ALIGNMENT

OUT = sys.argv[1]
app = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'coord3d', 'app.js'), encoding='utf-8').read()
cat = re.search(r'const CATECHIN = `(.*?)`;', app, re.S).group(1).strip().splitlines()[2:]
CATECHIN = [(l.split()[0], *map(float, l.split()[1:4])) for l in cat]
WATER = [('O', 0, 0, 0.1173), ('H', 0, 0.7572, -0.4692), ('H', 0, -0.7572, -0.4692)]
M = '−'
f = lambda v, d=6: f'{v:.{d}f}'.replace('-', M)
truth = json.load(open(os.path.join(OUT, 'truth.json')))

# 10. tabs with decimal tab stops, Calibri-like font, two structures, many pages
d = Document(); st = d.styles['Normal']; st.font.name = 'Carlito'; st.font.size = Pt(10)
d.add_paragraph('Supporting Information').runs[0].bold = True
for name, mol in (('(+)-Catechin', CATECHIN), ('Water', WATER)):
    d.add_paragraph(name).runs[0].bold = True
    d.add_paragraph('E = ' + f(-1066.123456) + ' Hartree')
    for el, x, y, z in mol:
        p = d.add_paragraph(f'{el}\t{f(x)}\t{f(y)}\t{f(z)}')
        p.paragraph_format.space_after = Pt(0)
        for pos in (1.2, 2.2, 3.2): p.paragraph_format.tab_stops.add_tab_stop(Pt(pos * 72), WD_TAB_ALIGNMENT.DECIMAL)
d.save(os.path.join(OUT, '10_word_tabs.docx'))
truth['10_word_tabs'] = [{'name': '(+)-Catechin', 'atoms': [list(a) for a in CATECHIN]}, {'name': 'Water', 'atoms': [list(a) for a in WATER]}]

# 11. a Word table with a header row and atom numbers
d = Document(); st = d.styles['Normal']; st.font.name = 'Liberation Serif'; st.font.size = Pt(9)
d.add_paragraph('Table S3. Cartesian coordinates of (+)-catechin (Å)')
t = d.add_table(rows=1, cols=5); t.style = 'Table Grid'
for c, h in zip(t.rows[0].cells, ['No.', 'Atom', 'X', 'Y', 'Z']): c.text = h
for i, (el, x, y, z) in enumerate(CATECHIN):
    cells = t.add_row().cells
    for c, v in zip(cells, [str(i + 1), el, f(x), f(y), f(z)]): c.text = v
d.save(os.path.join(OUT, '11_word_table.docx'))
truth['11_word_table'] = [{'name': 'catechin', 'atoms': [list(a) for a in CATECHIN]}]

for n in ('10_word_tabs', '11_word_table'):
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', OUT, os.path.join(OUT, n + '.docx')], capture_output=True, timeout=180)
json.dump(truth, open(os.path.join(OUT, 'truth.json'), 'w'), indent=0)
print('ok', [n for n in os.listdir(OUT) if n.endswith('.pdf')])
