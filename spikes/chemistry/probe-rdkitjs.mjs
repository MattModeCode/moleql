// Phase 1 spike: settle whether RDKit.js (MinimalLib WASM) can generate 3D
// conformers and run force fields in-process. The answer decides sidecar vs
// pure-WASM, and therefore Electron vs Tauri.

import initRDKitModule from '@rdkit/rdkit';

const RDKit = await initRDKitModule();
console.log('RDKit.js version:', RDKit.version());

const mol = RDKit.get_mol('CCO');

// 1. What does the mol object actually expose?
const methods = [];
for (let o = mol; o; o = Object.getPrototypeOf(o)) {
  for (const k of Object.getOwnPropertyNames(o)) {
    if (typeof mol[k] === 'function' && !k.startsWith('__') && k !== 'constructor') {
      methods.push(k);
    }
  }
}
const unique = [...new Set(methods)].sort();
console.log('\nMol methods (' + unique.length + '):');
console.log(unique.join(', '));

// 2. Anything that smells like 3D / conformer / force field?
const smells = unique.filter((m) => /3d|conf|coord|embed|ff|force|mmff|uff|optimi/i.test(m));
console.log('\n3D/conformer/force-field candidates:', smells.length ? smells.join(', ') : 'NONE');

// 3. Module-level exports too — some capabilities live on RDKit, not the mol.
const modLevel = Object.getOwnPropertyNames(RDKit)
  .filter((k) => typeof RDKit[k] === 'function')
  .sort();
console.log('\nModule-level functions:', modLevel.join(', '));

// 4. The decisive test: does a molblock come back with real 3D coordinates?
//    A 2D depiction has every z-coordinate at 0.0000. Real 3D does not.
function zCoords(molblock) {
  return molblock
    .split('\n')
    .slice(4)
    .filter((l) => /^\s*-?\d+\.\d+\s+-?\d+\.\d+\s+-?\d+\.\d+\s+[A-Z]/.test(l))
    .map((l) => parseFloat(l.trim().split(/\s+/)[2]));
}

const plain = mol.get_molblock();
const zPlain = zCoords(plain);
console.log('\nget_molblock() z-coords:', JSON.stringify(zPlain));
console.log('  -> all zero (2D only)?', zPlain.every((z) => z === 0));

// 5. Try the documented 3D entry points, if they exist at all.
for (const attempt of ['get_v3Kmolblock', 'generate_aligned_coords', 'set_new_coords']) {
  console.log(`  ${attempt}: ${typeof mol[attempt] === 'function' ? 'EXISTS' : 'absent'}`);
}

// 6. Some builds accept a JSON details arg requesting coordinate generation.
try {
  const withCoords = mol.get_molblock(JSON.stringify({ addCoords: true }));
  const z = zCoords(withCoords);
  console.log('\nget_molblock({addCoords:true}) z-coords:', JSON.stringify(z));
  console.log('  -> produced any non-zero z?', z.some((v) => v !== 0));
} catch (e) {
  console.log('\nget_molblock with details threw:', e.message);
}

mol.delete();
