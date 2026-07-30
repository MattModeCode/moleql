// @vitest-environment jsdom

import { describe, it, expect, beforeEach } from 'vitest';
import { MoleculeStrip, type StripState } from '../src/panel/strip';

describe('MoleculeStrip', () => {
  let container: HTMLElement;
  let strip: MoleculeStrip;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    strip = new MoleculeStrip(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('renders empty state quietly', () => {
    const state: StripState = {
      formula: null,
      name: null,
      valence: null,
    };
    strip.render(state);

    const formulaEl = container.querySelector('.molecule-strip-formula') as HTMLElement | null;
    expect(formulaEl?.textContent).toBe('');
    expect(formulaEl?.style.display).toBe('none');

    const nameEl = container.querySelector('.molecule-strip-name') as HTMLElement | null;
    expect(nameEl?.style.display).toBe('none');

    const warningEl = container.querySelector('.molecule-strip-warning') as HTMLElement | null;
    expect(warningEl?.style.display).toBe('none');
  });

  it('renders formula only with subscripts', () => {
    const state: StripState = {
      formula: 'H2O',
      name: null,
      valence: { valid: true, reason: null },
    };
    strip.render(state);

    const formulaEl = container.querySelector('.molecule-strip-formula') as HTMLElement | null;
    expect(formulaEl?.textContent).toBe('H₂O');
    expect(formulaEl?.style.display).toBe('inline');

    const nameEl = container.querySelector('.molecule-strip-name') as HTMLElement | null;
    expect(nameEl?.style.display).toBe('none');
  });

  it('reads the name and formula back as one recognition line', () => {
    const state: StripState = {
      formula: 'H2O',
      name: 'Water',
      valence: { valid: true, reason: null },
    };
    strip.render(state);

    // One element, one string: a separator split across two elements dangles at
    // the end of a line and reads as a typo.
    const nameEl = container.querySelector('.molecule-strip-name') as HTMLElement | null;
    expect(nameEl?.textContent).toBe('Water · H₂O');
    expect(nameEl?.style.display).toBe('inline');

    const formulaEl = container.querySelector('.molecule-strip-formula') as HTMLElement | null;
    expect(formulaEl?.textContent).toBe('');
    expect(formulaEl?.style.display).toBe('none');
  });

  it('shows a status even when nothing is in flight, so a failed lookup is not silent', () => {
    strip.render({
      formula: 'H2O',
      name: null,
      valence: { valid: true, reason: null },
      busy: false,
      status: 'could not reach PubChem',
    });

    const statusEl = container.querySelector('.molecule-strip-status') as HTMLElement | null;
    expect(statusEl?.textContent).toBe('could not reach PubChem');
    expect(statusEl?.style.display).toBe('inline');
  });

  it('shows invalid structure reason unmissably', () => {
    const state: StripState = {
      formula: 'N(+5)',
      name: null,
      valence: { valid: false, reason: 'Explicit valence for atom # 1 N, 5, is greater than permitted' },
    };
    strip.render(state);

    const warningEl = container.querySelector('.molecule-strip-warning') as HTMLElement | null;
    expect(warningEl?.textContent).toBe('Explicit valence for atom # 1 N, 5, is greater than permitted');
    expect(warningEl?.style.display).toBe('block');
    expect(warningEl?.getAttribute('role')).toBe('alert');
  });

  it('reason survives re-render with busy: true', () => {
    const state1: StripState = {
      formula: 'N(+5)',
      name: null,
      valence: { valid: false, reason: 'Invalid valence' },
    };
    strip.render(state1);

    const warningEl1 = container.querySelector('.molecule-strip-warning');
    expect(warningEl1?.textContent).toBe('Invalid valence');

    // Re-render with busy flag
    const state2: StripState = {
      formula: 'N(+5)',
      name: null,
      valence: { valid: false, reason: 'Invalid valence' },
      busy: true,
      status: 'solving…',
    };
    strip.render(state2);

    const warningEl2 = container.querySelector('.molecule-strip-warning') as HTMLElement | null;
    expect(warningEl2?.textContent).toBe('Invalid valence');
    expect(warningEl2?.style.display).toBe('block');
  });

  it('invalid structure cannot be dismissed', () => {
    const state: StripState = {
      formula: 'N(+5)',
      name: null,
      valence: { valid: false, reason: 'Invalid valence' },
    };
    strip.render(state);

    const warningEl = container.querySelector('.molecule-strip-warning') as HTMLElement | null;
    // Warning has no close button or dismiss mechanism
    expect(warningEl?.querySelector('button')).toBeNull();
    expect(warningEl?.style.display).toBe('block');
  });

  it('hides warning when structure becomes valid', () => {
    const invalidState: StripState = {
      formula: 'N(+5)',
      name: null,
      valence: { valid: false, reason: 'Invalid valence' },
    };
    strip.render(invalidState);

    let warningEl = container.querySelector('.molecule-strip-warning') as HTMLElement | null;
    expect(warningEl?.style.display).toBe('block');

    const validState: StripState = {
      formula: 'H2O',
      name: 'Water',
      valence: { valid: true, reason: null },
    };
    strip.render(validState);

    warningEl = container.querySelector('.molecule-strip-warning') as HTMLElement | null;
    expect(warningEl?.style.display).toBe('none');
  });

  it('shows transient status when busy', () => {
    const state: StripState = {
      formula: 'H2O',
      name: null,
      valence: { valid: true, reason: null },
      busy: true,
      status: 'identifying…',
    };
    strip.render(state);

    const statusEl = container.querySelector('.molecule-strip-status') as HTMLElement | null;
    expect(statusEl?.textContent).toBe('identifying…');
    expect(statusEl?.style.display).toBe('inline');
  });

  it('clears status when not busy', () => {
    const busyState: StripState = {
      formula: 'H2O',
      name: null,
      valence: { valid: true, reason: null },
      busy: true,
      status: 'identifying…',
    };
    strip.render(busyState);

    const idleState: StripState = {
      formula: 'H2O',
      name: 'Water',
      valence: { valid: true, reason: null },
      busy: false,
      status: null,
    };
    strip.render(idleState);

    const statusEl = container.querySelector('.molecule-strip-status') as HTMLElement | null;
    expect(statusEl?.textContent).toBe('');
    expect(statusEl?.style.display).toBe('none');
  });
});

// Import afterEach for cleanup
import { afterEach } from 'vitest';
