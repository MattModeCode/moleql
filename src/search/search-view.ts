/**
 * The Search screen: three ways to find a molecule.
 *
 * Formula search shipped first and was, for a while, the whole screen — which
 * meant the only way to find anything was to already know its molecular
 * formula. That is the wrong question to ask a learner, and it left the app's
 * own hundred presets stranded behind a first-run overlay that never comes
 * back. So the screen now offers all three questions someone actually arrives
 * with:
 *
 * - **Name** — "caffeine". A PubChem lookup, made by the main process.
 * - **Formula** — "C8H10N4O2". The existing isomer switcher, unchanged.
 * - **Browse** — the built-in compounds, filtered locally and instantly.
 *
 * Imperative view like the rest of the renderer: built once, reports intent
 * through handlers, owns no chemistry.
 */

import type { Preset } from '../presets';
import type { FormulaHit } from '../shared/protocol';
import { filterPresets } from './preset-filter';

/** Matches the formula search's cap, so both tabs disclose the same bound. */
const RESULT_CAP = 20;

export type SearchTab = 'name' | 'formula' | 'browse';

export interface SearchHandlers {
  /** Load a compound onto the stage. */
  onSelect(smiles: string): void;
  onError(message: string): void;
}

interface TabParts {
  button: HTMLButtonElement;
  panel: HTMLElement;
}

export class SearchView {
  /** Where the isomer switcher mounts. Owned by the entry point, not by this. */
  readonly formulaPanel: HTMLElement;

  private readonly tabs = new Map<SearchTab, TabParts>();
  private active: SearchTab = 'name';

  private readonly nameGroup: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly nameButton: HTMLButtonElement;
  private readonly nameStatus: HTMLElement;
  private readonly nameResults: HTMLElement;
  private readonly browseGroup: HTMLElement;
  private readonly browseInput: HTMLInputElement;
  private readonly browseCount: HTMLElement;
  private readonly browseResults: HTMLElement;

