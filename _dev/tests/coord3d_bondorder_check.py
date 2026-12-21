"""Bond orders of Coord3D (coord3d/bondorder.js) compared with RDKit, and MOL, SDF and MOL2 files read back.

    python3 _dev/tests/coord3d_bondorder_check.py

Needs Node.js, RDKit, and optionally Open Babel. 3D structures are made from the SMILES below with RDKit (ETKDG and
MMFF); Coord3D finds the bonds from distances and assigns bond orders and charges from the total charge. The result,
and the MOL and MOL2 files written from it, must give the same molecule (canonical SMILES without stereochemistry).
Known differences that are not counted: N2O is written as N#[N+][O-] (another valid form), and RDKit does not read
the charges of some ions in MOL2 (sulfonate, sulfate, carbonate, tropylium, cyclopentadienide, isocyanide; RDKit
also fails on the MOL2 that Open Babel writes for these). N2O is refused for its MMFF structure, whose N-N (1.46 A) and
N-O (1.42 A) are as long as single bonds, and so is CO2 (MMFF C=O 1.40 A; 1.16 A in CO2): they are reported but not counted.
The parts of a salt are placed 4 A apart (RDKit embeds them on top of each other). Not run by GitHub Actions.
"""
import json, os, subprocess, sys
from rdkit import Chem, RDLogger
from rdkit.Chem import AllChem
RDLogger.DisableLog('rdApp.*')

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SMILES = ['C', 'CC', 'C=C', 'C#C', 'c1ccccc1', 'CCO', 'CC(=O)O', 'CC(=O)[O-]', 'C[NH3+]', 'c1ccncc1', 'c1cc[nH]c1', 'c1ccsc1', 'c1ccoc1',
 'c1ncc[nH]1', 'O=[N+]([O-])c1ccccc1', 'CS(C)=O', 'CS(=O)(=O)C', 'CS(=O)(=O)[O-]', 'COP(=O)(OC)OC', 'CC#N', 'C=CC=C', 'O=C1CCCCC1',
 'NC(=O)c1ccccc1', 'CC(C)(C)OC(=O)N', 'Oc1ccc(cc1)C=O', 'c1ccc2ccccc2c1', 'c1ccc2[nH]ccc2c1', '[O-][n+]1ccccc1', 'C[N+](C)(C)C',
 'NCC(=O)O', '[NH3+]CC(=O)[O-]', 'CC(=O)Nc1ccc(O)cc1', 'CN1CCC[C@H]1c1cccnc1', 'O=C(O)c1ccccc1O', 'CSc1ccc(cc1)[N+](=O)[O-]',
 'Clc1ccc(Br)cc1I', 'FC(F)(F)c1ccccc1', 'C[Si](C)(C)C', 'OB(O)c1ccccc1', 'S=C(N)N', 'N#Cc1ccccc1', 'C=[N+]=[N-]', 'CN=[N+]=[N-]',
 'O=C1NC(=O)c2ccccc12', 'c1ccc(cc1)-c1ccccc1', 'C1=CC=CC=CC=C1', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C', 'CC(C)Cc1ccc(cc1)C(C)C(=O)O',
 'c1ccc2c(c1)ccc1ccccc12', 'O=S(=O)(N)c1ccccc1', 'CC[S+](C)C', '[O-]c1ccccc1', 'C1CC1', 'OC1C=CC=CC=1', 'c1cnc2ncncc2n1',
 '[C-]#[N+]C', 'C[N+]([O-])=CC', 'NC(=[NH2+])N', 'C1=CC=C[CH+]C=C1', '[cH-]1cccc1', 'Cn1cc[n+](C)c1', 'c1cc[nH+]cc1',
 '[O-][N+](=O)[O-]', '[O-]S(=O)(=O)[O-]', 'OP(=O)([O-])[O-]', 'C=C([O-])C', 'CS(C)(=O)=N', 'COP(=S)(OC)OC', 'F[B-](F)(F)F', 'C[Se]C', 'CN=C=S',
 'CN=C=NC', 'C=C=C', 'C=C=O', 'O=C=O', 'C[N+](=O)[O-]', '[N-]=[N+]=O', 'C[P+](C)(C)C', 'O=C([O-])[O-]', 'CC(=O)OC(C)=O', 'c1ccc2c(c1)sc1ccccc12',
 'CC(=O)[O-].[Na+]', 'C[O-].[K+]', '[O-]c1ccccc1.[Li+]', 'O=C([O-])[O-].[Mg+2]', 'CC(=O)[O-].[Cs+]']
