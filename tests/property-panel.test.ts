// @vitest-environment jsdom

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PropertyPanel, type PanelState, type PropertyPanelHandlers } from '../src/panel/property-panel';
import type { ComputedDescriptors, Identity, Predictions } from '../src/shared/protocol';

describe('PropertyPanel', () => {
  let container: HTMLElement;
  let handlers: PropertyPanelHandlers;
  let panel: PropertyPanel;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);

    handlers = {
      onClose: vi.fn(),
      onPinToggle: vi.fn(),
      onRequestDescriptors: vi.fn(),
    };

    panel = new PropertyPanel(container, handlers);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  // --- Laziness Rule Tests ---

  it('calls onRequestDescriptors exactly once when opened with null descriptors', () => {
    const state: PanelState = {
      open: true,
      descriptors: null,
      identity: undefined,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);
    expect(handlers.onRequestDescriptors).toHaveBeenCalledTimes(1);

    // Re-render with same state
    panel.render(state);
    expect(handlers.onRequestDescriptors).toHaveBeenCalledTimes(1); // Still 1, not 2
  });

  it('does not call onRequestDescriptors when panel is closed', () => {
    const state: PanelState = {
      open: false,
      descriptors: null,
      identity: undefined,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);
    expect(handlers.onRequestDescriptors).not.toHaveBeenCalled();
  });

  it('does not call onRequestDescriptors when descriptors are already present', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity: undefined,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);
    expect(handlers.onRequestDescriptors).not.toHaveBeenCalled();
  });

  it('resets descriptorsRequested flag when panel closes and reopens', () => {
    const closedState: PanelState = {
      open: false,
      descriptors: null,
      identity: undefined,
      analysis: null,
      error: null,
      pinned: [],
    };

    const openState: PanelState = {
      open: true,
      descriptors: null,
      identity: undefined,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(openState);
    expect(handlers.onRequestDescriptors).toHaveBeenCalledTimes(1);

    panel.render(closedState);
    expect(handlers.onRequestDescriptors).toHaveBeenCalledTimes(1);

    panel.render(openState);
    expect(handlers.onRequestDescriptors).toHaveBeenCalledTimes(2);
  });

  // --- Three Sections Tests ---

  it('renders all three sections when panel is open', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const identity: Identity = {
      cid: 962,
      title: 'Water',
      iupacName: 'oxidane',
      formula: 'H2O',
      molecularWeight: 18.015,
      synonyms: ['aqua', 'H2O'],
      sourceUrl: 'https://pubchem.ncbi.nlm.nih.gov/compound/962',
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);

    const computedSection = container.querySelector('[data-section="computed"]');
    const retrievedSection = container.querySelector('[data-section="retrieved"]');
    const estimatedSection = container.querySelector('[data-section="estimated"]');

    expect(computedSection).toBeTruthy();
    expect(retrievedSection).toBeTruthy();
    expect(estimatedSection).toBeTruthy();
  });

  it('computed section never contains retrieved data', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const identity: Identity = {
      cid: 962,
      title: 'Water',
      iupacName: 'oxidane',
      formula: 'H2O',
      molecularWeight: 18.015,
      synonyms: ['aqua'],
      sourceUrl: 'https://pubchem.ncbi.nlm.nih.gov/compound/962',
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);

    const computedSection = container.querySelector('[data-section="computed"]');
    const retrievedRows = computedSection?.querySelectorAll('[data-key^="retrieved"]');
    expect(retrievedRows?.length).toBe(0);
  });

  it('estimated section shows honest empty state', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity: null,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);

    // Nothing has been asked for yet, so the tier says so rather than
    // implying the structure has no estimate.
    const estimatedSection = container.querySelector('[data-section="estimated"]');
    const message = estimatedSection?.querySelector('.property-panel-message');
    expect(message?.textContent).toContain('Estimating');
  });

  describe('estimated tier', () => {
    const estimateState = (predictions: PanelState['predictions']): PanelState => ({
      open: true,
      descriptors: null,
      identity: null,
      analysis: null,
      error: null,
      pinned: [],
      predictions,
    });

    const applicable: Predictions = {
      meltingPointC: {
        applicable: true,
        low: 40,
        high: 120,
        uncertainty: 40,
        model: 'Joback group contribution',
        reason: null,
      },
    };

    it('renders an applicable estimate as a range, never a point value', () => {
      panel.render(estimateState(applicable));

      const section = container.querySelector('[data-section="estimated"]');
      const value = section?.querySelector('.property-panel-row-value')?.textContent ?? '';

      // The width of the band IS the statement of confidence. A midpoint would
      // be the one presentation the honesty contract forbids.
      expect(value).toContain('40');
      expect(value).toContain('120');
      expect(value).toMatch(/–|-/);
      expect(value).toContain('°C');
    });

    it('names the model and its error alongside the range', () => {
      panel.render(estimateState(applicable));

      const attribution = container.querySelector('.property-panel-attribution')?.textContent ?? '';
      expect(attribution).toContain('Joback');
      expect(attribution).toContain('40');
    });

    it('states why the model declined rather than showing an empty row', () => {
      panel.render(
        estimateState({
          meltingPointC: {
            applicable: false,
            low: null,
            high: null,
            uncertainty: null,
            model: 'Joback group contribution',
            reason: 'contains a metal atom',
          },
        }),
      );

      const section = container.querySelector('[data-section="estimated"]');
      const text = section?.textContent ?? '';
      // A refusal a learner can read teaches something; a blank row teaches
      // nothing and reads as a bug.
      expect(text).toContain('contains a metal atom');
      expect(section?.querySelector('.property-panel-row-value')).toBeNull();
    });

    it('keeps the estimate out of the computed section', () => {
      panel.render(estimateState(applicable));

      const computed = container.querySelector('[data-section="computed"]');
      expect(computed?.textContent ?? '').not.toContain('Melting point');

      const row = container.querySelector('[data-key="meltingPointC"]');
      expect(row?.closest('[data-section="estimated"]')).not.toBeNull();
    });
  });

  it('estimated section contains no numeric value', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity: null,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);

    const estimatedSection = container.querySelector('[data-section="estimated"]');
    const text = estimatedSection?.textContent || '';
    // Should not contain numeric values like melting point
    expect(text).not.toMatch(/\d+\s*°C/);
    expect(text).not.toMatch(/\d+\s*K/);
  });

  // --- Identity States Tests ---

  it('distinguishes "not looked up yet" from "not found" and "network error"', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    // Not looked up yet
    const state1: PanelState = {
      open: true,
      descriptors,
      identity: undefined,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state1);
    let retrievedSection = container.querySelector('[data-section="retrieved"]');
    expect(retrievedSection).toBeNull();

    // Not found in PubChem
    const state2: PanelState = {
      open: true,
      descriptors,
      identity: null,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state2);
    retrievedSection = container.querySelector('[data-section="retrieved"]');
    expect(retrievedSection?.textContent).toContain('Not found in PubChem');

    // Network error
    const state3: PanelState = {
      open: true,
      descriptors,
      identity: undefined,
      analysis: null,
      error: 'Network connection failed',
      pinned: [],
    };

    panel.render(state3);
    const errorEl = container.querySelector('.property-panel-error');
    expect(errorEl?.textContent).toContain('Network connection failed');
  });

  // --- Pin Toggle Tests ---

  it('pin toggle fires with the row key', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity: null,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);

    const mwButton = container.querySelector('[data-key="mw"] .property-panel-pin') as HTMLButtonElement;
    expect(mwButton).toBeTruthy();

    mwButton.click();
    expect(handlers.onPinToggle).toHaveBeenCalledWith('mw');
  });

  it('pin button reflects aria-pressed state', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity: null,
      analysis: null,
      error: null,
      pinned: ['mw'],
    };

    panel.render(state);

    const mwButton = container.querySelector('[data-key="mw"] .property-panel-pin') as HTMLButtonElement;
    expect(mwButton.getAttribute('aria-pressed')).toBe('true');
  });

  // --- Accessibility Tests ---

  it('closes on Escape key', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity: null,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);

    const panelEl = container.querySelector('.property-panel') as HTMLElement;
    const event = new KeyboardEvent('keydown', { key: 'Escape' });
    panelEl.dispatchEvent(event);

    expect(handlers.onClose).toHaveBeenCalled();
  });

  // --- XSS Prevention Tests ---

  it('renders hostile synonym strings as text, not HTML', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const identity: Identity = {
      cid: 962,
      title: 'Water',
      iupacName: 'oxidane',
      formula: 'H2O',
      molecularWeight: 18.015,
      synonyms: ['<img src=x onerror="alert(1)">'],
      sourceUrl: 'https://pubchem.ncbi.nlm.nih.gov/compound/962',
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);

    const imgElements = container.querySelectorAll('img');
    expect(imgElements.length).toBe(0);

    const retrievedSection = container.querySelector('[data-section="retrieved"]');
    expect(retrievedSection?.textContent).toContain('<img src=x onerror');
  });

  // --- Retrieved Section Tests ---

  it('shows PubChem attribution and link', () => {
    const descriptors: ComputedDescriptors = {
      formula: 'H2O',
      molecularWeight: 18.015,
      logp: -0.07,
      tpsa: 20.23,
      hDonors: 1,
      hAcceptors: 1,
      rotatableBonds: 0,
      formalCharge: 0,
      aromaticRings: 0,
      heavyAtoms: 1,
    };

    const identity: Identity = {
      cid: 962,
      title: 'Water',
      iupacName: 'oxidane',
      formula: 'H2O',
      molecularWeight: 18.015,
      synonyms: ['aqua'],
      sourceUrl: 'https://pubchem.ncbi.nlm.nih.gov/compound/962',
    };

    const state: PanelState = {
      open: true,
      descriptors,
      identity,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);

    const link = container.querySelector('a') as HTMLAnchorElement;
    expect(link).toBeTruthy();
    expect(link.href).toBe('https://pubchem.ncbi.nlm.nih.gov/compound/962');
    expect(link.textContent).toContain('View on PubChem');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  // --- Region and Live Region Tests ---

  it('panel is a labelled region with aria-live', () => {
    const state: PanelState = {
      open: true,
      descriptors: null,
      identity: undefined,
      analysis: null,
      error: null,
      pinned: [],
    };

    panel.render(state);

    const panelEl = container.querySelector('.property-panel');
    expect(panelEl?.getAttribute('role')).toBe('region');
    expect(panelEl?.getAttribute('aria-label')).toBe('Molecular properties');
    expect(panelEl?.getAttribute('aria-live')).toBe('polite');
  });
});
