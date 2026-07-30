/**
 * Every element tile must be readable.
 *
 * CPK colours were chosen for chemistry, not for typography: hydrogen is white,
 * carbon is near-black, and a single text colour fails at one end of that range.
 * A review measured pale text on the hydrogen tile at 1.32:1 against the 4.5:1
 * WCAG AA minimum, so a tile's text colour is now derived from its background —
 * and this asserts the result for the real palette, element by element.
 */

import { describe, expect, it } from 'vitest';

import { ELEMENTS } from '../src/builder/elements';
import { readableTextColour } from '../src/builder/palette-view';

/** WCAG relative luminance. */
function luminance(hex: string): number {
  const clean = hex.replace('#', '');
  const channel = (offset: number): number => {
    const value = Number.parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrastRatio(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('element tile contrast', () => {
  it('gives every element in the palette at least WCAG AA contrast', () => {
    const failures = ELEMENTS.filter(
      (element) => contrastRatio(element.cpkHex, readableTextColour(element.cpkHex)) < 4.5,
    ).map((element) => `${element.symbol} on ${element.cpkHex}`);

    expect(failures).toEqual([]);
  });

  it('puts dark text on a white tile and light text on a black one', () => {
    expect(readableTextColour('#FFFFFF')).toBe('#0b0f14');
    expect(readableTextColour('#000000')).toBe('#f8fafc');
  });

  it('judges by perceived brightness, not by a channel average', () => {
    // Mid-green and mid-blue have similar numeric values and opposite needs:
    // green carries most of the perceived brightness, blue almost none.
    expect(readableTextColour('#1FF01F')).toBe('#0b0f14');
    expect(readableTextColour('#3050F8')).toBe('#f8fafc');
  });

  it('falls back to light text when a colour cannot be parsed', () => {
    // A malformed value must not produce invisible text.
    expect(readableTextColour('not-a-colour')).toBe('#f8fafc');
  });
});
