# Synthetic SI-like PDFs with coordinate tables in many layouts, plus their ground truth.
import json, re, os, sys
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
app = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'coord3d', 'app.js'), encoding='utf-8').read()
cat = re.search(r'const CATECHIN = `(.*?)`;', app, re.S).group(1).strip().splitlines()[2:]
CATECHIN = [(l.split()[0], *map(float, l.split()[1:4])) for l in cat]
ETHANOL = [('C', -0.8544, 0.2235, 0.2418), ('C', 0.3871, -0.3585, -0.4015), ('O', 1.5316, 0.3843, -0.0073), ('H', -1.7476, -0.3278, -0.0651),
           ('H', -0.9749, 1.2758, -0.0359), ('H', -0.7771, 0.1892, 1.3335), ('H', 0.5283, -1.4032, -0.1080), ('H', 0.3103, -0.3138, -1.4917), ('H', 1.5966, 0.3305, 0.9614)]
WATER = [('O', 0, 0, 0.1173), ('H', 0, 0.7572, -0.4692), ('H', 0, -0.7572, -0.4692)]
Z = {'H': 1, 'C': 6, 'N': 7, 'O': 8}

FONTS = {}
def font(name, path):
    pdfmetrics.registerFont(TTFont(name, path)); FONTS[name] = path
