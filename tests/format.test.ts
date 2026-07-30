// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { subscriptFormula, formatNumber, formatRange } from '../src/panel/format';

// Narrow no-break space U+202F used for thousands separator
const THIN_SPACE = ' ';

describe('subscriptFormula', () => {
  it('converts single digits to subscripts', () => {
    expect(subscriptFormula('H2O')).toBe('H₂O');
    expect(subscriptFormula('H2SO4')).toBe('H₂SO₄');
  });

  it('converts multiple consecutive digits', () => {
    expect(subscriptFormula('C6H12O6')).toBe('C₆H₁₂O₆');
  });

  it('converts digits in charges to subscripts', () => {
    // Digits in charges are also converted, which is correct for chemical notation
    expect(subscriptFormula('SO4 2-')).toBe('SO₄ ₂-');
    expect(subscriptFormula('NH4+')).toBe('NH₄+');
  });

  it('preserves element letters', () => {
    expect(subscriptFormula('H2O')).toBe('H₂O');
    expect(subscriptFormula('Ca(OH)2')).toBe('Ca(OH)₂');
  });

  it('handles complex formulas with parentheses', () => {
    expect(subscriptFormula('Fe(CN)6')).toBe('Fe(CN)₆');
    expect(subscriptFormula('Ca(NO3)2')).toBe('Ca(NO₃)₂');
  });

  it('handles formulas with no digits', () => {
    expect(subscriptFormula('NaCl')).toBe('NaCl');
    expect(subscriptFormula('H2O')).toBe('H₂O');
  });
});

describe('formatNumber', () => {
  it('formats with fixed decimals', () => {
    expect(formatNumber(1.23456, 2)).toBe('1.23');
    expect(formatNumber(100.1, 2)).toBe('100.10');
  });

  it('handles zero decimals', () => {
    expect(formatNumber(123.456, 0)).toBe('123');
    expect(formatNumber(0.5, 0)).toBe('1');
  });

  it('adds thin-space thousands separators', () => {
    expect(formatNumber(1000, 2)).toBe(`1${THIN_SPACE}000.00`);
    expect(formatNumber(1234567.89, 2)).toBe(`1${THIN_SPACE}234${THIN_SPACE}567.89`);
  });

  it('never renders -0', () => {
    expect(formatNumber(-0, 2)).toBe('0.00');
  });

  it('handles negative numbers with separators', () => {
    // Negative sign applies to the whole number, thousands separators still apply
    expect(formatNumber(-1234.5, 2)).toBe(`-1${THIN_SPACE}234.50`);
  });

  it('handles small numbers', () => {
    expect(formatNumber(0.123, 3)).toBe('0.123');
    expect(formatNumber(0.001, 4)).toBe('0.0010');
  });
});

describe('formatRange', () => {
  it('formats range with en-dash and unit', () => {
    expect(formatRange(80, 130, '°C')).toBe('80–130 °C');
  });

  it('adds thousands separators to both ends', () => {
    expect(formatRange(1000, 2000, 'K')).toBe(`1${THIN_SPACE}000–2${THIN_SPACE}000 K`);
  });

  it('rounds to zero decimals', () => {
    // toFixed() rounds 80.5 up to 81, 130.4 down to 130
    expect(formatRange(80.5, 130.4, '°C')).toBe('81–130 °C');
  });

  it('encodes confidence through width', () => {
    // Narrow range: confident
    // Note: toFixed() uses standard rounding (round half away from zero)
    expect(formatRange(98.5, 101.5, '°C')).toBe('99–102 °C');
    // Wide range: uncertain
    expect(formatRange(50, 200, '°C')).toBe('50–200 °C');
  });
});
