/**
 * Molecular formula parser with Hill notation canonical output.
 *
 * Accepts ASCII formulas (C6H12O6), Unicode subscripts (C₆H₁₂O₆), and
 * parenthesized groups Ca(OH)2. Validates every element symbol against
 * the periodic table and produces stable canonical strings for caching.
 *
 * Design notes:
 * - No Math.random() or Date.now(); deterministic for testing
 * - Element validation at parse time; unknown symbols rejected immediately
 * - Canonical form is Hill notation: C first, H second, then alphabetic
 * - Counts of 1 are omitted in canonical form
 */

import type { Result } from '../shared/protocol';
import { err, ok } from '../shared/protocol';
import { elementBySymbol } from '../builder/elements';

export interface ParsedFormula {
  readonly counts: ReadonlyMap<string, number>;
  readonly canonical: string;
}

/** Maximum allowed count for a single element. */
const MAX_COUNT = 999;

/**
 * Parse a molecular formula string and return canonical Hill notation.
 *
 * @param input The formula string (e.g., "C6H12O6", "Ca(OH)2", "H₂O")
 * @returns A Result containing the parsed counts and canonical string
 */
export function parseFormula(input: string): Result<ParsedFormula> {
  const trimmed = input.trim();

  // Reject empty or whitespace-only input.
  if (trimmed.length === 0) {
    return err('Formula cannot be empty');
  }

  // Parse the formula into element counts.
  const parseResult = parseFormulaTokens(trimmed);
  if (!parseResult.ok) {
    return parseResult as Result<never>;
  }

  const counts = parseResult.value;

  // Validate that all counts are positive.
  const countArray = Array.from(counts);
  for (const [element, count] of countArray) {
    if (count <= 0) {
      return err(`Element ${element} has invalid count: ${count}`);
    }
  }

  // Build canonical Hill notation.
  const canonical = buildCanonical(counts);

  return ok({
    counts,
    canonical,
  });
}

/**
 * Parse formula tokens into a map of element -> count.
 * Handles ASCII, Unicode subscripts, and parenthesized groups.
 */
