# MoleQL architecture — MVP (Phases 3–7)

The PRD (`.claude/PRPs/prds/moleql.prd.md`) is the source of truth for *what* and
*why*. This document is the *how*: process layout, module boundaries, and the
exact signatures modules may rely on from each other.

## Processes

```
┌─ Electron main ──────────────────────────────────────────────┐
│  window + CSP + camera permission                            │
│  Sidecar supervisor  ──stdio JSON lines──▶  Python + RDKit    │
│  PubChem client (the only outbound network call)              │
│  Prefs (overlay toggles, pins, auto-rotate) → prefs.json      │
└───────────────▲──────────────────────────────────────────────┘
                │ contextBridge: window.moleql (see src/shared/protocol.ts)
┌───────────────┴─ Renderer (sandboxed, CSP blocks every host) ─┐
│  builder (periodic table → molecular graph → MOL block)       │
│  viewer  (NGL stage; the only thing that touches the camera)  │
│  panel   (three-tier honest display + always-on strip)        │
│  gesture (MediaPipe → pose classifier → camera commands)      │
└───────────────────────────────────────────────────────────────┘
```

Three rules follow from the PRD and are not negotiable in review:

1. **The renderer never reaches the network.** No `fetch` outside the main
   process. Camera frames never leave the machine at all.
2. **Nothing expensive runs until someone will look at the result.** No
   conformer solve, descriptor set, or PubChem call for a molecule that is not
   on screen or a panel that is not open. Cache by canonical SMILES afterwards.
3. **The gesture layer is strictly additive.** It emits the same camera
   commands the mouse does. Deleting it must not break anything, which is what
   makes "works fully with the camera denied" automatic.

## Module contracts

Only the signatures listed here are cross-module API. Everything else is private
to its file.

### `src/shared/protocol.ts` (written)

Types for the whole seam: `StructureInput`, `Analysis`, `Conformer`,
`ComputedDescriptors`, `Identity`, `SidecarInfo`, `Result<T>`, `MoleQLApi`, plus
`ok()` / `err()` helpers. The Python side emits exactly these key names.

### `electron/sidecar.ts` (written)

```ts
resolvePaths(appRoot: string, resourcesPath?: string): SidecarPaths
class Sidecar {
  constructor(paths: SidecarPaths)
  request<T>(op: SidecarOp, payload?: Record<string, unknown>): Promise<Result<T>>
  dispose(): void
}
```

### `electron/pubchem.ts`

```ts
class PubChemClient {
  constructor(fetchImpl?: typeof fetch)
  identify(smiles: string): Promise<Result<Identity | null>>   // null = PubChem doesn't know it
}
```
Serialized queue, ≥220 ms spacing (5 req/s ceiling), cache by SMILES, 404 → `null`.

### `electron/prefs.ts`

```ts
class Prefs {
  constructor(userDataDir: string)
  getAll(): Record<string, unknown>
  set(key: unknown, value: unknown): void   // throws on bad key/oversize
}
```

### `src/builder/graph.ts`

Immutable molecular graph. Every operation returns a new graph; nothing mutates.

```ts
type Element = string                     // 'C', 'O', 'Na' — validated against elements.ts
type BondOrder = 1 | 2 | 3
interface Atom  { readonly id: string; readonly element: Element; readonly x: number; readonly y: number; readonly z: number; readonly charge: number }
interface Bond  { readonly id: string; readonly a: string; readonly b: string; readonly order: BondOrder }
interface MoleculeGraph { readonly atoms: readonly Atom[]; readonly bonds: readonly Bond[]; readonly seq: number }

emptyGraph(): MoleculeGraph
addAtom(g, element, position: {x,y,z}, charge?): MoleculeGraph        // ids are 'a1', 'a2', … from seq
removeAtom(g, atomId): MoleculeGraph                                  // drops incident bonds too
moveAtom(g, atomId, position): MoleculeGraph
bondAtoms(g, aId, bId, order?): MoleculeGraph                         // no self-bonds, no duplicates
cycleBondOrder(g, bondId): MoleculeGraph                              // 1 → 2 → 3 → 1
removeBond(g, bondId): MoleculeGraph
findBondBetween(g, aId, bId): Bond | null
neighbours(g, atomId): readonly Atom[]
isEmpty(g): boolean
```
Ids come from `seq` so tests are deterministic; no `Math.random`, no `Date.now`.

