/**
 * Welcome screen: the first-run onramp.
 *
 * One job — a named molecule on screen in one click. Nine recognisable
 * compounds as cards, the full preset list behind a select for the curious,
 * and two escape hatches (build from scratch, open the library). Every choice
 * dismisses the screen for good; it never ambushes a returning user.
 *
 * Imperative view like the rest of the renderer: constructed once against a
 * container, re-rendered by `render()`, reports intent through handlers.
 */

import type { Preset } from '../presets';
import { featuredPresets } from './welcome-state';

export interface WelcomeHandlers {
  /** Load a compound by SMILES. The view dismisses itself first. */
  onPreset(smiles: string): void;
  /** Go build an own molecule. */
  onBuild(): void;
  /** Go to the saved-molecule library. */
  onLibrary(): void;
  /** Record the dismissal, whatever the choice was. */
  onDismiss(): void;
}

export class WelcomeView {
  constructor(
    private readonly container: HTMLElement,
    private readonly presets: readonly Preset[],
    private readonly handlers: WelcomeHandlers,
  ) {
    this.renderOnce();
  }

  show(): void {
    this.container.hidden = false;
  }

  hide(): void {
    this.container.hidden = true;
  }

  private dismiss(): void {
    this.hide();
    this.handlers.onDismiss();
  }

  private renderOnce(): void {
    this.container.innerHTML = '';

    const inner = document.createElement('div');
    inner.className = 'welcome-inner';

    const title = document.createElement('h1');
    title.className = 'welcome-title';
    title.textContent = 'MoleQL';

    const tagline = document.createElement('p');
    tagline.className = 'welcome-tagline';
    tagline.textContent = 'Build, view, and analyze molecules — mouse or hand gestures.';

    const grid = document.createElement('div');
    grid.className = 'welcome-grid';
    grid.setAttribute('role', 'list');
    for (const preset of featuredPresets(this.presets)) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'welcome-card';
      card.setAttribute('role', 'listitem');

      const name = document.createElement('span');
      name.className = 'welcome-card-name';
      name.textContent = preset.name;
      card.append(name);

      if (preset.blurb) {
        const blurb = document.createElement('span');
        blurb.className = 'welcome-card-blurb';
        blurb.textContent = preset.blurb;
        card.append(blurb);
      }

      card.addEventListener('click', () => {
        this.dismiss();
        this.handlers.onPreset(preset.smiles);
      });
      grid.append(card);
    }

    const browse = document.createElement('div');
    browse.className = 'welcome-browse';

    const browseLabel = document.createElement('label');
    browseLabel.htmlFor = 'welcome-preset-select';
    browseLabel.textContent = `Or pick from all ${this.presets.length} compounds:`;

    const select = document.createElement('select');
    select.id = 'welcome-preset-select';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose…';
    select.append(placeholder);
    for (const preset of this.presets) {
      const option = document.createElement('option');
      option.value = preset.smiles;
      option.textContent = preset.name;
      if (preset.blurb) option.title = preset.blurb;
      select.append(option);
    }
    select.addEventListener('change', () => {
      if (!select.value) return;
      this.dismiss();
      this.handlers.onPreset(select.value);
    });

    browse.append(browseLabel, select);

    const actions = document.createElement('div');
    actions.className = 'welcome-actions';

    const build = document.createElement('button');
    build.type = 'button';
    build.className = 'welcome-action';
    build.textContent = 'Start from scratch';
    build.addEventListener('click', () => {
      this.dismiss();
      this.handlers.onBuild();
    });

    const library = document.createElement('button');
    library.type = 'button';
    library.className = 'welcome-action';
    library.textContent = 'Open my library';
    library.addEventListener('click', () => {
      this.dismiss();
      this.handlers.onLibrary();
    });

    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'welcome-skip';
    skip.textContent = 'Skip';
    skip.addEventListener('click', () => this.dismiss());

    actions.append(build, library, skip);

    const foot = document.createElement('p');
    foot.className = 'welcome-foot';
    foot.textContent = 'Everything here stays reachable from Search, Build, and Library.';

    inner.append(title, tagline, grid, browse, actions, foot);
    this.container.append(inner);
  }
}
