/**
 * The detail screen: computed, retrieved, and estimated properties split into
 * three visually distinct sections. The honesty contract requires that a value
 * may never appear in the wrong section.
 *
 * Laziness is a hard rule: only call onRequestDescriptors() exactly once when
 * the panel opens with null descriptors. A closed panel computes nothing.
 */

import type { Analysis, ComputedDescriptors, Identity, Predictions } from '../shared/protocol';
import { formatNumber, formatRange, subscriptFormula } from './format';

export interface PanelState {
  /** Panel is open or closed. */
  open: boolean;

  /**
   * Exact RDKit descriptors. Null = not computed yet (call onRequestDescriptors
   * on open). Undefined = closed, so do not compute.
   */
  descriptors: ComputedDescriptors | null | undefined;

  /**
   * PubChem identity lookup.
   * - null: PubChem doesn't know this structure
   * - undefined: not looked up yet
   */
  identity: Identity | null | undefined;

  /** Graph analysis (formula, MW, valence). Always present when a structure exists. */
  analysis: Analysis | null;

  /** Error message (sidecar down, network failure). Shown plainly, no other content. */
  error: string | null;

  /** Keys the user has pinned to the viewport (persisted via prefs). */
  pinned: readonly string[];

  /**
   * Modelled values for the estimated tier.
   * - undefined: not asked yet
   * - null: asked, and nothing came back
   * - a `Predictions`: the model answered, which includes answering "I can't".
   *   A refusal is a real result and must be shown as one, not as an absence.
   */
  predictions?: Predictions | null | undefined;
}

export interface PropertyPanelHandlers {
  /** Panel was closed. */
  onClose(): void;

  /** User toggled pin on a row. Key is the descriptor or identity key. */
  onPinToggle(key: string): void;

  /** Panel is open with null descriptors; request computation. Called exactly once per open. */
  onRequestDescriptors(): void;

  /**
   * Panel is open and has no predictions yet. Same laziness rule as descriptors:
   * a closed panel predicts nothing. Optional so existing callers keep working.
   */
  onRequestPredictions?(): void;
}

/**
 * Three-section property panel: computed, retrieved, estimated.
 *
 * Pinnable rows build a user's own heads-up display. Accessibility-first: focus
 * moves into the panel on open, Escape closes, aria-live for status changes.
 */
export class PropertyPanel {
  private container: HTMLElement;
  private handlers: PropertyPanelHandlers;
  private descriptorsRequested: boolean = false;
  private lastState: PanelState | null = null;

  private overlay: HTMLElement | null = null;
  private panel: HTMLElement | null = null;

  constructor(el: HTMLElement, handlers: PropertyPanelHandlers) {
    this.container = el;
    this.handlers = handlers;
  }

  render(state: PanelState): void {
    const wasOpen = this.lastState?.open ?? false;
    const isNowOpen = state.open;

    // Lazy rule: call onRequestDescriptors exactly once when opening with null descriptors
    if (isNowOpen && !wasOpen && state.descriptors === null && !this.descriptorsRequested) {
      this.descriptorsRequested = true;
      this.handlers.onRequestDescriptors();
    }

    // Reset descriptorsRequested flag when panel closes
    if (!isNowOpen && wasOpen) {
      this.descriptorsRequested = false;
    }

    this.lastState = state;

    if (!isNowOpen) {
      this.hide();
      return;
    }

    this.show();
    this.renderContent(state);
  }

