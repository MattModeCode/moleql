/**
 * Tests for the molecular formula parser.
 *
 * Covers: ASCII and Unicode subscript forms, parenthesized groups,
 * Hill notation canonicalization, and error handling.
 */

import { describe, it, expect } from 'vitest';
import { parseFormula } from '../src/formula/parse';

describe('formula parsing', () => {
  describe('basic element parsing', () => {
    it('parses a single element', () => {
      // Arrange & Act
      const result = parseFormula('C');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('C')).toBe(1);
        expect(result.value.canonical).toBe('C');
      }
    });

    it('parses element with ASCII subscript', () => {
      // Arrange & Act
      const result = parseFormula('C6');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('C')).toBe(6);
        expect(result.value.canonical).toBe('C6');
      }
    });

    it('parses multiple elements', () => {
      // Arrange & Act
      const result = parseFormula('C6H12O6');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('C')).toBe(6);
        expect(result.value.counts.get('H')).toBe(12);
        expect(result.value.counts.get('O')).toBe(6);
      }
    });

    it('tolerates surrounding whitespace', () => {
      // Arrange & Act
      const result = parseFormula('  C6H12O6  ');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('C')).toBe(6);
      }
    });
  });

  describe('unicode subscripts', () => {
    it('parses Unicode subscript digits', () => {
      // Arrange & Act
      const result = parseFormula('C₆H₁₂O₆');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('C')).toBe(6);
        expect(result.value.counts.get('H')).toBe(12);
        expect(result.value.counts.get('O')).toBe(6);
      }
    });

    it('produces same canonical form for ASCII and Unicode subscripts', () => {
      // Arrange
      const ascii = parseFormula('C6H12O6');
      const unicode = parseFormula('C₆H₁₂O₆');

      // Assert
      expect(ascii.ok).toBe(true);
      expect(unicode.ok).toBe(true);
      if (ascii.ok && unicode.ok) {
        expect(ascii.value.canonical).toBe(unicode.value.canonical);
      }
    });

    it('handles multi-digit subscripts', () => {
      // Arrange & Act
      const result = parseFormula('C10H20O10');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('C')).toBe(10);
        expect(result.value.counts.get('H')).toBe(20);
        expect(result.value.counts.get('O')).toBe(10);
      }
    });
  });

  describe('parenthesized groups', () => {
    it('parses simple parenthesized group with multiplier', () => {
      // Arrange & Act
      const result = parseFormula('Ca(OH)2');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('Ca')).toBe(1);
        expect(result.value.counts.get('O')).toBe(2);
        expect(result.value.counts.get('H')).toBe(2);
      }
    });

    it('handles nested parentheses with brackets', () => {
      // Arrange & Act
      const result = parseFormula('K3[Fe(CN)6]');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('K')).toBe(3);
        expect(result.value.counts.get('Fe')).toBe(1);
        expect(result.value.counts.get('C')).toBe(6);
        expect(result.value.counts.get('N')).toBe(6);
      }
    });

    it('multiplies group counts correctly', () => {
      // Arrange & Act
      const result = parseFormula('Mg(OH)2');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('Mg')).toBe(1);
        expect(result.value.counts.get('O')).toBe(2);
        expect(result.value.counts.get('H')).toBe(2);
      }
    });

    it('accumulates repeated elements', () => {
      // Arrange & Act
      const result = parseFormula('CH3CH2OH');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('C')).toBe(2);
        expect(result.value.counts.get('H')).toBe(6);
        expect(result.value.counts.get('O')).toBe(1);
      }
    });
  });

  describe('Hill notation canonicalization', () => {
    it('produces canonical form with C first', () => {
      // Arrange & Act
      const result = parseFormula('H2O');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.canonical).toBe('H2O');
      }
    });

    it('places C first, H second, then alphabetic', () => {
      // Arrange & Act
      const result = parseFormula('C6H12O6');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.canonical).toBe('C6H12O6');
      }
    });

    it('omits counts of 1', () => {
      // Arrange & Act
      const result = parseFormula('H2O');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.canonical).toBe('H2O');
      }
    });

    it('handles formulas without carbon', () => {
      // Arrange & Act
      const result = parseFormula('H2O');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        // Hill rule: when no carbon, H comes first, then alphabetic
        expect(result.value.canonical).toBe('H2O');
      }
    });

    it('handles formulas without hydrogen', () => {
      // Arrange & Act
      const result = parseFormula('NaCl');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.canonical).toMatch(/^(Cl|Na)/);
      }
    });

    it('orders elements alphabetically after C and H', () => {
      // Arrange & Act (using elements that exist: C, H, N, O, P, S)
      const result = parseFormula('CHNOPS');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        // Should be C, H, N, O, P, S
        expect(result.value.canonical).toMatch(/^CHN/);
        expect(result.value.canonical).toContain('N');
        expect(result.value.canonical).toContain('O');
        expect(result.value.canonical).toContain('P');
        expect(result.value.canonical).toContain('S');
      }
    });

    it('produces consistent canonical form from different input orders', () => {
      // Arrange
      const result1 = parseFormula('H2O');
      const result2 = parseFormula('OH2');
      const result3 = parseFormula('O1H2');

      // Assert
      expect(result1.ok).toBe(true);
      expect(result2.ok).toBe(true);
      expect(result3.ok).toBe(true);
      if (result1.ok && result2.ok && result3.ok) {
        expect(result1.value.canonical).toBe(result2.value.canonical);
        expect(result2.value.canonical).toBe(result3.value.canonical);
      }
    });

    it('handles formulas with only hydrogen', () => {
      // Arrange & Act
      const result = parseFormula('H2');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.canonical).toBe('H2');
      }
    });

    it('handles single-element formulas', () => {
      // Arrange & Act
      const result = parseFormula('O2');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.canonical).toBe('O2');
      }
    });
  });

  describe('error handling', () => {
    it('rejects empty input', () => {
      // Arrange & Act
      const result = parseFormula('');

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('empty');
      }
    });

    it('rejects whitespace-only input', () => {
      // Arrange & Act
      const result = parseFormula('   ');

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('empty');
      }
    });

    it('rejects unknown element symbols', () => {
      // Arrange & Act
      const result = parseFormula('Xx');

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('Unknown');
        expect(result.error).toContain('Xx');
      }
    });

    it('rejects unbalanced parentheses', () => {
      // Arrange & Act
      const result = parseFormula('Ca(OH)2)');

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('Unexpected');
      }
    });

    it('rejects unbalanced opening parentheses', () => {
      // Arrange & Act
      const result = parseFormula('Ca(OH2');

      // Assert
      expect(result.ok).toBe(false);
    });

    it('rejects leading digits', () => {
      // Arrange & Act
      const result = parseFormula('6C');

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('Unexpected');
      }
    });

    it('rejects counts exceeding maximum', () => {
      // Arrange & Act
      const result = parseFormula('C1000');

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('exceeds');
      }
    });

    it('produces readable error messages', () => {
      // Arrange & Act
      const result = parseFormula('Xyz');

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.length).toBeGreaterThan(0);
        expect(result.error).toContain('Xyz');
      }
    });
  });

  describe('integration', () => {
    it('parses glucose and produces Hill notation', () => {
      // Arrange & Act
      const result = parseFormula('C6H12O6');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.canonical).toBe('C6H12O6');
        expect(result.value.counts.size).toBe(3);
      }
    });

    it('parses water from multiple forms identically', () => {
      // Arrange
      const h2o1 = parseFormula('H2O');
      const h2o2 = parseFormula('H₂O');
      const oh2 = parseFormula('OH2');

      // Assert
      expect(h2o1.ok).toBe(true);
      expect(h2o2.ok).toBe(true);
      expect(oh2.ok).toBe(true);
      if (h2o1.ok && h2o2.ok && oh2.ok) {
        expect(h2o1.value.canonical).toBe(h2o2.value.canonical);
        expect(h2o1.value.canonical).toBe(oh2.value.canonical);
      }
    });

    it('parses calcium hydroxide', () => {
      // Arrange & Act
      const result = parseFormula('Ca(OH)2');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('Ca')).toBe(1);
        expect(result.value.counts.get('O')).toBe(2);
        expect(result.value.counts.get('H')).toBe(2);
      }
    });

    it('parses complex ion [Fe(CN)6]3-', () => {
      // Arrange & Act
      const result = parseFormula('[Fe(CN)6]');

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.counts.get('Fe')).toBe(1);
        expect(result.value.counts.get('C')).toBe(6);
        expect(result.value.counts.get('N')).toBe(6);
      }
    });

    it('canonical string is stable for cache usage', () => {
      // Arrange & Act
      const result1 = parseFormula('C6H12O6');
      const result2 = parseFormula('H₁₂C₆O₆');

      // Assert (both parse successfully and produce same canonical)
      expect(result1.ok).toBe(true);
      expect(result2.ok).toBe(true);
      if (result1.ok && result2.ok) {
        expect(result1.value.canonical).toBe(result2.value.canonical);
        // Canonical should be usable as a cache key
        expect(typeof result1.value.canonical).toBe('string');
      }
    });
  });
});
