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
  autoView(): void
  orbit(dxFraction: number, dyFraction: number): void   // fractions of viewport, as a mouse drag would
  pan(dxFraction: number, dyFraction: number): void
  dolly(delta: number): void                             // + zooms in
  spinYaw(radians: number): void
  onUserInput(listener: () => void): void                // mouse/keyboard activity, for auto-rotate
  readonly fps: number
  dispose(): void
}
```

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
only, never a point). No prediction model ships in the MVP, so the estimated
section renders an explicit empty state rather than a fabricated number.

## Sidecar ops

`sidecar/moleql_sidecar/` — line-delimited JSON on stdin/stdout, one request per
line. No batch op, deliberately: having one invites eager precomputation.

| op | request | response |
|---|---|---|
| `ping` | — | `rdkitVersion`, `protocolVersion` |
| `analyze` | `molblock` or `smiles`, `addHs` | `valid`, `reason`, `problemType`, `formula`, `canonicalSmiles`, `molecularWeight`, `atomCount`, `bondCount` |
| `conformer` | `molblock` or `smiles`, `addHs` | `molblock` (3D), `atoms`, `forcefield`, `fragments` |
| `descriptors` | `molblock` or `smiles`, `addHs` | the `ComputedDescriptors` fields |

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

## Testing

- `tests/*.test.ts` (vitest) covers the pure logic: graph operations, MOL block
  serialization, landmark geometry, the gesture state machine, the auto-rotate
  clock, the PubChem cache and rate limiter, prefs validation.
- `sidecar/tests/` (pytest) covers the chemistry ops, including water from three
  explicitly placed atoms, a nitrogen with five bonds returning a readable
  reason, and fragment separation.
- Electron windowing, NGL rendering, and live webcam capture are not unit
  tested; they are covered by `npm start` and the spike's measured numbers.