### `src/builder/molblock.ts`

```ts
toMolBlock(graph: MoleculeGraph, title?: string): string   // V2000; throws over 999 atoms/bonds
```
Fixed-width V2000: counts line `%3d%3d  0  0  0  0  0  0  0  0999 V2000`, atom lines
`%10.4f%10.4f%10.4f %-3s 0  0  0  0  0  0  0  0  0  0  0  0`, bond lines `%3d%3d%3d  0  0  0  0`,
`M  CHG` only when a charge is non-zero, terminated by `M  END`.

### `src/builder/elements.ts`

```ts
interface ElementInfo { symbol: string; name: string; number: number; group: number; period: number;
                        category: string; cpkHex: string; covalentRadius: number; maxBonds: number }
ELEMENTS: readonly ElementInfo[]        // main-group + common metals, enough for a learner
elementBySymbol(symbol: string): ElementInfo | null
```

### `src/viewer/viewer.ts`

Wraps NGL. The **only** module allowed to touch the camera.

```ts
class MoleculeViewer {
  constructor(container: HTMLElement)
  loadMolBlock(molblock: string): Promise<void>   // replaces what is displayed
  clear(): void
  autoView(): void                                       // always re-fits
  resize(): void                                         // after a layout change, e.g. focus mode
  orbit(dxFraction: number, dyFraction: number): void   // fractions of viewport, as a mouse drag would
  pan(dxFraction: number, dyFraction: number): void
  dolly(delta: number): void                             // + zooms in
  spinYaw(radians: number): void
  onAtomClick(listener: (index: number | null) => void): void
  onAtomDoubleClick(listener: (index: number) => void): void
  onAtomDrag(listener: (from: number, to: number) => void): void
  onUserInput(listener: () => void): void                // mouse/keyboard activity, for auto-rotate
  readonly fps: number
  dispose(): void
}
```

Two rules here are load-bearing, and both exist because a molecule that is not
centred on the camera's pivot does not merely look off — it *rotates* wrong.

1. **Every load re-centres.** NGL rotates the scene about the last point the
   camera was centred on, not about what is on screen. Centring once left every
   subsequently built molecule orbiting the first one's centroid and swinging
   through the clipping planes. Zoom, unlike centring, is only refreshed when
   `needsRefit` says the structure outgrew its framing — a full auto-view per
   atom placed is its own bug.
2. **The bounding box is padded before framing.** NGL measures atom centres, so
   the box stops halfway through the outermost atom. The padding is
   per-representation, since space-filling draws atoms several times larger than
   ball-and-stick.

The stage also runs with depth culling off (`clipDist: 0`, `fogNear: 100`).
NGL's defaults are tuned for proteins and slice a ten-atom molecule open.

A third rule, learned the hard way: **`orbit` and `pan` go through
`stage.trackballControls`, the same layer the mouse uses. Not
`viewerControls`.** The lower layer has three traps, and all three are silent —
the code compiles, runs, raises nothing, and misbehaves only under a hand:

- `viewerControls.rotate` *assigns* the orientation rather than adding to it, so
  a per-frame delta pins the molecule near upright.
- `viewerControls.spin` maps its axis through `rotationGroup.matrix`, which
  three only rebuilds at render time. Two spins in one frame therefore derive
  the second axis from a matrix that predates the first, injecting roll every
  frame — visible as vibration, and it leaves the scene disagreeing with the
  mouse trackball about which way is up.
