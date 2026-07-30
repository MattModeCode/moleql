/**
 * The always-on minimal strip: formula, name, valence warning.
 *
 * This is the one thing that is never hidden, because a warning the user can
 * turn off is a warning that fails. An invalid structure shows the RDKit reason
 * unmissably and cannot be dismissed. Empty state is quiet.
 */

import { subscriptFormula } from './format';

export interface StripState {
  /** Molecular formula from Analysis. */
  formula: string | null;

  /** Compound name from Identity (title), once known. */
  name: string | null;

  /** Valence check: valid boolean and reason when invalid. */
  valence: { valid: boolean; reason: string | null } | null;

  /** A solve or network lookup is in flight. */
  busy?: boolean;

  /** Short transient status, e.g. 'identifying…'. */
  status?: string | null;
}

/**
 * Always-on strip showing formula, name, and valence state.
 *
 * The emotional core is when a structure is named back to the user,
 * reading as recognition: "Water · H₂O".
 */
export class MoleculeStrip {
  private container: HTMLElement;
  private formulaEl: HTMLElement;
  private nameEl: HTMLElement;
  private warningEl: HTMLElement;
  private statusEl: HTMLElement;

  constructor(el: HTMLElement) {
    this.container = el;
    this.container.className = 'molecule-strip';

    this.formulaEl = document.createElement('span');
    this.formulaEl.className = 'molecule-strip-formula';

    this.nameEl = document.createElement('span');
    this.nameEl.className = 'molecule-strip-name';

    this.warningEl = document.createElement('div');
    this.warningEl.className = 'molecule-strip-warning';
    this.warningEl.setAttribute('role', 'alert');

    this.statusEl = document.createElement('span');
    this.statusEl.className = 'molecule-strip-status';

    this.container.appendChild(this.formulaEl);
    this.container.appendChild(this.nameEl);
    this.container.appendChild(this.warningEl);
    this.container.appendChild(this.statusEl);
  }

  render(state: StripState): void {
    const formula = state.formula ? subscriptFormula(state.formula) : null;

    // "Water · H₂O" has to be one string in one element. Splitting the name from
    // the formula leaves the separator dangling at the end of whichever line the
    // name lands on, and the recognition moment — the reason this strip exists —
    // reads as a typo instead.
    if (state.name && formula) {
      this.nameEl.textContent = `${state.name} · ${formula}`;
      this.nameEl.style.display = 'inline';
      this.formulaEl.textContent = '';
      this.formulaEl.style.display = 'none';
    } else {
      this.nameEl.textContent = '';
      this.nameEl.style.display = 'none';
      this.formulaEl.textContent = formula ?? '';
      this.formulaEl.style.display = formula ? 'inline' : 'none';
    }

    // Render valence warning unmissably if invalid, always visible
    if (state.valence && !state.valence.valid && state.valence.reason) {
      this.warningEl.style.display = 'block';
      this.warningEl.textContent = state.valence.reason;
    } else {
      this.warningEl.style.display = 'none';
      this.warningEl.textContent = '';
    }

    // Any status shows, whether or not work is in flight. Gating this on `busy`
    // hid every finished-but-failed message — an offline PubChem lookup arrives
    // with nothing in flight, and silence is the one response it must not get.
    if (state.status) {
      this.statusEl.textContent = state.status;
      this.statusEl.style.display = 'inline';
    } else {
      this.statusEl.textContent = '';
      this.statusEl.style.display = 'none';
    }
  }
}
