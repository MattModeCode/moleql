// @vitest-environment jsdom

/**
 * Which NGL camera call each viewer movement routes through.
 *
 * This looks like testing the library, and it is not. NGL's `viewerControls`
 * mixes two kinds of method behind one naming style: `translate` and `spin`
 * accumulate, while `rotate` and `center` *assign*. Nothing in the signature
 * says which is which, and picking the wrong one produces a viewer that
 * compiles, runs, reports no error, and quietly refuses to move — a fist-drag
 * orbit built on `rotate` reset the orientation to one frame's hand travel
 * every frame, so the molecule jittered around upright instead of turning.
 *
 * The stage is mocked because the real one wants WebGL. What is under test is
 * the choice of call, which is exactly where the bug lived.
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

vi.mock('ngl', () => {
  class Stage {
    parameters = { rotateSpeed: 2 };
    viewerControls = controls;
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
    controls.getCameraDistance.mockReturnValue(-20);
    viewer = new MoleculeViewer(document.createElement('div'));
  });

  describe('orbit', () => {
    it('never uses viewerControls.rotate, which assigns rather than accumulates', () => {
      // The regression. `rotate` replaces the scene's orientation outright, so
      // driving it with a per-frame delta pins the molecule near upright.
      viewer.orbit(0.05, 0.02);

      expect(controls.rotate).not.toHaveBeenCalled();
    });

    it('accumulates two world-axis spins', () => {
      viewer.orbit(0.05, 0.02);

      expect(controls.spin).toHaveBeenCalledTimes(2);
    });

    it('yaws on horizontal travel and pitches on vertical', () => {
      viewer.orbit(0.05, 0.02);

      const [yawAxis, yawAngle] = controls.spin.mock.calls[0] as [
        { x: number; y: number; z: number },
        number,
      ];
      const [pitchAxis, pitchAngle] = controls.spin.mock.calls[1] as [
        { x: number; y: number; z: number },
        number,
      ];

      expect([yawAxis.x, yawAxis.y, yawAxis.z]).toEqual([0, 1, 0]);
      expect([pitchAxis.x, pitchAxis.y, pitchAxis.z]).toEqual([1, 0, 0]);
      expect(yawAngle).toBeCloseTo(0.05);
      expect(pitchAngle).toBeCloseTo(0.02);
    });

    it('carries the sign of the drag, so opposite travel unwinds the rotation', () => {
      viewer.orbit(0.05, 0);
      viewer.orbit(-0.05, 0);

      const first = controls.spin.mock.calls[0]?.[1] as number;
      const third = controls.spin.mock.calls[2]?.[1] as number;

      expect(third).toBeCloseTo(-first);
    });

    it('repeated orbits keep spinning rather than re-setting the same pose', () => {
      viewer.orbit(0.05, 0);
      viewer.orbit(0.05, 0);
      viewer.orbit(0.05, 0);

      // Six spins: three orbits, each a yaw and a pitch. Every one is applied
      // on top of the last, which is what "it actually rotates" means.
      expect(controls.spin).toHaveBeenCalledTimes(6);
      expect(controls.rotate).not.toHaveBeenCalled();
    });
  });

  describe('the other camera moves', () => {
    it('pans by translating, which accumulates, not by centring, which assigns', () => {
      viewer.pan(0.1, 0.1);

      expect(controls.translate).toHaveBeenCalledTimes(1);
      expect(controls.center).not.toHaveBeenCalled();
    });

    it('spins yaw about the vertical axis', () => {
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
