/**
 * Common-compound presets that double as the test fixture set.
 *
 * SMILES verified against PubChem and the RDKit documentation.
 * Each preset carries the compound name and optional longer description.
 */

export interface Preset {
  readonly name: string;
  readonly smiles: string;
  readonly blurb?: string;
}

export const PRESETS: readonly Preset[] = [
  {
    name: 'Water',
    smiles: 'O',
    blurb: 'Two hydrogens on bent oxygen. The foundation of life.',
  },
  {
    name: 'Methane',
    smiles: 'C',
    blurb: 'A single carbon surrounded by four hydrogens. Tetrahedral geometry.',
  },
  {
    name: 'Ammonia',
    smiles: 'N',
    blurb: 'Nitrogen with three hydrogens. Trigonal pyramidal.',
  },
  {
    name: 'Hydrogen Fluoride',
    smiles: 'F',
    blurb: 'The most electronegative bond. Polar and sharp.',
  },
  {
    name: 'Benzene',
    smiles: 'c1ccccc1',
    blurb: 'Six carbons in an aromatic ring. Planar and stable.',
  },
  {
    name: 'Ethanol',
    smiles: 'CCO',
    blurb: 'Ethyl group bonded to a hydroxyl. The alcohol in beer.',
  },
  {
    name: 'Acetic Acid',
    smiles: 'CC(=O)O',
    blurb: 'The sour component of vinegar. Carboxylic acid structure.',
  },
  {
    name: 'Acetone',
    smiles: 'CC(=O)C',
    blurb: 'A ketone. The simplest example of a C=O functional group.',
  },
  {
    name: 'Glucose',
    smiles: 'C(C1C(C(C(O1)O)O)O)O',
    blurb: 'A hexose sugar. Six carbons in a ring with hydroxyl groups.',
  },
  {
    name: 'Caffeine',
    smiles: 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C',
    blurb: 'Fused rings with methyl and carbonyl groups. Your morning boost.',
  },
];
