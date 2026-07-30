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

vi.mock('ngl', () => {
  class Stage {
    parameters = { rotateSpeed: 2 };
    viewerControls = controls;
    trackballControls = trackball;
    mouseControls = { disabled: false };
    pickingControls = { pick: vi.fn() };
    signals = { clicked: { add: vi.fn() } };
    viewer = {
      width: 800,
      height: 600,
      camera: { top: 1, bottom: -1, zoom: 1 },
      renderer: { domElement: document.createElement('canvas') },
    };
    autoView = vi.fn();
    handleResize = vi.fn();
    getZoomForBox = vi.fn(() => -30);
    removeComponent = vi.fn();
    addComponentFromObject = vi.fn(() => null);
    loadFile = vi.fn();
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

    it('converts viewport fractions to pixels', () => {
      viewer.pan(0.1, 0.2);

      expect(trackball.pan).toHaveBeenCalledWith(0.1 * 800, 0.2 * 600);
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
