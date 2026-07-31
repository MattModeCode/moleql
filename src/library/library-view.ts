/**
 * The Library screen: save, find, load, and delete locally stored molecules.
 *
 * Two things were wrong with the panel this replaces. It was a cramped list in
 * a sidebar, and it could only save a molecule built atom by atom — load a
 * preset or a search result and Save answered "No molecule to save", which is
 * true of the data structure and useless to the person looking at a molecule on
 * screen. Version 2 of the stored format carries a canonical SMILES, so
 * anything on the stage can be kept.
 *
 * Every operation goes through `window.moleql.library` and reports failure
 * through `onError` rather than throwing: a full disk is a normal outcome.
 */

import {
  arrangeLibrary,
  DEFAULT_LIBRARY_SORT,
  LIBRARY_SORTS,
  type LibrarySort,
} from './library-sort';
import type { LibraryEntry, StoredGraph } from '../shared/protocol';

/** What is on the stage right now, and therefore what Save would store. */
export interface LibrarySaveable {
  graph: StoredGraph;
  /** Present when the molecule was loaded rather than built. */
  canonicalSmiles: string | null;
  /** The compound's name, when one is known. Pre-fills the name field. */
  suggestedName: string | null;
}

export interface LibraryViewHandlers {
  /** Load a molecule that was built atom by atom. */
  onLoad: (graph: StoredGraph) => void;
  /** Load a molecule that was saved as a compound. */
  onLoadSmiles: (smiles: string) => void;
  onError: (message: string) => void;
  /** Empty-state escape hatches. */
  onBuild: () => void;
  onSearch: () => void;
}

export class LibraryView {
  private current: LibrarySaveable = {
    graph: { atoms: [], bonds: [], seq: 0 },
    canonicalSmiles: null,
    suggestedName: null,
  };

  /** The last list read from disk, before filtering. */
  private entries: readonly LibraryEntry[] = [];
  private query = '';
  private sort: LibrarySort = DEFAULT_LIBRARY_SORT;
  /** True once a list has actually been read, so "empty" is never a guess. */
  private loaded = false;
  /** Set once the name field is edited, so refreshes stop overwriting it. */
  private nameTouched = false;

  private readonly nameInput: HTMLInputElement;
  private readonly saveButton: HTMLButtonElement;
  private readonly saveHint: HTMLElement;
  private readonly filterInput: HTMLInputElement;
  private readonly sortSelect: HTMLSelectElement;
  private readonly countLabel: HTMLElement;
  private readonly listContainer: HTMLElement;

  constructor(
    private readonly container: HTMLElement,
    private readonly handlers: LibraryViewHandlers,
  ) {
    this.nameInput = this.buildNameInput();
    this.saveButton = this.buildSaveButton();
    this.saveHint = liveRegion('library-save-hint');
    this.filterInput = this.buildFilterInput();
    this.sortSelect = this.buildSortSelect();
    this.countLabel = liveRegion('library-count');
    this.listContainer = this.buildListContainer();

    this.mount();
    this.renderSaveControls();
  }

  /**
   * Tells the screen what Save would store. Called whenever the stage changes:
   * an edit, a preset, a search result, a library load.
   */
  setCurrent(current: LibrarySaveable): void {
    this.current = current;
    if (!this.nameTouched) {
      this.nameInput.value = current.suggestedName ?? '';
    }
    this.renderSaveControls();
  }

  async refresh(): Promise<void> {
    try {
      const result = await window.moleql.library.list();
      if (!result.ok) {
        this.handlers.onError(result.error);
        return;
      }
      this.entries = result.value;
      this.loaded = true;
      this.renderList();
    } catch (cause) {
      this.handlers.onError(cause instanceof Error ? cause.message : 'Could not load library');
    }
  }

  // ---------- construction ----------

  private mount(): void {
    const saveCard = element('section', 'library-save-card');

    const saveTitle = element('h2', 'settings-section-title');
    saveTitle.textContent = 'Save what is on the stage';

    const inputGroup = element('div', 'library-input-group');
    inputGroup.append(this.nameInput, this.saveButton);

    saveCard.append(saveTitle, inputGroup, this.saveHint);

    const controls = element('div', 'library-controls');

    const sortLabel = element('label', 'library-sort-label') as HTMLLabelElement;
    sortLabel.htmlFor = this.sortSelect.id;
    sortLabel.textContent = 'Sort';

    controls.append(this.filterInput, sortLabel, this.sortSelect, this.countLabel);

    this.container.append(saveCard, controls, this.listContainer);
    void this.refresh();
  }

