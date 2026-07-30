// @vitest-environment jsdom

/**
 * Which NGL call each viewer movement routes through.
 *
 * This looks like testing the library, and it is not. NGL exposes two layers
 * that both look like camera APIs, and picking from the wrong one produces a
 * viewer that compiles, runs, reports no error, and misbehaves in ways only a
 * human with a webcam notices:
 *
 * - `viewerControls.rotate` *assigns* the scene orientation rather than adding
 *   to it, so driving it per frame pinned the molecule near upright.
 * - `viewerControls.spin` maps its axis through `rotationGroup.matrix`, which
 *   three only refreshes at render time, so two spins in one frame computed the
 *   second axis from a stale matrix and injected roll every frame.
 * - `viewerControls.translate` adds its vector inside the rotation group, so a
 *   screen-space pan drifts off-axis once the scene has been turned.
 *
 * `trackballControls` is the layer that handles all three, and it is what the
 * mouse already uses — which is the architecture rule the gesture layer is
 * supposed to follow. These tests pin that choice.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Box3, Quaternion, Vector3 } from 'three';

const controls = {
  spin: vi.fn(),
  rotate: vi.fn(),
  translate: vi.fn(),
  center: vi.fn(),
  distance: vi.fn(),
  zoom: vi.fn(),
  getCameraDistance: vi.fn(() => -20),
};

const trackball = {
  rotate: vi.fn(),
  pan: vi.fn(),
  zoom: vi.fn(),
  rotateSpeed: 2,
};

/**
 * The two scene graph nodes the pivot correction reads. `translationGroup`
 * lives inside `rotationGroup`, so its position is the structure's offset from
 * the point everything rotates about.
 */
const scene = {
  rotationGroup: { quaternion: new Quaternion() },
  translationGroup: { position: new Vector3() },
};

/** NGL's mouse action registry, which the viewer rebinds left-drag on. */
const mouse = {
  disabled: false,
  add: vi.fn(),
  remove: vi.fn(),
};

vi.mock('ngl', () => {
  class Stage {
    parameters = { rotateSpeed: 2 };
    viewerControls = controls;
    trackballControls = trackball;
    mouseControls = mouse;
    pickingControls = { pick: vi.fn() };
    signals = { clicked: { add: vi.fn() } };
    viewer = {
      width: 800,
      height: 600,
      camera: { top: 1, bottom: -1, zoom: 1 },
      renderer: { domElement: document.createElement('canvas') },
      rotationGroup: scene.rotationGroup,
      translationGroup: scene.translationGroup,
    };
    autoView = vi.fn();
    handleResize = vi.fn();
    getZoomForBox = vi.fn(() => -30);
    removeComponent = vi.fn();
    addComponentFromObject = vi.fn(() => null);
    // A structure whose centre is the origin, so a non-zero
    // `translationGroup.position` is exactly the offset left by a pan.
    loadFile = vi.fn(async () => ({
      addRepresentation: vi.fn(),
      removeAllRepresentations: vi.fn(),
      getBox: () => new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)),
    }));
    dispose = vi.fn();
  }
  class Shape {
    addText = vi.fn();
  }
  return { Stage, Shape };
});

const { MoleculeViewer } = await import('../src/viewer/viewer');

