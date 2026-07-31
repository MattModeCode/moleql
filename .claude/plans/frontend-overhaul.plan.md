# MoleQL frontend overhaul — Gate 1 pitch

Research done: full codebase inventory + survey of 9 comparable apps (MolView, Mol*, PyMOL, Avogadro 2, ChemDoodle, PubChem 3D, ChemSketch, JSmol, Labster) + gesture-UI guidelines (Meta Quest, Leap Motion/Ultraleap, MediaPipe conventions).

This is a pitch, not a locked plan. Four decisions below, each with pre-pitched options and a recommendation. You pick; I refine. No code before approval.

---

## Where the app is today

One window, no screens: a fixed 360–400px left rail with four collapsible sections (Build, Display, Library, Formula search) beside the 3D viewport. Plain TypeScript + hand-rolled DOM + one CSS file, no framework. The only "other screens" are a Properties slide-over and a focus mode.

Found gaps (all confirmed in code):

- **Stereochemistry backend is fully built and has zero UI.** R/S, E/Z, isomer relations (`chem.stereo`) — never called by the renderer. PRD lists it as "Should".
- **Pinned-properties HUD promised, never rendered.** Pin buttons store state; nothing draws pins on the viewport.
- **Camera privacy statement exists only as an HTML comment.** PRD and usability-test doc require it shown to the user.
- **No gesture onboarding/tutorial/calibration.** Nothing teaches the gesture vocabulary.
- **No settings, help, about, or shortcut legend.** Five working shortcuts (F, Esc, undo/redo, duplicate, delete) — only two have even a tooltip. Duplicate is shortcut-only, invisible.
- **Misfiled controls:** compound presets dropdown and a QA metrics-export button are runtime-injected into the "Display" section.
- **Formula search and isomer switcher are one unlabeled merged component**, no isomer classification labels on results.
- **Gesture HUD shows raw telemetry** ("pinch · 32 fps · p95 12.7 ms · GPU") to end users.

## Non-negotiables (any option must respect these)

1. Renderer never touches the network — everything through `window.moleql` IPC.
2. Gesture layer emits only the camera commands the mouse emits (pan/orbit/dolly). Strictly additive.
3. Lazy compute + canonical-SMILES cache: closed panel computes nothing, disabled overlay computes nothing.
4. Tuned gesture constants in `src/gesture/` untouchable without re-running the idle test.
5. Viewer camera API (`orbit/pan/dolly/spinYaw`) stays the only camera entry point.
6. Gestures opt-in per session (never persisted); auto-rotate delay stays non-configurable; reduced-motion keeps force-disabling auto-rotate.

---

## Decision 1 — Layout archetype

### Option A: Docked panels (Mol* / PyMOL model)
3D stage centre, collapsible panels docked right/bottom, icon rail, "hide all chrome" toggle.
- Pros: everything glanceable at once; pro-tool feel; fast build↔analyze cross-referencing.
- Cons: dense chrome fights the gesture-input zone (gestures want open space + big targets); intimidating for learners.

### Option B: Mode-based screens (MolView scope model) — recommended
Distinct full-bleed modes with a slim persistent nav: **View · Build · Analyze · Library · Search**. Each mode owns the whole window; the molecule stage stays uncluttered in View mode for gestures.
- Pros: clean mental model for learners ("I am building / I am viewing"); ideal for gesture use (no competing chrome); gesture tutorial is just another mode; each feature finally gets room.
- Cons: loses simultaneous build+properties view — mitigated by keeping the always-on strip and a summonable overlay (borrowed from Option C).

### Option C: Minimal chrome + command palette (PubChem / JSmol model)
Near-zero persistent UI; a summoned palette/menu does everything.
- Pros: maximum stage; lowest visual noise.
- Cons: discoverability is poor for first-time learners; everything hides behind knowledge the user doesn't have yet.

**Recommendation: B, with C's summonable overlay inside View mode** (quick property peek / search without leaving the stage).

---

## Decision 2 — Screen inventory (what gets added)

Proposed complete set. Strikeable/addable per your call:

