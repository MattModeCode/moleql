import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_OVERLAYS, Overlays, type OverlayStore } from '../src/overlays/overlay-state';

describe('Overlays', () => {
  describe('defaults', () => {
    it('both overlays default OFF', () => {
      const overlays = new Overlays();
      expect(overlays.state).toEqual(DEFAULT_OVERLAYS);
      expect(overlays.isOn('bondAngles')).toBe(false);
      expect(overlays.isOn('vsepr')).toBe(false);
    });
  });

  describe('toggle', () => {
    it('flips the state and returns new state', () => {
      const overlays = new Overlays();

      const result = overlays.toggle('bondAngles');
      expect(result.bondAngles).toBe(true);
      expect(overlays.isOn('bondAngles')).toBe(true);

      const result2 = overlays.toggle('bondAngles');
      expect(result2.bondAngles).toBe(false);
      expect(overlays.isOn('bondAngles')).toBe(false);
    });
  });

  describe('set', () => {
    it('sets a value and returns new state', () => {
      const overlays = new Overlays();

      const result = overlays.set('vsepr', true);
      expect(result.vsepr).toBe(true);
      expect(overlays.isOn('vsepr')).toBe(true);
    });

    it('is a no-op when setting to the same value', () => {
      const store = { read: () => null, write: vi.fn() };
      const overlays = new Overlays(store);

      // Both start false
      overlays.set('bondAngles', false);
      expect(store.write).not.toHaveBeenCalled();

      overlays.set('bondAngles', true);
      expect(store.write).toHaveBeenCalledTimes(1);

      overlays.set('bondAngles', true);
      expect(store.write).toHaveBeenCalledTimes(1); // No new call
    });

    it('writes through to the store exactly once per change', () => {
      const store = { read: () => null, write: vi.fn() };
      const overlays = new Overlays(store);

      overlays.set('bondAngles', true);
      overlays.set('bondAngles', true); // Same value, no write
      overlays.set('vsepr', true);

      expect(store.write).toHaveBeenCalledTimes(2);
      expect(store.write).toHaveBeenNthCalledWith(1, { bondAngles: true, vsepr: false, lonePairs: false });
      expect(store.write).toHaveBeenNthCalledWith(2, { bondAngles: true, vsepr: true, lonePairs: false });
    });
  });

  describe('hydrate', () => {
    it('treats null as OFF', () => {
      const overlays = new Overlays();
      overlays.set('bondAngles', true);

      overlays.hydrate(null);
      expect(overlays.isOn('bondAngles')).toBe(false);
      expect(overlays.isOn('vsepr')).toBe(false);
    });

    it('treats undefined as OFF', () => {
      const overlays = new Overlays();
      overlays.set('bondAngles', true);

      overlays.hydrate(undefined as any);
      expect(overlays.isOn('bondAngles')).toBe(false);
    });

    it('treats a non-object as OFF', () => {
      const overlays = new Overlays();
      overlays.set('bondAngles', true);

      overlays.hydrate('string' as any);
      expect(overlays.isOn('bondAngles')).toBe(false);
    });

    it('treats a string as OFF', () => {
      const overlays = new Overlays();
      overlays.set('bondAngles', true);

      overlays.hydrate('yes' as any);
      expect(overlays.isOn('bondAngles')).toBe(false);
    });

    it('only enables overlay if value is literally true', () => {
      const overlays = new Overlays();

      overlays.hydrate({ bondAngles: 1 as any });
      expect(overlays.isOn('bondAngles')).toBe(false);

      overlays.hydrate({ bondAngles: 'true' as any });
      expect(overlays.isOn('bondAngles')).toBe(false);

      overlays.hydrate({ bondAngles: true });
      expect(overlays.isOn('bondAngles')).toBe(true);
    });

    it('ignores unknown extra keys in persisted state', () => {
      const overlays = new Overlays();

      expect(() => {
        overlays.hydrate({
          bondAngles: true,
          unknownFutureOverlay: true,
        } as any);
      }).not.toThrow();

      expect(overlays.isOn('bondAngles')).toBe(true);
    });
  });

  describe('initialization from store', () => {
    it('reads persisted state on construction', () => {
      const store: OverlayStore = {
        read: () => ({ bondAngles: true, vsepr: false, lonePairs: false }),
        write: vi.fn(),
      };

      const overlays = new Overlays(store);
      expect(overlays.isOn('bondAngles')).toBe(true);
      expect(overlays.isOn('vsepr')).toBe(false);
    });

    it('defaults to OFF if store returns null', () => {
      const store: OverlayStore = {
        read: () => null,
        write: vi.fn(),
      };

      const overlays = new Overlays(store);
      expect(overlays.isOn('bondAngles')).toBe(false);
    });

    it('can be used without a store', () => {
      const overlays = new Overlays();
      expect(() => overlays.set('bondAngles', true)).not.toThrow();
    });
  });
});
