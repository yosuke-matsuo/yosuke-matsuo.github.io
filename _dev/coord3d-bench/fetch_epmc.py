# Download the SI files listed in corpus_epmc.tsv from the Europe PMC REST API (open-access articles only).
#   python3 -I _dev/coord3d-bench/fetch_epmc.py <SI dir>
# Each row names a file inside the article's supplementary zip (or "outer.zip/inner.pdf" for a file in a zip inside
# it; the inner file is found by its name in any folder of that zip).
# The file is saved as <SI dir>/<id>_SI.pdf only when its SHA-256 matches the row; the zip downloads are kept in
# <SI dir>/zips so that a second run does not download them again.
import hashlib, io, os, subprocess, sys, zipfile

here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[1]
os.makedirs(os.path.join(out, 'zips'), exist_ok=True)
API = 'https://www.ebi.ac.uk/europepmc/webservices/rest/{}/supplementaryFiles'
ok = bad = 0
for line in open(os.path.join(here, 'corpus_epmc.tsv'), encoding='utf-8'):
    if not line.strip() or line.startswith('#'):
        continue
    sid, pmcid, doi, member, sha = line.rstrip('\n').split('\t')
    dest = os.path.join(out, sid + '_SI.pdf')
    if os.path.exists(dest) and hashlib.sha256(open(dest, 'rb').read()).hexdigest() == sha:
        ok += 1
        continue
    zpath = os.path.join(out, 'zips', pmcid + '.zip')
    if not os.path.exists(zpath):
        subprocess.run(['curl', '-s', '--max-time', '900', '-o', zpath + '.part', API.format(pmcid)], check=False)
        if os.path.exists(zpath + '.part') and zipfile.is_zipfile(zpath + '.part'):
            os.replace(zpath + '.part', zpath)
    try:
        data = zipfile.ZipFile(zpath).read(member.split('/')[0])
        if '/' in member:
            inner = zipfile.ZipFile(io.BytesIO(data)); want = member.split('/', 1)[1]
            data = inner.read(next(n for n in inner.namelist() if os.path.basename(n) == want))
    except Exception as e:
        print(f'not available: {sid} ({doi}): {e}')
        bad += 1
        continue
    if hashlib.sha256(data).hexdigest() != sha:
        print(f'different file: {sid} ({doi})')
        bad += 1
        continue
    open(dest, 'wb').write(data)
    ok += 1
print(f'{ok} files ready, {bad} not available')
