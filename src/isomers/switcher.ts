/**
 * Formula search and isomer selection UI.
 *
 * Displays a text input for a chemical formula, handles the async PubChem
 * search, and renders results as a metadata-only list. Selecting a result
 * loads the molecule into the builder via the controller.
 *
 * Two honesty requirements from the PRD:
 * 1. Always disclose the cap against the true total
 * 2. When the formula has > ~10 carbons, state that the list is a sample,
 *    not exhaustive isomer enumeration
 */

import { parseFormula } from '../formula/parse';
import type { FormulaHit, FormulaResults, IsomerRelation } from '../shared/protocol';
import { relationLabel } from './relation-label';

interface IsomerSwitcherHandlers {
  onSelect: (smiles: string) => void;
  onError: (message: string) => void;
  /**
   * How a hit relates to the molecule on the stage (identical, constitutional,
   * enantiomer…). Optional: without it the list renders as before. Resolves to
   * null when there is no current structure or the comparison fails — a row
   * without a badge, never a wrong badge.
   */
  classify?: (smiles: string) => Promise<IsomerRelation | null>;
}

export class IsomerSwitcher {
  private container: HTMLElement;
  private handlers: IsomerSwitcherHandlers;

  private formulaInput: HTMLInputElement;
  private submitButton: HTMLButtonElement;
  private resultsContainer: HTMLElement;
  private loadingState: HTMLElement;
  private currentSearchId = 0;

  constructor(container: HTMLElement, handlers: IsomerSwitcherHandlers) {
    this.container = container;
    this.handlers = handlers;

    this.formulaInput = this.createInput();
    this.submitButton = this.createButton();
    this.loadingState = this.createLoadingState();
    this.resultsContainer = this.createResultsContainer();

    this.mount();
  }

  private mount(): void {
    const group = document.createElement('div');
    group.className = 'setting-group';

    const label = document.createElement('label');
    label.htmlFor = 'formula-input';
    label.className = 'setting-label';
    label.textContent = 'Search by formula';

    const inputGroup = document.createElement('div');
    inputGroup.className = 'formula-input-group';
    inputGroup.append(this.formulaInput, this.submitButton);

    const errorDisplay = document.createElement('div');
    errorDisplay.id = 'formula-error';
    errorDisplay.className = 'formula-error';
    errorDisplay.setAttribute('role', 'alert');
    errorDisplay.setAttribute('aria-live', 'polite');

    group.append(label, inputGroup, errorDisplay, this.loadingState, this.resultsContainer);
    this.container.append(group);
  }

  private createInput(): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'text';
    input.id = 'formula-input';
    input.placeholder = 'e.g., H2O, C6H6, C2H5OH';
    input.className = 'formula-input';
    input.setAttribute('aria-label', 'Chemical formula');

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.handleSubmit();
      }
    });

    return input;
  }

  private createButton(): HTMLButtonElement {
    const button = document.createElement('button');
    button.textContent = 'Search';
    button.className = 'formula-button';
    button.type = 'button';
    button.addEventListener('click', () => this.handleSubmit());
    return button;
  }

  private createLoadingState(): HTMLElement {
    const div = document.createElement('div');
    div.id = 'formula-loading';
    div.className = 'formula-loading';
    div.hidden = true;
    div.setAttribute('aria-live', 'polite');
    div.setAttribute('role', 'status');
    div.textContent = 'Searching…';
    return div;
  }

  private createResultsContainer(): HTMLElement {
    const div = document.createElement('div');
    div.id = 'formula-results';
    div.className = 'formula-results';
    div.setAttribute('role', 'region');
    div.setAttribute('aria-label', 'Formula search results');
    return div;
  }

  private handleSubmit(): void {
    const input = this.formulaInput.value.trim();
    if (!input) return;

    const errorDisplay = document.getElementById('formula-error') as HTMLElement;
    errorDisplay.textContent = '';
    this.resultsContainer.innerHTML = '';

    const parsed = parseFormula(input);
    if (!parsed.ok) {
      errorDisplay.textContent = parsed.error;
      return;
    }

    this.currentSearchId += 1;
    const searchId = this.currentSearchId;

    this.loadingState.hidden = false;

    void this.performSearch(parsed.value.canonical, searchId);
  }

  private async performSearch(formula: string, searchId: number): Promise<void> {
    try {
      const results = await window.moleql.searchFormula(formula, 20);
      if (searchId !== this.currentSearchId) return; // Stale response
      this.loadingState.hidden = true;

      if (!results.ok) {
        this.handlers.onError(results.error);
        return;
      }

      this.renderResults(results.value);
    } catch (cause) {
      if (searchId !== this.currentSearchId) return;
      this.loadingState.hidden = true;
      this.handlers.onError(
        cause instanceof Error ? cause.message : 'Search failed',
      );
    }
  }

  private renderResults(results: FormulaResults): void {
    const list = document.createElement('div');
    list.className = 'formula-results-list';

    // Disclosure: cap vs. total
    const caption = document.createElement('div');
    caption.className = 'formula-results-caption';
    caption.setAttribute('role', 'status');

    const carbon = this.countCarbons(results.formula);
    const isLargeIsomerSpace = carbon > 10;

    let captionText = `Showing ${results.hits.length} of ${results.total}`;
    if (isLargeIsomerSpace) {
      captionText += ` (large isomer space — this is a sample, not exhaustive)`;
    }
    caption.textContent = captionText;
    list.append(caption);

    if (results.hits.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'formula-empty-state';
      empty.textContent = 'No results found';
      list.append(empty);
      this.resultsContainer.append(list);
      return;
    }

    const hitsList = document.createElement('ul');
    hitsList.className = 'formula-hits-list';

    for (const hit of results.hits) {
      const item = this.renderHit(hit);
      hitsList.append(item);
    }

    list.append(hitsList);
    this.resultsContainer.append(list);
  }

  private renderHit(hit: FormulaHit): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'formula-hit';

    const button = document.createElement('button');
    button.className = 'formula-hit-button';
    button.type = 'button';

    const titleEl = document.createElement('div');
    titleEl.className = 'formula-hit-title';
    titleEl.textContent = hit.title || '(unnamed)';

    const metaEl = document.createElement('div');
    metaEl.className = 'formula-hit-meta';

    const parts: string[] = [];
    if (hit.formula) parts.push(`Formula: ${hit.formula}`);
    if (hit.molecularWeight !== null) parts.push(`MW: ${hit.molecularWeight.toFixed(2)}`);

    metaEl.textContent = parts.join(' · ');

    button.append(titleEl, metaEl);

    // Classification arrives asynchronously per row; the list never waits on
    // it, and a failed comparison simply leaves the row unbadged.
    if (this.handlers.classify && hit.canonicalSmiles) {
      const searchId = this.currentSearchId;
      void this.handlers.classify(hit.canonicalSmiles).then((relation) => {
        if (searchId !== this.currentSearchId) return; // Stale search
        const label = relationLabel(relation);
        if (!label) return;
        const badge = document.createElement('div');
        badge.className = 'formula-hit-relation';
        badge.dataset.relation = relation ?? '';
        badge.textContent = label;
        button.append(badge);
      });
    }

    button.addEventListener('click', () => {
      if (hit.canonicalSmiles) {
        this.handlers.onSelect(hit.canonicalSmiles);
      }
    });

    li.append(button);
    return li;
  }

  private countCarbons(formula: string): number {
    const match = formula.match(/^C(\d+)/);
    return match && match[1] ? parseInt(match[1], 10) : 0;
  }
}
