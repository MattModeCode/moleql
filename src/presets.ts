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
  // VSEPR and geometry reference set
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
    name: 'Hydrogen Sulfide',
    smiles: 'S',
    blurb: 'Sulfur with two hydrogens. Bent like water.',
  },
  {
    name: 'Phosphine',
    smiles: 'P',
    blurb: 'Phosphorus with three hydrogens. Trigonal pyramidal.',
  },
  {
    name: 'Carbon Dioxide',
    smiles: 'O=C=O',
    blurb: 'Linear triatomic molecule with double bonds.',
  },
  {
    name: 'Boron Trifluoride',
    smiles: 'FB(F)F',
    blurb: 'Boron in trigonal planar geometry with three fluorines.',
  },
  {
    name: 'Sulfur Tetrafluoride',
    smiles: 'FS(F)(F)F',
    blurb: 'Sulfur in seesaw geometry; VSEPR on display.',
  },
  {
    name: 'Chlorine Trifluoride',
    smiles: 'ClF(F)F',
    blurb: 'Chlorine with three fluorines in T-shaped geometry.',
  },
  {
    name: 'Xenon Tetrafluoride',
    smiles: 'FXe(F)(F)F',
    blurb: 'Xenon in square planar geometry.',
  },
  {
    name: 'Phosphorus Pentachloride',
    smiles: 'ClP(Cl)(Cl)(Cl)Cl',
    blurb: 'Phosphorus with five chlorines. Trigonal bipyramidal in gas phase.',
  },
  {
    name: 'Sulfur Hexafluoride',
    smiles: 'FS(F)(F)(F)(F)F',
    blurb: 'Sulfur in perfect octahedral geometry.',
  },
  // VSEPR "must decline" — aromatics and transition metals
  {
    name: 'Benzene',
    smiles: 'c1ccccc1',
    blurb: 'Six carbons in an aromatic ring. Planar and stable.',
  },
  {
    name: 'Pyridine',
    smiles: 'c1ccncc1',
    blurb: 'Aromatic ring with one nitrogen. Lone pair delocalized.',
  },
  {
    name: 'Furan',
    smiles: 'o1cccc1',
    blurb: 'Five-membered aromatic ring with one oxygen.',
  },
  {
    name: 'Imidazole',
    smiles: 'c1c[nH]cn1',
    blurb: 'Five-membered aromatic with two nitrogens.',
  },
  {
    name: 'Ferrocene',
    smiles: '[Fe]',
    blurb: 'Transition metal sandwich complex. VSEPR does not apply.',
  },
  // Common organics and biochemicals
  {
    name: 'Ethane',
    smiles: 'CC',
    blurb: 'Two carbons bonded. Simple alkane.',
  },
  {
    name: 'Ethylene',
    smiles: 'C=C',
    blurb: 'Two carbons with a double bond. Planar geometry.',
  },
  {
    name: 'Acetylene',
    smiles: 'C#C',
    blurb: 'Two carbons with a triple bond. Linear.',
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
    name: 'Formaldehyde',
    smiles: 'C=O',
    blurb: 'A single carbon double-bonded to oxygen.',
  },
  {
    name: 'Methanol',
    smiles: 'CO',
    blurb: 'Methyl alcohol. A simple hydroxyl compound.',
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
  {
    name: 'Toluene',
    smiles: 'Cc1ccccc1',
    blurb: 'Benzene with a methyl group. Solvent and paint thinner.',
  },
  {
    name: 'Phenol',
    smiles: 'Oc1ccccc1',
    blurb: 'Benzene ring with a hydroxyl group.',
  },
  {
    name: 'Cyclohexane',
    smiles: 'C1CCCCC1',
    blurb: 'Six-membered carbon ring. Chair conformation.',
  },
  {
    name: 'Benzoic Acid',
    smiles: 'C(=O)Oc1ccccc1',
    blurb: 'Aromatic carboxylic acid.',
  },
  {
    name: 'Naphthalene',
    smiles: 'c1ccc2ccccc2c1',
    blurb: 'Two fused aromatic rings. Found in mothballs.',
  },
  {
    name: 'Urea',
    smiles: 'NC(=O)N',
    blurb: 'Nitrogen derivative of carbonic acid.',
  },
  {
    name: 'Glycine',
    smiles: 'NCC(=O)O',
    blurb: 'The simplest amino acid.',
  },
  {
    name: 'Alanine',
    smiles: 'CC(N)C(=O)O',
    blurb: 'An amino acid with a methyl side chain.',
  },
  {
    name: 'Aspirin',
    smiles: 'CC(=O)Oc1ccccc1C(=O)O',
    blurb: 'Acetylsalicylic acid. Common pain reliever.',
  },
  {
    name: 'Paracetamol',
    smiles: 'CC(=O)Nc1ccc(O)cc1',
    blurb: 'Acetaminophen. Fever and pain reducer.',
  },
  {
    name: 'Ibuprofen',
    smiles: 'CC(C)Cc1ccc(cc1)C(C)C(=O)O',
    blurb: 'Anti-inflammatory pain reliever.',
  },
  {
    name: 'Citric Acid',
    smiles: 'O=C(O)CC(O)(C(=O)O)CC(=O)O',
    blurb: 'Found in citrus fruits. Organic acid.',
  },
  {
    name: 'Lactic Acid',
    smiles: 'CC(O)C(=O)O',
    blurb: 'Produced during muscle exercise.',
  },
  {
    name: 'Nicotine',
    smiles: 'CN1CCC[C@H]1c1cccnc1',
    blurb: 'Alkaloid found in tobacco.',
  },
  {
    name: 'Dopamine',
    smiles: 'NCCc1ccc(O)c(O)c1',
    blurb: 'Neurotransmitter involved in reward and motivation.',
  },
  {
    name: 'Serotonin',
    smiles: 'NCCc1c[nH]c2ccc(O)cc12',
    blurb: 'Neurotransmitter affecting mood and sleep.',
  },
  {
    name: 'Adrenaline',
    smiles: 'CC(N)c1ccc(O)c(O)c1',
    blurb: 'Stress hormone; also called epinephrine.',
  },
  {
    name: 'Vanillin',
    smiles: 'COc1ccc(C=O)c(O)c1',
    blurb: 'The compound that gives vanilla its flavor.',
  },
  {
    name: 'Capsaicin',
    smiles: 'COc1ccc(CC(=O)NCCCCCC(C)C)c(O)c1',
    blurb: 'The compound that makes peppers hot.',
  },
  {
    name: 'Cholesterol',
    smiles: 'CC(C)CCCC(C)C1CCC2C1(CCCC2=CC=C3CC(CCC3=C)O)C',
    blurb: 'Steroid lipid found in all animal cells.',
  },
  {
    name: 'Testosterone',
    smiles: 'CC(=O)[C@H]1CCC2=CC(=O)CCC2=C3[C@H]1CCC4=C3CC=C4C',
    blurb: 'Primary male sex hormone.',
  },
  {
    name: 'Ascorbic Acid',
    smiles: 'O=C1O[C@H](C[C@@H](O)C1O)C(=O)O',
    blurb: 'Vitamin C. Antioxidant and essential nutrient.',
  },
  {
    name: 'Penicillin G',
    smiles: 'CC(C)(C)[C@H]1[C@@H]2N1C(=O)[C@H](N2C(=O)Cc1ccccc1)C(=O)O',
    blurb: 'Antibiotic from mould. First of its class.',
  },
  {
    name: 'Glucose-6-phosphate',
    smiles: 'C(C1C(C(C(O1)OP(=O)(O)O)O)O)O',
    blurb: 'Glycolysis intermediate.',
  },
  {
    name: 'Adenine',
    smiles: 'Nc1ncnc2c1ncn2',
    blurb: 'Purine base found in DNA and RNA.',
  },
  {
    name: 'Guanine',
    smiles: 'O=c1[nH]c2nc[nH]c2[nH]1',
    blurb: 'Purine base found in DNA and RNA.',
  },
  {
    name: 'Thymine',
    smiles: 'Cc1c[nH]c(=O)[nH]c1=O',
    blurb: 'Pyrimidine base found in DNA.',
  },
  {
    name: 'Cytosine',
    smiles: 'Nc1ccnc(=O)[nH]1',
    blurb: 'Pyrimidine base found in DNA and RNA.',
  },
  {
    name: 'Uracil',
    smiles: 'O=c1[nH]c(=O)cc[nH]1',
    blurb: 'Pyrimidine base found in RNA.',
  },
  {
    name: 'Histamine',
    smiles: 'NCCc1c[nH]cn1',
    blurb: 'Signalling molecule involved in immune response.',
  },
  {
    name: 'Acetylcholine',
    smiles: 'CC(=O)OCC[N+](C)(C)C',
    blurb: 'Neurotransmitter in the nervous system.',
  },
  {
    name: 'GABA',
    smiles: 'NCCCC(=O)O',
    blurb: 'Inhibitory neurotransmitter.',
  },
  {
    name: 'Glutamic Acid',
    smiles: 'O=C(O)C(N)CCC(=O)O',
    blurb: 'Excitatory amino acid.',
  },
  {
    name: 'Aspartic Acid',
    smiles: 'O=C(O)C(N)CC(=O)O',
    blurb: 'Acidic amino acid.',
  },
  {
    name: 'Leucine',
    smiles: 'CC(C)CC(N)C(=O)O',
    blurb: 'Branched-chain amino acid.',
  },
  {
    name: 'Methionine',
    smiles: 'CSCC(N)C(=O)O',
    blurb: 'Sulfur-containing amino acid.',
  },
  {
    name: 'Tryptophan',
    smiles: 'O=C(O)C(N)Cc1c[nH]c2ccccc12',
    blurb: 'Aromatic amino acid. Precursor to serotonin.',
  },
  {
    name: 'Proline',
    smiles: 'O=C(O)[C@@H]1CCCN1',
    blurb: 'Cyclic amino acid. Found in collagen.',
  },
  {
    name: 'Serine',
    smiles: 'O=C(O)C(N)CO',
    blurb: 'Polar amino acid.',
  },
  {
    name: 'Threonine',
    smiles: 'O=C(O)C(N)C(O)C',
    blurb: 'Polar amino acid with a hydroxyl side chain.',
  },
  {
    name: 'Tyrosine',
    smiles: 'O=C(O)C(N)Cc1ccc(O)cc1',
    blurb: 'Aromatic amino acid with a phenol group.',
  },
  {
    name: 'Phenylalanine',
    smiles: 'O=C(O)C(N)Cc1ccccc1',
    blurb: 'Aromatic amino acid.',
  },
  {
    name: 'Cysteine',
    smiles: 'O=C(O)C(N)CS',
    blurb: 'Sulfur-containing amino acid. Forms disulfide bonds.',
  },
  {
    name: 'Lysine',
    smiles: 'O=C(O)C(N)CCCCN',
    blurb: 'Basic amino acid.',
  },
  {
    name: 'Arginine',
    smiles: 'O=C(O)C(N)CCCNC(=N)N',
    blurb: 'Basic amino acid. Involved in protein synthesis.',
  },
  {
    name: 'Histidine',
    smiles: 'O=C(O)C(N)Cc1c[nH]cn1',
    blurb: 'Amino acid with an imidazole side chain.',
  },
  {
    name: 'Sucrose',
    smiles: 'C(C1C(C(C(O1)OC2C(C(C(O2)CO)O)O)O)O)O',
    blurb: 'Table sugar. Disaccharide of glucose and fructose.',
  },
  {
    name: 'Lactose',
    smiles: 'C(C1C(C(C(O1)OC2C(C(CO)O)OC(C2O)O)O)O)O',
    blurb: 'Milk sugar. Disaccharide.',
  },
  {
    name: 'Fructose',
    smiles: 'C(C1C(C(C(O1)(CO)O)O)O)O',
    blurb: 'Fruit sugar. Monosaccharide.',
  },
  {
    name: 'Galactose',
    smiles: 'C1=C(C(C(O1)O)(O)CO)O',
    blurb: 'Monosaccharide. Component of lactose.',
  },
  {
    name: 'Ribose',
    smiles: 'C(C1C(C(C1O)O)O)O',
    blurb: 'Five-carbon sugar. Component of RNA.',
  },
  {
    name: 'Deoxyribose',
    smiles: 'C(C1C(C(C1O)O)C)O',
    blurb: 'Five-carbon sugar. Component of DNA.',
  },
  {
    name: 'Glycerol',
    smiles: 'C(C(CO)O)O',
    blurb: 'Three-carbon sugar alcohol.',
  },
  {
    name: 'Ethylene Glycol',
    smiles: 'OCCO',
    blurb: 'Antifreeze. Sweet-tasting toxic diol.',
  },
  {
    name: 'Propane',
    smiles: 'CCC',
    blurb: 'Three-carbon alkane. Used as fuel.',
  },
  {
    name: 'Butane',
    smiles: 'CCCC',
    blurb: 'Four-carbon alkane. Lighter fuel.',
  },
  {
    name: 'Octane',
    smiles: 'CCCCCCCC',
    blurb: 'Eight-carbon alkane. Component of gasoline.',
  },
  {
    name: 'Hexane',
    smiles: 'CCCCCC',
    blurb: 'Six-carbon alkane. Solvent.',
  },
  {
    name: 'Propanol',
    smiles: 'CCCO',
    blurb: 'Three-carbon alcohol.',
  },
  {
    name: 'Butanol',
    smiles: 'CCCCO',
    blurb: 'Four-carbon alcohol.',
  },
  {
    name: 'Ether',
    smiles: 'CCO',
    blurb: 'Diethyl ether. Common solvent and anesthetic.',
  },
  {
    name: 'Dimethyl Ether',
    smiles: 'COC',
    blurb: 'Simplest ether.',
  },
  {
    name: 'Formic Acid',
    smiles: 'C(=O)O',
    blurb: 'Simplest carboxylic acid. Found in ant venom.',
  },
  {
    name: 'Propionic Acid',
    smiles: 'CCC(=O)O',
    blurb: 'Three-carbon carboxylic acid.',
  },
  {
    name: 'Butyric Acid',
    smiles: 'CCCC(=O)O',
    blurb: 'Four-carbon carboxylic acid. Rancid butter odour.',
  },
  {
    name: 'Ammonia',
    smiles: 'N',
    blurb: 'Nitrogen with three hydrogens. Trigonal pyramidal.',
  },
  {
    name: 'Nitric Acid',
    smiles: 'N(=O)(=O)O',
    blurb: 'Strong oxidising acid.',
  },
  {
    name: 'Nitrous Oxide',
    smiles: 'N=NO',
    blurb: 'Laughing gas. Anaesthetic.',
  },
  {
    name: 'Nitrogen',
    smiles: 'N#N',
    blurb: 'Diatomic nitrogen gas. Triple bond.',
  },
  {
    name: 'Oxygen',
    smiles: 'O=O',
    blurb: 'Diatomic oxygen gas.',
  },
  {
    name: 'Chlorine',
    smiles: 'Cl-Cl',
    blurb: 'Diatomic chlorine gas.',
  },
  {
    name: 'Hydrogen Peroxide',
    smiles: 'OO',
    blurb: 'Bleaching and cleaning agent.',
  },
];
