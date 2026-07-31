/**
 * Element symbols from a V2000 MOL block, in atom order.
 *
 * The analyze screen labels chiral centres "C3", which needs the symbol for
 * an atom index in the structure the sidecar analyzed. For built molecules
 * the workspace graph has them; for preset/search/library loads the only
 * renderer-side record of the atoms is the conformer MOL block the viewer was
 * handed, so this reads them back out of it. Both the builder's serializer
 * and RDKit preserve atom order, which is what makes the index line up.
 *
 * Display-only data: anything unparseable degrades to an empty list (and the
 * caller's "Atom N" fallback), never a throw.
 */

export function molblockSymbols(molblock: string): string[] {
  const lines = molblock.split('\n');
  const counts = lines[3];
  if (!counts) return [];

  const atomCount = Number.parseInt(counts.slice(0, 3), 10);
  if (!Number.isInteger(atomCount) || atomCount <= 0) return [];

  const symbols: string[] = [];
  for (let i = 0; i < atomCount; i += 1) {
    const line = lines[4 + i];
    // V2000 fixes the symbol at columns 32-34 (1-based), after three
    // 10-character coordinates.
    const symbol = line?.slice(31, 34).trim();
    if (!symbol) return [];
    symbols.push(symbol);
  }
  return symbols;
}
