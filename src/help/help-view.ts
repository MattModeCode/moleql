/**
 * Help and about: the reference card the app never had.
 *
 * Getting started, the modes, mouse and keyboard, the gesture vocabulary, what
 * the three property tiers actually mean, what to do when something looks
 * broken, and attribution for every upstream this stands on. Also the home of
 * the session-metrics export — a QA instrument that used to masquerade as a
 * display preference.
 *
 * The content itself lives in `help-content.ts` so it can be tested; this file
 * only turns it into DOM.
 */

import pkg from '../../package.json';
import { HELP_SECTIONS, type HelpSection } from './help-content';

export interface HelpHandlers {
  /** Re-run the gesture tutorial (turning gestures on first if needed). */
  onReplayTutorial(): void;
  /** Copy session metrics JSON to the clipboard. */
  onCopyMetrics(): void;
  /** Jump to the Settings screen. */
  onOpenSettings(): void;
}

export class HelpView {
  constructor(
    private readonly container: HTMLElement,
    private readonly handlers: HelpHandlers,
  ) {
    this.renderOnce();
  }

  private renderOnce(): void {
    this.container.replaceChildren(
      this.contents(),
      ...HELP_SECTIONS.map((section) => this.section(section)),
      this.developerTools(),
      this.about(),
    );
  }

  /**
   * A jump list. Seven sections is past the point where scrolling to find one
   * is the same as reading the whole page.
   */
  private contents(): HTMLElement {
    const nav = document.createElement('nav');
    nav.className = 'help-contents';
    nav.setAttribute('aria-label', 'Help contents');

    for (const section of HELP_SECTIONS) {
      const link = document.createElement('a');
      link.className = 'help-contents-link';
      link.href = `#help-${section.id}`;
      link.textContent = section.title;
      nav.append(link);
    }
    return nav;
  }

  private section(section: HelpSection): HTMLElement {
    const node = document.createElement('section');
    node.className = 'help-section';
    node.id = `help-${section.id}`;

    const heading = document.createElement('h2');
    heading.className = 'settings-section-title';
    heading.textContent = section.title;
    node.append(heading);

    if (section.intro) {
      const intro = document.createElement('p');
      intro.className = 'help-intro';
      intro.textContent = section.intro;
      node.append(intro);
    }

    const list = document.createElement('dl');
    list.className = 'help-table';
    for (const [term, description] of section.rows) {
      const dt = document.createElement('dt');
      dt.textContent = term;
      const dd = document.createElement('dd');
      dd.textContent = description;
      list.append(dt, dd);
    }
    node.append(list);

    // The gesture section is the one place where reading about the feature and
    // switching it on should not be two separate journeys.
    if (section.id === 'gestures') {
      const actions = document.createElement('div');
      actions.className = 'help-actions';
      actions.append(
        this.button('Replay the gesture tutorial', () => this.handlers.onReplayTutorial()),
        this.button('Open gesture settings', () => this.handlers.onOpenSettings()),
      );
      node.append(actions);
    }

    return node;
  }

  private developerTools(): HTMLElement {
    const node = document.createElement('section');
    node.className = 'help-section help-dev';

    const heading = document.createElement('h2');
    heading.className = 'settings-section-title';
    heading.textContent = 'For developers';

    const body = document.createElement('p');
    body.className = 'help-intro';
    body.textContent =
      'Frame rates, gesture latency, conformer solves, and structures viewed this session. Nothing is transmitted; the copy is yours to paste.';

    const actions = document.createElement('div');
    actions.className = 'help-actions';
    actions.append(this.button('Copy session metrics', () => this.handlers.onCopyMetrics()));

    node.append(heading, body, actions);
    return node;
  }

  private about(): HTMLElement {
    const about = document.createElement('p');
    about.className = 'help-about';
    about.textContent = `MoleQL ${pkg.version} — molecules, chemistry, and hand tracking stay on this machine; only compound lookup talks to PubChem.`;
    return about;
  }

  private button(label: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'help-action';
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
  }
}