- `viewerControls.translate` adds its vector to the translation group, which
  sits *inside* the rotation group, so a screen-space pan is read in the scene's
  rotated frame and drifts further off-axis the more the molecule is turned.

`trackballControls.rotate` composes both axes into one quaternion and applies it
via `applyMatrix`; `trackballControls.pan` folds in the inverse scene rotation
and the camera basis, and derives the pixels-to-world scale for both
projections. `tests/viewer-camera.test.ts` pins the choice of call for each
movement. `spinYaw` may keep using `spin` because it is one call per frame.

**The trackball's two arguments do not share a sign convention.** NGL's camera
sits on -Z looking back at the origin, so its world rotation is already a half
turn about Y — which cancels the half turn `_getCameraRotation` multiplies in,
leaving the transform an identity. Its x therefore runs screen-left while its y
already matches, so `pan` and `rotate` negate x and not y. Getting this wrong
inverts a drag on one axis only.

**Rotation is corrected to turn the molecule in place** (`aboutTheMolecule`).
NGL's pivot is the scene origin, which the camera looks straight down, so the
pivot is always the centre of the viewport rather than the centre of the
structure. `center()` lines the two up at load and a pan immediately separates
them again, because panning moves the structure and not the camera. Every
rotation after that swings the molecule along an arc — mouse, gesture and idle
turntable alike, since all three rotate the same group. So a rotation records
where the structure sat, rotates, and translates back by however far it was
carried. With no pan the offset is zero and the correction costs nothing.

The correction can only reach rotations that pass through the viewer, and the
mouse's does not — NGL binds `drag-left` straight to `MouseActions.rotateDrag`.
`setupMouseRotation` rebinds that one trigger to the same wrapped call, which is
what stops the mouse and the gesture layer behaving differently after a pan.
Every other binding is left as the preset defines it.

Overlay labels set `fixedSize`, passed at the **top level** of the `Shape`
parameters — `getBufferList()` hands the whole parameter object to the buffer,
and the `labelParams` field the typings advertise for this is a dead default
that nothing reads. Without `fixedSize` a label is a world-space object, so
framing a small molecule magnifies the annotation along with it and the text
ends up wider than the molecule. `LABEL_SIZE` is therefore in screen units.

Drag-to-bond suppresses NGL's trackball for the duration by setting
`stage.mouseControls.disabled`. This is safe because NGL dispatches
`signals.clicked` straight from its picking behaviour rather than through the
mouse actions, so plain clicking keeps working throughout.

### `src/viewer/framing.ts`

```ts
REFIT_TOLERANCE: number                                        // 0.25
needsRefit(previousRadius: number | null, nextRadius: number): boolean
```

### `src/viewer/click-arbiter.ts`

Holds a single atom click for `DOUBLE_CLICK_MS` so a double click can cancel it.
Without this the first click of a double click runs the place tool, bonding a
new atom to the one the second click is about to erase. Clicks on empty space
are emitted at once — they have no double-click meaning.

```ts
DOUBLE_CLICK_MS: number                                        // 250
class ClickArbiter {
  constructor(handlers: ClickArbiterHandlers, timers?: ClickArbiterTimers)
  click(atomIndex: number | null): void
  dispose(): void
}
```

### `src/shell/mode-state.ts`

Which screen the app is on. The 2026-07 frontend overhaul replaced the single
rail of stacked disclosures with modes: three stage modes that share the 3D
viewport (`view`, `build`, `analyze`) and four full screens (`search`,
`library`, `settings`, `help`). The mode is persisted under the `mode`
preferences key; `focusMode` is session-only for the same reason gestures are
opt-in per session. Focus mode belongs to the stage: entering it from a screen
mode returns to `view` first, and leaving the stage exits it.