describe('MoleculeViewer camera commands', () => {
  let viewer: InstanceType<typeof MoleculeViewer>;

  beforeEach(() => {
    for (const spy of Object.values(controls)) spy.mockClear();
    trackball.rotate.mockClear();
    trackball.pan.mockClear();
    trackball.zoom.mockClear();
    controls.getCameraDistance.mockReturnValue(-20);
    viewer = new MoleculeViewer(document.createElement('div'));
  });

  describe('orbit', () => {
    it('goes through the trackball, in one call', () => {
      viewer.orbit(0.05, 0.02);

      expect(trackball.rotate).toHaveBeenCalledTimes(1);
    });

    it('never touches viewerControls.rotate, which assigns rather than accumulates', () => {
      viewer.orbit(0.05, 0.02);

      expect(controls.rotate).not.toHaveBeenCalled();
    });

    it('never composes rotation from separate spins, which read a stale matrix', () => {
      // Two spins in one frame derived the second axis from `rotationGroup
      // .matrix` before three had rebuilt it from the first, so every frame
      // added a little roll: the vibration during a fist-drag, and the reason
      // the mouse trackball no longer agreed on upright afterwards.
      viewer.orbit(0.05, 0.02);

      expect(controls.spin).not.toHaveBeenCalled();
    });

    it('scales radians into the pixel drag the trackball expects', () => {
      // trackball.rotate derives its angles as rotateSpeed * x * 0.01, so a
      // radian costs 100 / rotateSpeed pixels. Getting this wrong is silent:
      // the molecule still turns, just at the wrong speed.
      viewer.orbit(0.05, 0.02);

      const [x, y] = trackball.rotate.mock.calls[0] as [number, number];
      expect(Math.abs(x * (trackball.rotateSpeed * 0.01))).toBeCloseTo(0.05);
      expect(Math.abs(y * (trackball.rotateSpeed * 0.01))).toBeCloseTo(0.02);
    });

    it('carries the sign of the drag, so opposite travel unwinds the rotation', () => {
      viewer.orbit(0.05, 0);
      viewer.orbit(-0.05, 0);

      const first = trackball.rotate.mock.calls[0]?.[0] as number;
      const second = trackball.rotate.mock.calls[1]?.[0] as number;

      expect(second).toBeCloseTo(-first);
    });

    it('repeated orbits keep accumulating rather than re-setting the same pose', () => {
      viewer.orbit(0.05, 0);
      viewer.orbit(0.05, 0);
      viewer.orbit(0.05, 0);

      expect(trackball.rotate).toHaveBeenCalledTimes(3);
      expect(controls.rotate).not.toHaveBeenCalled();
    });
  });

  describe('pan', () => {
    it('goes through the trackball, which folds in the scene rotation', () => {
      viewer.pan(0.1, 0.2);

      expect(trackball.pan).toHaveBeenCalledTimes(1);
    });

    it('does not translate directly, which would read the vector in the rotated frame', () => {
      // The bug a user reports as "after rotating, pinch-drag moves it in the
      // wrong direction" — they are pointing in screen space and cannot
      // compensate for rotations the scene accumulated.
      viewer.pan(0.1, 0.2);

      expect(controls.translate).not.toHaveBeenCalled();
      expect(controls.center).not.toHaveBeenCalled();
    });

    it('converts viewport fractions to pixels, negating x but not y', () => {
      // The trackball's two arguments do not share a sign convention. NGL's
      // camera sits on -Z looking back at the origin, so its world rotation is
      // already a half turn about Y, which cancels the half turn
      // `_getCameraRotation` multiplies in. Its x therefore runs screen-left
      // while its y already matches — and getting this wrong inverts a drag on
      // one axis only, which is exactly how it was found.
      viewer.pan(0.1, 0.2);

      expect(trackball.pan).toHaveBeenCalledWith(-0.1 * 800, 0.2 * 600);
    });
  });

  describe('rotating a view that has been panned', () => {
    /** A quarter turn about Y, standing in for whatever the trackball applied. */
    const applied = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.5);

    beforeEach(async () => {
      scene.rotationGroup.quaternion.identity();
      scene.translationGroup.position.set(0, 0, 0);
      await viewer.loadMolBlock('mock');
      controls.translate.mockClear();
      trackball.rotate.mockImplementation(() => {
        scene.rotationGroup.quaternion.premultiply(applied);
      });
    });

    it('does not correct anything while the structure sits on the pivot', () => {
      viewer.orbit(0.05, 0);

      expect(controls.translate).not.toHaveBeenCalled();
    });

    it('holds the structure still when it has been panned off the pivot', () => {
      // NGL's pivot is the viewport centre, not the molecule. Panning separates
      // the two, and every rotation then swings the molecule along an arc —
      // which is what a user sees as "it does not rotate on its own axis", for
      // the mouse, a fist-drag and the idle turntable alike.
      const panned = new Vector3(3, 1, 0);
      scene.translationGroup.position.copy(panned);
      const before = scene.rotationGroup.quaternion.clone();
      const worldBefore = panned.clone().applyQuaternion(before);

      viewer.orbit(0.05, 0);

      expect(controls.translate).toHaveBeenCalledTimes(1);
      const correction = controls.translate.mock.calls[0]?.[0] as Vector3;
      const worldAfter = panned
        .clone()
        .add(correction)
        .applyQuaternion(scene.rotationGroup.quaternion);

      // The molecule ends the frame exactly where it started it: turned, but
      // not carried anywhere.
      expect(worldAfter.x).toBeCloseTo(worldBefore.x, 6);
      expect(worldAfter.y).toBeCloseTo(worldBefore.y, 6);
      expect(worldAfter.z).toBeCloseTo(worldBefore.z, 6);
    });

    it('applies the same correction to the idle turntable', () => {
      scene.translationGroup.position.set(3, 0, 0);

      viewer.spinYaw(0.1);

      expect(controls.translate).toHaveBeenCalledTimes(1);
    });

    it('applies the same correction to the mouse, by rebinding left-drag', () => {
      // The correction can only reach rotations that pass through the viewer,
      // and NGL binds drag-left straight to its own trackball. Left unbound,
      // the molecule turned in place under a hand gesture and swung around the
      // viewport centre under the mouse — one control, two behaviours.
      expect(mouse.remove).toHaveBeenCalledWith('drag-left');

      const [trigger, handler] = mouse.add.mock.calls.at(-1) as [
        string,
        (stage: unknown, dx: number, dy: number) => void,
      ];
      expect(trigger).toBe('drag-left');

      scene.translationGroup.position.set(3, 0, 0);
      handler(null, 12, 0);

      expect(trackball.rotate).toHaveBeenCalledWith(12, 0);
      expect(controls.translate).toHaveBeenCalledTimes(1);
    });
  });

  describe('the other camera moves', () => {
    it('spins yaw about the vertical axis, which is safe as a single call', () => {
      viewer.spinYaw(0.3);

      expect(controls.spin).toHaveBeenCalledTimes(1);
      const [axis, angle] = controls.spin.mock.calls[0] as [{ y: number }, number];
      expect(axis.y).toBe(1);
      expect(angle).toBe(0.3);
    });

    it('dollies through zoom', () => {
      viewer.dolly(0.4);

      expect(controls.zoom).toHaveBeenCalledWith(0.4);
    });
  });
});
