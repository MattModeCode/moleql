/**
 * Representation names, and the mapping to NGL's own vocabulary.
 *
 * Split out from the viewer because the viewer needs a real WebGL context to
 * exist and therefore cannot be unit tested, while this mapping is exactly the
 * part that can silently rot — a typo'd NGL name fails at runtime, in the one
 * module the test suite cannot reach.
 */

export type Representation = 'ball-and-stick' | 'space-filling' | 'wireframe';

export const REPRESENTATIONS: readonly Representation[] = [
  'ball-and-stick',
  'space-filling',
  'wireframe',
];

export const DEFAULT_REPRESENTATION: Representation = 'ball-and-stick';

const NGL_NAMES: Record<Representation, string> = {
  'ball-and-stick': 'ball+stick',
  'space-filling': 'spacefill',
  wireframe: 'line',
};

const LABELS: Record<Representation, string> = {
  'ball-and-stick': 'Ball and stick',
  'space-filling': 'Space filling',
  wireframe: 'Wireframe',
};

export function nglRepresentationName(mode: Representation): string {
  return NGL_NAMES[mode];
}

export function representationLabel(mode: Representation): string {
  return LABELS[mode];
}

/**
 * Persisted preferences are untrusted: an older build, or a hand-edited file,
 * can hand back anything. Fall back to the default rather than passing an
 * unknown string to NGL, where it would fail at render time.
 */
export function toRepresentation(value: unknown): Representation {
  return REPRESENTATIONS.includes(value as Representation)
    ? (value as Representation)
    : DEFAULT_REPRESENTATION;
}
