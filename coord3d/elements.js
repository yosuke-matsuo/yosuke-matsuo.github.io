// Element data for Coord3D.
// SYMBOLS: element symbols by atomic number (index 0 is unused).
export const SYMBOLS = ['', 'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca', 'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr', 'Rb', 'Sr', 'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe', 'Cs', 'Ba', 'La', 'Ce', 'Pr', 'Nd', 'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu', 'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn', 'Fr', 'Ra', 'Ac', 'Th', 'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm', 'Md', 'No', 'Lr', 'Rf', 'Db', 'Sg', 'Bh', 'Hs', 'Mt', 'Ds', 'Rg', 'Cn', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og'];
export const Z_OF = Object.fromEntries(SYMBOLS.map((s, z) => [s, z]).slice(1));

// Covalent radii in angstrom for Z = 1-96: Cordero, B. et al. Dalton Trans. 2008, 2832-2838
// (https://doi.org/10.1039/B801115J), Table 2; C is the sp3 value, Mn, Fe and Co are the low-spin values.
// Used to draw bonds, to find atoms without a neighbor and to check the length of multiple bonds (bondorder.js);
// other elements use FALLBACK_RADIUS.
const RADII = [0, 0.31, 0.28, 1.28, 0.96, 0.84, 0.76, 0.71, 0.66, 0.57, 0.58, 1.66, 1.41, 1.21, 1.11, 1.07, 1.05, 1.02, 1.06, 2.03, 1.76, 1.70, 1.60, 1.53, 1.39, 1.39, 1.32, 1.26, 1.24, 1.32, 1.22, 1.22, 1.20, 1.19, 1.20, 1.20, 1.16, 2.20, 1.95, 1.90, 1.75, 1.64, 1.54, 1.47, 1.46, 1.42, 1.39, 1.45, 1.44, 1.42, 1.39, 1.39, 1.38, 1.39, 1.40, 2.44, 2.15, 2.07, 2.04, 2.03, 2.01, 1.99, 1.98, 1.98, 1.96, 1.94, 1.92, 1.92, 1.89, 1.90, 1.87, 1.87, 1.75, 1.70, 1.62, 1.51, 1.44, 1.41, 1.36, 1.36, 1.32, 1.45, 1.46, 1.48, 1.40, 1.50, 1.50, 2.60, 2.21, 2.15, 2.06, 2.00, 1.96, 1.90, 1.87, 1.80, 1.69];
export const FALLBACK_RADIUS = 0.77;
export const BOND_TOLERANCE = 1.2; // a bond is drawn when the distance is at most 1.2 x (r1 + r2)
export const covalentRadius = z => RADII[z] || FALLBACK_RADIUS;

// Colors of the 3D view by atomic number; other elements use DEFAULT_COLOR.
export const COLORS = { 1: '#f7f7f7', 6: '#374151', 7: '#2563eb', 8: '#dc2626', 9: '#22c55e', 15: '#f97316', 16: '#eab308', 17: '#16a34a', 35: '#92400e', 53: '#7e22ce' };
export const DEFAULT_COLOR = '#8b9bb4';
export const colorOf = z => COLORS[z] || DEFAULT_COLOR;

// Radii of the space-filling view in angstrom (Bondi, A. J. Phys. Chem. 1964, 68, 441-451); other elements 1.80.
const VDW = { 1: 1.20, 6: 1.70, 7: 1.55, 8: 1.52, 9: 1.47, 15: 1.80, 16: 1.80, 17: 1.75, 35: 1.85, 53: 1.98 };
export const vdwRadius = z => VDW[z] || 1.8;

// 1 bohr in angstrom: CODATA 2022, Bohr radius 5.29177210544e-11 m.
export const BOHR = 0.529177210544;
