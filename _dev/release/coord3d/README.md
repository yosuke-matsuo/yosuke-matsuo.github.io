# Coord3D

A browser tool that reads Cartesian coordinates pasted from the supporting information (SI) of papers, shows the structures in 3D, and saves them in common file formats.

- **Web version:** https://yosuke-matsuo.github.io/coord3d/ (Japanese) and https://yosuke-matsuo.github.io/coord3d/en/ (English)
- **Version:** {{VERSION}} ({{DATE}})

Everything runs in the browser, and nothing you paste or open is sent anywhere.

## Features

- Reading coordinates pasted as text: lines of an element symbol (or atomic number) and *x*, *y*, *z*, XYZ files, Gaussian and ORCA input, Gaussian orientation tables, VASP POSCAR blocks, and tables with atoms in two or three columns
- Repair of text copied from PDF files: line breaks inside rows, whole tables copied into one line or column by column, minus signs, page numbers and running heads between or joined to rows, side-by-side tables, and element symbols copied apart from their coordinates. Corrections and unreadable lines are listed, and guesses (lost minus signs, the order of columns) are reported to be checked
- Reading MOL, SDF, MOL2, PDB, CIF (asymmetric unit only; symmetry operations are not applied), CML, cube, Molden and Chemical JSON files
- Checks: bonds from interatomic distances (solid lines up to 1.2 times the sum of the covalent radii (1.0 Å for H–H, 1.2 Å for H–F and 1.5 Å for F–F), or 1.1 times for two metals bridged by an atom such as F, Cl, O, or N, and for two Ge, Sn, Pb, Sb, or Bi atoms bridged by Al or Ga; pairs closer than 0.5 Å are reported instead), atoms bonded to no other atom, formula and molecular weight. Dashed lines mark largely ionic coordination (Li, Na, K, Rb, Cs, Mg, Ca, Sr, Ba, Sc, Y and the lanthanides La–Lu) and pairs that the distance alone does not show to be bonded, such as a metal and an H that keeps its bond to C, long metal–metal contacts, and an atom between two others in a transition state; the page gives a summary of the rules
- Bond orders and formal charges of closed-shell structures from the bonds and the charge, in the manner of xyz2mol; structures that cannot be assigned (open-shell structures, other elements, atoms with more neighbors than covered such as phosphorus in PF<sub>6</sub><sup>−</sup>, or multiple bonds that do not fit the geometry) are not saved as MOL, SDF or MOL2, and the reason is shown. RDKit may change the formal charges that Coord3D writes in MOL2 files or not read some of these files, so MOL or SDF is better for RDKit
- Saving as XYZ, Gaussian input, ORCA input, CSV, PDB, MOL, SDF and MOL2, and as PNG images of the 3D view
- Comparing two structures side by side or overlaid; when the elements are in the same order, the structures are superimposed and the RMSD of the non-hydrogen atoms (of all atoms if there are only hydrogen atoms) is shown

Internal coordinates (a Z-matrix of bond lengths, angles, and dihedrals) are not read. A Gaussian "Symbolic Z-matrix" section that lists element symbols with *X*, *Y*, *Z* holds Cartesian coordinates and is read.

## Methods and data

- 3D view: 3Dmol.js 2.5.5 (Rego, N.; Koes, D. *Bioinformatics* **2015**, *31*, 1322–1324), bundled in `coord3d/vendor/`
- Covalent radii: Cordero et al., *Dalton Trans.* **2008**, 2832–2838 (C: sp<sup>3</sup>; Mn, Fe, Co: low spin)
- Radii of the space-filling view: Bondi, *J. Phys. Chem.* **1964**, *68*, 441–451 (H, C, N, O, F, P, S, Cl, Br and I; 1.80 Å for the other elements)
- Atom colors: Jmol color scheme for the elements without a color set in `coord3d/figure.js` (lightened on the dark background where needed)
- Standard atomic weights: CIAAW abridged values (2024)
- Bohr radius: CODATA 2022
- Bond-order assignment: Kim, Y.; Kim, W. Y. *Bull. Korean Chem. Soc.* **2015**, *36*, 1769–1777

## Files

- `coord3d/`: the tool as published on the web (`index.html` in Japanese, `en/index.html` in English)
- `coord3d/vendor/`: 3Dmol.js and its license notices, including those of the libraries bundled in it
- `coord3d/structures/`: computed conformers from the SI of the author's papers, opened with a link such as `coord3d/?s=davidiin` (the source is given at the top of each file). These coordinates are not covered by the MIT License; cite the papers when you use them
- `tests/`: tests of reading, checks, bond orders and written files (the page script `app.js` is tested in the browser in the website repository)
- `package.json`: declares the JavaScript files as ES modules for the tests

`en/index.html` is generated from `index.html` and `text.js` in the website repository; edit those instead.

The tool is developed in the website repository (https://github.com/yosuke-matsuo/yosuke-matsuo.github.io). This repository holds the released versions.

## Running locally

The page loads JavaScript modules, so serve the folder instead of opening the file directly:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/coord3d/.

Run the tests with Node.js 18 or later (checked with Node.js 22):

```bash
node --test tests/*.test.mjs
```

One test that needs the website repository (it checks the atomic weights shared with HRMS Calc and the generated English page) is skipped here. The comparison of bond orders with RDKit (`coord3d_bondorder_check.py`) is kept in the website repository.

## Citation

DOI: [10.5281/zenodo.25546290](https://doi.org/10.5281/zenodo.25546290) (Zenodo; resolves to the latest version, and each version has its own DOI on the record page).

See `CITATION.cff`, or use "Cite this repository" on GitHub.

## License

MIT License (see `LICENSE`) for the Coord3D code. 3Dmol.js (`coord3d/vendor/`) is under the BSD 3-Clause License, and the libraries bundled in it under their own licenses (see the files in `coord3d/vendor/`).