  private show(): void {
    if (this.overlay) return;

    // Overlay
    this.overlay = document.createElement('div');
    this.overlay.className = 'property-panel-overlay';
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) {
        this.handlers.onClose();
      }
    });

    // Slide-over panel
    this.panel = document.createElement('div');
    this.panel.className = 'property-panel';
    this.panel.setAttribute('role', 'region');
    this.panel.setAttribute('aria-label', 'Molecular properties');
    this.panel.setAttribute('aria-live', 'polite');

    // Close button
    const closeBtn = document.createElement('button');
    closeBtn.className = 'property-panel-close';
    closeBtn.setAttribute('aria-label', 'Close properties panel');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => this.handlers.onClose());

    // Content container
    const content = document.createElement('div');
    content.className = 'property-panel-content';

    // Close on Escape
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.handlers.onClose();
      }
    };
    this.panel.addEventListener('keydown', handleEscape);

    this.panel.appendChild(closeBtn);
    this.panel.appendChild(content);
    this.overlay.appendChild(this.panel);
    this.container.appendChild(this.overlay);

    // Focus moves into panel
    const focusableElements = this.panel.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    if (focusableElements.length > 0) {
      (focusableElements[1] as HTMLElement)?.focus();
    }
  }

  private hide(): void {
    if (this.overlay) {
      this.container.removeChild(this.overlay);
      this.overlay = null;
      this.panel = null;
    }
  }

  private renderContent(state: PanelState): void {
    if (!this.panel) return;

    const content = this.panel.querySelector('.property-panel-content') as HTMLElement;
    content.innerHTML = '';

    // If there's an error, show it plainly and return
    if (state.error) {
      const errorEl = document.createElement('div');
      errorEl.className = 'property-panel-error';
      errorEl.textContent = state.error;
      content.appendChild(errorEl);
      return;
    }

    // Computed section (exact RDKit calculations)
    const computedSection = this.renderComputedSection(state);
    if (computedSection) {
      content.appendChild(computedSection);
    }

    // Retrieved section (PubChem data)
    const retrievedSection = this.renderRetrievedSection(state);
    if (retrievedSection) {
      content.appendChild(retrievedSection);
    }

    // Estimated section (model predictions, always shown)
    const estimatedSection = this.renderEstimatedSection(state);
    content.appendChild(estimatedSection);
  }

  private renderComputedSection(state: PanelState): HTMLElement | null {
    if (!state.descriptors && state.descriptors !== null) {
      // Not yet computed; show placeholder
      const placeholder = document.createElement('div');
      placeholder.className = 'property-panel-section property-panel-section-computed';
      placeholder.innerHTML = '';
      const title = document.createElement('h2');
      title.className = 'property-panel-section-title';
      title.textContent = 'Computed';
      placeholder.appendChild(title);
      const loadingEl = document.createElement('div');
      loadingEl.className = 'property-panel-loading';
      loadingEl.textContent = 'Computing descriptors…';
      placeholder.appendChild(loadingEl);
      return placeholder;
    }

    if (!state.descriptors) return null;

    const section = document.createElement('div');
    section.className = 'property-panel-section property-panel-section-computed';
    section.setAttribute('data-section', 'computed');

    const title = document.createElement('h2');
    title.className = 'property-panel-section-title';
    title.textContent = 'Computed';
    section.appendChild(title);

    const rows = document.createElement('div');
    rows.className = 'property-panel-rows';

    // Exact RDKit descriptors
    this.addRow(
      rows,
      'formula',
      'Molecular Formula',
      subscriptFormula(state.descriptors.formula),
      state.pinned.includes('formula')
    );
    this.addRow(
      rows,
      'mw',
      'Molecular Weight',
      `${formatNumber(state.descriptors.molecularWeight, 2)} g/mol`,
      state.pinned.includes('mw')
    );
    // These four name their definition, not just the quantity, because each is a
    // specific published model rather than a universal fact. RDKit's Lipinski
    // donor/acceptor patterns were written for drug-like molecules and match only
    // H1 hydroxyls, so water counts zero donors — correct for the definition, and
    // actively misleading to a learner if the label just says "H-bond donors".
    this.addRow(
      rows,
      'logp',
      'LogP (Crippen)',
      formatNumber(state.descriptors.logp, 2),
      state.pinned.includes('logp')
    );
    this.addRow(
      rows,
      'tpsa',
      'TPSA (Ertl)',
      `${formatNumber(state.descriptors.tpsa, 2)} Å²`,
      state.pinned.includes('tpsa')
    );
    this.addRow(
      rows,
      'hDonors',
      'H-Bond Donors (Lipinski)',
      String(state.descriptors.hDonors),
      state.pinned.includes('hDonors')
    );
    this.addRow(
      rows,
      'hAcceptors',
      'H-Bond Acceptors (Lipinski)',
      String(state.descriptors.hAcceptors),
      state.pinned.includes('hAcceptors')
    );
    this.addRow(
      rows,
      'rotatableBonds',
      'Rotatable Bonds',
      String(state.descriptors.rotatableBonds),
      state.pinned.includes('rotatableBonds')
    );
    this.addRow(
      rows,
      'formalCharge',
      'Formal Charge',
      String(state.descriptors.formalCharge),
      state.pinned.includes('formalCharge')
    );
    this.addRow(
      rows,
      'aromaticRings',
      'Aromatic Rings',
      String(state.descriptors.aromaticRings),
      state.pinned.includes('aromaticRings')
    );
    this.addRow(
      rows,
      'heavyAtoms',
      'Heavy Atoms',
      String(state.descriptors.heavyAtoms),
      state.pinned.includes('heavyAtoms')
    );

    section.appendChild(rows);
    return section;
  }

  private renderRetrievedSection(state: PanelState): HTMLElement | null {
    // undefined = not looked up yet
    if (state.identity === undefined) {
      return null;
    }

    const section = document.createElement('div');
    section.className = 'property-panel-section property-panel-section-retrieved';
    section.setAttribute('data-section', 'retrieved');

    const title = document.createElement('h2');
    title.className = 'property-panel-section-title';
    title.textContent = 'Retrieved (PubChem)';
    section.appendChild(title);

    // null = not found in PubChem
    if (state.identity === null) {
      const notFoundEl = document.createElement('div');
      notFoundEl.className = 'property-panel-message';
      notFoundEl.textContent = 'Not found in PubChem';
      section.appendChild(notFoundEl);
      return section;
    }

    const rows = document.createElement('div');
    rows.className = 'property-panel-rows';

    // Title (IUPAC name preferred)
    if (state.identity.title || state.identity.iupacName) {
      this.addRow(
        rows,
        'iupacName',
        'IUPAC Name',
        state.identity.iupacName || state.identity.title || '—',
        false
      );
    }

    // Synonyms (common names)
    if (state.identity.synonyms && state.identity.synonyms.length > 0) {
      const synEl = document.createElement('div');
      synEl.className = 'property-panel-row';
      const label = document.createElement('span');
      label.className = 'property-panel-label';
      label.textContent = 'Common Names';
      synEl.appendChild(label);
      const valueEl = document.createElement('span');
      valueEl.className = 'property-panel-value';
      // Join safely — these come from PubChem
      valueEl.textContent = state.identity.synonyms.join(', ');
      synEl.appendChild(valueEl);
      rows.appendChild(synEl);
    }

    // Molecular formula (retrieved value, may differ from computed)
    if (state.identity.formula) {
      this.addRow(
        rows,
        'retrievedFormula',
        'Formula (retrieved)',
        subscriptFormula(state.identity.formula),
        false
      );
    }

    // Molecular weight (retrieved value)
    if (state.identity.molecularWeight !== null && state.identity.molecularWeight !== undefined) {
      this.addRow(
        rows,
        'retrievedMW',
        'Molecular Weight (retrieved)',
        `${formatNumber(state.identity.molecularWeight, 2)} g/mol`,
        false
      );
    }

    section.appendChild(rows);

    // Attribution and link
    const attribution = document.createElement('div');
    attribution.className = 'property-panel-attribution';
    const linkEl = document.createElement('a');
    linkEl.href = state.identity.sourceUrl;
    linkEl.textContent = 'View on PubChem';
    linkEl.setAttribute('target', '_blank');
    linkEl.setAttribute('rel', 'noopener noreferrer');
    attribution.appendChild(linkEl);
    section.appendChild(attribution);

    return section;
  }

  /**
   * Structurally present, deliberately empty. No prediction model ships in the
   * MVP, and a fabricated number here would be the one presentation the honesty
   * contract forbids. When a model does arrive, its value must be rendered
   * through `formatRange` from ./format — a band, never a point.
   */
  private renderEstimatedSection(state: PanelState): HTMLElement {
    const section = document.createElement('div');
    section.className = 'property-panel-section property-panel-section-estimated';
    section.setAttribute('data-section', 'estimated');

    const title = document.createElement('h2');
    title.className = 'property-panel-section-title';
    title.textContent = 'Estimated';
    section.appendChild(title);

    const predictions = state.predictions;

    if (predictions === undefined) {
      // Not asked yet. Ask once, the same way descriptors are requested.
      this.handlers.onRequestPredictions?.();
      section.appendChild(this.message('Estimating…'));
      return section;
    }

    if (predictions === null) {
      section.appendChild(this.message('No estimate available for this structure.'));
      return section;
    }

    const melting = predictions.meltingPointC;

    if (!melting.applicable || melting.low === null || melting.high === null) {
      // The model declining is a result worth showing. A learner who sees why
      // the estimate is absent has learned something; a blank row teaches
      // nothing and invites the assumption that the app simply failed.
      const reason = melting.reason ?? 'the model does not cover this structure';
      section.appendChild(
        this.message(`Melting point not estimated — ${reason}. (${melting.model})`),
      );
      return section;
    }

    // A range, never a point. The width is the statement of confidence, and
    // collapsing it to a midpoint would be the one presentation the honesty
    // contract forbids.
    const row = document.createElement('div');
    row.className = 'property-panel-row property-panel-row-estimated';
    row.setAttribute('data-key', 'meltingPointC');

    const label = document.createElement('span');
    label.className = 'property-panel-row-label';
    label.textContent = 'Melting point';
    row.appendChild(label);

    const value = document.createElement('span');
    value.className = 'property-panel-row-value';
    value.textContent = `roughly ${formatRange(melting.low, melting.high, '°C')}`;
    row.appendChild(value);

    section.appendChild(row);

    const attribution = document.createElement('p');
    attribution.className = 'property-panel-attribution';
    attribution.textContent =
      melting.uncertainty === null
        ? `Estimated by ${melting.model}.`
        : `Estimated by ${melting.model}, ±${formatNumber(melting.uncertainty, 0)} °C.`;
    section.appendChild(attribution);

    return section;
  }

  private message(text: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'property-panel-message';
    el.textContent = text;
    return el;
  }

  private addRow(
    container: HTMLElement,
    key: string,
    label: string,
    value: string,
    isPinned: boolean
  ): void {
    const row = document.createElement('div');
    row.className = 'property-panel-row';
    row.setAttribute('data-key', key);

    const labelEl = document.createElement('span');
    labelEl.className = 'property-panel-label';
    labelEl.textContent = label;
    row.appendChild(labelEl);

    const valueEl = document.createElement('span');
    valueEl.className = 'property-panel-value';
    // textContent is safe: value comes from our formatters, not user input
    valueEl.textContent = value;
    row.appendChild(valueEl);

    // Pin toggle button
    const pinBtn = document.createElement('button');
    pinBtn.className = 'property-panel-pin';
    pinBtn.setAttribute('aria-label', `Pin ${label} to viewport`);
    pinBtn.setAttribute('aria-pressed', String(isPinned));
    pinBtn.textContent = isPinned ? '📌' : '📍';
    pinBtn.addEventListener('click', () => {
      this.handlers.onPinToggle(key);
    });
    row.appendChild(pinBtn);

    container.appendChild(row);
  }
}