function parseFormulaTokens(inputStr: string): Result<ReadonlyMap<string, number>> {
  const counts = new Map<string, number>();
  let i = 0;

  function peekChar(): string | undefined {
    return inputStr[i];
  }

  function consumeChar(): string {
    return inputStr[i++] ?? '';
  }

  function parseCount(): string {
    let countStr = '';

    while (i < inputStr.length) {
      const ch = peekChar();

      if (ch && /^[0-9]$/.test(ch)) {
        countStr += consumeChar();
        continue;
      }

      if (ch && isUnicodeSubscript(ch)) {
        countStr += unicodeSubscriptToDigit(ch);
        consumeChar();
        continue;
      }

      break;
    }

    return countStr;
  }

  function parseElement(): Result<{ symbol: string; count: number }> {
    let symbol = '';
    symbol += consumeChar();

    while (i < inputStr.length && /^[a-z]$/.test(peekChar() ?? '')) {
      symbol += consumeChar();
    }

    if (!elementBySymbol(symbol)) {
      return err(`Unknown element symbol: ${symbol}`);
    }

    const countStr = parseCount();
    const count = countStr === '' ? 1 : parseInt(countStr, 10);

    if (isNaN(count)) {
      return err(`Element ${symbol} has invalid count: ${countStr}`);
    }

    if (count <= 0) {
      return err(`Element ${symbol} has invalid count: ${count}`);
    }

    if (count > MAX_COUNT) {
      return err(
        `Element ${symbol} count ${count} exceeds maximum ${MAX_COUNT}`
      );
    }

    return ok({ symbol, count });
  }

  function addGroupToMap(
    destMap: Map<string, number>,
    srcMap: Map<string, number>,
    multiplier: number
  ): void {
    srcMap.forEach((count, element) => {
      const existing = destMap.get(element) ?? 0;
      destMap.set(element, existing + count * multiplier);
    });
  }

  function parseGroupContent(): Result<Map<string, number>> {
    const groupCounts = new Map<string, number>();

    while (i < inputStr.length) {
      const ch = peekChar();

      if (ch === ')' || ch === ']') {
        return ok(groupCounts);
      }

      if (ch === '(' || ch === '[') {
        consumeChar();
        const groupResult = parseGroupContent();
        if (!groupResult.ok) {
          return groupResult as Result<never>;
        }

        if (i >= inputStr.length) {
          return err('Unbalanced opening parenthesis');
        }
        const closingBracket = peekChar();
        if ((ch === '(' && closingBracket !== ')') ||
            (ch === '[' && closingBracket !== ']')) {
          return err('Mismatched brackets');
        }
        consumeChar();

        const countStr = parseCount();
        const multiplier = countStr === '' ? 1 : parseInt(countStr, 10);
        if (isNaN(multiplier) || multiplier <= 0 || multiplier > MAX_COUNT) {
          return err(
            `Group multiplier is invalid: ${countStr || '1'}`
          );
        }

        addGroupToMap(groupCounts, groupResult.value, multiplier);
        continue;
      }

      if (ch && /^[A-Z]$/.test(ch)) {
        const symResult = parseElement();
        if (!symResult.ok) {
          return symResult as Result<never>;
        }
        const { symbol, count } = symResult.value;

        if (count > MAX_COUNT) {
          return err(
            `Element ${symbol} count ${count} exceeds maximum ${MAX_COUNT}`
          );
        }

        const existing = groupCounts.get(symbol) ?? 0;
        groupCounts.set(symbol, existing + count);
        continue;
      }

      return err(`Unexpected character: ${ch}`);
    }

    return err('Unbalanced opening parenthesis');
  }

  while (i < inputStr.length) {
    const ch = peekChar();

    if (ch === ')' || ch === ']') {
      return err(`Unexpected closing bracket: ${ch}`);
    }

    if (ch === '(' || ch === '[') {
      consumeChar();
      const groupResult = parseGroupContent();
      if (!groupResult.ok) {
        return groupResult as Result<never>;
      }

      if (i >= inputStr.length) {
        return err('Unbalanced opening parenthesis');
      }
      const closingBracket = peekChar();
      if ((ch === '(' && closingBracket !== ')') ||
          (ch === '[' && closingBracket !== ']')) {
        return err('Mismatched brackets');
      }
      consumeChar();

      const countStr = parseCount();
      const multiplier = countStr === '' ? 1 : parseInt(countStr, 10);
      if (isNaN(multiplier) || multiplier <= 0 || multiplier > MAX_COUNT) {
        return err(
          `Group multiplier is invalid: ${countStr || '1'}`
        );
      }

      addGroupToMap(counts, groupResult.value, multiplier);
      continue;
    }

    if (ch && /^[A-Z]$/.test(ch)) {
      const symResult = parseElement();
      if (!symResult.ok) {
        return symResult as Result<never>;
      }
      const { symbol, count } = symResult.value;

      if (count > MAX_COUNT) {
        return err(
          `Element ${symbol} count ${count} exceeds maximum ${MAX_COUNT}`
        );
      }

      const existing = counts.get(symbol) ?? 0;
      counts.set(symbol, existing + count);
      continue;
    }

    return err(`Unexpected character: ${ch}`);
  }

  return ok(counts);
}

/** Check if a character is a Unicode subscript digit. */
function isUnicodeSubscript(ch: string): boolean {
  return /^[₀-₉]$/.test(ch);
}

/** Convert Unicode subscript to ASCII digit. */
function unicodeSubscriptToDigit(ch: string): string {
  const code = ch.charCodeAt(0);
  return String(code - 0x2080); // U+2080 is subscript 0
}

/**
 * Build canonical Hill notation from element counts.
 * Rule: Carbon first, hydrogen second (if present), then all other elements
 * in alphabetic order. Counts of 1 are omitted.
 */
function buildCanonical(counts: ReadonlyMap<string, number>): string {
  const parts: string[] = [];

  // Carbon first.
  const cCount = counts.get('C');
  if (cCount !== undefined) {
    parts.push(cCount === 1 ? 'C' : `C${cCount}`);
  }

  // Hydrogen second.
  const hCount = counts.get('H');
  if (hCount !== undefined) {
    parts.push(hCount === 1 ? 'H' : `H${hCount}`);
  }

  // All other elements in alphabetic order.
  const otherElements = Array.from(counts.keys())
    .filter(el => el !== 'C' && el !== 'H')
    .sort();

  for (const element of otherElements) {
    const count = counts.get(element);
    if (count !== undefined) {
      parts.push(count === 1 ? element : `${element}${count}`);
    }
  }

  return parts.join('');
}
