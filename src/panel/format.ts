/**
 * Formatting helpers for honest display of molecular properties.
 *
 * Subscripts render Unicode digits for formulas. Numbers show fixed decimals and
 * thin-space thousands separators. Ranges encode uncertainty visually rather than
 * relegating it to a footnote — the width *is* the statement of confidence.
 */

/** Convert digits to Unicode subscripts, preserving charges and element letters. */
export function subscriptFormula(formula: string): string {
  const subscriptDigits: Record<string, string> = {
    '0': '₀',
    '1': '₁',
    '2': '₂',
    '3': '₃',
    '4': '₄',
    '5': '₅',
    '6': '₆',
    '7': '₇',
    '8': '₈',
    '9': '₉',
  };

  return formula.replace(/\d/g, (digit) => subscriptDigits[digit] ?? digit);
}

/** Format a number with fixed decimals and thin-space thousands separators, never `-0`. */
export function formatNumber(value: number, decimals: number): string {
  // Avoid rendering -0
  if (Object.is(value, -0)) {
    value = 0;
  }

  const fixed = value.toFixed(decimals);
  const parts = fixed.split('.');
  const integerPart = parts[0]!;
  const decimalPart = parts[1];

  // Add thin-space (U+202F narrow no-break space) thousands separator
  const thinSpace = ' ';
  const withSeparator = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, thinSpace);

  return decimalPart !== undefined ? `${withSeparator}.${decimalPart}` : withSeparator;
}

/** Format a range with en-dash, e.g. "roughly 80–130 °C". Encodes confidence in the width. */
export function formatRange(low: number, high: number, unit: string): string {
  const formattedLow = formatNumber(low, 0);
  const formattedHigh = formatNumber(high, 0);
  return `${formattedLow}–${formattedHigh} ${unit}`;
}
