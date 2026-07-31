/**
 * The stereochemistry group on the analyze dock.
 *
 * Renders what `chem.stereo` reports for the current structure: chiral
 * centres with R/S labels, stereogenic double bonds with E/Z, and an honest
 * "nothing stereogenic here" when that is the finding. Absence of a result
 * and failure to get one are different states and look different.
 */

import type { StereoInfo } from '../shared/protocol';
import { chiralLines, doubleBondLines, hasStereoFeatures } from './stereo-format';

export interface StereoViewState {
  /** `undefined` = not asked yet, `null` = asked and failed. */
  stereo: StereoInfo | null | undefined;
  /** Whether any structure is on the stage at all. */
  hasStructure: boolean;
  /** Element symbol for an atom index, from the current conformer's order. */
  symbolAt?: (atomIndex: number) => string | null;
}

export class StereoView {
  constructor(private readonly container: HTMLElement) {}

  render(state: StereoViewState): void {
    this.container.innerHTML = '';

    const heading = document.createElement('h2');
    heading.className = 'dock-heading';
    heading.textContent = 'Stereochemistry';
    this.container.append(heading);

    if (!state.hasStructure) {
      this.container.append(this.message('Load or build a molecule to analyze it.'));
      return;
    }

    if (state.stereo === undefined) {
      const loading = document.createElement('div');
      loading.className = 'stereo-loading';
      loading.textContent = 'Analyzing…';
      this.container.append(loading);
      return;
    }

    if (state.stereo === null) {
      this.container.append(
        this.message('Stereochemistry could not be analyzed for this structure.'),
      );
      return;
    }

    if (!hasStereoFeatures(state.stereo)) {
      this.container.append(
        this.message('No stereocentres or stereogenic double bonds in this structure.'),
      );
      return;
    }

    const chiral = chiralLines(state.stereo, state.symbolAt);
    if (chiral.length > 0) {
      this.container.append(this.list('Chiral centres (CIP)', chiral));
    }

    const bonds = doubleBondLines(state.stereo);
    if (bonds.length > 0) {
      this.container.append(this.list('Double-bond geometry', bonds));
    }
  }

  private list(title: string, lines: readonly string[]): HTMLElement {
    const group = document.createElement('div');
    group.className = 'stereo-group';

    const label = document.createElement('h3');
    label.className = 'stereo-group-title';
    label.textContent = title;
    group.append(label);

    const listEl = document.createElement('ul');
    listEl.className = 'stereo-list';
    for (const line of lines) {
      const item = document.createElement('li');
      item.textContent = line;
      listEl.append(item);
    }
    group.append(listEl);
    return group;
  }

  private message(text: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'stereo-message';
    el.textContent = text;
    return el;
  }
}
