/**
 * Help & about: the reference card the app never had.
 *
 * Keyboard shortcuts, the gesture vocabulary, attribution for every upstream
 * the app stands on, and the version. Also the new home of the session-metrics
 * export — a QA instrument that used to masquerade as a display preference.
 */

import pkg from '../../package.json';

export interface HelpHandlers {
  /** Re-run the gesture tutorial (enables gestures if needed). */
  onReplayTutorial(): void;
  /** Copy session metrics JSON to the clipboard. */
  onCopyMetrics(): void;
}

const SHORTCUTS: ReadonlyArray<readonly [string, string]> = [
  ['1 – 7', 'Switch mode: View, Build, Analyze, Search, Library, Settings, Help'],
  ['F', 'Focus mode — hide everything but the molecule'],
  ['Escape', 'Close panel, leave focus mode, or return to View'],
  ['Cmd/Ctrl + Z', 'Undo'],
  ['Cmd/Ctrl + Shift + Z', 'Redo'],
  ['Cmd/Ctrl + D', 'Duplicate the molecule'],
  ['Backspace / Delete', 'Delete the selected atom'],
];

const GESTURES: ReadonlyArray<readonly [string, string]> = [
  ['Fist', 'Rotate the molecule'],
  ['Pinch', 'Pan the camera'],
  ['Two fists', 'Zoom in and out'],
];

const ATTRIBUTIONS: ReadonlyArray<readonly [string, string]> = [
  ['RDKit', 'Chemistry: structures, descriptors, stereochemistry'],
  ['NGL', '3D molecular rendering'],
  ['MediaPipe Tasks Vision', 'On-device hand tracking'],
  ['PubChem (NCBI)', 'Compound names and formula search'],
  ['Joback group contribution', 'Melting-point estimates, shown as ranges'],
];

export class HelpView {
  constructor(
    private readonly container: HTMLElement,
    private readonly handlers: HelpHandlers,
  ) {
    this.renderOnce();
  }

  private renderOnce(): void {
    this.container.innerHTML = '';

    this.container.append(
      this.table('Keyboard shortcuts', SHORTCUTS),
      this.table('Hand gestures', GESTURES),
    );

    const replay = document.createElement('button');
    replay.type = 'button';
    replay.className = 'help-action';
    replay.textContent = 'Replay gesture tutorial';
    replay.addEventListener('click', () => this.handlers.onReplayTutorial());
    this.container.append(replay);

    this.container.append(this.table('Built with', ATTRIBUTIONS));

    const dev = document.createElement('div');
    dev.className = 'help-dev';

    const devTitle = document.createElement('h2');
    devTitle.className = 'settings-section-title';
    devTitle.textContent = 'For developers';

    const metrics = document.createElement('button');
    metrics.type = 'button';
    metrics.className = 'metrics-export-button';
    metrics.textContent = 'Copy session metrics';
    metrics.addEventListener('click', () => this.handlers.onCopyMetrics());

    dev.append(devTitle, metrics);
    this.container.append(dev);

    const about = document.createElement('p');
    about.className = 'help-about';
    about.textContent = `MoleQL ${pkg.version} — molecules, chemistry, and hand tracking stay on this machine; only compound identification talks to PubChem.`;
    this.container.append(about);
  }

  private table(title: string, rows: ReadonlyArray<readonly [string, string]>): HTMLElement {
    const section = document.createElement('section');
    section.className = 'help-section';

    const heading = document.createElement('h2');
    heading.className = 'settings-section-title';
    heading.textContent = title;
    section.append(heading);

    const list = document.createElement('dl');
    list.className = 'help-table';
    for (const [term, description] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = term;
      const dd = document.createElement('dd');
      dd.textContent = description;
      list.append(dt, dd);
    }
    section.append(list);
    return section;
  }
}
