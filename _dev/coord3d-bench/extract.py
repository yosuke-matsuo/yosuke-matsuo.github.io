# Text of each PDF as different readers give it: <dir>/<name>.<reader>.txt
import sys, os, glob, subprocess
import pypdfium2 as pdfium
from pdfminer.high_level import extract_text
from pypdf import PdfReader

d = sys.argv[1]
for pdf in sorted(glob.glob(os.path.join(d, '*.pdf'))):
    base = pdf[:-4]
    out = {}
    try:
        doc = pdfium.PdfDocument(pdf)
        out['pdfium'] = '\n'.join(p.get_textpage().get_text_range() for p in doc)
    except Exception as e: out['pdfium'] = ''; print(pdf, 'pdfium', e)
    try: out['pdfminer'] = extract_text(pdf)
    except Exception as e: out['pdfminer'] = ''; print(pdf, 'pdfminer', e)
    try: out['pypdf'] = '\n'.join(p.extract_text() or '' for p in PdfReader(pdf).pages)
    except Exception as e: out['pypdf'] = ''; print(pdf, 'pypdf', e)
    for name, args in (('poppler', []), ('poppler-layout', ['-layout'])):
        r = subprocess.run(['pdftotext', *args, pdf, '-'], capture_output=True, text=True)
        out[name] = r.stdout
    for k, v in out.items():
        open(f'{base}.{k}.txt', 'w', encoding='utf-8').write(v.replace('\r\n', '\n').replace('\r', '\n'))
