# MoleQL

Build a molecule from a periodic table, watch it relax into correct 3D geometry,
and turn it over with your hands in front of a webcam.

The point is the moment a thing you assembled is named back to you — drop an
oxygen, hang two hydrogens off it, and the app says **Water · H₂O** and shows you
why it is bent. No headset, no research-grade tooling, no account.

![MoleQL showing a 3D water molecule beside the periodic-table palette](docs/screenshot.png)

## Status

MVP: PRD phases 0–7, 9–11 are complete. The chemistry, the builder, the viewer,
the honest property panel, the three pose-gated gestures, geometry overlays (bond
angles and VSEPR shapes), formula search with isomer classification, and melting
point prediction all work end to end. Phase 8 (a usability test with n≥5 real
learners) is the open gate on the core hypothesis, and remains the next priority.

Requirements and the reasoning behind every decision live in
[`.claude/PRPs/prds/moleql.prd.md`](.claude/PRPs/prds/moleql.prd.md). How the code
is organized lives in [`docs/architecture.md`](docs/architecture.md).

## Quick start

macOS, Node 20+, and `uv` for the Python side.

```bash
npm install          # also fetches the hand-tracking model and MediaPipe's WASM
npm run setup:py     # creates sidecar/.venv and installs RDKit
npm run dev          # Vite dev server + Electron with live reload
```

`npm start` builds and runs the app without the dev server. `npm run smoke` boots
it, screenshots it, and exits non-zero if the renderer reported anything.

## What it does

**Build.** Pick an element, click the viewport to place it, click an existing atom
to bond a new one to it. Bond, erase, undo, redo. Every atom is explicit: an
oxygen you drop alone stays atomic oxygen and does not quietly become water.

**Solve.** The structure goes to a bundled Python process running RDKit, which
returns real 3D coordinates (ETKDG plus MMFF94, or UFF where MMFF has no
parameters — the app tells you which ran) and a valence verdict. An impossible
structure is not rejected; it is explained, in RDKit's own words, which is the
teaching moment.

**Read.** A minimal always-on strip carries formula, name, and any valence
warning. Everything else sits behind a detail panel split into three sections that
values may never cross between:

| Section | Contains |
|---|---|
| Computed | Exact RDKit descriptors — MW, LogP, TPSA, H-bond donors/acceptors, rotatable bonds, formal charge, aromatic rings |
| Retrieved | PubChem name, IUPAC name, synonyms, CID, with attribution and a link |
| Estimated | Melting point via Joback group contribution, displayed as a range (±40 °C) whose width reflects model uncertainty, never as a point value |

Any computed row can be pinned, and pins survive a relaunch.

**Manipulate.** Mouse orbit, zoom, and pan are complete and first-class. Turn on
hand gestures and three pose-gated gestures drive the same camera:

| Gesture | Does |
|---|---|
| Pinch and drag | Translate |
| Two closed fists, apart or together | Zoom |
| One closed fist, drag | Rotate |

Measured in the Phase 0 spike on an M-series laptop, GPU delegate: **12.7 ms p95**
end to end against an 80 ms budget, **109 fps**, and **zero false fires** in a
60-second test with hands resting in frame. Every gesture is pose-gated, which is
what made that possible — motion-gated gestures could not be made reliable at any
threshold.

## Honest limitations

- **macOS only** for now, and unsigned.
- **Camera frames never leave the machine**, and the app is fully usable with the
  camera denied, missing, or switched off. Gestures are opt-in per session and
  never auto-start.
- **PubChem needs the network.** Offline, you keep every computed value and lose
  only the compound's name and formula search. No local compound dataset ships yet.
- **The melting-point band is wide (±40 °C)**, which is the published error of the
  Joback group contribution method. This is honest, not a placeholder. Confidence is
  communicated through range width, not through model confidence scores.
- **Gesture fatigue is unmeasured.** Every gesture metric comes from short deliberate
  testing, not a study-length session. The MediaPipe hand-landmark quality and
  real-hand ergonomics remain unvalidated until Phase 8 usability testing.
- **Gesture-precision testing is classifier validation only**, not end-to-end latency
  or real-hand comfort. We test that the classifier detects intended poses correctly
  given synthetic landmark geometry. We do not test MediaPipe's landmark quality,
  end-to-end latency under real hands, or whether gesture fatigue sets in mid-session.
- **Proteins, constitutional isomer subtypes (chain/positional/functional), and
  exhaustive stereoisomer enumeration** are later phases, deliberately.

## Development

```bash
npm test             # vitest: graph, MOL block, gestures, controller, panel, IPC clients
npm run test:py      # pytest against the RDKit sidecar
npm run typecheck    # renderer and main process, both strict
npm run smoke        # boot the real app, screenshot it, fail on any renderer error
```

The gesture constants in `src/gesture/` are tuned values from a measured spike.
Changing one is not a code-review decision — it requires re-running the 60-second
idle test.

`spikes/` holds the Phase 0 and 1 throwaway prototypes. They are kept because they
document how the decisions were reached; nothing builds on them.

## Stack

Electron and TypeScript, [NGL](https://github.com/nglviewer/ngl) for rendering,
[RDKit](https://www.rdkit.org/) in a bundled Python sidecar for chemistry,
[MediaPipe Tasks Vision](https://developers.google.com/mediapipe) for hand
landmarks, and PubChem PUG-REST for identification. Almost all of the chemistry
and all of the rendering is borrowed; what is written here is the builder, the
panel, the gesture interpretation, and the glue.
