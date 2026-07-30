/**
 * Periodic table data for the builder palette.
 *
 * Data sources:
 * - Atomic numbers, group, period, category: NIST Periodic Table (https://www.nist.gov/pml/periodic-table-elements)
 * - CPK colors: Rasmol/Jmol standard (https://en.wikipedia.org/wiki/CPK_coloring)
 * - Covalent radii: Alvarez, S. (2013). A cartography of the van der Waals territories
 * - Max bonds: typical valency for teaching (soft UI hint; RDKit is authoritative)
 *
 * Coverage: periods 1–4 main-group elements, plus common first-row transition metals
 * and noble gases. Includes H, C, N, O, F, Na, Mg, Al, Si, P, S, Cl, K, Ca, Br, I,
 * He, Ne, Ar, Kr, Sc, Ti, V, Cr, Mn, Fe, Co, Ni, Cu, Zn.
 */

export interface ElementInfo {
  readonly symbol: string;
  readonly name: string;
  readonly number: number;
  readonly group: number;  // 1–18 (IUPAC)
  readonly period: number; // 1–4
  readonly category: string; // e.g. 'nonmetal', 'halogen', 'alkali-metal', 'noble-gas', 'transition-metal', etc.
  readonly cpkHex: string; // e.g. '#FFFFFF'
  readonly covalentRadius: number; // Ångström
  readonly maxBonds: number; // soft hint for UI; RDKit is authoritative
}

