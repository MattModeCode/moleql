import { describe, it, expect } from 'vitest';
import {
  gestureStatusText,
  gestureTelemetryText,
  gestureTrackingState,
} from '../src/gesture/status-text';

const base = { fps: 31.6, p95Ms: 12.74, delegate: 'GPU' };

describe('gestureStatusText', () => {
  it('names the active pose and what it is doing to the camera', () => {
    expect(gestureStatusText({ ...base, pose: 'fist', hands: 1 })).toBe('Fist — rotating');
    expect(gestureStatusText({ ...base, pose: 'pinch', hands: 1 })).toBe('Pinch — panning');
    expect(gestureStatusText({ ...base, pose: 'zoom', hands: 2 })).toBe('Two fists — zooming');
  });

  it('tells the user how to start when a hand is seen but idle', () => {
    const text = gestureStatusText({ ...base, pose: null, hands: 1 });
    expect(text).toContain('Hand detected');
  });

  it('never goes silent when tracking is lost', () => {
    // Silent tracking loss is the worst failure mode: the user waves at a
    // camera that stopped seeing them and blames themselves.
    const text = gestureStatusText({ ...base, pose: null, hands: 0 });
    expect(text.length).toBeGreaterThan(0);
    expect(text).toContain('No hand');
  });
});

describe('gestureTrackingState', () => {
  it('maps pose, idle hand, and no hand to distinct states', () => {
    expect(gestureTrackingState({ ...base, pose: 'fist', hands: 1 })).toBe('active');
    expect(gestureTrackingState({ ...base, pose: null, hands: 1 })).toBe('ready');
    expect(gestureTrackingState({ ...base, pose: null, hands: 0 })).toBe('lost');
  });
});

describe('gestureTelemetryText', () => {
  it('keeps the raw numbers for the developer toggle', () => {
    expect(gestureTelemetryText(base)).toBe('32 fps · p95 12.7 ms · GPU');
  });
});