```ts
type ModeId = 'view' | 'build' | 'analyze' | 'search' | 'library' | 'settings' | 'help'
MODE_IDS: readonly ModeId[]
DEFAULT_MODE: ModeId                                            // 'view'
isStageMode(mode: ModeId): boolean
class Modes {
  constructor(store?: ModeStore)
  readonly state: ModeState
  readonly mode: ModeId
  readonly focusMode: boolean
  setMode(mode: ModeId): ModeState
  setFocusMode(on: boolean): ModeState
  toggleFocusMode(): ModeState
  hydrate(persisted: Partial<ModeState> | null): ModeState
}
```

Around the mode shell sit the overhaul's other renderer modules, all in the
same imperative view style (constructed once, `render(state)`, handler
objects): `src/welcome/` (first-run onramp; `welcome.dismissed` pref),
`src/analyze/` (stereo view over `chem.stereo` — R/S, E/Z, isomer relations —
gated by `stereoEnabled()` exactly like overlays), `src/panel/rows.ts` (the
computed-descriptor rows as data, shared by the panel and the stage's pinned
HUD), `src/gesture/status-text.ts` (plain-language HUD; telemetry behind the
`gesture.telemetry` pref), `src/gesture/onboarding-steps.ts` + `onboarding-view.ts`
(skippable one-gesture-at-a-time tutorial; `gesture.onboarded` pref), and
`src/help/help-view.ts` (shortcut/gesture reference, attribution, metrics
export).

### `src/viewer/autorotate.ts`

```ts
class AutoRotate {
  constructor(opts: { spin: (radians: number) => void; reducedMotion: () => boolean })
  configure(settings: { enabled: boolean; degPerSec: number }): void
  noteActivity(): void      // any input cancels and restarts the 5 s wait
  tick(nowMs: number): void
  readonly canEnable: boolean   // false under prefers-reduced-motion — disable the control, don't just uncheck it
}
```
Idle delay is fixed at 5 s and deliberately not exposed. Yaw only.

### `src/gesture/landmarks.ts` and `src/gesture/classifier.ts`

Pure functions and a pure state machine, ported from the validated spike with its
tuned constants intact (`CURLED = 1.35`, `PINCH_GAP = 0.75`, `POSE_FRAMES = 3`,
`ENGAGE_AT = 0.35`, `KEEP_AT = 0.18`, `RELEASE_DROP = 0.07`, `Q_FAST = 0.35`,
`Q_SLOW = 0.08`, `MAX_STEP_PER_SEC = 2.6`). Changing a constant requires re-running
the idle test, not a code review.

```ts
type Pose = 'pinch' | 'zoom' | 'fist'
type GestureCommand =
  | { kind: 'pan';    dx: number; dy: number }
  | { kind: 'dolly';  delta: number }
  | { kind: 'orbit';  dx: number; dy: number }
class GestureClassifier {
  update(hands: readonly Landmark[][], dtSeconds: number): { pose: Pose | null; command: GestureCommand | null }
  readonly activations: Readonly<Record<Pose, number>>
  reset(): void
}
```

### `src/panel/*`

```ts
class MoleculeStrip   { constructor(el: HTMLElement); render(state: StripState): void }   // formula, name, valence warning — never hidden
class PropertyPanel   { constructor(el: HTMLElement); render(state: PanelState): void; onPinToggle(cb): void }
```
Three sections, and a value may never appear in the wrong one: **computed**
(exact RDKit), **retrieved** (PubChem, with attribution), **estimated** (range
only, never a point). Melting point appears in the estimated section as a range
(Joback group contribution, ±40 °C uncertainty), never as a single value. The width
of the band is the honest signal; where the model is confident the band narrows,
where it is not the band widens until it visibly stops being useful.

### `src/overlays/overlay-state.ts`

```ts
interface OverlayState { readonly bondAngles: boolean; readonly vsepr: boolean; readonly lonePairs: boolean }
type OverlayKind = keyof OverlayState
class Overlays {
  constructor(store?: OverlayStore)
  get state(): OverlayState
  isOn(kind: OverlayKind): boolean
  toggle(kind: OverlayKind): OverlayState
  set(kind: OverlayKind, enabled: boolean): OverlayState
  hydrate(persisted: Partial<OverlayState> | null): OverlayState
}
```
Off by default, deliberately. Persisted state survives a relaunch. An overlay that is off
is not computed, so the default view is also the cheapest view.