export const ELEMENTS: readonly ElementInfo[] = [
  // Period 1
  { symbol: 'H', name: 'Hydrogen', number: 1, group: 1, period: 1, category: 'nonmetal', cpkHex: '#FFFFFF', covalentRadius: 0.31, maxBonds: 1 },
  { symbol: 'He', name: 'Helium', number: 2, group: 18, period: 1, category: 'noble-gas', cpkHex: '#FFC0CB', covalentRadius: 0.28, maxBonds: 0 },

  // Period 2
  { symbol: 'Li', name: 'Lithium', number: 3, group: 1, period: 2, category: 'alkali-metal', cpkHex: '#FF87E0', covalentRadius: 1.28, maxBonds: 1 },
  { symbol: 'Be', name: 'Beryllium', number: 4, group: 2, period: 2, category: 'alkaline-earth-metal', cpkHex: '#FFC0C0', covalentRadius: 0.96, maxBonds: 2 },
  { symbol: 'B', name: 'Boron', number: 5, group: 13, period: 2, category: 'metalloid', cpkHex: '#FFB5B5', covalentRadius: 0.84, maxBonds: 3 },
  { symbol: 'C', name: 'Carbon', number: 6, group: 14, period: 2, category: 'nonmetal', cpkHex: '#909090', covalentRadius: 0.76, maxBonds: 4 },
  { symbol: 'N', name: 'Nitrogen', number: 7, group: 15, period: 2, category: 'nonmetal', cpkHex: '#3050F8', covalentRadius: 0.71, maxBonds: 3 },
  { symbol: 'O', name: 'Oxygen', number: 8, group: 16, period: 2, category: 'nonmetal', cpkHex: '#FF0D0D', covalentRadius: 0.66, maxBonds: 2 },
  { symbol: 'F', name: 'Fluorine', number: 9, group: 17, period: 2, category: 'halogen', cpkHex: '#31E8FF', covalentRadius: 0.57, maxBonds: 1 },
  { symbol: 'Ne', name: 'Neon', number: 10, group: 18, period: 2, category: 'noble-gas', cpkHex: '#80D1E3', covalentRadius: 0.58, maxBonds: 0 },

  // Period 3
  { symbol: 'Na', name: 'Sodium', number: 11, group: 1, period: 3, category: 'alkali-metal', cpkHex: '#AB5CF2', covalentRadius: 1.66, maxBonds: 1 },
  { symbol: 'Mg', name: 'Magnesium', number: 12, group: 2, period: 3, category: 'alkaline-earth-metal', cpkHex: '#61B5F2', covalentRadius: 1.41, maxBonds: 2 },
  { symbol: 'Al', name: 'Aluminum', number: 13, group: 13, period: 3, category: 'post-transition-metal', cpkHex: '#C8A2C8', covalentRadius: 1.21, maxBonds: 3 },
  { symbol: 'Si', name: 'Silicon', number: 14, group: 14, period: 3, category: 'metalloid', cpkHex: '#F0C8A0', covalentRadius: 1.11, maxBonds: 4 },
  { symbol: 'P', name: 'Phosphorus', number: 15, group: 15, period: 3, category: 'nonmetal', cpkHex: '#FF8000', covalentRadius: 1.07, maxBonds: 3 },
  { symbol: 'S', name: 'Sulfur', number: 16, group: 16, period: 3, category: 'nonmetal', cpkHex: '#FFFF30', covalentRadius: 1.05, maxBonds: 2 },
  { symbol: 'Cl', name: 'Chlorine', number: 17, group: 17, period: 3, category: 'halogen', cpkHex: '#1FF01F', covalentRadius: 1.02, maxBonds: 1 },
  { symbol: 'Ar', name: 'Argon', number: 18, group: 18, period: 3, category: 'noble-gas', cpkHex: '#80D1E3', covalentRadius: 1.06, maxBonds: 0 },

  // Period 4 main group
  { symbol: 'K', name: 'Potassium', number: 19, group: 1, period: 4, category: 'alkali-metal', cpkHex: '#C871E3', covalentRadius: 2.03, maxBonds: 1 },
  { symbol: 'Ca', name: 'Calcium', number: 20, group: 2, period: 4, category: 'alkaline-earth-metal', cpkHex: '#50D050', covalentRadius: 1.76, maxBonds: 2 },

  // Period 4 first-row transition metals (common ones)
  { symbol: 'Sc', name: 'Scandium', number: 21, group: 3, period: 4, category: 'transition-metal', cpkHex: '#E6E6FA', covalentRadius: 1.70, maxBonds: 3 },
  { symbol: 'Ti', name: 'Titanium', number: 22, group: 4, period: 4, category: 'transition-metal', cpkHex: '#BFC2C7', covalentRadius: 1.60, maxBonds: 4 },
  { symbol: 'V', name: 'Vanadium', number: 23, group: 5, period: 4, category: 'transition-metal', cpkHex: '#A6A6AB', covalentRadius: 1.53, maxBonds: 5 },
  { symbol: 'Cr', name: 'Chromium', number: 24, group: 6, period: 4, category: 'transition-metal', cpkHex: '#8A99C7', covalentRadius: 1.39, maxBonds: 6 },
  { symbol: 'Mn', name: 'Manganese', number: 25, group: 7, period: 4, category: 'transition-metal', cpkHex: '#9C7AC7', covalentRadius: 1.39, maxBonds: 7 },
  { symbol: 'Fe', name: 'Iron', number: 26, group: 8, period: 4, category: 'transition-metal', cpkHex: '#E06633', covalentRadius: 1.32, maxBonds: 6 },
  { symbol: 'Co', name: 'Cobalt', number: 27, group: 9, period: 4, category: 'transition-metal', cpkHex: '#F090A0', covalentRadius: 1.50, maxBonds: 6 },
  { symbol: 'Ni', name: 'Nickel', number: 28, group: 10, period: 4, category: 'transition-metal', cpkHex: '#50D050', covalentRadius: 1.24, maxBonds: 4 },
  { symbol: 'Cu', name: 'Copper', number: 29, group: 11, period: 4, category: 'transition-metal', cpkHex: '#C88033', covalentRadius: 1.32, maxBonds: 2 },
  { symbol: 'Zn', name: 'Zinc', number: 30, group: 12, period: 4, category: 'transition-metal', cpkHex: '#7CB0D0', covalentRadius: 1.22, maxBonds: 2 },

  // Period 4 post-transition metals and halogens
  { symbol: 'Br', name: 'Bromine', number: 35, group: 17, period: 4, category: 'halogen', cpkHex: '#A62929', covalentRadius: 1.20, maxBonds: 1 },
  { symbol: 'Kr', name: 'Krypton', number: 36, group: 18, period: 4, category: 'noble-gas', cpkHex: '#5CB8D1', covalentRadius: 1.16, maxBonds: 0 },

  // Period 5 halogen for completeness
  { symbol: 'I', name: 'Iodine', number: 53, group: 17, period: 5, category: 'halogen', cpkHex: '#940094', covalentRadius: 1.39, maxBonds: 1 },
];

/**
 * Lookup function: find element info by symbol.
 * Returns null if the symbol is not recognized.
 */
export function elementBySymbol(symbol: string): ElementInfo | null {
  return ELEMENTS.find(el => el.symbol === symbol) ?? null;
}
