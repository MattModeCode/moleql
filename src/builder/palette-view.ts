/**
 * Periodic-table palette view.
 *
 * Renders a periodic-table-shaped grid of element tiles, tool buttons,
 * bond-order control, and undo/redo/clear buttons. Uses CSS Grid for layout,
 * real <button> elements for accessibility, and CPK colours from elements.ts.
 *
 * Keyboard accessible: tiles are real buttons with aria-pressed, visible focus,
 * and accessible names including the full element name.
 */

import type { WorkspaceState, Tool } from './workspace';
import type { BondOrder } from './graph';
import { ELEMENTS } from './elements';

/**
 * Near-black or near-white, whichever the given background can carry.
 *
 * Uses the WCAG relative-luminance formula rather than a naive average, because
 * green contributes far more perceived brightness than blue — a mid-green tile
 * (chlorine) and a mid-blue one (nitrogen) need opposite text colours despite
 * similar numeric values.
 */
export function readableTextColour(backgroundHex: string): string {
  const hex = backgroundHex.replace('#', '');
  const full =
    hex.length === 3
      ? hex
          .split('')
          .map((c) => c + c)
          .join('')
      : hex;
  const channel = (offset: number): number => {
    const value = Number.parseInt(full.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  if (full.length !== 6 || Number.isNaN(Number.parseInt(full, 16))) return '#f8fafc';

  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  // 0.179 is where black and white text draw level in contrast ratio.
  return luminance > 0.179 ? '#0b0f14' : '#f8fafc';
}

export interface PaletteHandlers {
  onArm: (symbol: string) => void;
  onTool: (tool: Tool) => void;
  onBondOrder: (order: BondOrder) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onDuplicate: () => void;
}

export class PaletteView {
  private container: HTMLElement;
  private handlers: PaletteHandlers;

  constructor(container: HTMLElement, handlers: PaletteHandlers) {
    this.container = container;
    this.handlers = handlers;
  }

  render(state: WorkspaceState): void {
    // Clear and rebuild the entire palette.
    this.container.innerHTML = '';

    // Tool buttons section.
    const toolsSection = this.createToolsSection(state);
    this.container.appendChild(toolsSection);

    // Bond order control.
    const bondSection = this.createBondOrderSection(state);
    this.container.appendChild(bondSection);

    // Periodic table grid.
    const tableSection = this.createPeriodicTable(state);
    this.container.appendChild(tableSection);

    // History buttons section.
    const historySection = this.createHistorySection(state);
    this.container.appendChild(historySection);

    // Viewport interactions the buttons cannot show.
    this.container.appendChild(this.createHints());
  }

  /**
   * The stage interactions with no button of their own. Without this the
   * only way to learn double-click-erases or drag-to-bond is to read the
   * source.
   */
  private createHints(): HTMLElement {
    const hints = document.createElement('ul');
    hints.className = 'palette-hints';
    for (const hint of [
      'Click empty space to place the armed element',
      'Drag atom to atom to bond them',
      'Double-click an atom to erase it',
      'Delete removes the selected atom',
    ]) {
      const item = document.createElement('li');
      item.textContent = hint;
      hints.appendChild(item);
    }
    return hints;
  }

  private createToolsSection(state: WorkspaceState): HTMLElement {
    const section = document.createElement('div');
    section.className = 'palette-tools-section';

    const label = document.createElement('div');
    label.className = 'palette-section-label';
    label.textContent = 'Tool';
    section.appendChild(label);

    const tools: Tool[] = ['place', 'bond', 'erase'];
    for (const tool of tools) {
      const btn = document.createElement('button');
      btn.className = 'palette-tool-button';
      btn.textContent = tool.charAt(0).toUpperCase() + tool.slice(1);
      btn.setAttribute('aria-pressed', (state.tool === tool).toString());
      btn.setAttribute('data-tool', tool);

      btn.addEventListener('click', () => this.handlers.onTool(tool));

      section.appendChild(btn);
    }

    return section;
  }

  private createBondOrderSection(state: WorkspaceState): HTMLElement {
    const section = document.createElement('div');
    section.className = 'palette-bond-section';

    const label = document.createElement('div');
    label.className = 'palette-section-label';
    label.textContent = 'Bond';
    section.appendChild(label);

    const orders: BondOrder[] = [1, 2, 3];
    for (const order of orders) {
      const btn = document.createElement('button');
      btn.className = 'palette-bond-button';
      btn.textContent = order.toString();
      btn.setAttribute('aria-pressed', (state.bondOrder === order).toString());
      btn.setAttribute('data-bond-order', order.toString());

      btn.addEventListener('click', () => this.handlers.onBondOrder(order));

      section.appendChild(btn);
    }

    return section;
  }

  private createPeriodicTable(state: WorkspaceState): HTMLElement {
    const section = document.createElement('div');
    section.className = 'palette-periodic-table';

    for (const element of ELEMENTS) {
      const tile = document.createElement('button');
      tile.className = 'palette-element-tile';
      tile.setAttribute('data-symbol', element.symbol);
      tile.setAttribute('data-group', element.group.toString());
      tile.setAttribute('data-period', element.period.toString());
      tile.setAttribute(
        'aria-pressed',
        (state.armedElement === element.symbol).toString()
      );
      tile.setAttribute('aria-label', `${element.name} (${element.symbol})`);

      // CPK colour as background, with the text colour derived from it. CPK runs
      // from white (hydrogen) to near-black (carbon), so one fixed text colour is
      // unreadable at one end: pale text on hydrogen measured 1.32:1 against the
      // 4.5:1 WCAG AA minimum. A text shadow cannot rescue it — a shadow darkens
      // the outline and leaves the core of each glyph invisible.
      tile.style.backgroundColor = element.cpkHex;
      tile.style.color = readableTextColour(element.cpkHex);

      // Element symbol as text content.
      tile.textContent = element.symbol;

      // Data attributes for CSS Grid positioning (group, period).
      tile.style.gridColumn = `${element.group}`;
      tile.style.gridRow = `${element.period}`;

      tile.addEventListener('click', () => this.handlers.onArm(element.symbol));

      section.appendChild(tile);
    }

    return section;
  }

  private createHistorySection(state: WorkspaceState): HTMLElement {
    const section = document.createElement('div');
    section.className = 'palette-history-section';

    const undoBtn = document.createElement('button');
    undoBtn.className = 'palette-history-button';
    undoBtn.textContent = 'Undo';
    undoBtn.disabled = state.past.length === 0;
    undoBtn.addEventListener('click', () => this.handlers.onUndo());
    section.appendChild(undoBtn);

    const redoBtn = document.createElement('button');
    redoBtn.className = 'palette-history-button';
    redoBtn.textContent = 'Redo';
    redoBtn.disabled = state.future.length === 0;
    redoBtn.addEventListener('click', () => this.handlers.onRedo());
    section.appendChild(redoBtn);

    const duplicateBtn = document.createElement('button');
    duplicateBtn.className = 'palette-history-button';
    duplicateBtn.textContent = 'Duplicate';
    duplicateBtn.title = 'Copy the whole molecule beside itself (Cmd/Ctrl+D)';
    duplicateBtn.disabled = state.graph.atoms.length === 0;
    duplicateBtn.addEventListener('click', () => this.handlers.onDuplicate());
    section.appendChild(duplicateBtn);

    const clearBtn = document.createElement('button');
    clearBtn.className = 'palette-history-button';
    clearBtn.textContent = 'Clear';
    clearBtn.addEventListener('click', () => this.handlers.onClear());
    section.appendChild(clearBtn);

    return section;
  }
}
