/**
 * Every built-in compound is what its card says it is.
 *
 * This suite exists because the preset table shipped with 24 wrong molecules:
 * "Glucose" was a pentose, "Benzoic Acid" was phenyl formate, "Ether" was
 * ethanol, "Penicillin G" had no sulfur, and three cards could not be parsed at
 * all. Names are the only thing a learner can check against, so a name that
 * loads the wrong structure is the worst failure this app has — it teaches the
 * wrong chemistry with total confidence.
 *
 * The expected formulas below were verified against PubChem's own structure for
 * each name. They are checked in deliberately: a preset whose formula moves is
 * either a fix or a regression, and both should require touching this file.
 *
 * Skipped when the venv is absent, so a fresh clone can run `npm test` before
 * `npm run setup:py`.
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { Sidecar, resolvePaths } from '../electron/sidecar';
import { PRESETS } from '../src/presets';
import type { Analysis, Conformer } from '../src/shared/protocol';

const appRoot = path.resolve(import.meta.dirname, '..');
const paths = resolvePaths(appRoot);
const installed = existsSync(paths.python);

const sidecar = new Sidecar(paths);
afterAll(() => sidecar.dispose());

/** name -> molecular formula, as RDKit reports it for the checked-in SMILES. */
const EXPECTED_FORMULAS: ReadonlyArray<readonly [string, string]> = [
  ['Water', 'H2O'],
  ['Methane', 'CH4'],
  ['Ammonia', 'H3N'],
  ['Hydrogen Fluoride', 'HF'],
  ['Hydrogen Sulfide', 'H2S'],
  ['Phosphine', 'H3P'],
  ['Carbon Dioxide', 'CO2'],
  ['Boron Trifluoride', 'BF3'],
  ['Sulfur Tetrafluoride', 'F4S'],
  ['Xenon Tetrafluoride', 'F4Xe'],
  ['Phosphorus Pentachloride', 'Cl5P'],
  ['Sulfur Hexafluoride', 'F6S'],
  ['Benzene', 'C6H6'],
  ['Pyridine', 'C5H5N'],
  ['Furan', 'C4H4O'],
  ['Imidazole', 'C3H4N2'],
  ['Ferrocene', 'C10H10Fe'],
  ['Ethane', 'C2H6'],
  ['Ethylene', 'C2H4'],
  ['Acetylene', 'C2H2'],
  ['Ethanol', 'C2H6O'],
  ['Acetic Acid', 'C2H4O2'],
  ['Acetone', 'C3H6O'],
  ['Formaldehyde', 'CH2O'],
  ['Methanol', 'CH4O'],
  ['Glucose', 'C6H12O6'],
  ['Caffeine', 'C8H10N4O2'],
  ['Toluene', 'C7H8'],
  ['Phenol', 'C6H6O'],
  ['Cyclohexane', 'C6H12'],
  ['Benzoic Acid', 'C7H6O2'],
  ['Naphthalene', 'C10H8'],
  ['Urea', 'CH4N2O'],
  ['Glycine', 'C2H5NO2'],
  ['Alanine', 'C3H7NO2'],
  ['Aspirin', 'C9H8O4'],
  ['Paracetamol', 'C8H9NO2'],
  ['Ibuprofen', 'C13H18O2'],
  ['Citric Acid', 'C6H8O7'],
  ['Lactic Acid', 'C3H6O3'],
  ['Nicotine', 'C10H14N2'],
  ['Dopamine', 'C8H11NO2'],
  ['Serotonin', 'C10H12N2O'],
  ['Adrenaline', 'C9H13NO3'],
  ['Vanillin', 'C8H8O3'],
  ['Capsaicin', 'C18H27NO3'],
  ['Cholesterol', 'C27H46O'],
  ['Testosterone', 'C19H28O2'],
  ['Ascorbic Acid', 'C6H8O6'],
  ['Penicillin G', 'C16H18N2O4S'],
  ['Glucose-6-phosphate', 'C6H13O9P'],
  ['Adenine', 'C5H5N5'],
  ['Guanine', 'C5H5N5O'],
  ['Thymine', 'C5H6N2O2'],
  ['Cytosine', 'C4H5N3O'],
  ['Uracil', 'C4H4N2O2'],
  ['Histamine', 'C5H9N3'],
  ['Acetylcholine', 'C7H16NO2+'],
  ['GABA', 'C4H9NO2'],
  ['Glutamic Acid', 'C5H9NO4'],
  ['Aspartic Acid', 'C4H7NO4'],
  ['Leucine', 'C6H13NO2'],
  ['Methionine', 'C5H11NO2S'],
  ['Tryptophan', 'C11H12N2O2'],
  ['Proline', 'C5H9NO2'],
  ['Serine', 'C3H7NO3'],
  ['Threonine', 'C4H9NO3'],
  ['Tyrosine', 'C9H11NO3'],
  ['Phenylalanine', 'C9H11NO2'],
  ['Cysteine', 'C3H7NO2S'],
  ['Lysine', 'C6H14N2O2'],
  ['Arginine', 'C6H14N4O2'],
  ['Histidine', 'C6H9N3O2'],
  ['Sucrose', 'C12H22O11'],
  ['Lactose', 'C12H22O11'],
  ['Fructose', 'C6H12O6'],
  ['Galactose', 'C6H12O6'],
  ['Ribose', 'C5H10O5'],
  ['Deoxyribose', 'C5H10O4'],
  ['Glycerol', 'C3H8O3'],
  ['Ethylene Glycol', 'C2H6O2'],
  ['Propane', 'C3H8'],
  ['Butane', 'C4H10'],
  ['Octane', 'C8H18'],
  ['Hexane', 'C6H14'],
  ['Propanol', 'C3H8O'],
  ['Butanol', 'C4H10O'],
  ['Ether', 'C4H10O'],
  ['Dimethyl Ether', 'C2H6O'],
  ['Formic Acid', 'CH2O2'],
  ['Propionic Acid', 'C3H6O2'],
  ['Butyric Acid', 'C4H8O2'],
  ['Nitric Acid', 'HNO3'],
  ['Nitrous Oxide', 'N2O'],
  ['Nitrogen', 'N2'],
  ['Oxygen', 'O2'],
  ['Chlorine', 'Cl2'],
  ['Hydrogen Peroxide', 'H2O2'],
];

