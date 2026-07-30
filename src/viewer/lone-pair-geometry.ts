import { Vector3 } from 'three';

/**
 * Where a centre atom's non-bonding pairs point.
 *
 * VSEPR gives a count, not a direction — the sidecar reports that oxygen has
 * two lone pairs and stops there. Text could stop there too. A drawn lobe
 * cannot: it occupies space, so it has to be placed, and the only honest place
 * to put it is the one VSEPR itself implies — as far from the bonding pairs as
 * the remaining room allows.
 *
 * That reduces to one rule with two escape hatches. The rule: lean away from
 * the sum of the bond directions, then fan the pairs around that axis on a cone
 * whose angle comes from how many of them there are. The hatches cover the
 * cases where the rule has nothing to work with — bonds that cancel, and an
 * atom with no bonds at all.
 *
 * Pure. Takes coordinates, returns unit vectors; the viewer owns lobe length,
 * offset, and colour.
 */

/**
 * Half the tetrahedral angle, 54.7356°.
 *
 * Two pairs on a steric-4 centre — water, an ether oxygen — sit 109.47° apart,
 * which is ±this from the axis between them. Deriving it rather than writing
 * 54.74 keeps it exact and says where it comes from.
 */
const TETRAHEDRAL_HALF_ANGLE = Math.acos(-1 / 3) / 2;

/**
 * Cone half-angle by pair count: how far each lobe tips off the lean axis.
 *
 * One pair sits on the axis. Two open to the tetrahedral angle. Three or more
 * have to flatten towards the perpendicular plane to stay clear of each other,
 * and past three there is no textbook arrangement left to honour, so they ring
 * the axis at 90°.
 */
const CONE_HALF_ANGLE: Record<number, number> = {
  1: 0,
  2: TETRAHEDRAL_HALF_ANGLE,
  3: Math.acos(1 / 3),
};
const FLAT_CONE = Math.PI / 2;

/**
 * Below this length a vector is treated as having no direction.
 *
 * Two things hit it: a neighbour whose coordinates equal the centre's (a
 * degenerate conformer, which would otherwise normalize to NaN and put a lobe
 * nowhere), and a bond sum that cancels because the bonds are symmetric.
 */
const DIRECTION_EPSILON = 1e-6;

/** Fallback lean axis for an atom with no bonds to lean away from. */
const DEFAULT_AXIS = new Vector3(0, 1, 0);

export function lonePairDirections(
  centre: Vector3,
  neighbours: readonly Vector3[],
  pairCount: number,
): Vector3[] {
  if (!Number.isInteger(pairCount) || pairCount <= 0) return [];

  const bonds = neighbours
    .map((neighbour) => neighbour.clone().sub(centre))
    .filter((bond) => bond.length() > DIRECTION_EPSILON)
    .map((bond) => bond.normalize());

  const lean = bonds.reduce((total, bond) => total.add(bond), new Vector3());
  const firstBond = bonds[0];

  // Bonds that cancel — a linear centre such as XeF2 — leave no "away from the
  // bonds" direction. The pairs are still well defined: they go in the plane
  // the bonds are perpendicular to, evenly spaced. Handling this as its own
  // case is what makes the general path safe to normalize.
  if (firstBond && lean.length() <= DIRECTION_EPSILON) {
    return ringAbout(firstBond, pairCount);
  }

  const axis = firstBond ? lean.negate().normalize() : DEFAULT_AXIS.clone();
  return fanAbout(axis, referencePerpendicular(axis, bonds), pairCount);
}

/**
 * A unit vector perpendicular to `axis`, chosen so the fan lands where a
 * chemist would draw it.
 *
 * With exactly two bonds this is the normal to the bond plane, which is the
 * whole point: water's pairs belong above and below the H-O-H plane, not in it.
 * Any other bond count has no plane to be normal to, so any perpendicular will
 * do and the arbitrary one is as good as another.
 */
function referencePerpendicular(axis: Vector3, bonds: readonly Vector3[]): Vector3 {
  const [first, second] = bonds;
  if (bonds.length === 2 && first && second) {
    const normal = first.clone().cross(second);
    // Collinear bonds have no plane. Their sum did not cancel — they point the
    // same way rather than opposite ways — so the general path still applies,
    // but the cross product is degenerate and cannot orient the fan.
    if (normal.length() > DIRECTION_EPSILON) return normal.normalize();
  }
  return perpendicularTo(axis);
}

/**
 * Some unit vector at right angles to `axis`, via whichever world axis is least
 * aligned with it.
 *
 * Exported because the lobe needs one too: its waist has to lie across its own
 * long axis, and "across" is the same arbitrary-but-consistent choice made
 * here. Sharing it keeps a lobe's electrons on the same side every redraw.
 */
export function perpendicularTo(axis: Vector3): Vector3 {
  const world = Math.abs(axis.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  return world.cross(axis).normalize();
}

/** `count` unit vectors evenly spaced on a cone about `axis`, starting at `reference`. */
function fanAbout(axis: Vector3, reference: Vector3, count: number): Vector3[] {
  const halfAngle = CONE_HALF_ANGLE[count] ?? FLAT_CONE;
  const alongAxis = Math.cos(halfAngle);
  const acrossAxis = Math.sin(halfAngle);
  // `reference` and this form an orthonormal basis for the plane the cone
  // sweeps, so a spin around it is a plain cos/sin mix of the two.
  const bitangent = axis.clone().cross(reference).normalize();

  return Array.from({ length: count }, (_unused, index) => {
    const spin = (index * 2 * Math.PI) / count;
    return axis
      .clone()
      .multiplyScalar(alongAxis)
      .addScaledVector(reference, Math.cos(spin) * acrossAxis)
      .addScaledVector(bitangent, Math.sin(spin) * acrossAxis)
      .normalize();
  });
}

/** `count` unit vectors evenly spaced in the plane perpendicular to `axis`. */
function ringAbout(axis: Vector3, count: number): Vector3[] {
  const reference = perpendicularTo(axis);
  const bitangent = axis.clone().cross(reference).normalize();

  return Array.from({ length: count }, (_unused, index) => {
    const spin = (index * 2 * Math.PI) / count;
    return reference
      .clone()
      .multiplyScalar(Math.cos(spin))
      .addScaledVector(bitangent, Math.sin(spin))
      .normalize();
  });
}