  /** Bumped per search; a late reply checks it and drops itself. */
  private searchId = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly presets: readonly Preset[],
    private readonly handlers: SearchHandlers,
  ) {
    this.nameGroup = element('div', 'search-input-group');
    this.nameInput = this.buildNameInput();
    this.nameButton = this.buildNameButton();
    this.nameGroup.append(this.nameInput, this.nameButton);

    this.nameStatus = liveRegion('search-status');
    this.nameResults = resultsRegion('Compound name results');

    this.browseGroup = element('div', 'search-input-group');
    this.browseInput = this.buildBrowseInput();
    this.browseGroup.append(this.browseInput);

    this.browseCount = liveRegion('search-status');
    this.browseResults = resultsRegion('Built-in compounds');

    this.formulaPanel = element('div', 'search-panel-body');

    this.mount();
    this.renderBrowse('');
  }

  /** Called when the screen is entered, so typing can start immediately. */
  focus(): void {
    const input = this.active === 'browse' ? this.browseInput : this.nameInput;
    input.focus();
  }

  // ---------- construction ----------

  private mount(): void {
    const tabList = element('div', 'search-tabs');
    tabList.setAttribute('role', 'tablist');
    tabList.setAttribute('aria-label', 'How to search');

    const panels = element('div', 'search-panels');

    const definitions: ReadonlyArray<readonly [SearchTab, string, string, HTMLElement[]]> = [
      [
        'name',
        'By name',
        'Look up a compound by name, through PubChem.',
        [this.nameGroup, this.nameStatus, this.nameResults],
      ],
      [
        'formula',
        'By formula',
        'Find known compounds sharing a molecular formula, and compare their isomers.',
        [this.formulaPanel],
      ],
      [
        'browse',
        'Browse',
        'The compounds built into MoleQL. No network needed.',
        [this.browseGroup, this.browseCount, this.browseResults],
      ],
    ];

    for (const [id, label, hint, children] of definitions) {
      const button = element('button', 'search-tab') as HTMLButtonElement;
      button.type = 'button';
      button.id = `search-tab-${id}`;
      button.textContent = label;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', `search-panel-${id}`);
      button.addEventListener('click', () => this.select(id));

      const panel = element('section', 'search-panel');
      panel.id = `search-panel-${id}`;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', button.id);

      const description = element('p', 'search-panel-hint');
      description.textContent = hint;
      panel.append(description, ...children);

      tabList.append(button);
      panels.append(panel);
      this.tabs.set(id, { button, panel });
    }

    this.container.append(tabList, panels);
    this.select('name');
  }

  private select(tab: SearchTab): void {
    this.active = tab;
    for (const [id, parts] of this.tabs) {
      const selected = id === tab;
      parts.button.setAttribute('aria-selected', String(selected));
      // Roving tabindex: one stop for the whole tab list, arrows within it.
      parts.button.tabIndex = selected ? 0 : -1;
      parts.panel.hidden = !selected;
    }
  }

  private buildNameInput(): HTMLInputElement {
    const input = element('input', 'search-input') as HTMLInputElement;
    input.type = 'search';
    input.id = 'compound-name-input';
    input.placeholder = 'e.g. caffeine, aspirin, glucose';
    input.setAttribute('aria-label', 'Compound name');
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      this.runNameSearch();
    });
    return input;
  }

  private buildNameButton(): HTMLButtonElement {
    const button = element('button', 'search-button') as HTMLButtonElement;
    button.type = 'button';
    button.textContent = 'Search';
    button.addEventListener('click', () => this.runNameSearch());
    return button;
  }

  private buildBrowseInput(): HTMLInputElement {
    const input = element('input', 'search-input') as HTMLInputElement;
    input.type = 'search';
    input.id = 'preset-filter-input';
    input.placeholder = `Filter ${this.presets.length} built-in compounds…`;
    input.setAttribute('aria-label', 'Filter built-in compounds');
    // Local and instant: there is nothing to debounce against.
    input.addEventListener('input', () => this.renderBrowse(input.value));
    return input;
  }

  // ---------- name search ----------

  private runNameSearch(): void {
    const query = this.nameInput.value.trim();
    this.nameResults.replaceChildren();
    if (query === '') {
      this.nameStatus.textContent = 'Type a compound name to search.';
      return;
    }

    this.searchId += 1;
    const id = this.searchId;
    this.nameStatus.textContent = `Searching PubChem for “${query}”…`;
    this.nameButton.disabled = true;

    void window.moleql
      .searchName(query, RESULT_CAP)
      .then((result) => {
        if (id !== this.searchId) return; // A newer search has taken over.
        this.nameButton.disabled = false;

        if (!result.ok) {
          this.nameStatus.textContent = result.error;
          this.handlers.onError(result.error);
          return;
        }

        const { hits, total } = result.value;
        if (hits.length === 0) {
          this.nameStatus.textContent = `PubChem has nothing matching “${query}”.`;
          return;
        }
        // The cap is always disclosed against the true total, per the PRD's
        // honesty rule: a list that silently truncates reads as exhaustive.
        this.nameStatus.textContent =
          total > hits.length
            ? `Showing ${hits.length} of ${total} matches`
            : `${hits.length} match${hits.length === 1 ? '' : 'es'}`;
        this.renderHits(hits);
      })
      .catch((cause: unknown) => {
        if (id !== this.searchId) return;
        this.nameButton.disabled = false;
        const message = cause instanceof Error ? cause.message : 'Search failed';
        this.nameStatus.textContent = message;
        this.handlers.onError(message);
      });
  }

  private renderHits(hits: readonly FormulaHit[]): void {
    const list = element('ul', 'search-hits');

    for (const hit of hits) {
      const item = element('li', 'search-hit');
      const button = element('button', 'search-hit-button') as HTMLButtonElement;
      button.type = 'button';

      const title = element('span', 'search-hit-title');
      title.textContent = hit.title ?? '(unnamed compound)';

      const meta = element('span', 'search-hit-meta');
      const parts: string[] = [];
      if (hit.formula) parts.push(hit.formula);
      if (hit.molecularWeight !== null) parts.push(`${hit.molecularWeight.toFixed(2)} g/mol`);
      meta.textContent = parts.join(' · ');

      button.append(title, meta);

      if (hit.canonicalSmiles) {
        const smiles = hit.canonicalSmiles;
        button.addEventListener('click', () => this.handlers.onSelect(smiles));
      } else {
        // PubChem knows the compound but not a structure we can render. Saying
        // so beats a button that does nothing when pressed.
        button.disabled = true;
        button.title = 'PubChem has no structure for this entry';
      }

      item.append(button);
      list.append(item);
    }

    this.nameResults.replaceChildren(list);
  }

  // ---------- browse ----------

  private renderBrowse(query: string): void {
    const matches = filterPresets(this.presets, query);

    this.browseCount.textContent =
      matches.length === this.presets.length
        ? `${this.presets.length} compounds`
        : `${matches.length} of ${this.presets.length} compounds`;

    if (matches.length === 0) {
      const empty = element('p', 'search-empty');
      empty.textContent = `No built-in compound matches “${query.trim()}”. Try the name or formula search.`;
      this.browseResults.replaceChildren(empty);
      return;
    }

    const grid = element('ul', 'preset-grid');
    for (const preset of matches) {
      const item = element('li', 'preset-card-item');
      const button = element('button', 'preset-card') as HTMLButtonElement;
      button.type = 'button';

      const name = element('span', 'preset-card-name');
      name.textContent = preset.name;

      const smiles = element('span', 'preset-card-smiles');
      smiles.textContent = preset.smiles;

      button.append(name, smiles);

      if (preset.blurb) {
        const blurb = element('span', 'preset-card-blurb');
        blurb.textContent = preset.blurb;
        button.append(blurb);
      }

      button.addEventListener('click', () => this.handlers.onSelect(preset.smiles));
      item.append(button);
      grid.append(item);
    }

    this.browseResults.replaceChildren(grid);
  }
}

function element(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function liveRegion(className: string): HTMLElement {
  const node = element('p', className);
  node.setAttribute('role', 'status');
  node.setAttribute('aria-live', 'polite');
  return node;
}

function resultsRegion(label: string): HTMLElement {
  const node = element('div', 'search-results');
  node.setAttribute('role', 'region');
  node.setAttribute('aria-label', label);
  return node;
}