MMFF_TOO_LONG = {'[N-]=[N+]=O', 'O=C=O'}
SAME_FORM = {'[N-]=[N+]=O': 'N#[N+][O-]'}
RDKIT_MOL2_IONS = {'CS(=O)(=O)[O-]', '[O-]S(=O)(=O)[O-]', 'O=C([O-])[O-]', 'C1=CC=C[CH+]C=C1', '[cH-]1cccc1', '[C-]#[N+]C'}
NODE = r"""
import fs from 'fs';
import { perceiveBondOrders } from './coord3d/bondorder.js';
import { findBonds } from './coord3d/analyze.js';
import { Z_OF } from './coord3d/elements.js';
import { toMol, toMol2 } from './coord3d/export.js';
const out = JSON.parse(fs.readFileSync(0, 'utf8')).map(m => {
  const atoms = m.atoms.map(([s, x, y, z]) => ({ sym: s, z: Z_OF[s], x, y, zc: z }));
  const { bonds } = findBonds(atoms), t = Date.now(), r = perceiveBondOrders(atoms, bonds, m.charge, 1), ms = Date.now() - t;
  return r.ok ? { ok: true, ms, mol: toMol({ atoms }, 'x', bonds, r), mol2: toMol2({ atoms }, 'x', bonds, r) } : { ok: false, ms, reason: r.reason };
});
console.log(JSON.stringify(out));
"""

def canon(m):
    return Chem.MolToSmiles(Chem.RemoveHs(m), isomericSmiles=False) if m else None

def main():
    data = []
    for smi in SMILES:
        m = Chem.AddHs(Chem.MolFromSmiles(smi))
        if AllChem.EmbedMolecule(m, randomSeed=7) != 0: print('embedding failed:', smi); return 2
        AllChem.MMFFOptimizeMolecule(m); c = m.GetConformer()
        atoms = [[a.GetSymbol(), *c.GetAtomPosition(a.GetIdx())] for a in m.GetAtoms()]
        # the parts of a salt are embedded on top of each other (K+ 0.04 A from the C of methoxide): each further part is
        # moved 4 A beyond the parts before it along x, so that it is a separate ion
        right = None
        for part in Chem.GetMolFrags(m):
            xs = [atoms[i][1] for i in part]
            shift = 0 if right is None else right + 4 - min(xs)
            for i in part: atoms[i][1] += shift
            right = max(xs) + shift if right is None else max(right, max(xs) + shift)
        data.append({'smiles': smi, 'charge': Chem.GetFormalCharge(m), 'atoms': atoms})
    res = json.loads(subprocess.run(['node', '--input-type=module', '-e', NODE], cwd=ROOT, input=json.dumps(data), capture_output=True, text=True, check=True).stdout)
    try:
        from openbabel import pybel
        pybel.ob.obErrorLog.SetOutputLevel(0)
    except ImportError:
        pybel = None
    fails = 0
    for d, r in zip(data, res):
        ref = canon(Chem.MolFromSmiles(d['smiles'])); want = {ref, SAME_FORM.get(d['smiles'])}
        if not r['ok'] and d['smiles'] in MMFF_TOO_LONG and r['reason'] == 'shape': print('not counted', d['smiles'], 'refused: shape (MMFF bond lengths)'); continue
        if not r['ok']: print('FAIL', d['smiles'], 'refused:', r['reason']); fails += 1; continue
        got = {'RDKit mol': canon(Chem.MolFromMolBlock(r['mol'], removeHs=False))}
        if d['smiles'] not in RDKIT_MOL2_IONS: got['RDKit mol2'] = canon(Chem.MolFromMol2Block(r['mol2'], removeHs=False))
        if pybel:
            for fmt in ('mol', 'mol2'):
                s = pybel.readstring(fmt, r[fmt]).write('smi').split()[0]
                got['Open Babel ' + fmt] = canon(Chem.MolFromSmiles(s))
        for k, v in got.items():
            if v not in want: print('FAIL', d['smiles'], k, '->', v); fails += 1
    print(f"{len(data)} molecules, {fails} failures; slowest {max(r['ms'] for r in res)} ms" + ('' if pybel else ' (Open Babel not installed)'))
    return 1 if fails else 0

if __name__ == '__main__':
    sys.exit(main())
