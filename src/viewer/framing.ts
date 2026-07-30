/**
 * When the camera should re-fit the structure it is looking at.
 *
 * Re-centring on every load is mandatory — NGL rotates the scene about the
 * point the camera was last centred on, so a molecule whose centroid has
 * drifted away from that point swings in an arc instead of turning in place,
 * and eventually crosses the near clipping plane. Re-*zooming* on every load is
 * not: a full auto-view fires on every atom placed, and the camera lurching
 * once per edit reads as a bug of its own.
 *
 * So the two are separated. Centre always; zoom only when the structure has
 * changed size enough that the old framing no longer holds it.
 */

/**
 * How much the bounding radius may change before the zoom is considered stale.
 * A quarter is roughly "one more heavy atom on a small molecule" — small enough
 * that a growing chain gets re-framed before it leaves the viewport, large
 * enough that routine edits do not move the camera.
 */
export const REFIT_TOLERANCE = 0.25;

/**
 * @param previousRadius bounding radius the camera was last zoomed to fit,
 *   or `null` if it has never been fitted.
 * @param nextRadius bounding radius of the structure now on screen.
 */
export function needsRefit(previousRadius: number | null, nextRadius: number): boolean {
  // Nothing on screen: there is no framing that would be correct, and zooming
  // to fit an empty box leaves the camera at an arbitrary distance.
  if (!Number.isFinite(nextRadius) || nextRadius <= 0) return false;
  if (previousRadius === null || !Number.isFinite(previousRadius) || previousRadius <= 0) {
    return true;
  }

  return Math.abs(nextRadius - previousRadius) / previousRadius > REFIT_TOLERANCE;
}
