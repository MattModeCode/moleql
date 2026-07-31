/**
 * Library panel: save, load, and delete locally stored molecules.
 *
 * Displays a list of saved molecules with their metadata. Users can
 * - Save the current workspace graph with a custom name
 * - Load a saved molecule (replacing the current builder)
 * - Delete a saved molecule
 *
 * All operations route through window.moleql.library and are wrapped
 * in error handling that surfaces failures via toast rather than crashes.
 */

import type { StoredGraph, LibraryEntry } from '../shared/protocol';

interface LibraryViewHandlers {
  onLoad: (graph: StoredGraph) => void;
  onError: (message: string) => void;
}

export class LibraryView {
  private container: HTMLElement;
  private handlers: LibraryViewHandlers;
  private currentGraph: StoredGraph | null = null;
  private listContainer: HTMLElement;
  private saveButton: HTMLButtonElement;
  private nameInput: HTMLInputElement;

  constructor(container: HTMLElement, handlers: LibraryViewHandlers) {
    this.container = container;
    this.handlers = handlers;

    this.nameInput = this.createNameInput();
    this.saveButton = this.createSaveButton();
    this.listContainer = this.createListContainer();

    this.mount();
  }

  setCurrentGraph(graph: StoredGraph): void {
    this.currentGraph = graph;
  }

  async refresh(): Promise<void> {
    try {
      const result = await window.moleql.library.list();
      if (!result.ok) {
        this.handlers.onError(result.error);
        return;
      }
      this.renderList(result.value);
    } catch (cause) {
      this.handlers.onError(
        cause instanceof Error ? cause.message : 'Could not load library',
      );
    }
  }

  private mount(): void {
    const group = document.createElement('div');
    group.className = 'library-panel-group';

    const label = document.createElement('label');
    label.htmlFor = 'library-name-input';
    label.className = 'setting-label';
    label.textContent = 'Save molecule';

    const inputGroup = document.createElement('div');
    inputGroup.className = 'library-input-group';
    inputGroup.append(this.nameInput, this.saveButton);

    const divider = document.createElement('hr');
    divider.className = 'library-divider';

    const listLabel = document.createElement('div');
    listLabel.className = 'setting-label';
    listLabel.textContent = 'Saved molecules';

    group.append(label, inputGroup, divider, listLabel, this.listContainer);
    this.container.append(group);

    void this.refresh();
  }

  private createNameInput(): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'text';
    input.id = 'library-name-input';
    input.placeholder = 'Molecule name…';
    input.className = 'library-name-input';
    input.setAttribute('aria-label', 'Name for saved molecule');
    return input;
  }

  private createSaveButton(): HTMLButtonElement {
    const button = document.createElement('button');
    button.textContent = 'Save';
    button.className = 'library-save-button';
    button.type = 'button';
    button.addEventListener('click', () => this.handleSave());
    return button;
  }

  private createListContainer(): HTMLElement {
    const div = document.createElement('div');
    div.id = 'library-list';
    div.className = 'library-list';
    div.setAttribute('role', 'region');
    div.setAttribute('aria-label', 'List of saved molecules');
    return div;
  }

  private handleSave(): void {
    const name = this.nameInput.value.trim();
    if (!name) {
      this.handlers.onError('Please enter a name');
      return;
    }
    if (!this.currentGraph) {
      this.handlers.onError('No molecule to save');
      return;
    }

    void this.performSave(name);
  }

  private async performSave(name: string): Promise<void> {
    if (!this.currentGraph) return;

    try {
      const result = await window.moleql.library.save(name, this.currentGraph);
      if (!result.ok) {
        this.handlers.onError(result.error);
        return;
      }

      this.nameInput.value = '';
      await this.refresh();
    } catch (cause) {
      this.handlers.onError(
        cause instanceof Error ? cause.message : 'Could not save molecule',
      );
    }
  }

  private renderList(entries: readonly LibraryEntry[]): void {
    this.listContainer.innerHTML = '';

    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'library-empty';
      empty.textContent = 'No saved molecules yet';
      this.listContainer.append(empty);
      return;
    }

    const list = document.createElement('ul');
    list.className = 'library-entries';

    for (const entry of entries) {
      const item = this.renderEntry(entry);
      list.append(item);
    }

    this.listContainer.append(list);
  }

  private renderEntry(entry: LibraryEntry): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'library-entry';

    const nameEl = document.createElement('div');
    nameEl.className = 'library-entry-name';
    nameEl.textContent = entry.name;

    const metaEl = document.createElement('div');
    metaEl.className = 'library-entry-meta';
    const savedDate = new Date(entry.savedAt).toLocaleDateString();
    metaEl.textContent = `${entry.atomCount} atoms · ${savedDate}`;

    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'library-entry-buttons';

    const loadButton = document.createElement('button');
    loadButton.textContent = 'Load';
    loadButton.className = 'library-button library-load-button';
    loadButton.type = 'button';
    loadButton.addEventListener('click', () => this.handleLoad(entry.name));

    // Two-step delete: the first click arms, the second deletes. A native
    // confirm() dialog would block the renderer's event loop, and a single
    // click destroying stored work is the wrong default.
    const deleteButton = document.createElement('button');
    deleteButton.textContent = 'Delete';
    deleteButton.className = 'library-button library-delete-button';
    deleteButton.type = 'button';
    deleteButton.addEventListener('click', () => {
      if (deleteButton.dataset.armed === 'true') {
        this.handleDelete(entry.name);
        return;
      }
      deleteButton.dataset.armed = 'true';
      deleteButton.textContent = 'Confirm delete';
    });
    deleteButton.addEventListener('blur', () => {
      deleteButton.dataset.armed = 'false';
      deleteButton.textContent = 'Delete';
    });

    buttonsEl.append(loadButton, deleteButton);
    li.append(nameEl, metaEl, buttonsEl);

    return li;
  }

  private handleLoad(name: string): void {
    void this.performLoad(name);
  }

  private async performLoad(name: string): Promise<void> {
    try {
      const result = await window.moleql.library.load(name);
      if (!result.ok) {
        this.handlers.onError(result.error);
        return;
      }

      this.handlers.onLoad(result.value.graph);
    } catch (cause) {
      this.handlers.onError(
        cause instanceof Error ? cause.message : 'Could not load molecule',
      );
    }
  }

  private handleDelete(name: string): void {
    void this.performDelete(name);
  }

  private async performDelete(name: string): Promise<void> {
    try {
      const result = await window.moleql.library.remove(name);
      if (!result.ok) {
        this.handlers.onError(result.error);
        return;
      }

      await this.refresh();
    } catch (cause) {
      this.handlers.onError(
        cause instanceof Error ? cause.message : 'Could not delete molecule',
      );
    }
  }
}