`lonePairs` reads the *same* `vsepr` verdict the shape overlay does — a shape name is
derived from steric number minus bonded atoms, so the lone-pair count is already in that
payload. It therefore shares the cache slot and never issues a second sidecar call:
switching both on costs one call, and switching the second on after the first is free.
When one of the pair resolves, it hands the result to the other if that one is also on.

Labels carry an optional `lift` in Ångström, because a shape name and its lone pairs both
belong to the same centre atom and would otherwise draw on top of each other. Lone pairs
are written as colons rather than bullets: NGL renders from an ASCII signed-distance font
atlas, and U+2022 comes out as tofu — a colon is two dots, which is the notation anyway.

### `src/metrics/collector.ts`

```ts
interface MetricsSnapshot {
  readonly gestureP95Ms: number       // p95 of gesture pipeline latency
  readonly gestureFps: number
  readonly renderFps: number
  readonly conformerSolves: number    // count of 3D solves actually run
  readonly distinctStructuresViewed: number
  readonly lazyGenerationHeld: boolean  // solves ≤ views, i.e. no wasted work
  readonly timeToFirstMoleculeMs: number | null
  readonly gestureFrames: number
}
class MetricsCollector {
  constructor(options: MetricsOptions)
  markAppStart(): void
  recordGestureFrame(latencyMs: number): void
  recordRenderFrame(fps: number): void
  recordConformerSolve(smiles: string): void
  recordStructureViewed(smiles: string): void
  snapshot(): MetricsSnapshot
}
```
Instrumentation for the metrics table in the PRD. The rolling window for p95 is
configurable; clock is injected so tests drive time. Keeps a set of viewed SMILES
and a solve counter to detect lazy-generation rule violations: if solves > views,
work was computed nobody saw.

### `src/viewer/representation.ts`

```ts
type Representation = 'ballAndStick' | 'spaceFilling' | 'wireframe'
class RepresentationToggle {
  current: Representation
  toggle(): Representation
  set(rep: Representation): Representation
}
```
Viewer rendering style, settable and persisted. NGL supports all three.

### `src/formula/parse.ts`

```ts
function parseFormula(input: string): { formula: string; error: string | null }
```
Parses user input: handles Unicode subscripts, nested groups (e.g. `Ca(OH)₂`), and
returns Hill notation (C first, then H, then alphabetical). Returns `{ formula, error }`
so validation can be visual without throwing.

### `src/isomers/switcher.ts`

```ts
interface IsomerMetadata { cid: number; title: string | null; formula: string | null; smiles: string | null; molecularWeight: number | null }
class IsomerSwitcher {
  setIsomers(list: readonly IsomerMetadata[]): void
  select(cid: number): { smiles: string; metadata: IsomerMetadata } | null
  current(): IsomerMetadata | null
  readonly all: readonly IsomerMetadata[]
}
```
Renders the isomer list metadata only (no 3D conformer) until a specific isomer is
selected, which triggers a conformer solve via the controller. Implements lazy
generation: a formula returning 40 known compounds costs no sidecar work until the
user picks one to view.

## Sidecar ops

`sidecar/moleql_sidecar/` — line-delimited JSON on stdin/stdout, one request per
line. No batch op, deliberately: having one invites eager precomputation.

PROTOCOL_VERSION = 2.

