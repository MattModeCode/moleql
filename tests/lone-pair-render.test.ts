// @vitest-environment jsdom

/**
 * How a lone pair is drawn.
 *
 * The pairs used to be a string — a colon per pair, hung above the atom by the
 * same text layer that draws bond angles. It read as punctuation, because it
 * was punctuation, and it said nothing about where the pairs are. Replacing it
 * with geometry means the viewer now has to build the thing a textbook draws:
 * a translucent lobe with the two electrons inside it, sitting off the atom's
 * surface in the direction VSEPR puts it.
 *
 * These tests pin the parts of that which are easy to get silently wrong — the
 * lobe swallowing its own electrons, the electrons rendering opaque *through*
 * a solid lobe, a lobe buried inside a space-filling sphere, and the layers
 * outliving the structure they annotate.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Box3, Vector3 } from 'three';

/** One `NGL.Shape` the viewer built, and what it was asked to draw. */
interface RecordedShape {
  name: string;
  ellipsoids: Array<{
    position: Vector3;
    color: [number, number, number];
    radius: number;
    majorAxis: Vector3;
    minorAxis: Vector3;
  }>;
  spheres: Array<{ position: Vector3; radius: number }>;
  texts: number;
}

/** One component added to the stage, and the representations put on it. */
interface RecordedComponent {
  shapeName: string;
  representations: Array<{ type: string; params: Record<string, unknown> }>;
  removed: boolean;
}

const shapes: RecordedShape[] = [];
const components: RecordedComponent[] = [];

function shapeNamed(name: string): RecordedShape | undefined {
  return shapes.findLast((shape) => shape.name === name);
}

function componentFor(name: string): RecordedComponent | undefined {
  return components.findLast((component) => component.shapeName === name);
}

function toVector(value: Vector3 | [number, number, number]): Vector3 {
  return Array.isArray(value) ? new Vector3(...value) : value.clone();
}

/**
 * Water, as the viewer will read it out of the structure: oxygen at the origin
 * with two hydrogens, and a van der Waals radius on every atom.
 */
interface WaterAtom {
  readonly position: Vector3;
  readonly vdw: number;
  readonly bonded: readonly number[];
}

const WATER: readonly WaterAtom[] = [
  { position: new Vector3(0, 0, 0), vdw: 1.52, bonded: [1, 2] },
  { position: new Vector3(0.757, 0.586, 0), vdw: 1.2, bonded: [0] },
  { position: new Vector3(-0.757, 0.586, 0), vdw: 1.2, bonded: [0] },
];

function waterAtom(index: number): WaterAtom {
  const atom = WATER[index];
  if (!atom) throw new Error(`no atom ${index} in the water fixture`);
  return atom;
}

const OXYGEN = waterAtom(0);

interface AtomProxyStub {
  index: number;
  x: number;
  y: number;
  z: number;
  vdw: number;
  eachBondedAtom(callback: (bonded: AtomProxyStub) => void): void;
}

function waterStructure() {
  const proxy = (index: number): AtomProxyStub => {
    const atom = waterAtom(index);
    return {
      index,
      x: atom.position.x,
      y: atom.position.y,
      z: atom.position.z,
      vdw: atom.vdw,
      eachBondedAtom(callback: (bonded: AtomProxyStub) => void) {
        for (const bonded of atom.bonded) callback(proxy(bonded));
      },
    };
  };
  return { atomCount: WATER.length, getAtomProxy: proxy };
}

const stageStubs = {
  removeComponent: vi.fn((component: { shapeName?: string }) => {
    const record = components.findLast((entry) => entry.shapeName === component.shapeName);
    if (record) record.removed = true;
  }),
};

vi.mock('ngl', () => {
  class Shape {
    private readonly record: RecordedShape;

    constructor(public name: string) {
      this.record = { name, ellipsoids: [], spheres: [], texts: 0 };
      shapes.push(this.record);
    }

    addEllipsoid(
      position: Vector3 | [number, number, number],
      color: [number, number, number],
      radius: number,
      majorAxis: Vector3 | [number, number, number],
      minorAxis: Vector3 | [number, number, number],
    ) {
      this.record.ellipsoids.push({
        position: toVector(position),
        color,
        radius,
        majorAxis: toVector(majorAxis),
        minorAxis: toVector(minorAxis),
      });
      return this;
    }

    addSphere(position: Vector3 | [number, number, number], _color: unknown, radius: number) {
      this.record.spheres.push({ position: toVector(position), radius });
      return this;
    }

    addText() {
      this.record.texts += 1;
      return this;
    }
  }

  class Stage {
    parameters = { rotateSpeed: 2 };
    viewerControls = {
      center: vi.fn(),
      distance: vi.fn(),
      zoom: vi.fn(),
      getCameraDistance: vi.fn(() => -20),
    };
    trackballControls = { rotate: vi.fn(), pan: vi.fn(), zoom: vi.fn(), rotateSpeed: 2 };
    mouseControls = { add: vi.fn(), remove: vi.fn() };
    pickingControls = { pick: vi.fn() };
    signals = { clicked: { add: vi.fn() } };
    viewer = {
      width: 800,
      height: 600,
      camera: { top: 1, bottom: -1, zoom: 1 },
      renderer: { domElement: document.createElement('canvas') },
      rotationGroup: { quaternion: { x: 0, y: 0, z: 0, w: 1 } },
      translationGroup: { position: new Vector3() },
    };
    autoView = vi.fn();
    handleResize = vi.fn();
    getZoomForBox = vi.fn(() => -30);
    removeComponent = stageStubs.removeComponent;
    addComponentFromObject = vi.fn((shape: { name: string }) => {
      const record: RecordedComponent = {
        shapeName: shape.name,
        representations: [],
        removed: false,
      };
      components.push(record);
      return {
        shapeName: shape.name,
        addRepresentation: (type: string, params: Record<string, unknown>) => {
          record.representations.push({ type, params });
        },
      };
    });
    loadFile = vi.fn(async () => ({
      addRepresentation: vi.fn(),
      removeAllRepresentations: vi.fn(),
      getBox: () => new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)),
      structure: waterStructure(),
    }));
    dispose = vi.fn();
  }

  return { Stage, Shape };
});

