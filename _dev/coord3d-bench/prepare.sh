#!/bin/sh
# Build the corpus for run.mjs outside the repository:
#   sh _dev/coord3d-bench/prepare.sh <corpus dir> [<dir with the SI PDFs of corpus.tsv>] [<dir from fetch_epmc.py>]
# syn/: synthetic PDFs and truth.json (gen_synthetic.py, gen_docx.py), then the text of every reader.
# real/: the SI PDFs listed in corpus.tsv (<id>_SI.pdf, checked by SHA-256), then the text of every reader.
# epmc/: the SI PDFs listed in corpus_epmc.tsv (fetch_epmc.py downloads and checks them), then the same.
# Needs python3 with pypdfium2, pdfminer.six, pypdf, reportlab and python-docx; pdftotext (poppler-utils);
# soffice (LibreOffice) for the Word samples; and pdfjs-dist 4.10.38 (installed in <corpus dir>/node_modules).
set -e
here=$(cd "$(dirname "$0")" && pwd)
out=$1; src=$2; epmc=$3
[ -n "$out" ] || { echo "usage: prepare.sh <corpus dir> [<SI PDF dir>]"; exit 2; }
mkdir -p "$out/syn" "$out/real" "$out/epmc"
[ -d "$out/node_modules/pdfjs-dist" ] || (cd "$out" && npm install --silent --no-save pdfjs-dist@4.10.38 >/dev/null)
python3 "$here/gen_synthetic.py" "$out/syn"
python3 "$here/gen_docx.py" "$out/syn"
if [ -n "$src" ]; then
  while IFS="$(printf '\t')" read -r id doi sha; do
    case "$id" in ''|\#*) continue ;; esac
    f="$src/${id}_SI.pdf"
    if [ ! -f "$f" ]; then echo "missing: $id ($doi)"; continue; fi
    if [ "$(sha256sum "$f" | cut -c1-64)" != "$sha" ]; then echo "different file: $id ($doi)"; continue; fi
    cp "$f" "$out/real/"
  done < "$here/corpus.tsv"
fi
if [ -n "$epmc" ]; then
  for f in "$epmc"/*_SI.pdf; do [ -f "$f" ] && cp "$f" "$out/epmc/"; done
fi
for d in "$out/syn" "$out/real" "$out/epmc"; do
  python3 "$here/extract.py" "$d"
  node "$here/pdfjs.mjs" "$d" "$out/node_modules"
done
echo "corpus ready: $(ls "$out/syn"/*.pdf | wc -l) synthetic, $(ls "$out/real"/*.pdf 2>/dev/null | wc -l) + $(ls "$out/epmc"/*.pdf 2>/dev/null | wc -l) SI files"