| # | Screen | Why |
|---|--------|-----|
| 1 | **Welcome / onramp** | Presets (95 compounds) surfaced as the first thing a new user sees, plus "start from scratch" and "load saved". Directly serves time-to-first-molecule. |
| 2 | **View mode** (redesigned stage) | Gesture status badge (tracking / no hand / low confidence — never silent), plain-language HUD (telemetry behind a dev toggle), pinned-properties HUD actually rendered, representation + overlay quick toggles. |
| 3 | **Build mode** | Redesigned periodic table + tools, visible Duplicate button, bond-order and history controls, double-click-erase hint. |
| 4 | **Analyze mode** (new) | Geometry overlays, VSEPR shape, bond angles, **stereo labels (R/S, E/Z) and isomer relations — the built backend finally gets a UI**, melting-point estimate with its honesty range. |
| 5 | **Search + isomers** | Formula search split visually from isomer switching; classification labels on results (constitutional vs stereoisomer); large-space disclosure made prominent. |
| 6 | **Library** | Gallery of saved molecules (name, formula, saved date), load/delete/duplicate. |
| 7 | **Gesture onboarding + calibration** (new) | First-run + on-demand. Live webcam with hand-skeleton overlay (MediaPipe convention), one gesture taught at a time (Quest guidance), skippable, **camera privacy statement rendered as real UI text**. |
| 8 | **Settings** | Display prefs, gesture toggle, theme; presets and metrics-export evicted to their proper homes (welcome screen / help-dev section). |
| 9 | **Help / About** | Keyboard + gesture reference card, attribution (PubChem, RDKit, MediaPipe, NGL), version. |

---

## Decision 3 — Visual style

### Option 1: Instrument dark — recommended
Near-black canvas (#0d1117-ish), molecules and element colours carry the vibrancy; one restrained accent (teal/cyan); Inter for UI + a mono for formulas/data; subtle 1px structure, no glow. Dark stages are the norm for 3D molecular work (Mol*, PyMOL default) — max contrast for the render.
- Pro: molecule is the hero; gesture badge/HUD read clearly; calm, credible science-tool feel.
- Con: needs care for long-form text readability.

### Option 2: Clean lab dual-theme
Light-first data-dense workspace (white/grey, dark text, blue data accents), full dark twin. MolView/ChemSketch lineage.
- Pro: familiar classroom look; prints/projects well.
- Con: light chrome around a 3D canvas flattens the render; double the theme maintenance.

### Option 3: Playful edu
Rounded geometry, soft shadows, Nunito/DM Sans, candy element colours. Labster-adjacent energy.
- Pro: inviting for younger learners.
- Con: risks toy-feel; clashes with the honesty-contract tone (uncertainty ranges, disclosure text).

---

## Decision 4 — Tech approach

### Option 1: Stay vanilla TS + DOM + CSS design tokens — recommended
Keep the proven `render(state)` view classes and controller wiring; add a tiny mode-router in the shell, a design-token CSS layer, and new view classes for new screens.
- Pro: zero rewrite of working chemistry/gesture wiring; lowest risk; contracts in `docs/architecture.md` stay true.
- Con: hand-rolled DOM for ~5 new screens.

### Option 2: Adopt a light framework (Preact or Lit)
- Pro: declarative rendering for the new screens.
- Con: rewires every existing view, churns tests, adds a dependency to an app whose architecture doc is written around the current pattern. Not worth it for this screen count.

---

## Proposed task list (locks after your picks)

1. `feat(shell)`: design tokens + mode navigation shell (router, persistent strip, keyboard nav)
2. `feat(welcome)`: welcome/onramp screen, presets relocated
3. `feat(viewer)`: View-mode stage — gesture status badge, plain-language HUD, pinned-properties HUD rendering
4. `feat(build)`: Build mode — palette redesign, visible duplicate, hints
5. `feat(analyze)`: Analyze mode — stereo/isomer-relation UI over existing `chem.stereo`, overlays, melting-point range
6. `feat(search)`: Search screen — formula/isomer split, classification labels
7. `feat(library)`: Library gallery
8. `feat(gestures)`: onboarding + calibration flow, privacy statement in UI
9. `feat(settings)`: settings + help/about screens, metrics-export rehomed
10. `chore(polish)`: a11y pass (contrast, focus, aria), reduced-motion, shortcut legend

Each task: TDD for state/logic modules, `npm run typecheck` + `npm test` green, `npm run smoke` before commit. Gate 2 before any commit.

---

## Open questions

1. Layout: B as pitched, or A/C, or hybrid tweaks?
2. Any screens to cut/add from the inventory?
3. Style: dark, dual-theme, or playful?
4. Vanilla TS confirmed, or do you want the framework conversation?
5. Welcome screen on every launch, or first-run only (then straight to last session)?