const { MoleculeViewer } = await import('../src/viewer/viewer');
const { LONE_PAIR_LOBE_SHAPE, LONE_PAIR_ELECTRON_SHAPE, drawnAtomRadius } = await import(
  '../src/viewer/lone-pair-shape'
);

describe('MoleculeViewer lone pairs', () => {
  let viewer: InstanceType<typeof MoleculeViewer>;

  beforeEach(async () => {
    shapes.length = 0;
    components.length = 0;
    stageStubs.removeComponent.mockClear();
    viewer = new MoleculeViewer(document.createElement('div'));
    await viewer.loadMolBlock('mock');
  });

  describe('what gets drawn', () => {
    it('draws one lobe per pair, each holding two electrons', () => {
      viewer.showLonePairs([{ atom: 0, count: 2 }]);

      expect(shapeNamed(LONE_PAIR_LOBE_SHAPE)?.ellipsoids).toHaveLength(2);
      expect(shapeNamed(LONE_PAIR_ELECTRON_SHAPE)?.spheres).toHaveLength(4);
    });

    it('draws no text — the dots were the thing being replaced', () => {
      viewer.showLonePairs([{ atom: 0, count: 2 }]);

      expect(shapeNamed(LONE_PAIR_LOBE_SHAPE)?.texts).toBe(0);
      expect(shapeNamed(LONE_PAIR_ELECTRON_SHAPE)?.texts).toBe(0);
    });

    it('keeps the electrons inside the lobe that holds them', () => {
      // The bulb has to read as a container. An electron placed further from
      // the lobe centre than the lobe's own semi-axis pokes out of it, which
      // looks like a rendering fault rather than a pair of electrons.
      viewer.showLonePairs([{ atom: 0, count: 2 }]);

      const lobes = shapeNamed(LONE_PAIR_LOBE_SHAPE)?.ellipsoids ?? [];
      const electrons = shapeNamed(LONE_PAIR_ELECTRON_SHAPE)?.spheres ?? [];
      expect(lobes.length).toBeGreaterThan(0);

      for (const electron of electrons) {
        const nearest = Math.min(
          ...lobes.map((lobe) => lobe.position.distanceTo(electron.position)),
        );
        const smallestSemiAxis = Math.min(
          ...lobes.map((lobe) => Math.min(lobe.minorAxis.length(), lobe.radius)),
        );
        expect(nearest + electron.radius).toBeLessThan(smallestSemiAxis);
      }
    });

    it('points the lobes where the geometry module puts them', async () => {
      const { lonePairDirections } = await import('../src/viewer/lone-pair-geometry');
      viewer.showLonePairs([{ atom: 0, count: 2 }]);

      const expected = lonePairDirections(
        OXYGEN.position,
        [waterAtom(1).position, waterAtom(2).position],
        2,
      );
      const drawn = (shapeNamed(LONE_PAIR_LOBE_SHAPE)?.ellipsoids ?? []).map((lobe) =>
        lobe.majorAxis.clone().normalize(),
      );

      expect(drawn).toHaveLength(2);
      for (const direction of expected) {
        const closest = Math.min(...drawn.map((axis) => axis.angleTo(direction)));
        expect(closest).toBeCloseTo(0, 5);
      }
    });

    it('grows out of the atom rather than floating beside it', () => {
      // Both halves matter. A lobe whose base clears the atom's surface reads
      // as a separate particle parked nearby — the first attempt looked exactly
      // like that. A lobe that does not reach past the surface is invisible.
      viewer.showLonePairs([{ atom: 0, count: 2 }]);
      const surface = drawnAtomRadius('ball-and-stick', OXYGEN.vdw);

      const lobes = shapeNamed(LONE_PAIR_LOBE_SHAPE)?.ellipsoids ?? [];
      expect(lobes.length).toBeGreaterThan(0);
      for (const lobe of lobes) {
        const centre = lobe.position.distanceTo(OXYGEN.position);
        const reach = lobe.majorAxis.length();
        expect(centre - reach).toBeLessThan(surface);
        expect(centre + reach).toBeGreaterThan(surface);
      }
    });

    it('stays smaller than the bonds it sits among', () => {
      // A bulb wider than the molecule inverts the picture: the annotation
      // becomes the subject. Water's O-H bond is the yardstick on screen.
      viewer.showLonePairs([{ atom: 0, count: 2 }]);
      const bondLength = OXYGEN.position.distanceTo(waterAtom(1).position);

      for (const lobe of shapeNamed(LONE_PAIR_LOBE_SHAPE)?.ellipsoids ?? []) {
        expect(lobe.majorAxis.length() * 2).toBeLessThan(bondLength);
      }
    });

    it('pushes the lobes further out when the atoms are drawn larger', () => {
      viewer.showLonePairs([{ atom: 0, count: 2 }]);
      const ballAndStick = (shapeNamed(LONE_PAIR_LOBE_SHAPE)?.ellipsoids ?? []).map((lobe) =>
        lobe.position.distanceTo(OXYGEN.position),
      );

      // Space-filling draws oxygen at its full van der Waals radius, so a lobe
      // that cleared the ball-and-stick sphere is now inside the atom.
      viewer.setRepresentation('space-filling');
      const spaceFilling = (shapeNamed(LONE_PAIR_LOBE_SHAPE)?.ellipsoids ?? []).map((lobe) =>
        lobe.position.distanceTo(OXYGEN.position),
      );

      expect(Math.min(...spaceFilling)).toBeGreaterThan(Math.max(...ballAndStick));
    });
  });

  describe('how it is shaded', () => {
    it('renders the lobe translucent, so the electrons show through it', () => {
      viewer.showLonePairs([{ atom: 0, count: 2 }]);

      const [representation] = componentFor(LONE_PAIR_LOBE_SHAPE)?.representations ?? [];
      expect(representation).toBeDefined();
      expect(representation?.params.opacity).toBeLessThan(1);
    });

    it('leaves the electrons solid, so they read as objects and not as haze', () => {
      viewer.showLonePairs([{ atom: 0, count: 2 }]);

      const [representation] = componentFor(LONE_PAIR_ELECTRON_SHAPE)?.representations ?? [];
      expect(representation).toBeDefined();
      expect(representation?.params.opacity ?? 1).toBe(1);
    });
  });

  describe('lifecycle', () => {
    it('an empty list tears both layers down', () => {
      viewer.showLonePairs([{ atom: 0, count: 2 }]);
      viewer.showLonePairs([]);

      expect(componentFor(LONE_PAIR_LOBE_SHAPE)?.removed).toBe(true);
      expect(componentFor(LONE_PAIR_ELECTRON_SHAPE)?.removed).toBe(true);
    });

    it('redrawing replaces the layers rather than stacking them', () => {
      viewer.showLonePairs([{ atom: 0, count: 2 }]);
      viewer.showLonePairs([{ atom: 0, count: 2 }]);

      const live = components.filter(
        (component) => component.shapeName === LONE_PAIR_LOBE_SHAPE && !component.removed,
      );
      expect(live).toHaveLength(1);
    });

    it('drops the pairs when a new structure arrives rather than re-hanging them', async () => {
      // Atom 0 exists in every molecule, so a stale index resolves happily
      // against the wrong element. Carrying water's two pairs onto whatever the
      // next molecule's first atom is would draw a chemically wrong lobe, and
      // leave it up for the length of the sidecar round trip that would have
      // corrected it.
      viewer.showLonePairs([{ atom: 0, count: 2 }]);
      await viewer.loadMolBlock('a different molecule');

      expect(componentFor(LONE_PAIR_LOBE_SHAPE)?.removed).toBe(true);
      expect(componentFor(LONE_PAIR_ELECTRON_SHAPE)?.removed).toBe(true);
    });

    it('clearing the structure clears the pairs with it', () => {
      viewer.showLonePairs([{ atom: 0, count: 2 }]);
      viewer.clear();

      expect(componentFor(LONE_PAIR_LOBE_SHAPE)?.removed).toBe(true);
      expect(componentFor(LONE_PAIR_ELECTRON_SHAPE)?.removed).toBe(true);
    });
  });

  describe('input the controller can legitimately hand over', () => {
    it('skips a centre with no pairs instead of drawing an empty bulb', () => {
      viewer.showLonePairs([{ atom: 0, count: 0 }]);

      expect(shapeNamed(LONE_PAIR_LOBE_SHAPE)?.ellipsoids ?? []).toHaveLength(0);
    });

    it('skips an atom index the displayed structure does not have', () => {
      // Overlay data can outlive the structure it describes by a frame.
      expect(() => viewer.showLonePairs([{ atom: 99, count: 2 }])).not.toThrow();
      expect(shapeNamed(LONE_PAIR_LOBE_SHAPE)?.ellipsoids ?? []).toHaveLength(0);
    });

    it('draws nothing at all when no structure is loaded', () => {
      viewer.clear();
      shapes.length = 0;

      viewer.showLonePairs([{ atom: 0, count: 2 }]);

      expect(shapeNamed(LONE_PAIR_LOBE_SHAPE)).toBeUndefined();
    });
  });
});