describe('preset table', () => {
  it('names every compound exactly once', () => {
    const names = PRESETS.map((preset) => preset.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('gives every compound a structure and a blurb', () => {
    for (const preset of PRESETS) {
      expect(preset.smiles.trim(), preset.name).not.toBe('');
      // The blurb is optional on the type, but a browse card without one is a
      // bare name in a grid of 98 — every shipped preset carries its sentence.
      expect((preset.blurb ?? '').trim(), preset.name).not.toBe('');
    }
  });

  it('covers every preset with an expected formula', () => {
    const pinned = new Set(EXPECTED_FORMULAS.map(([name]) => name));
    const missing = PRESETS.filter((preset) => !pinned.has(preset.name)).map((p) => p.name);
    expect(missing).toEqual([]);
  });
});

describe.skipIf(!installed)('preset chemistry', () => {
  it.each(EXPECTED_FORMULAS)('%s is %s, and solves to 3D', async (name, formula) => {
    const preset = PRESETS.find((entry) => entry.name === name);
    expect(preset, `no preset named ${name}`).toBeDefined();
    if (!preset) return;

    const analysis = await sidecar.request<Analysis>('analyze', {
      smiles: preset.smiles,
      addHs: true,
    });
    expect(analysis.ok, `${name}: ${analysis.ok ? '' : analysis.error}`).toBe(true);
    if (!analysis.ok) return;
    // A card that loads an invalid structure is a broken promise: the browse
    // list is the one place in the app where the user did not build anything.
    expect(analysis.value.valid, `${name}: ${analysis.value.reason ?? ''}`).toBe(true);
    expect(analysis.value.formula, name).toBe(formula);

    const conformer = await sidecar.request<Conformer>('conformer', {
      smiles: preset.smiles,
      addHs: true,
    });
    expect(conformer.ok, `${name}: ${conformer.ok ? '' : conformer.error}`).toBe(true);
    if (!conformer.ok) return;
    expect(conformer.value.atoms).toBeGreaterThan(0);
    expect(conformer.value.molblock).toContain('V2000');
  });
});