font('Serif', '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf')
font('SerifB', '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf')
font('Sans', '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf')
font('Mono', '/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf')
font('DejaVu', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')

MINUS = '−'
def num(v, d=6, minus='-'):
    s = f'{v:.{d}f}'
    return s.replace('-', minus)

truth = {}

class Doc:
    def __init__(self, name, size=A4):
        self.name, self.size = name, size
        self.c = canvas.Canvas(os.path.join(OUT, name + '.pdf'), pagesize=size)
        self.page = 1; self.y = size[1] - 60
    def footer(self):
        self.c.setFont('Serif', 9); self.c.drawCentredString(self.size[0] / 2, 30, f'S{self.page}')
        self.c.setFont('Serif', 8); self.c.drawString(50, self.size[1] - 30, 'Supporting Information')
    def newpage(self):
        self.footer(); self.c.showPage(); self.page += 1; self.y = self.size[1] - 60
    def text(self, s, f='Serif', size=10, x=50):
        if self.y < 60: self.newpage()
        self.c.setFont(f, size); self.c.drawString(x, self.y, s); self.y -= size * 1.35
    def save(self):
        self.footer(); self.c.save()

def right(c, x, y, s): c.drawRightString(x, y, s)

def table_rows(d, atoms, cols, f='Serif', size=10, minus=MINUS, digits=6, numbered=False, atomic=False, lead=1.3):
    for i, (el, x, y, z) in enumerate(atoms):
        if d.y < 60: d.newpage()
        d.c.setFont(f, size)
        xs = cols
        k = 0
        if numbered: right(d.c, xs[k], d.y, str(i + 1)); k += 1
        if atomic: right(d.c, xs[k], d.y, str(Z[el])); k += 1
        else: d.c.drawString(xs[k], d.y, el); k += 1
        for v in (x, y, z): right(d.c, xs[k], d.y, num(v, digits, minus)); k += 1
        d.y -= size * lead

def put(name, structs): truth[name] = [{'name': n, 'atoms': [[a[0], a[1], a[2], a[3]] for a in at]} for n, at in structs]

# 1. monospace block, ASCII minus
d = Doc('01_mono'); d.text('Cartesian coordinates (Å) of the optimized structures', 'SerifB', 11)
d.text('(+)-Catechin', 'SerifB', 10)
for el, x, y, z in CATECHIN: d.text(f'{el:<2} {num(x):>12} {num(y):>12} {num(z):>12}', 'Mono', 9)
d.save(); put('01_mono', [('(+)-Catechin', CATECHIN)])

# 2. proportional font, right-aligned columns, U+2212 minus, page break with page number
d = Doc('02_serif_minus'); d.y = 300; d.text('Table S1. Cartesian coordinates (Å) of (+)-catechin', 'SerifB', 10)
table_rows(d, CATECHIN, [60, 160, 240, 320])
d.save(); put('02_serif_minus', [('(+)-catechin', CATECHIN)])

# 3. grid table with numbers and header row
d = Doc('03_grid'); d.text('Table S2. Coordinates of ethanol (Å)', 'SerifB', 10)
d.c.setFont('Sans', 9); y0 = d.y
for x, h in zip([70, 110, 200, 280, 360], ['No.', 'Atom', 'X', 'Y', 'Z']): right(d.c, x, d.y, h) if h != 'Atom' else d.c.drawString(x, d.y, h)
d.y -= 14
table_rows(d, ETHANOL, [70, 110, 200, 280, 360], 'Sans', 9, numbered=True, digits=4)
d.c.setLineWidth(0.5)
for yy in range(int(y0) + 10, int(d.y), -int(9 * 1.3)): d.c.line(45, yy, 380, yy)
for xx in [45, 80, 140, 210, 290, 380]: d.c.line(xx, y0 + 10, xx, d.y + 8)
d.save(); put('03_grid', [('ethanol', ETHANOL)])

# 4. two structures side by side
d = Doc('04_side'); d.text('Cartesian coordinates (Å)', 'SerifB', 10)
d.c.setFont('SerifB', 10); d.c.drawString(60, d.y, 'Ethanol'); d.c.drawString(320, d.y, 'Water'); d.y -= 14
for i in range(max(len(ETHANOL), len(WATER))):
    d.c.setFont('Serif', 10)
    for off, mol in ((0, ETHANOL), (260, WATER)):
        if i < len(mol):
            el, x, y, z = mol[i]; d.c.drawString(60 + off, d.y, el)
            for k, v in enumerate((x, y, z)): right(d.c, 130 + off + 60 * k, d.y, num(v, 4, MINUS))
    d.y -= 13
d.save(); put('04_side', [('Ethanol', ETHANOL), ('Water', WATER)])

# 5. two-column page layout, structures flowing down the left then right column
d = Doc('05_twocol')
def colblock(x0, y0, title, atoms, size=8):
    d.c.setFont('SerifB', 9); d.c.drawString(x0, y0, title); y = y0 - 12
    for el, a, b, c_ in atoms:
        d.c.setFont('Serif', size); d.c.drawString(x0, y, el)
        for k, v in enumerate((a, b, c_)): right(d.c, x0 + 75 + 60 * k, y, num(v, 6, MINUS))
        y -= size * 1.3
    return y
colblock(50, 780, '(+)-Catechin', CATECHIN[:20]); colblock(310, 780, '(+)-Catechin (cont.)', CATECHIN[20:])
d.save(); put('05_twocol', [('(+)-Catechin', CATECHIN)])

# 6. Gaussian Standard orientation pasted into the SI (atomic numbers)
d = Doc('06_gaussian'); d.text('Ethanol, B3LYP/6-31G(d)', 'SerifB', 10)
for l in [' ' + '-' * 69, ' Center     Atomic      Atomic             Coordinates (Angstroms)', ' Number     Number       Type             X           Y           Z', ' ' + '-' * 69]: d.text(l, 'Mono', 8)
for i, (el, x, y, z) in enumerate(ETHANOL): d.text(f'{i + 1:>7}{Z[el]:>11}{0:>12}{num(x):>16}{num(y):>12}{num(z):>12}', 'Mono', 8)
d.text(' ' + '-' * 69, 'Mono', 8)
d.save(); put('06_gaussian', [('Ethanol, B3LYP/6-31G(d)', ETHANOL)])

# 7. glyphs placed one by one (character spacing): extractors may insert spaces inside numbers
d = Doc('07_charspace'); d.text('Optimized geometry of ethanol (Å)', 'SerifB', 10)
for el, x, y, z in ETHANOL:
    t = d.c.beginText(60, d.y); t.setFont('Serif', 10); t.setCharSpace(1.2)
    t.textOut(el); t.setXPos(40)
    for v in (x, y, z): s = num(v, 6, MINUS); t.textOut(s); t.setXPos(70)
    d.c.drawText(t); d.y -= 13
d.save(); put('07_charspace', [('ethanol', ETHANOL)])

# 8. energies and frequencies between structures, several structures, landscape small font
d = Doc('08_multi', landscape(A4))
for n, mol in (('Ethanol', ETHANOL), ('Water', WATER), ('(+)-Catechin', CATECHIN)):
    d.text(n, 'SerifB', 9); d.text('E(B3LYP) = ' + num(-155.0345, 6, MINUS) + ' Hartree; lowest frequency 210.4 cm' + MINUS + '1', 'Serif', 8)
    table_rows(d, mol, [60, 130, 200, 270], 'Serif', 7)
    d.y -= 6
d.save(); put('08_multi', [('Ethanol', ETHANOL), ('Water', WATER), ('(+)-Catechin', CATECHIN)])

# 9. three structures side by side, tight columns, numbers in Bohr
B = 1 / 0.529177210544
d = Doc('09_side3_bohr', landscape(A4)); d.text('Cartesian coordinates (Bohr)', 'SerifB', 10)
mols = (('Water A', WATER), ('Water B', [(e, x + 3, y, z) for e, x, y, z in WATER]), ('Ethanol', ETHANOL))
d.c.setFont('SerifB', 9)
for k, (n, _) in enumerate(mols): d.c.drawString(50 + 255 * k, d.y, n)
d.y -= 13
for i in range(9):
    for k, (n, mol) in enumerate(mols):
        if i < len(mol):
            el, x, y, z = mol[i]; d.c.setFont('Sans', 8); d.c.drawString(50 + 255 * k, d.y, el)
            for j, v in enumerate((x, y, z)): right(d.c, 115 + 255 * k + 62 * j, d.y, num(v * B, 6, MINUS))
    d.y -= 11
d.save(); put('09_side3_bohr', [(n, [(e, round(x * B, 6) / B, round(y * B, 6) / B, round(z * B, 6) / B) for e, x, y, z in m]) for n, m in mols])

json.dump(truth, open(os.path.join(OUT, 'truth.json'), 'w'), indent=0)
print('wrote', len(truth))