| op | request | response |
|---|---|---|
| `ping` | — | `rdkitVersion`, `protocolVersion` |
| `analyze` | `molblock` or `smiles`, `addHs` | `valid`, `reason`, `problemType`, `formula`, `canonicalSmiles`, `molecularWeight`, `atomCount`, `bondCount` |
| `conformer` | `molblock` or `smiles`, `addHs` | `molblock` (3D), `atoms`, `forcefield`, `fragments` |
| `descriptors` | `molblock` or `smiles`, `addHs` | the `ComputedDescriptors` fields |
| `angles` | `molblock` or `smiles`, `addHs` | `angles` array: each element has `center` (atom index), `a` (neighbour index), `b` (neighbour index), `degrees` (float) |
| `vsepr` | `molblock` or `smiles`, `addHs` | `centres` array: each element has `atomIndex`, `symbol`, `applicable` (boolean), `shape` (string or null), `stericNumber`, `bondedAtoms`, `lonePairs`, `reason` (string or null). Shape is null and reason is present when not applicable (transition metal, aromatic, lone-pair arithmetic invalid). |
| `stereo` | `molblock` or `smiles`, `addHs`, optional `compareTo` (SMILES) | `inchi`, `inchiKey`, `layers` (object with connectivity/tetrahedral/mirror/stereo InChI components), `skeleton`, `chiralCentres` (array of `atomIndex` and `label` for R/S), `doubleBondStereo` (array of `bondIndex` and E/Z label), `relation` (only if compareTo given; one of identical/constitutional/enantiomers/diastereomers/unrelated) |
| `predict` | `molblock` or `smiles`, `addHs` | `meltingPointC` (an `Estimate` object: `applicable` boolean, `low`/`high` in °C or null, `uncertainty`, `model` string, `reason` string or null) |

Rules the Python side enforces:

- **Builder input is explicit.** For a MOL block, every atom gets
  `SetNoImplicit(True)` before sanitization, so an oxygen the user dropped alone
  stays atomic oxygen instead of silently becoming water. SMILES presets take
  `addHs: true` and are hydrogenated normally.
- **Invalid is a first-class answer.** `analyze` never raises for a bad
  structure; it returns `valid: false` with RDKit's own message, which is the
  teaching moment.
- **Disconnected fragments each get embedded**, then translated apart, so a
  half-built scene does not collapse into overlapping atoms.
- MMFF94 where parameterized, UFF otherwise, and the choice is reported.
- **VSEPR shape naming is honest about scope.** Transition metals, aromatic atoms,
  and centres whose lone-pair arithmetic does not work return `applicable: false`
  with a specific reason, never a confident wrong shape. VSEPR only applies to
  main-group elements.
- **Melting-point prediction is a range, never a point.** The Joback group
  contribution method returns `low` and `high` values with `uncertainty: 40` (°C),
  which is the published RMSE of the method. Molecules containing unmatched functional
  groups, metals, or ions return `applicable: false`.
- **Stereo classification uses RDKit's own structures.** R/S labels come from
  `AssignCIPLabels`; E/Z labels come from bond stereo descriptors; isomer relations
  are computed by comparing InChI layers (connectivity, tetrahedral stereo, mirror,
  stereo) to distinguish constitutional from stereoisomers and enantiomers from
  diastereomers.

## Testing

- `tests/*.test.ts` (vitest, 22 files, 387 tests) covers the pure logic: graph operations, MOL block
  serialization, landmark geometry, the gesture state machine, gesture precision against synthetic
  fixture geometry, the auto-rotate clock, the PubChem cache and rate limiter, metrics collection,
  prefs validation, formula search, and isomer classification.
- `sidecar/tests/` (pytest, 53 tests) covers the chemistry ops: analyze, conformer, descriptors,
  angles, VSEPR classification (including refusals), stereo classification and isomer relations,
  and Joback melting-point prediction. Includes water from three explicitly placed atoms, invalid
  structures with readable reasons, fragment separation, and coverage of edge cases (aromatics,
  transition metals, charged molecules).
- `npm run test:live` (network-enabled, excluded from `npm test`) hits PubChem to measure formula
  search identification hit rate. Last verified: 98/100 compounds identified (98%).
- Electron windowing, NGL rendering, and live webcam capture are not unit tested; they are covered
  by `npm start` and the spike's measured gesture numbers.
