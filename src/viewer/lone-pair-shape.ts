import { Vector3 } from 'three';

import { perpendicularTo } from './lone-pair-geometry';
import type { Representation } from './representation';

/**
 * What a lone pair looks like.
 *
 * `lone-pair-geometry` answers where a pair points; this answers what is drawn
 * there. Kept apart because the two change for different reasons — the
 * direction is chemistry and is pinned by tests, the size and colour are taste
 * and will be nudged by eye.
 *
 * The picture is the one from a textbook: a lobe, and the two electrons inside
 * it. Two things follow from that and are not negotiable. The lobe has to be
 * translucent, or it is an opaque blob with electrons hidden inside it. And it
 * has to sit clear of the atom's own sphere, or it is a bump on the atom.
 */

/**
 * Shape names, exported because they are also how the viewer finds its own
 * components again to remove them, and how the tests find what was drawn.
 */
export const LONE_PAIR_LOBE_SHAPE = 'lone-pair-lobes';
export const LONE_PAIR_ELECTRON_SHAPE = 'lone-pair-electrons';

/**
 * Semi-axes of the lobe, in Ångström: long along the pair's direction.
 *
 * Sized against a bond, not against the viewport. An O-H bond is about 0.96 Å,
 * so a lobe of these proportions is roughly half a bond long — present, and
 * still clearly subordinate to the structure it annotates. The first pass used
 * 0.42 by 0.3 and the bulbs came out larger than the atoms, which inverted the
 * picture: the annotation became the subject.
 */
const LOBE_SEMI_MAJOR = 0.28;
const LOBE_SEMI_MINOR = 0.19;

/**
 * How far the lobe's base sinks below the atom's drawn surface, in Ångström.
 *
 * Overlap, not clearance. A lone pair belongs to its atom, and a lobe with even
 * a small gap under it reads as a separate particle floating nearby — which is
 * exactly how the first pass looked. Burying the base makes it grow out of the
 * atom instead.
 */
const LOBE_ANCHOR_DEPTH = 0.08;

/** The two electrons: small, and offset either side of the lobe's long axis. */
const ELECTRON_RADIUS = 0.06;
const ELECTRON_SPREAD = 0.1;

/**
 * How large each mode actually draws an atom, in Ångström.
 *
 * Space-filling is the only one that scales with the element: NGL's
 * ball-and-stick and wireframe draw every atom at a fixed radius, which is why
 * hydrogen and oxygen come out the same size on screen. Modelling
 * ball-and-stick as a fraction of the van der Waals radius — the first pass —
 * therefore placed the lobes as though oxygen were drawn half again as large as
 * it is, and stranded them out in space.
 */
const FIXED_ATOM_RADIUS: Partial<Record<Representation, number>> = {
  'ball-and-stick': 0.33,
  wireframe: 0.12,
};

export function drawnAtomRadius(representation: Representation, vdw: number): number {
  return FIXED_ATOM_RADIUS[representation] ?? vdw;
}

/**
 * Pale blue for the cloud, and the same gold the overlay text already uses for
 * the electrons themselves. Reusing the gold is what ties the new bulb back to
 * the annotation language the rest of the overlays speak.
 */
const LOBE_COLOUR: [number, number, number] = [0.45, 0.78, 1];
const ELECTRON_COLOUR: [number, number, number] = [1, 0.85, 0.3];

/** Translucent enough to see two small spheres through, solid enough to read as a volume. */
export const LOBE_OPACITY = 0.35;

export interface LobeGlyph {
  readonly position: Vector3;
  readonly colour: [number, number, number];
  readonly radius: number;
  readonly majorAxis: Vector3;
  readonly minorAxis: Vector3;
}

export interface ElectronGlyph {
  readonly position: Vector3;
  readonly colour: [number, number, number];
  readonly radius: number;
}

export interface LonePairGlyphs {
  readonly lobes: readonly LobeGlyph[];
  readonly electrons: readonly ElectronGlyph[];
}

/**
 * Turns pair directions into the primitives NGL draws.
 *
 * `atomRadius` is how large the atom is *as currently drawn*, not its van der
 * Waals radius — space-filling and ball-and-stick differ by a factor of three,
 * and a lobe placed for one is buried by the other.
 */
export function lonePairGlyphs(
  centre: Vector3,
  directions: readonly Vector3[],
  atomRadius: number,
): LonePairGlyphs {
  const lobes: LobeGlyph[] = [];
  const electrons: ElectronGlyph[] = [];

  for (const direction of directions) {
    // Measured to the lobe's centre, so its near end lands just *inside* the
    // atom's surface whatever the representation — attached, not adjacent.
    const standoff = atomRadius + LOBE_SEMI_MAJOR - LOBE_ANCHOR_DEPTH;
    const position = centre.clone().addScaledVector(direction, standoff);
    const across = perpendicularTo(direction);

    lobes.push({
      position,
      colour: LOBE_COLOUR,
      radius: LOBE_SEMI_MINOR,
      majorAxis: direction.clone().multiplyScalar(LOBE_SEMI_MAJOR),
      minorAxis: across.clone().multiplyScalar(LOBE_SEMI_MINOR),
    });

    // Side by side across the lobe's waist, which is where two dots are drawn
    // on paper and the only arrangement that stays legible end-on.
    for (const side of [1, -1]) {
      electrons.push({
        position: position.clone().addScaledVector(across, side * ELECTRON_SPREAD),
        colour: ELECTRON_COLOUR,
        radius: ELECTRON_RADIUS,
      });
    }
  }

  return { lobes, electrons };
}
