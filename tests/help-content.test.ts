/**
 * The Help screen's content, as data.
 *
 * Help text rots: a shortcut changes and the reference card quietly starts
 * lying. Holding the content as data lets these tests assert the parts that
 * must stay true — every mode is documented, the gesture vocabulary matches the
 * one the classifier recognises, and nothing renders as an empty row.
 */

import { describe, it, expect } from 'vitest';
import { HELP_SECTIONS, GESTURE_VOCABULARY } from '../src/help/help-content';
import { MODE_IDS } from '../src/shell/mode-state';

describe('HELP_SECTIONS', () => {
  it('gives every section a unique id and a title', () => {
    const ids = HELP_SECTIONS.map((section) => section.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const section of HELP_SECTIONS) {
      expect(section.title.trim(), section.id).not.toBe('');
    }
  });

  it('never renders an empty row', () => {
    for (const section of HELP_SECTIONS) {
      expect(section.rows.length, section.id).toBeGreaterThan(0);
      for (const [term, description] of section.rows) {
        expect(term.trim(), section.id).not.toBe('');
        expect(description.trim(), section.id).not.toBe('');
      }
    }
  });

  it('documents a shortcut for every mode', () => {
    const shortcuts = HELP_SECTIONS.find((section) => section.id === 'keyboard');
    expect(shortcuts).toBeDefined();
    const text = (shortcuts?.rows ?? []).map((row) => row.join(' ')).join(' ');

    // The digits 1..N address the modes in nav order; if a mode is added and
    // the range is not widened, this catches it.
    expect(text).toContain(`1 – ${MODE_IDS.length}`);
  });

  it('documents the gesture toggle, not just the gestures', () => {
    // The bug this screen exists to prevent: hand tracking was undiscoverable
    // because nothing said how to turn it on.
    const text = HELP_SECTIONS.flatMap((section) => section.rows)
      .map((row) => row.join(' '))
      .join(' ')
      .toLowerCase();

    expect(text).toContain('gestures');
    expect(text).toMatch(/\bg\b/);
  });

  it('explains the three property tiers, which is the honesty contract', () => {
    const tiers = HELP_SECTIONS.find((section) => section.id === 'tiers');
    expect(tiers).toBeDefined();

    const terms = (tiers?.rows ?? []).map(([term]) => term.toLowerCase());
    expect(terms).toEqual(expect.arrayContaining(['computed', 'retrieved', 'estimated']));
  });

  it('says where data goes, since the app is otherwise silent about it', () => {
    const text = HELP_SECTIONS.flatMap((section) => section.rows)
      .map((row) => row.join(' '))
      .join(' ');

    expect(text).toContain('PubChem');
    expect(text.toLowerCase()).toContain('camera');
  });
});

describe('GESTURE_VOCABULARY', () => {
  it('lists exactly the poses the classifier recognises', () => {
    // Kept in step with src/gesture/status-text.ts by hand; documenting a
    // fourth gesture that does not exist is worse than documenting none.
    expect(GESTURE_VOCABULARY.map(([pose]) => pose)).toEqual(['Fist', 'Pinch', 'Two fists']);
  });
});
