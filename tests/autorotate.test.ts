import { describe, it, expect } from 'vitest';
import { AutoRotate } from '../src/viewer/autorotate';

describe('AutoRotate', () => {
  const mockReducedMotion = () => false;

  it('nothing spins before 5 s of idle', () => {
    let spinCalls: number[] = [];
    const mockSpin = (radians: number) => {
      spinCalls.push(radians);
    };

    const ar = new AutoRotate({ spin: mockSpin, reducedMotion: mockReducedMotion });
    ar.configure({ enabled: true, degPerSec: 12 });

    const t0 = 1000;
    ar.tick(t0); // t=0
    expect(spinCalls).toHaveLength(0);

    ar.tick(t0 + 2500); // t=2.5 s
    expect(spinCalls).toHaveLength(0);

    ar.tick(t0 + 4999); // t≈5 s, but not quite
    expect(spinCalls).toHaveLength(0);
  });

  it('spinning starts after 5 s of idle', () => {
    let spinCalls: number[] = [];
    const mockSpin = (radians: number) => {
      spinCalls.push(radians);
    };

    const ar = new AutoRotate({ spin: mockSpin, reducedMotion: mockReducedMotion });
    ar.configure({ enabled: true, degPerSec: 12 });

    const t0 = 1000;
    ar.tick(t0); // t=0, start idle timer
    ar.tick(t0 + 5000); // t=5 s, still nothing (boundary)
    expect(spinCalls).toHaveLength(0);

    ar.tick(t0 + 5016); // t=5.016 s (one 60-fps frame), should spin now
    expect(spinCalls.length).toBeGreaterThan(0);
  });

  it('noteActivity cancels and restarts the wait', () => {
    let spinCalls: number[] = [];
    const mockSpin = (radians: number) => {
      spinCalls.push(radians);
    };

    const ar = new AutoRotate({ spin: mockSpin, reducedMotion: mockReducedMotion });
    ar.configure({ enabled: true, degPerSec: 12 });

    const t0 = 1000;
    ar.tick(t0);

    // Wait 4 s
    ar.tick(t0 + 4000);
    expect(spinCalls).toHaveLength(0);

    // Activity resets the timer
    ar.noteActivity();

    // Tick just past the idle delay from the *new* activity time
    ar.tick(t0 + 4000 + 100); // Only 100 ms since noteActivity
    expect(spinCalls).toHaveLength(0);

    // Wait 5s from activity
    ar.tick(t0 + 4000 + 5016);
    expect(spinCalls.length).toBeGreaterThan(0);
  });

  it('disabled by default', () => {
    let spinCalls: number[] = [];
    const mockSpin = (radians: number) => {
      spinCalls.push(radians);
    };

    const ar = new AutoRotate({ spin: mockSpin, reducedMotion: mockReducedMotion });
    // Note: configure not called, so enabled defaults to false

    const t0 = 1000;
    ar.tick(t0);
    ar.tick(t0 + 5016); // Past idle
    expect(spinCalls).toHaveLength(0);
  });

  it('canEnable is false under prefers-reduced-motion', () => {
    const mockReducedMotionTrue = () => true;

    const ar = new AutoRotate({ spin: () => {}, reducedMotion: mockReducedMotionTrue });

    expect(ar.canEnable).toBe(false);
  });

  it('configure(enabled:true) under reduced motion forces enabled to false', () => {
    let spinCalls: number[] = [];
    const mockSpin = (radians: number) => {
      spinCalls.push(radians);
    };
    const mockReducedMotionTrue = () => true;

    const ar = new AutoRotate({ spin: mockSpin, reducedMotion: mockReducedMotionTrue });
    ar.configure({ enabled: true, degPerSec: 12 }); // Request enabled
    // Should be forced to false

    const t0 = 1000;
    ar.tick(t0);
    ar.tick(t0 + 5016); // Past idle
    expect(spinCalls).toHaveLength(0); // No spin
  });

  it('tick never spins under prefers-reduced-motion even if enabled was set before', () => {
    let spinCalls: number[] = [];
    const mockSpin = (radians: number) => {
      spinCalls.push(radians);
    };

    const reducedMotionFlag = { enabled: false };
    const mockReducedMotion = () => reducedMotionFlag.enabled;

    const ar = new AutoRotate({ spin: mockSpin, reducedMotion: mockReducedMotion });

    // Configure while reduced motion is off
    ar.configure({ enabled: true, degPerSec: 12 });

    const t0 = 1000;
    ar.tick(t0);

    // Enable reduced motion
    reducedMotionFlag.enabled = true;

    ar.tick(t0 + 5016); // Past idle
    expect(spinCalls).toHaveLength(0); // No spin due to reduced motion check in tick
  });

  it('speed scales the angle per elapsed time', () => {
    let spinCalls: number[] = [];
    const mockSpin = (radians: number) => {
      spinCalls.push(radians);
    };

    const ar = new AutoRotate({ spin: mockSpin, reducedMotion: mockReducedMotion });
    ar.configure({ enabled: true, degPerSec: 12 });

    const t0 = 1000;
    ar.tick(t0); // Initialize at t=1000

    // Tick at t0 + 5016 (just past idle, one 60-fps frame)
    ar.tick(t0 + 5016);
    const spin1 = spinCalls[spinCalls.length - 1];

    // 12 deg/s * 16 ms = 0.192 degrees ≈ 0.00335 radians
    expect(spin1).toBeCloseTo((0.192 * Math.PI) / 180, 3);

    // Tick again 100 ms later
    ar.tick(t0 + 5116);
    const spin2 = spinCalls[spinCalls.length - 1];

    // 12 deg/s * 100 ms = 1.2 degrees ≈ 0.0209 radians
    expect(spin2).toBeCloseTo((1.2 * Math.PI) / 180, 3);
  });

  it('clamps long stalls to avoid huge jumps', () => {
    let spinCalls: number[] = [];
    const mockSpin = (radians: number) => {
      spinCalls.push(radians);
    };

    const ar = new AutoRotate({ spin: mockSpin, reducedMotion: mockReducedMotion });
    ar.configure({ enabled: true, degPerSec: 12 });

    const t0 = 1000;
    ar.tick(t0);

    // Stall for 1 second (1000 ms after the 5 s idle delay starts)
    // The tick method clamps delta to 100 ms max
    ar.tick(t0 + 6000); // 5 s idle + 1 s stall
    const spin = spinCalls[spinCalls.length - 1];

    // Even though 1 s has passed, it should clamp to 100 ms
    // 12 deg/s * 0.1 s = 1.2 degrees ≈ 0.0209 radians
    expect(spin).toBeCloseTo((1.2 * Math.PI) / 180, 3);
  });

  it('speed range enforced (1–60 deg/s)', () => {
    let lastSpeed = 0;
    const mockSpin = (radians: number) => {
      lastSpeed = radians;
    };

    const ar = new AutoRotate({ spin: mockSpin, reducedMotion: mockReducedMotion });

    // Try to set 0 (invalid) - should clamp to 1 deg/s
    ar.configure({ enabled: true, degPerSec: 0 });
    const t0 = 1000;
    ar.tick(t0);
    ar.tick(t0 + 5016); // 16 ms into spinning
    // Clamped to 1 deg/s * 16 ms = 0.016 degrees ≈ 0.00028 radians
    expect(lastSpeed).toBeCloseTo((0.016 * Math.PI) / 180, 4);

    // Try to set 100 (invalid) - should clamp to 60 deg/s
    lastSpeed = 0;
    ar.configure({ enabled: true, degPerSec: 100 });
    ar.tick(t0 + 5050); // 50 ms into spinning
    // Clamped to 60 deg/s * 50 ms = 3 degrees ≈ 0.0524 radians
    expect(lastSpeed).toBeCloseTo((3 * Math.PI) / 180, 4);
  });
});
