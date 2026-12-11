"""Read files written by Coord3D back with other programs and compare atoms and coordinates.

    python3 _dev/tests/coord3d_readback.py

Needs Node.js and at least one of RDKit (XYZ, PDB), Open Babel (XYZ, PDB) and ASE (XYZ, Gaussian input, PDB).
PDB coordinates have three decimals, so they are compared within 0.0005 A.
The structures are made up (ethanol with minus signs of a PDF, water as a Gaussian table, benzene in Bohr).
Not run by GitHub Actions.
"""
import json, os, subprocess, sys, tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
NODE = r"""
import { parseCoordinates } from './coord3d/parse.js';
import { toXyz, toGjf, toPdb } from './coord3d/export.js';
import { analyze } from './coord3d/analyze.js';
const M = '−';
const text = `Ethanol
C   ${M}0.8544    0.2235    0.2418
C    0.3871   ${M}0.3585   ${M}0.4015
O    1.5316    0.3843   ${M}0.0073
H   ${M}1.7476   ${M}0.3278   ${M}0.0651
H   ${M}0.9749    1.2758   ${M}0.0359
H   ${M}0.7771    0.1892    1.3335
H    0.5283   ${M}1.4032   ${M}0.1080
H    0.3103   ${M}0.3138   ${M}1.4917
H    1.5966    0.3305    0.9614

Water
 Center     Atomic      Atomic             Coordinates (Angstroms)
 Number     Number       Type             X           Y           Z
      1          8           0        0.007300    0.397700    0.000000
      2          1           0       -0.767000   -0.184900    0.000000
      3          1           0        0.759700   -0.212900    0.000000

Benzene, coordinates (Bohr)
C  -1.50687  2.16166  0.06274
C  -2.62445 -0.21921 -0.10942
C  -1.11758 -2.38105 -0.17215
C   1.50687 -2.16166 -0.06274
C   2.62445  0.21921  0.10942
C   1.11758  2.38105  0.17215
H  -2.68095  3.84597  0.11168
H  -4.66914 -0.39004 -0.19464
H  -1.98837 -4.23601 -0.30614
H   2.68095 -3.84597 -0.11168
H   4.66914  0.39004  0.19464
H   1.98837  4.23601  0.30614
`;
const r = parseCoordinates(text);
console.log(JSON.stringify(r.structures.map(s => ({ name: s.name, atoms: s.atoms.map(a => [a.sym, a.x, a.y, a.zc]), xyz: toXyz(s, s.name), gjf: toGjf(s, s.name, { route: '# B3LYP/6-31G(d) Opt', charge: 0, mult: 1 }), pdb: toPdb(s, s.name, analyze(s).bonds) }))));
"""

def readers():
    out = {}
    try:
        from rdkit import Chem
        def rd(path):
            m = Chem.MolFromXYZFile(path); c = m.GetConformer()
            return [(a.GetSymbol(), *c.GetAtomPosition(a.GetIdx())) for a in m.GetAtoms()]
        out['RDKit xyz'] = ('xyz', rd)
        def rdp(path):
            m = Chem.MolFromPDBFile(path, removeHs=False, sanitize=False); c = m.GetConformer()
            return [(a.GetSymbol(), *c.GetAtomPosition(a.GetIdx())) for a in m.GetAtoms()]
        out['RDKit pdb'] = ('pdb', rdp)
    except ImportError:
        pass
    try:
        from openbabel import openbabel as ob
        ob.obErrorLog.SetOutputLevel(0)
        def make(fmt):
            def read(path):
                conv = ob.OBConversion(); conv.SetInFormat(fmt); mol = ob.OBMol()
                if not conv.ReadFile(mol, path): raise RuntimeError('Open Babel could not read ' + path)
                return [(ob.GetSymbol(a.GetAtomicNum()), a.GetX(), a.GetY(), a.GetZ()) for a in ob.OBMolAtomIter(mol)]
            return read
        out['Open Babel xyz'] = ('xyz', make('xyz')); out['Open Babel pdb'] = ('pdb', make('pdb'))  # Open Babel 3.1 writes Gaussian input but does not read it
    except ImportError:
        pass
    try:
        from ase.io import read
        def make(fmt):
            return lambda path: [(a.symbol, *a.position) for a in read(path, format=fmt)]
        out['ASE xyz'] = ('xyz', make('xyz')); out['ASE gjf'] = ('gjf', make('gaussian-in')); out['ASE pdb'] = ('pdb', make('proteindatabank'))
    except ImportError:
        pass
    return out

def main():
    data = json.loads(subprocess.run(['node', '--input-type=module', '-e', NODE], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    found, fails = readers(), 0
    if not found:
        print('no reader installed (RDKit, Open Babel or ASE)'); return 2
    with tempfile.TemporaryDirectory() as tmp:
        for s in data:
            for label, (kind, read) in found.items():
                path = os.path.join(tmp, 'structure.' + kind)
                with open(path, 'w') as f: f.write(s[kind])
                got = read(path)
                same = len(got) == len(s['atoms']) and all(g[0] == e[0] and max(abs(g[i] - e[i]) for i in (1, 2, 3)) <= (5e-4 + 1e-9 if kind == 'pdb' else 5e-8) for g, e in zip(got, s['atoms']))
                diff = max((abs(g[i] - e[i]) for g, e in zip(got, s['atoms']) for i in (1, 2, 3)), default=0)
                print(('PASS ' if same else 'FAIL ') + f"{s['name']}: {label} reads {len(got)} atoms, largest difference {diff:.1e} A")
                fails += not same
    return 1 if fails else 0

if __name__ == '__main__':
    sys.exit(main())