  private buildNameInput(): HTMLInputElement {
    const input = element('input', 'library-name-input') as HTMLInputElement;
    input.type = 'text';
    input.id = 'library-name-input';
    input.placeholder = 'Name this molecule…';
    input.maxLength = 128;
    input.setAttribute('aria-label', 'Name for the saved molecule');
    input.addEventListener('input', () => {
      // Once the user types, the suggested name stops being helpful and starts
      // being an interruption.
      this.nameTouched = input.value.trim() !== '';
      this.renderSaveControls();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || this.saveButton.disabled) return;
      event.preventDefault();
      void this.save();
    });
    return input;
  }

  private buildSaveButton(): HTMLButtonElement {
    const button = element('button', 'library-save-button') as HTMLButtonElement;
    button.type = 'button';
    button.textContent = 'Save';
    button.addEventListener('click', () => void this.save());
    return button;
  }

  private buildFilterInput(): HTMLInputElement {
    const input = element('input', 'library-filter-input') as HTMLInputElement;
    input.type = 'search';
    input.id = 'library-filter-input';
    input.placeholder = 'Filter saved molecules…';
    input.setAttribute('aria-label', 'Filter saved molecules');
    input.addEventListener('input', () => {
      this.query = input.value;
      this.renderList();
    });
    return input;
  }

  private buildSortSelect(): HTMLSelectElement {
    const select = element('select', 'library-sort-select') as HTMLSelectElement;
    select.id = 'library-sort-select';
    for (const option of LIBRARY_SORTS) {
      const node = document.createElement('option');
      node.value = option.id;
      node.textContent = option.label;
      select.append(node);
    }
    select.value = this.sort;
    select.addEventListener('change', () => {
      this.sort = select.value as LibrarySort;
      this.renderList();
    });
    return select;
  }

  private buildListContainer(): HTMLElement {
    const node = element('div', 'library-list');
    node.id = 'library-list';
    node.setAttribute('role', 'region');
    node.setAttribute('aria-label', 'Saved molecules');
    return node;
  }

  // ---------- saving ----------

  /**
   * The save control's state and its reason.
   *
   * A disabled button with no explanation is the failure this screen used to
   * have: it said "No molecule to save" only after being clicked, in a toast
   * that then faded.
   */
  private renderSaveControls(): void {
    const hasStructure =
      this.current.graph.atoms.length > 0 || (this.current.canonicalSmiles ?? '') !== '';
    const named = this.nameInput.value.trim() !== '';

    this.saveButton.disabled = !hasStructure || !named;

    if (!hasStructure) {
      this.saveHint.textContent =
        'Nothing on the stage yet. Build a molecule, or load one from Search.';
      return;
    }
    if (!named) {
      this.saveHint.textContent = 'Give it a name to save it.';
      return;
    }
    this.saveHint.textContent =
      this.current.graph.atoms.length > 0
        ? `Saves ${this.current.graph.atoms.length} atoms, exactly as built.`
        : 'Saves the compound, so it reloads from its structure.';
  }

  private async save(): Promise<void> {
    const name = this.nameInput.value.trim();
    if (name === '') {
      this.handlers.onError('Give the molecule a name first');
      return;
    }

    const existing = this.entries.some((entry) => entry.name === name);

    try {
      const result = await window.moleql.library.save(
        name,
        this.current.graph,
        this.current.canonicalSmiles,
      );
      if (!result.ok) {
        this.handlers.onError(result.error);
        return;
      }
      this.saveHint.textContent = existing ? `Replaced “${name}”.` : `Saved as “${name}”.`;
      this.nameTouched = false;
      await this.refresh();
    } catch (cause) {
      this.handlers.onError(cause instanceof Error ? cause.message : 'Could not save molecule');
    }
  }

  // ---------- listing ----------

  private renderList(): void {
    const shown = arrangeLibrary(this.entries, { query: this.query, sort: this.sort });

    this.countLabel.textContent = this.countText(shown.length);

    if (this.entries.length === 0) {
      this.listContainer.replaceChildren(this.emptyLibrary());
      return;
    }
    if (shown.length === 0) {
      const empty = element('p', 'library-empty');
      empty.textContent = `Nothing saved matches “${this.query.trim()}”.`;
      this.listContainer.replaceChildren(empty);
      return;
    }

    const list = element('ul', 'library-entries');
    for (const entry of shown) list.append(this.renderEntry(entry));
    this.listContainer.replaceChildren(list);
  }

  private countText(shown: number): string {
    if (!this.loaded || this.entries.length === 0) return '';
    return shown === this.entries.length
      ? `${shown} saved`
      : `${shown} of ${this.entries.length} saved`;
  }

  /**
   * The first-time state. An empty list that only says "empty" is a dead end,
   * so it offers the two ways to stop being empty.
   */
  private emptyLibrary(): HTMLElement {
    const empty = element('div', 'library-empty-state');

    const heading = element('p', 'library-empty-title');
    heading.textContent = 'No saved molecules yet';

    const body = element('p', 'library-empty-body');
    body.textContent =
      'Anything on the stage can be saved here — a molecule you built, a preset, or a compound you found. Files stay on this machine.';

    const actions = element('div', 'library-empty-actions');
    actions.append(
      this.action('Build one', () => this.handlers.onBuild()),
      this.action('Find a compound', () => this.handlers.onSearch()),
    );

    empty.append(heading, body, actions);
    return empty;
  }

  private action(label: string, onClick: () => void): HTMLButtonElement {
    const button = element('button', 'library-button') as HTMLButtonElement;
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
  }

  private renderEntry(entry: LibraryEntry): HTMLLIElement {
    const item = element('li', 'library-entry') as HTMLLIElement;

    const name = element('div', 'library-entry-name');
    name.textContent = entry.name;

    const meta = element('div', 'library-entry-meta');
    const saved = new Date(entry.savedAt).toLocaleDateString();
    meta.textContent =
      entry.atomCount > 0 ? `${entry.atomCount} atoms · ${saved}` : `Compound · ${saved}`;

    const buttons = element('div', 'library-entry-buttons');

    const load = element('button', 'library-button library-load-button') as HTMLButtonElement;
    load.type = 'button';
    load.textContent = 'Load';
    load.addEventListener('click', () => void this.load(entry.name));

    // Two-step delete: the first click arms, the second deletes. A native
    // confirm() would block the renderer's event loop, and a single click
    // destroying stored work is the wrong default.
    const remove = element('button', 'library-button library-delete-button') as HTMLButtonElement;
    remove.type = 'button';
    remove.textContent = 'Delete';
    remove.addEventListener('click', () => {
      if (remove.dataset.armed === 'true') {
        void this.remove(entry.name);
        return;
      }
      remove.dataset.armed = 'true';
      remove.textContent = 'Confirm delete';
    });
    remove.addEventListener('blur', () => {
      remove.dataset.armed = 'false';
      remove.textContent = 'Delete';
    });

    buttons.append(load, remove);
    item.append(name, meta, buttons);
    return item;
  }

  private async load(name: string): Promise<void> {
    try {
      const result = await window.moleql.library.load(name);
      if (!result.ok) {
        this.handlers.onError(result.error);
        return;
      }
      const saved = result.value;
      // A compound saved from its SMILES has no graph to restore; reloading it
      // means asking the chemistry engine for the structure again.
      if (saved.graph.atoms.length === 0 && saved.canonicalSmiles) {
        this.handlers.onLoadSmiles(saved.canonicalSmiles);
        return;
      }
      this.handlers.onLoad(saved.graph);
    } catch (cause) {
      this.handlers.onError(cause instanceof Error ? cause.message : 'Could not load molecule');
    }
  }

  private async remove(name: string): Promise<void> {
    try {
      const result = await window.moleql.library.remove(name);
      if (!result.ok) {
        this.handlers.onError(result.error);
        return;
      }
      await this.refresh();
    } catch (cause) {
      this.handlers.onError(cause instanceof Error ? cause.message : 'Could not delete molecule');
    }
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
