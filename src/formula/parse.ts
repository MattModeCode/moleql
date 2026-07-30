/**
 * Chemical formula parser.
 *
 * The formula field is the only free-text entry point in the app, so it is also
 * the only place a typo can travel: an unvalidated formula becomes a network
 * query, a cache key, and eventually a list of compounds the user believes is
 * an answer. Every rejection here names what is wrong, because a silent
 * misparse is worse than a refusal.
 *
 * Accepts ASCII counts (`C6H12O6`), Unicode subscripts (`C₆H₁₂O₆`), nested
 * groups (`Ca(OH)2`, `K3[Fe(CN)6]`), and a trailing ionic charge, which is
 * recognized so it can be discarded — a charge is not part of the atom count.
 *
 * The canonical output is Hill notation, which doubles as the search cache key
 * and so must be stable for every spelling of the same formula.
 */

import { elementBySymbol } from '../builder/elements';
import { err, ok, type Result } from '../shared/protocol';

export interface ParsedFormula {
  /** Element symbol to atom count. */
  readonly counts: ReadonlyMap<string, number>;
  /** Hill notation: C, then H, then the rest alphabetically. */
  readonly canonical: string;
}

/**
 * A ceiling on any single element's count, matching the 999-atom limit the
 * V2000 MOL block format already imposes in `toMolBlock`. A formula the builder
 * could never represent is not a formula this app should search for.
 */
const MAX_COUNT = 999;

const SUBSCRIPTS: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
};

const OPENERS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const CLOSERS = new Set([')', ']', '}']);

export function parseFormula(input: string): Result<ParsedFormula> {
  if (typeof input !== 'string') return err('Formula must be text.');

  const normalized = normalize(input);
  if (normalized.length === 0) return err('Formula is empty. Enter something like C6H12O6.');

  const counts = new Map<string, number>();
  // Each stack frame is one unclosed group, holding what has accumulated inside
  // it so the closing bracket's multiplier can be applied to the whole frame.
  const stack: Map<string, number>[] = [counts];
  const openers: string[] = [];
  let index = 0;

  while (index < normalized.length) {
    const char = normalized[index] as string;

    if (char in OPENERS) {
      openers.push(char);
      stack.push(new Map());
      index += 1;
      continue;
    }

    if (CLOSERS.has(char)) {
      const opener = openers.pop();
      if (opener === undefined || OPENERS[opener] !== char) {
        return err(`Unexpected "${char}" — the brackets are unbalanced.`);
      }
      const group = stack.pop();
      const parent = stack[stack.length - 1];
      if (!group || !parent) return err('Unbalanced brackets in formula.');

      index += 1;
      const multiplier = readCount(normalized, index);
      if (!multiplier.ok) return multiplier;
      index = multiplier.value.next;

      for (const [symbol, count] of group) {
        const total = (parent.get(symbol) ?? 0) + count * multiplier.value.count;
        if (total > MAX_COUNT) {
          return err(`Total ${symbol} count ${total} exceeds the maximum of ${MAX_COUNT}.`);
        }
        parent.set(symbol, total);
      }
      continue;
    }

    if (!/[A-Za-z]/.test(char)) {
      // A digit here has no element to attach to, which is the classic
      // "2H2O" mistake. Say so rather than silently dropping it.
      return /\d/.test(char)
        ? err(`Unexpected digit "${char}" — a count must follow an element symbol.`)
        : err(`Unexpected "${char}" — that is not valid in a chemical formula.`);
    }

    const symbol = readSymbol(normalized, index);
    if (symbol === null) {
      return err(`Unexpected "${char}" — element symbols start with a capital letter.`);
    }
    if (!elementBySymbol(symbol.value)) {
      // Quote the whole run of letters, not the two the symbol reader took, so
      // "Xyz" is reported as "Xyz" rather than the more confusing "Xy".
      return err(`Unknown element "${runOfLetters(normalized, index)}".`);
    }
    index = symbol.next;

    const count = readCount(normalized, index);
    if (!count.ok) return count;
    index = count.value.next;

    const frame = stack[stack.length - 1];
    if (!frame) return err('Unbalanced brackets in formula.');
    const total = (frame.get(symbol.value) ?? 0) + count.value.count;
    if (total > MAX_COUNT) {
      return err(`Total ${symbol.value} count ${total} exceeds the maximum of ${MAX_COUNT}.`);
    }
    frame.set(symbol.value, total);
  }

  if (openers.length > 0) {
    return err(`Unbalanced brackets: "${openers[openers.length - 1]}" is never closed.`);
  }
  if (counts.size === 0) return err('Enter a formula, for example C6H12O6.');

  return ok({ counts, canonical: toHill(counts) });
}

/**
 * Strips whitespace, folds Unicode subscripts to ASCII digits, and removes a
 * trailing ionic charge. The charge describes the species, not its composition,
 * so carrying it into the counts would make `[Fe(CN)6]3-` claim three atoms of
 * nothing.
 */
function normalize(input: string): string {
  const folded = input
    .replace(/[₀-₉]/g, (digit) => SUBSCRIPTS[digit] ?? digit)
    .replace(/\s+/g, '');
  // Anchored to a preceding symbol or bracket, so a bare "-" still fails.
  return folded.replace(/(?<=[A-Za-z0-9)\]}])\d*[+-]+$/, '');
}

/** The full alphabetic run at `start`, used only to quote errors back accurately. */
function runOfLetters(text: string, start: number): string {
  let end = start;
  while (end < text.length && /[A-Za-z]/.test(text[end] as string)) end += 1;
  return text.slice(start, end);
}

function readSymbol(text: string, start: number): { value: string; next: number } | null {
  const first = text[start];
  if (first === undefined || !/[A-Z]/.test(first)) return null;
  const second = text[start + 1];
  if (second !== undefined && /[a-z]/.test(second)) {
    return { value: first + second, next: start + 2 };
  }
  return { value: first, next: start + 1 };
}

/** An absent count means one, which is why `H2O` has a single oxygen. */
function readCount(text: string, start: number): Result<{ count: number; next: number }> {
  let end = start;
  while (end < text.length && /\d/.test(text[end] as string)) end += 1;
  if (end === start) return ok({ count: 1, next: start });

  const digits = text.slice(start, end);
  const count = Number.parseInt(digits, 10);
  if (!Number.isFinite(count)) return err(`"${digits}" is not a valid count.`);
  if (count === 0) return err('A count of zero is not a formula; remove the element instead.');
  if (count > MAX_COUNT) return err(`Count ${count} exceeds the maximum of ${MAX_COUNT}.`);
  return ok({ count, next: end });
}

/**
 * Hill notation. Carbon first and hydrogen second **only when carbon is
 * present** — without carbon, hydrogen sorts alphabetically like everything
 * else, which is why water is H2O but ammonia is H3N.
 */
function toHill(counts: ReadonlyMap<string, number>): string {
  const symbols = [...counts.keys()];
  const ordered: string[] = [];

  if (counts.has('C')) {
    ordered.push('C');
    if (counts.has('H')) ordered.push('H');
    ordered.push(...symbols.filter((s) => s !== 'C' && s !== 'H').sort());
  } else {
    ordered.push(...symbols.sort());
  }

  return ordered
    .map((symbol) => {
      const count = counts.get(symbol) ?? 0;
      return count === 1 ? symbol : `${symbol}${count}`;
    })
    .join('');
}
