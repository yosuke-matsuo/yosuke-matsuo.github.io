# HRMS Calc

A browser tool that calculates exact masses (*m*/*z*) for high-resolution mass spectrometry (HRMS), taking the electron mass into account.

- **Web version:** https://yosuke-matsuo.github.io/hrms-calc/ (Japanese) and https://yosuke-matsuo.github.io/hrms-calc/en/ (English)
- **Version:** {{VERSION}} ({{DATE}})

All calculations run in the browser, and nothing you enter is sent anywhere.

## Features

- Exact mass of an ion from the formula of the neutral molecule and the ion type, with the error from a measured value
- Candidate formulas for a measured *m*/*z*
- Batch calculation
- Isotope patterns
- HRMS statements for papers and SI in the format of the *J. Org. Chem.* author guidelines, and a check of such statements in pasted text

## Method and data

*m*/*z* = (Σ *n*<sub>i</sub>*m*<sub>i</sub> − *z*·*m*<sub>e</sub>)/|*z*|

- Atomic masses: the most abundant isotope of each element (NIST)
- Electron mass: 0.0005485799090441 Da (CODATA 2022)
- Isotopic abundances: NIST
- Standard atomic weights: CIAAW abridged values

On the electron mass in HRMS data, see Christmann, *Org. Lett.* **2025**, *27*, 4–7 (https://doi.org/10.1021/acs.orglett.4c03458).

## Files

- `hrms-calc/`: the tool as published on the web (`index.html` in Japanese, `en/index.html` in English)
- `tests/`: tests of the calculations, isotope patterns, statements, the statement check and batch input (the page script `app.js` is tested in the browser in the website repository)
- `package.json`: declares the JavaScript files as ES modules for the tests

`en/index.html` is generated from `index.html` and `text.js` in the website repository; edit those instead.

The tool is developed in the website repository (https://github.com/yosuke-matsuo/yosuke-matsuo.github.io). This repository holds the released versions.

## Running locally

The pages load JavaScript modules and a worker, so serve the folder instead of opening the file directly:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/hrms-calc/.

Run the tests with Node.js 18 or later (checked with Node.js 22):

```bash
node --test tests/*.test.mjs
```

## Citation

DOI: [10.5281/zenodo.25445837](https://doi.org/10.5281/zenodo.25445837) (Zenodo; resolves to the latest version, and each version has its own DOI on the record page).

See `CITATION.cff`, or use "Cite this repository" on GitHub.

## License

MIT License (see `LICENSE`).
