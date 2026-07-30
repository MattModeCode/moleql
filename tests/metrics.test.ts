import { describe, expect, it } from 'vitest';

import { MetricsCollector } from '../src/metrics/collector';

describe('MetricsCollector', () => {
  describe('percentile calculation', () => {
    it('computes p95 against a known distribution', () => {
      let time = 0;
      const collector = new MetricsCollector({
        now: () => time,
        window: 100,
      });

      // Record 1..100 (known distribution for predictable p95)
      for (let i = 1; i <= 100; i += 1) {
        collector.recordGestureFrame(i);
      }

      // p95 of [1..100]: index = floor(0.95 * 100) = 95, sorted[95] = 96
      const snap = collector.snapshot();
      expect(snap.gestureP95Ms).toBe(96);
    });

    it('ignores values outside the rolling window', () => {
      let time = 0;
      const collector = new MetricsCollector({
        now: () => time,
        window: 10,
      });

      // Record 1..20 but only last 10 should count
      for (let i = 1; i <= 20; i += 1) {
        collector.recordGestureFrame(i);
      }

      // p95 of [11..20] is at index 9, value 20
      const snap = collector.snapshot();
      expect(snap.gestureP95Ms).toBe(20);
    });

    it('returns 0 for empty collector', () => {
      const collector = new MetricsCollector({ now: () => 0 });
      const snap = collector.snapshot();
      expect(snap.gestureP95Ms).toBe(0);
    });
  });

  describe('latency filtering', () => {
    it('ignores negative latencies', () => {
      let time = 0;
      const collector = new MetricsCollector({
        now: () => time,
        window: 10,
      });

      collector.recordGestureFrame(10);
      collector.recordGestureFrame(-5); // Ignored
      collector.recordGestureFrame(20);

      const snap = collector.snapshot();
      expect(snap.gestureFrames).toBe(2);
    });

    it('ignores NaN latencies', () => {
      let time = 0;
      const collector = new MetricsCollector({
        now: () => time,
        window: 10,
      });

      collector.recordGestureFrame(10);
      collector.recordGestureFrame(Number.NaN); // Ignored
      collector.recordGestureFrame(20);

      const snap = collector.snapshot();
      expect(snap.gestureFrames).toBe(2);
    });

    it('ignores Infinity latencies', () => {
      let time = 0;
      const collector = new MetricsCollector({
        now: () => time,
        window: 10,
      });

      collector.recordGestureFrame(10);
      collector.recordGestureFrame(Number.POSITIVE_INFINITY); // Ignored
      collector.recordGestureFrame(20);

      const snap = collector.snapshot();
      expect(snap.gestureFrames).toBe(2);
    });
  });

  describe('app start tracking', () => {
    it('markAppStart is idempotent', () => {
      let time = 0;
      const collector = new MetricsCollector({ now: () => time });

      collector.markAppStart();
      time = 100;
      collector.markAppStart(); // Should not update
      time = 200;
      collector.recordStructureViewed('O');

      const snap = collector.snapshot();
      // timeToFirstMoleculeMs should be 200 - 0 = 200, not 200 - 100
      expect(snap.timeToFirstMoleculeMs).toBe(200);
    });
  });

  describe('structure viewing', () => {
    it('captures timeToFirstMoleculeMs on the FIRST viewed structure only', () => {
      let time = 0;
      const collector = new MetricsCollector({ now: () => time });

      collector.markAppStart();
      time = 100;
      collector.recordStructureViewed('O');
      time = 200;
      collector.recordStructureViewed('CCO');

      const snap = collector.snapshot();
      // Only the first one is captured
      expect(snap.timeToFirstMoleculeMs).toBe(100);
    });

    it('returns null for timeToFirstMoleculeMs before any structure is viewed', () => {
      const collector = new MetricsCollector({ now: () => 0 });
      collector.markAppStart();

      const snap = collector.snapshot();
      expect(snap.timeToFirstMoleculeMs).toBeNull();
    });

    it('returns null for timeToFirstMoleculeMs if markAppStart was never called', () => {
      const collector = new MetricsCollector({ now: () => 0 });
      collector.recordStructureViewed('O');

      const snap = collector.snapshot();
      expect(snap.timeToFirstMoleculeMs).toBeNull();
    });

    it('deduplicates structures by canonical SMILES', () => {
      const collector = new MetricsCollector({ now: () => 0 });

      collector.recordStructureViewed('O');
      collector.recordStructureViewed('O'); // Same SMILES, should not increase count
      collector.recordStructureViewed('CCO');
      collector.recordStructureViewed('CCO'); // Same SMILES again

      const snap = collector.snapshot();
      expect(snap.distinctStructuresViewed).toBe(2);
    });

    it('counts null keys as distinct anonymous views each time', () => {
      const collector = new MetricsCollector({ now: () => 0 });

      collector.recordStructureViewed(null);
      collector.recordStructureViewed(null); // Each null is distinct
      collector.recordStructureViewed('O');

      const snap = collector.snapshot();
      expect(snap.distinctStructuresViewed).toBe(3); // null, null, O
    });
  });

  describe('lazy generation rule', () => {
    it('lazyGenerationHeld is true when solves <= distinct views', () => {
      const collector = new MetricsCollector({ now: () => 0 });

      collector.recordConformerSolve();
      collector.recordStructureViewed('O');
      collector.recordStructureViewed('CCO');

      const snap = collector.snapshot();
      expect(snap.conformerSolves).toBe(1);
      expect(snap.distinctStructuresViewed).toBe(2);
      expect(snap.lazyGenerationHeld).toBe(true);
    });

    it('lazyGenerationHeld is false when solves exceed distinct views', () => {
      const collector = new MetricsCollector({ now: () => 0 });

      collector.recordConformerSolve();
      collector.recordConformerSolve();
      collector.recordConformerSolve();
      collector.recordStructureViewed('O');

      const snap = collector.snapshot();
      expect(snap.conformerSolves).toBe(3);
      expect(snap.distinctStructuresViewed).toBe(1);
      expect(snap.lazyGenerationHeld).toBe(false);
    });
  });

  describe('reset', () => {
    it('clears all metrics', () => {
      let time = 0;
      const collector = new MetricsCollector({ now: () => time });

      collector.markAppStart();
      collector.recordGestureFrame(50);
      collector.recordConformerSolve();
      collector.recordStructureViewed('O');
      collector.recordRenderFps(60);

      collector.reset();

      const snap = collector.snapshot();
      expect(snap.gestureP95Ms).toBe(0);
      expect(snap.conformerSolves).toBe(0);
      expect(snap.distinctStructuresViewed).toBe(0);
      expect(snap.timeToFirstMoleculeMs).toBeNull();
      expect(snap.gestureFrames).toBe(0);
      expect(snap.renderFps).toBe(0);
    });
  });
});
