# MoleQL — gesture-controlled molecular playground

## Problem Statement

Building and inspecting 3D molecular structures today means choosing between tools that are powerful but hostile (PyMOL, ChimeraX, VMD — steep learning curves, built for researchers who already know what they want) and tools that are approachable but trapped (PhET's Build a Molecule is excellent pedagogy but a closed sandbox of pre-selected puzzles; MolView views but does not build). Nobody offers a single desktop app where you assemble an arbitrary compound from a periodic table, immediately see it in correct 3D geometry with honest computed properties, and manipulate it with your hands on hardware you already own.

The cost of not solving it: the "build it and turn it around in your hands" moment — the one that actually teaches molecular geometry — stays locked behind either a VR headset (Nanome, $8–21/month) or a research-grade tool with a week-long learning curve.

## Evidence

- **Audience defined, behaviour still unobserved.** The intended users are students and visual thinkers who need to see a structure in space to understand it (stakeholder, 2026-07-30). That is a real and specific audience, not a placeholder — but no interviews have been run and no usage observed, so *how* they behave remains hypothesis. Phase 8 exists to close that gap.
- **The project is joy-driven in method, serious in audience.** Using computer vision to manipulate molecules in 3D is the part that makes this worth building; the students who benefit are the part that makes it worth building *well*. Both are true at once, and they pull in the same direction: the gesture layer earns real engineering attention, and the chemistry has to be correct because learners cannot tell when it is not.
- Verified market gap: Mol\* and MolView render but have no builder. Avogadro 2 builds but is a desktop research tool. PhET builds but only within fixed puzzle sets. No open tool combines free-form building + honest properties + 3D manipulation in one approachable desktop app.
- Verified counter-evidence: gesture control of molecules is **not novel**. UCSF ChimeraX has shipped Leap Motion hand-tracking since 2020 ([docs](https://www.rbvi.ucsf.edu/chimerax/data/leap-july2020/)). Nanome ships hand-tracked VR molecular manipulation commercially. The novelty claim must rest on packaging and accessibility (webcam, no headset, no hardware), not on the interaction model.
- Verified counter-evidence on usability: a published input-device comparison scored Leap Motion at **56.5 System Usability Scale** versus 72.4 for a regular mouse and 88.7 for a 3D mouse, with the slowest task-completion times and the highest fatigue. Gestures scored *higher* on hedonic ("fun") quality and lower on pragmatic performance ([study](https://www.researchgate.net/publication/360092881_A_usability_comparison_of_input_devices_for_precise_and_intuitive_interaction_with_3D_visualizations)).

**Implication of that last point, stated plainly:** gesture control is an engagement and demonstration feature, not a productivity feature. Designing as though gestures will replace the mouse contradicts the available evidence. Mouse and keyboard must be a first-class, complete input path — not a fallback.

## Proposed Solution

A desktop application that composes existing open-source chemistry infrastructure rather than reimplementing it: a periodic-table drag-and-drop builder that emits a molecular graph, a bundled RDKit process that turns that graph into real 3D coordinates and exact computed descriptors, an established WebGL viewer for rendering, and a MediaPipe hand-landmark pipeline layered on top of the viewer's camera API for gesture manipulation. Roughly all of the chemistry and all of the rendering is borrowed; the code we write is the builder UI, the property panel, the gesture interpretation layer, and the glue.

The alternative — writing our own renderer, our own conformer generation, or our own property calculations — is rejected on effort and on correctness. Chemistry libraries encode decades of domain knowledge that is not worth re-deriving.

## Key Hypothesis

We believe a **free-form molecular builder with hands-on 3D manipulation on commodity hardware** will make molecular geometry tangible for **chemistry learners and educators who lack VR and lack patience for research-grade tooling**.

We'll know we're right when a first-time user, given no instruction beyond the app itself, builds a non-trivial molecule and manipulates it in 3D within 5 minutes, and returns to the app unprompted at least once.

**This hypothesis is currently untested and the primary risk to the entire project.** See Open Questions.

## What We're NOT Building

| Not building | Why |
|---|---|
| Our own 3D renderer | NGL/Mol\*/3Dmol.js are MIT/BSD, mature, and handle structures we will never stress |
| Our own conformer generation or force fields | RDKit's ETKDG + MMFF94 is the reference implementation; reimplementation would be strictly worse |
| Our own property calculations | RDKit computes descriptors exactly and for free |
| Predicted melting point as a bare, precise-looking number | Best open models reach only **RMSE ±40 °C**. The prediction *does* ship, but only as an explicit range whose width reflects its own uncertainty — never as a clean figure that implies precision it lacks. See Scientific Honesty Contract |
| Quantum-accurate stability energies | xTB/GFN2 has no WASM port as of 2026 and is CPU-expensive server-side. Out of scope for MVP |
| Molecular dynamics / simulation | Different product |
| Docking, drug design, binding affinity | Different product, different user |
| VR / AR headset support | Explicitly not the play — the whole point is commodity hardware |
| Protein editing or mutation | Proteins are view-and-explore only, and post-MVP |
| **Exhaustive isomer enumeration from a formula** | Combinatorial explosion — C₄H₁₀ has 2 constitutional isomers, C₂₀H₄₂ has roughly 600,000. Any promise of "all isomers" is a promise to hang the app. See Formula Input |
| VSEPR geometry for transition metals | VSEPR does not describe them; crystal field theory does. Naive classification would be confidently wrong |
| Multi-user / collaboration | No evidence of need |
| Cloud accounts, sync, telemetry-by-default | Desktop app, local-first |

## Success Metrics

All targets below are **provisional** — they are set from the technical research, not from observed user behaviour, and should be revised after the first usability session.

| Metric | Target | How measured |
|---|---|---|
| Time to first rendered molecule (new user, no instruction) | < 5 min, 80% of testers | Moderated usability session, n≥5 |
| Gesture pipeline end-to-end latency (camera → landmark → camera update), p95 | < 80 ms | In-app instrumentation, logged locally |
| Sustained frame rate, molecule of ≤ 200 atoms, integrated GPU | ≥ 30 fps | In-app instrumentation |
| Gesture recognition precision (intended gesture fires) | ≥ 90% | Scripted gesture test suite against recorded video fixtures |
| Gesture false-positive rate (gesture fires when user idle) | ≤ 1 per 60 s of idle hands-in-frame | Same fixture suite, idle recordings |
| Molecule identification hit rate (built structure resolves to a known name) | ≥ 95% for the 100 most common compounds | Automated test against a fixed compound list |
| VSEPR classification correctness on main-group centres | 100% on a fixed reference set; zero confident-wrong answers on aromatics and metals | Automated test against a hand-checked geometry fixture set |
| Formula search perceived responsiveness | Loading state visible within 200 ms; results within 5 s | Instrumented, measured against PubChem |
| Wasted conformer solves | Zero — solves must equal molecules actually viewed | Instrumented counter compared against view events |
| Unprompted return rate | ≥ 1 return session per tester within a week | Follow-up with usability testers |

## Open Questions

- [x] ~~Who is the actual user?~~ **Resolved 2026-07-30**: students and visual thinkers who need to see structure in space to understand it. Joy-driven in method, real audience in practice — so the usability test and metrics stay.
- [x] ~~Is gesture control worth the build cost given the SUS evidence?~~ **Resolved 2026-07-30**: yes. The evidence measured gesture against mouse on *precision task completion*, which is not this product's job. Here the camera-controlled 3D manipulation is a core purpose rather than an input optimization, and the audience is people who benefit from embodied interaction with a shape. Mouse stays first-class regardless.
- [ ] Does gesture fatigue set in before a learner finishes a session? Distinct from the resolved question above — worth measuring in Phase 8 to size sessions realistically, not to decide whether gestures ship.
- [ ] Does RDKit.js (MinimalLib WASM) expose any 3D embedding in its current release? Research says no, but the API surface has been moving — **must be verified by spike, not assumed**, because a yes would remove the Python sidecar and roughly halve the bundle.
- [ ] Does WKWebView support the WASM SIMD that MediaPipe relies on, at acceptable performance? Determines Tauri viability versus Electron.
- [ ] What does "stability" mean to the user? Valence-legal? Thermodynamically favourable? Won't-explode? These are three different features with wildly different costs.
- [ ] Offline behaviour: PubChem lookup requires network. Is an offline-capable local dataset of common compounds required for v1? Formula search makes this sharper — it is network-only with no local fallback.
- [ ] Does `rdkit.Chem.EnumerateStereoisomers.EnumerateStereoisomers` exist in the pinned RDKit version? Research says no; my understanding says yes. **Cheap to settle with one import, and it decides whether stereo enumeration is a one-liner or 50 lines of hand-rolled permutation.**
- [ ] When a formula returns 40 known compounds, what is the right cap and ranking? Most-viewed on PubChem, simplest first, or something pedagogically chosen?
- [ ] Windows and Linux support, or macOS only for v1?

---

## Users & Context

**Primary User** — *defined by the stakeholder 2026-07-30; behaviour still unobserved*

**Students, and anyone who needs to see a thing in space to understand it.** The second half of that is the real definition. The target is not "people studying chemistry" but people whose understanding is visual — who can read the formula and still not have the shape, and for whom a diagram is a description rather than an explanation.

- **Who**: A student, or any visual thinker meeting molecular structure. Late secondary through undergraduate is the centre of mass, but the defining trait is *needing to see it*, not a level of study. Owns a laptop with a webcam. Does not own a VR headset and will not buy one.
- **Current behaviour**: Looks at static textbook diagrams and 2D structural formulas. May have tried PhET simulations. Has probably bounced off PyMOL or never heard of it.
- **Trigger**: Encountering a molecule whose 3D shape matters — VSEPR geometry, chirality, why water is bent, why benzene is flat — and finding that the flat diagram does not explain it.
- **Success state**: Has built the molecule themselves, turned it over in 3D, and can now picture it without the app.

**Job to Be Done**

When I'm trying to understand why a molecule behaves the way it does, I want to build it myself and physically turn it around, so I can develop a spatial intuition that a diagram cannot give me.

**Non-Users**

- Working computational chemists — they have PyMOL and ChimeraX, they are fast in them, and gesture control would slow them down. Do not design for them.
- Drug discovery / docking workflows — different product entirely.
- VR-first users — Nanome serves them and serves them better.
- Anyone needing publication-quality figure output — PyMOL owns that.

---

## Solution Detail

### Scientific Honesty Contract

This is a product constraint, not a nice-to-have. The property panel is split into three visually distinct sections and a value may never appear in the wrong one:

| Section | Contains | Caveat shown |
|---|---|---|
| **Computed** | Molecular weight, molecular formula, LogP (Crippen), TPSA, H-bond donors/acceptors, rotatable bonds, formal charge, aromatic ring count | None needed — these are exact calculations from the structure |
| **Retrieved** | IUPAC name, common synonyms, PubChem CID, experimentally measured properties where PubChem has them | Source attribution + link |
| **Estimated** | Model-predicted values, melting point included | **Displayed as a range, never a point.** Width scales with the model's own confidence, and low-confidence predictions widen until they visibly stop being useful — which is itself the honest signal |

If a value cannot be placed honestly in one of these three sections, it does not ship. The *computed* list is long and free; the *predicted* list is short and uncertain. Both ship, labelled for what they are.

**Uncertainty is the display, not a footnote.** Melting point renders as "roughly 80–130 °C" rather than "84 °C ±40 °C" — the range *is* the value. A wide band communicates "we don't really know" at a glance, to a student who will never read a footnote about RMSE. Where the model is confident the band is narrow and the reading is useful; where it is not, the band is wide and the reading honestly says so. Under no circumstances does a single clean number appear for a predicted property, because that is the one presentation that actively misleads.

This applies to any future predicted property, not just melting point — the rule is the presentation, not the specific stat.

**Stability**, for MVP, means exactly one thing: **valence-legal**. RDKit's `SanitizeMol()` / `DetectChemistryProblems()` returns a real pass/fail with a human-readable reason ("Explicit valence for atom # 1 N, 4, is greater than permitted"). That is honest, cheap, instant, and genuinely useful — it tells the user their structure is impossible and why. Thermodynamic stability is explicitly deferred.

### Gesture Vocabulary

**Validated by the Phase 0 spike, 2026-07-30.** Three gestures, all pose-gated. This section reflects what was measured, not what was originally proposed — the spike changed the vocabulary, which is what it was for.

| Gesture | Hands | Detection | Maps to |
|---|---|---|---|
| **Pinch-drag** | One | Thumb tip (4) within 0.75 hand-spans of index tip (8) **or** middle tip (12), whichever is nearer, and not a fist | Translate. Palm displacement maps to pan in the camera plane |
| **Zoom** | Two, **both closed into fists** | Distance between the two palm centres; frame-to-frame delta drives the dolly | Dolly the camera. Apart = in, together = out |
| **Fist rotate** | One | All four fingers curled below 1.35 hand-spans from the wrist | Rotate. Palm travel drives yaw and pitch, like a mouse orbit drag |

**Everything is pose-gated. This is the central finding of the spike.** Motion-gated gestures — the original palm rotate and swipe spin — could not be made reliable at any threshold. Idle hands drift, and any threshold low enough to catch intent also catches tremor; a first idle test measured a gesture active 41% of the time hands were merely resting. Pinch, the one pose-gated gesture in the original set, never misfired once across any test run. A pose is binary in a way a velocity is not.

**Removed and why:**

- **Swipe spin** — cut at the stakeholder's request after producing 4 of 6 false fires in a 60-second idle test. Velocity-gating cannot distinguish a deliberate flick from ordinary hand movement.
- **Palm rotate** — replaced by fist rotate. An open palm is indistinguishable from an idle hand, so its clutch was unsolvable: engaging on stillness fired when the user did nothing, and engaging on motion never released.

**Arbitration is now a consequence of classification, not a priority table.** Poses are mutually exclusive, so nothing needs to referee rival signals. A fist is checked before a pinch, because closing a fist also closes the thumb-to-fingertip gap. When two hands are visible but only one is posed, the posed hand acts, so a resting hand never blocks the working one.

**Four mechanisms make the gestures feel solid.** Each was added in response to a specific measured failure, and each is load-bearing:

1. **Palm anchoring** — drags track the wrist and four knuckles, never a whole-hand centroid. A centroid includes the fingertips, so uncurling your fingers drags it toward them and the app reads finger extension as hand travel.
2. **Graded poses** — a pose is not binary in practice. Quality is scored 0–1, and motion stops when the pose starts degrading rather than when it formally breaks, which is what kills release drift.
3. **Two-rate smoothing** — a fast and a slow average of pose quality. A meaningful gap between them means genuine release; noise moves both together. Single-frame comparison stutters badly at 100+ fps.
4. **Asymmetric thresholds** — 3 frames and quality 0.35 to engage, instant release and quality 0.18 to continue. Hard to start by accident, hard to interrupt once underway.

**Measured on an M-series laptop, GPU delegate:** p95 end-to-end latency **12.7 ms** against an 80 ms budget, **109 fps**, and a 60-second idle test with hands resting in frame returning **0 false fires and 0.0% time active**.

### Idle Auto-Rotate

An opt-in turntable: after a period with no input, the molecule begins rotating slowly on its own. Both the wait and the speed are user-configurable.

| Parameter | Default | Range |
|---|---|---|
| Enabled | **Off** | on / off |
| Idle delay before rotation starts | 5 s | **fixed, not exposed** |
| Rotation speed | 12 °/s | 1–60 °/s |

The delay is deliberately **not** a setting. It has one job — be long enough not to interrupt someone mid-thought, short enough that the molecule feels alive — and 5 s does that. Exposing it would ask the user to solve a problem they do not have, for a value they would set once and forget. Speed is genuinely a matter of taste and stays adjustable.

**Yaw only — horizontal, left-to-right.** Rotating about the vertical axis reads as *presenting* the object, the way a museum turntable does. Tumbling on two axes reads as drift and makes the structure harder to follow, which defeats the purpose. One axis also keeps the molecule's orientation legible: the user can look away and come back without having lost their bearings.

**Any input cancels it instantly and restarts the wait.** Not just gestures — mouse camera control, building, and panel interaction all count as activity. Auto-rotation must never fight the user for control of the scene.

**Off by default, and suppressed entirely under `prefers-reduced-motion`.** Continuous motion is a genuine accessibility problem — it can provoke nausea and vestibular symptoms, and it is a persistent distraction for some users while building. When the OS signals reduced motion the toggle is disabled rather than merely unchecked, so the setting cannot be turned on by accident against a stated system preference.

The feature earns its place because the product's thesis is spatial understanding: a molecule that turns reveals its shape without the user having to do anything, which is exactly the case for a learner who does not yet know what to look for. It is a **Should** rather than a Must because the app is complete without it.

### Information Display Model

The molecule is the subject; data about it is on request. The viewport defaults to the structure and almost nothing else, and information lives in three tiers:

| Tier | Contains | Behaviour |
|---|---|---|
| **Always on** | Molecular formula, compound name once identified, valence-invalid warning | A minimal, unobtrusive strip. Never hidden — a warning the user can turn off is a warning that fails |
| **Toggleable overlays** | Bond angles, VSEPR shape labels, atom labels, charges, measurement annotations | Off by default. Toggled individually from the viewport. A user's choice **persists across sessions** — nobody wants to re-enable bond angles every launch |
| **Detail screen** | Full computed descriptor set, retrieved PubChem data, isomer list, source attribution | A separate screen or slide-over panel, not competing with the 3D view |

Anything on the detail screen can be **pinned** to the modelling screen as a persistent overlay. That is how a user builds their own heads-up display: someone studying geometry pins bond angles and VSEPR, someone studying polarity pins TPSA and LogP, and neither pays for the other's clutter.

Two reasons this is a structural decision rather than a UI preference. First, the whole product thesis is spatial intuition, and a stats panel competing with the 3D view undercuts it — the failure mode of every research tool it is trying not to be. Second, it composes with lazy generation: **an overlay that is off is not computed.** VSEPR classification and bond-angle measurement only run when their overlay is enabled, so the default view is also the cheapest view.

The valence warning is the deliberate exception to "off by default." An impossible structure must announce itself.

### Formula Input, Isomers, and Geometry Overlays

Three requested features that share one theme: they are all easy to *describe* and each contains a specific trap.

**Formula input — "type C₆H₁₂O₆, get structures back."**

The naive reading is "enumerate every molecule with this formula," and that is not shippable. Constitutional isomer counts explode: C₄H₁₀ has 2, C₁₀H₂₂ has 75, C₂₀H₄₂ has roughly 600,000. There is no cap that is both scientifically honest and computationally safe across arbitrary user input.

The only maintained open-source structure generator is **MAYGEN** (MIT, Java, [repo](https://github.com/MehmetAzizYirik/MAYGEN)) — and it is unmaintained (last commit ~14 months ago) and would drag a JVM into the bundle. SURGE's repo is dead. MOLGEN is commercial and non-redistributable.

**The shippable feature is retrieval, not generation:** query PubChem for known compounds matching the formula, ranked by relevance, capped at a fixed number, with the cap stated in the UI. This is honest ("here are the known compounds with this formula"), fast, and covers essentially every formula a learner will type. Note the constraint discovered in research: PubChem formula search is **asynchronous** — it returns a `ListKey` that must be polled, with 2–4 s minimum latency. It cannot sit on the interactive path; it needs a background fetch with a visible loading state and a local cache.

Above roughly C₁₀, the UI must say plainly that the known-compound list is a sample of a much larger isomer space, not the whole of it.

**Lazy generation is a hard architectural rule, not an optimization.**

Nothing expensive is computed until the user asks to see it. Typing C₆H₁₂O₆ returns a *list* — names, formulas, thumbnails at most. No 3D conformer is embedded, no force field is run, no descriptor set is computed until the user selects a specific isomer to view. Selecting a second isomer computes that one and no others.

This matters more than it first appears. ETKDG embedding plus MMFF94 optimization is the single most expensive operation in the app, and a formula with 40 known compounds would mean 40 conformer solves — several seconds of blocked sidecar and wasted work for the 39 the user never looks at. The same rule applies everywhere the temptation recurs:

| Trigger | Computed eagerly | Deferred until requested |
|---|---|---|
| Formula search | Names, formulas, CIDs from the PubChem result list | 3D coordinates, descriptors, VSEPR, bond angles |
| Isomer switcher | The isomer list and its classification labels | The conformer for any isomer not currently displayed |
| Stereoisomer enumeration | Nothing | The whole enumeration — only on explicit request |
| Property panel | Cheap graph-derived values (formula, MW, valence check) | Anything needing a 3D conformer or a network call |

Results are cached once computed, keyed by canonical SMILES, so switching back to a previously viewed isomer is instant. Cache, don't precompute.

The user-visible consequence is that the app stays responsive on large result sets, and the honest one is that a formula returning many compounds costs the same as a formula returning one until the user actually explores.

**Isomer classification — "state the type of isomer."**

Splits cleanly into what is reliable and what is heuristic:

| Reliable (RDKit, verified) | Method |
|---|---|
| Constitutional vs. stereoisomer | Compare canonical SMILES with stereochemistry stripped; identical connectivity means stereoisomers |
| Enantiomer vs. diastereomer | InChI layer comparison — `/c` connectivity, `/t` tetrahedral stereo, `/m` and `/s` for mirror-image relationships |
| R/S chirality centres | `FindMolChiralCenters`, `AssignCIPLabels` |
| E/Z double-bond stereo | RDKit bond stereo descriptors |

| Heuristic (custom code, ~medium effort) | Why |
|---|---|
| Chain vs. positional vs. functional-group isomer | RDKit does not classify these. Requires graph comparison for skeleton differences and SMARTS functional-group matching. Doable, but it is *our* code and it will have edge cases |

**Disputed finding, must be resolved by spike:** the research pass reported that RDKit has no `EnumerateStereoisomers`. That contradicts my understanding — `rdkit.Chem.EnumerateStereoisomers.EnumerateStereoisomers` has existed for years. Do not write the manual 2^N permutation fallback until someone has actually run `from rdkit.Chem.EnumerateStereoisomers import EnumerateStereoisomers` against the pinned RDKit version. If it exists, that is ~50 lines of custom code deleted.

**VSEPR and bond angles.**

Bond angles are genuinely trivial: `rdMolTransforms.GetAngleDeg(conf, i, j, k)` against an existing 3D conformer. (Research cited this as `AllChem.GetAngleDeg`; confirm the exact module path at implementation time — it lives in `rdMolTransforms`.)

VSEPR shape naming has **no open-source implementation to borrow** and must be hand-rolled — but it is small. Steric number = bonded atoms + lone pairs, where lone pairs derive from valence electrons minus bonding electrons, adjusted for formal charge and radicals. RDKit exposes every input needed (`GetPeriodicTable().GetNumOuterElecs()`, `GetBondTypeAsDouble()`, `GetFormalCharge()`, `GetNumRadicalElectrons()`). A steric-number lookup table maps to the standard names: linear, bent, trigonal planar, trigonal pyramidal, tetrahedral, seesaw, T-shaped, octahedral, square planar. Roughly 100 lines.

The trap is where VSEPR quietly gives wrong answers: **aromatic heteroatoms** (lone pairs delocalized into the π system) and **transition metals** (wrong theory entirely). The feature must detect both and display "not applicable" rather than a confident wrong shape. That is why the capability is scoped to main-group elements — the "(if available)" in the original request is exactly right, and the app should be the thing that knows when it is not available.

### Core Capabilities (MoSCoW)

| Priority | Capability | Rationale |
|---|---|---|
| Must | Periodic table palette; drag element into 3D workspace | The core interaction the whole product is built around |
| Must | Bond atoms together; bond order selection (single/double/triple) | Without bonding there is no molecule |
| Must | Live valence validation with human-readable reason | The honest, achievable version of "stability" |
| Must | 3D geometry generation from the built graph (ETKDG + MMFF94) | "Two H onto an O gives you *bent* water at 104.5°" is the payoff moment |
| Must | Compound identification — resolve structure to name and synonyms | The "you built water!" recognition moment |
| Must | Computed property panel (RDKit descriptors), on a detail screen rather than always-visible | Honest, free, and the informational substance of the app — but not allowed to crowd the 3D view |
| Must | Three-tier information model: always-on minimal strip, toggleable overlays off by default, detail screen | The molecule is the subject; data is on request. Also the cheapest default view, since a disabled overlay is not computed |
| Should | Pin any detail-screen value as a persistent overlay; toggle state persists across sessions | Lets each user build the heads-up display their own study goal needs |
| Must | Full mouse/keyboard camera control (orbit, zoom, pan) | Evidence says this is the *better* input path; it is not a fallback |
| Must | Camera permission handling, and full app function with camera denied | Privacy and graceful degradation |
| Must | Full gesture vocabulary: two-hand zoom, pinch-drag translate, palm rotate, speed-proportional swipe spin | The differentiating feature and the reason the project exists. Stakeholder decision, 2026-07-30. See Gesture Vocabulary for detection, arbitration, and clutch design |
| Should | Duplicate / copy a built molecule; multiple molecules in one scene | Explicit stakeholder request ("duplicate and add them in") |
| Should | Save / load a built molecule locally | Losing work is unacceptable once building takes more than a minute |
| Should | Common-compound presets (water, methane, benzene, caffeine…) | Onramp; also the automated test fixture set |
| Should | Idle auto-rotate — turntable after a fixed 5 s idle, at a user-adjustable speed | Off by default, yaw axis, cancelled instantly by any input, suppressed under `prefers-reduced-motion`. Delay is fixed by design; only speed is exposed. See Idle Auto-Rotate |
| Should | Bond angle overlay toggle | Trivial to compute from an existing conformer; high teaching value; no honesty risk |
| Should | Formula input → known compounds from PubChem, ranked and capped | The shippable form of "type a formula, get a structure." Retrieval, not enumeration |
| Should | VSEPR shape name per centre atom, main-group only, with explicit "not applicable" for aromatics and transition metals | ~100 lines, directly serves the geometry-intuition goal, but only honest when scoped |
| Should | Swap between retrieved isomers; label constitutional vs. stereoisomer, with R/S and E/Z | The reliable half of isomer classification, straight from RDKit and InChI layers |
| Could | Constitutional subtype labels (chain / positional / functional) | Custom heuristics, edge cases, our code to maintain. Only after the reliable half ships |
| Could | Stereoisomer enumeration for a given skeleton | Cheap *if* RDKit's `EnumerateStereoisomers` exists as expected — resolve the disputed finding first |
| Could | Four-finger swipe for fast spin | Fun, low information value, high false-positive risk |
| Could | Gesture onboarding / calibration flow | Likely necessary in practice; scope after gesture spike |
| Could | Ball-and-stick / space-filling / wireframe representation toggle | Cheap — viewers already support it |
| Won't (v1) | Protein search and rendering | Deferred by explicit stakeholder decision; also a different data path and a different performance class |
| Should | Predicted melting point, displayed as an uncertainty range | Stakeholder decision, 2026-07-30. Ships in the estimated tier as a band whose width reflects model confidence, never as a point value |
| Won't (v1) | Any cloud service, account, or sync | Local-first desktop app |

### MVP Scope

The minimum that tests the hypothesis:

1. Periodic table palette → place atoms → bond them → get real 3D geometry.
2. Valence validation with a readable reason.
3. Computed property panel + compound name lookup.
4. Mouse camera control that fully works.
5. The full four-gesture vocabulary — zoom, pinch-drag, palm rotate, swipe spin — under strict arbitration.

Gestures are the reason the project exists, so the MVP tests the real interaction rather than a sample of it. The cost is a four-way tuning surface and four clutch problems instead of one; the mitigations are strict single-active arbitration, building in reliability order, and holding the false-positive budget across the whole vocabulary rather than per gesture. Phase 0's spike exists to find out which of the four is hardest before any of it is production code.

### User Flow

Critical path — shortest route to value:

1. Launch. Workspace, periodic-table palette on the left, empty 3D scene.
2. Drag **O** into the scene. It appears as a single atom, properties panel shows what is knowable.
3. Drag **H**, drop near the O — snaps into a bond. Repeat.
4. Geometry solves. The molecule visibly relaxes into bent geometry. The always-on strip reads **Water · H₂O**, and nothing else clutters the view.
5. Grab it with the mouse and turn it. See the bend from every angle.
6. Toggle bond angles on. **104.5°** appears. Toggle VSEPR on: *bent*. Both stay on next launch.
7. Open the detail screen for the full descriptor set, or pin the two values worth keeping and dismiss the rest.
8. (Gesture path) Raise both hands; move them apart; the molecule zooms.

The moment in step 4 — a thing you assembled being *named back to you* — is the emotional core of the product. Everything else supports it.

---

## Technical Approach

**Feasibility**: **HIGH** for the chemistry and rendering. **MEDIUM** for gestures — the technology works, but whether the resulting interaction is *good* is genuinely unknown and is what the spike must answer.

### Stack

| Layer | Choice | License | Why |
|---|---|---|---|
| Shell | Electron (MVP) | MIT | Bundles Chromium, so MediaPipe's WASM SIMD and WebGL behaviour are guaranteed rather than hoped for. Tauri v2 ships 10–50 MB against Electron's 150–300 MB, but that advantage largely evaporates once a Python sidecar is bundled anyway, and WKWebView introduces WASM SIMD risk on the single most uncertain part of the product. Revisit Tauri after the gesture pipeline is proven |
| 3D viewer | NGL Viewer | MIT | The only candidate with a **verified** programmatic camera API (`stage.viewerControls.orient()`, `stage.animationControls.rotate()`) — non-negotiable, since gestures drive the camera. Mol\* handles far larger structures and becomes the right choice when proteins arrive |
| Hand tracking | `@mediapipe/tasks-vision` HandLandmarker | Apache 2.0 | 21 landmarks/hand, 2+ hands, world coordinates in metres, 7.71 MB model. Legacy `@mediapipe/hands` is deprecated — do not use it |
| Chemistry engine | RDKit via bundled Python sidecar | BSD-3 | ETKDG 3D embedding, MMFF94/UFF optimization, `SanitizeMol()`, and all descriptors. **RDKit.js WASM does not expose 3D embedding or force fields** (distance-geometry and force-field C++ does not compile cleanly under Emscripten), and RDKit is unavailable under Pyodide for the same reason |
| Compound identification | PubChem PUG-REST | Public domain | `POST /compound/smiles/JSON` → CID, IUPAC name, synonyms, formula, MW in < 200 ms. Rate limit **5 req/sec** — must be throttled and cached client-side |
| Periodic table data | Bowserinator/Periodic-Table-JSON or `mendeleev` | MIT | Covalent radii, CPK colours, electronegativity, valence |
| Builder UI | Custom | — | Ketcher is the mature editor but is 2D and has **no periodic-table palette**; the drag-elements-as-building-blocks interaction is the product's distinguishing UI and has no off-the-shelf match. This is the main thing we actually write |

### Architecture Notes

- **Sidecar boundary**: renderer sends a molecular graph (or SMILES) over IPC; the Python process returns 3D coordinates, sanitization result, and descriptors. Keep this interface narrow and versioned — it is the seam where a future RDKit.js improvement could delete the sidecar entirely.
- **Gesture layer is strictly additive**: it emits the same camera-control events the mouse emits. Nothing downstream of the input layer knows or cares which produced them. This makes the "app works fully with camera denied" requirement automatic rather than a special case.
- **Landmark smoothing is mandatory**: exponential moving average (α ≈ 0.5) or a Kalman filter. Raw MediaPipe landmarks jitter enough to make a molecule visibly tremble.
- **The clutch problem needs an explicit design decision, not a threshold.** The app must distinguish "the user is manipulating" from "the user's hands happen to be in frame." Candidate approaches: an explicit engage pose, a confidence-gated dwell, or a defined active zone. Unsolved clutch design is the most likely cause of the app feeling broken.
- **Lazy by default, cached after.** No conformer solve, descriptor computation, or network lookup happens until the user asks to see that specific thing. The sidecar interface is per-molecule and on-demand — there is deliberately no batch endpoint, because having one invites eager precomputation. Cache results keyed by canonical SMILES. See Formula Input for the full deferral table.
- **Camera frames never leave the machine.** Processing is entirely local. Say so in the UI, at the permission prompt.
- macOS requires `NSCameraUsageDescription` in Info.plist regardless of runtime permission plugins.

### Technical Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Gestures feel bad — imprecise, fatiguing, false-firing | **High** | High | Spike first, before any product code. Ship one tuned gesture, not four. Keep mouse fully first-class so a gesture failure degrades the product instead of killing it |
| Clutch problem unsolved — molecule moves when user didn't intend | High | High | Explicit engage/disengage design, validated against idle-hands video fixtures in the automated test suite. Sharpest for palm rotate, where an idle open hand and an engaged one look identical |
| Gestures interfere with each other — pinch-drag reads as a slow swipe, palm rotation perturbs two-hand distance | **High** | High | Strict single-active arbitration with a documented priority order; an engaged gesture holds until its own release condition, and switching requires passing through neutral |
| Four gestures quadruple the tuning surface (thresholds for pinch distance, swipe velocity, rotation dead-zone, zoom sensitivity) | High | Medium | Accepted as a stakeholder decision. Build in reliability order so the tuning method is proven on easy cases first; budget false positives across the vocabulary rather than per gesture |
| Latency exceeds the ~100 ms "feels laggy" threshold | Medium | High | Budget is 35–70 ms realistic; instrument p95 from day one. Decouple inference rate from render rate; throttle rather than force 60 fps |
| Python sidecar bloats bundle to 150–300 MB | High | Medium | Accepted cost for correct chemistry. Trim the RDKit build. Re-evaluate if RDKit.js gains 3D embedding |
| Sidecar packaging/signing pain across platforms | Medium | Medium | macOS-only v1; PyInstaller spec pinned and CI-built early, not at release time |
| PubChem 5 req/s limit or downtime breaks identification | Medium | Medium | Aggressive local cache; bundle a local dataset of the ~500 most common compounds; degrade to computed-properties-only |
| MediaPipe fps below 30 on integrated graphics (one report: 18 fps on M1 Mac mini) | Medium | Medium | Benchmark on target hardware during the spike. Decouple inference from render. Publish honest minimum specs |
| Building arbitrary atom arrangements produces chemically nonsensical input RDKit refuses | Medium | Low | This is a *feature* — surface the sanitization reason as the teaching moment |
| Scope creep into proteins before molecules are good | Medium | High | Proteins are a separate phase behind an explicit gate |
| User types a formula and expects *every* isomer; gets a capped list and feels lied to | High | Medium | Disclose the cap in the UI, and state explicitly when the known-compound list is a sample of a larger isomer space rather than the whole of it |
| PubChem formula search latency (2–4 s, async ListKey polling) reads as the app being broken | Medium | Medium | Background fetch with a visible loading state; never block the interactive path; cache aggressively |
| VSEPR classifier gives a confident wrong shape for an aromatic heteroatom or a metal | Medium | **High** | Detect and refuse rather than guess. A wrong shape in a teaching tool actively miseducates — this is worse than the feature being absent |
| Custom constitutional-subtype heuristics mislabel isomers | Medium | Medium | Deferred to Could. Ship the reliable classification first; treat subtypes as a separate, tested increment |

---

## Implementation Phases

<!--
  STATUS: pending | in-progress | complete
  PARALLEL: phases that can run concurrently
  DEPENDS: phases that must complete first
  PRP: link to generated plan file once created
-->

| # | Phase | Description | Status | Parallel | Depends | PRP Plan |
|---|-------|-------------|--------|----------|---------|----------|
| 0 | Gesture spike | Throwaway prototype: webcam → landmarks → orbiting a cube. Answer "does this feel good?" | **complete** | with 1 | - | `spikes/gesture/` |
| 1 | Chemistry spike | Throwaway: Electron + Python/RDKit sidecar. SMILES in, 3D coords + descriptors + sanitization out. Verify RDKit.js 3D claim | **complete** | with 0 | - | `spikes/chemistry/` |
| 2 | Decision gate | Review both spikes. Confirm or kill gestures; confirm sidecar vs WASM; confirm Electron vs Tauri | **complete** | - | 0, 1 | see Decision Gate Outcome |
| 3 | App shell + viewer | Electron shell, NGL viewer, full mouse camera control, load a preset molecule. No building, no gestures | **complete** | - | 2 | `docs/architecture.md` |
| 4 | Builder UI | Periodic table palette, atom placement, bonding, molecular graph model | **complete** | with 5 | 3 | `docs/architecture.md` |
| 5 | Chemistry integration | Productionized sidecar: geometry solve, valence validation, descriptors, PubChem lookup + cache | **complete** | with 4 | 3 | `docs/architecture.md` |
| 6 | Property panel | Three-section honest display: computed / retrieved / estimated | **complete** | - | 5 | `docs/architecture.md` |
| 7 | Gesture layer | Three pose-gated gestures ported from the Phase 0 spike, smoothing, latency instrumentation, camera-denied path | **complete** | - | 4, 6 | `docs/architecture.md` |
| 8 | Usability test | n≥5 first-time users against the metrics table. **Validate or kill the core hypothesis** | pending | - | 7 | - |
| 9 | Playground polish | Duplicate molecules, save/load, presets, representation toggle | pending | - | 8 | - |
| 10 | Geometry overlays | Bond angle display toggle; VSEPR shape naming for main-group centres with "not applicable" detection | pending | with 11 | 8 | - |
| 11 | Formula input + isomers | Formula → async PubChem lookup, ranked and capped; isomer switcher; constitutional vs. stereo classification with R/S and E/Z | pending | with 10 | 8 | - |
| 12 | Proteins | RCSB name search, AlphaFold fetch, Mol\* for large structures, pLDDT confidence display | pending | - | 9 | - |

### Decision Gate Outcome — 2026-07-30

Both spikes complete. All three gating unknowns resolved.

**Gestures: confirmed, and better than the evidence predicted.** p95 latency 12.7 ms against an 80 ms budget — roughly 6× headroom — at 109 fps on the GPU delegate. The 60-second idle test returned 0 false fires and 0.0% time active, against a budget of ≤1. The clutch problem, which the PRD called the most likely cause of the app feeling broken, is solved by pose-gating. The vocabulary shrank from four gestures to three and improved by doing so.

**Sidecar: confirmed necessary.** RDKit.js 2025.03.4 exposes 66 methods and none embeds a conformer or runs a force field; every z-coordinate returns 0.0. No WASM path exists for 3D geometry.

**Electron over Tauri: confirmed.** Follows directly from the sidecar. Tauri's bundle advantage largely disappears once a Python runtime ships anyway, and Electron removes WKWebView variance from the WASM-dependent gesture layer.

**Two PRD assumptions were wrong and are corrected above.** Conformer solves cost 0.4–5.5 ms, not the tens-to-hundreds the lazy-generation rule was written against — that rule is now a responsiveness guarantee rather than a rescue. And `EnumerateStereoisomers` exists, so the hand-rolled permutation the research recommended is unnecessary.

**The one thing still unmeasured is fatigue.** Every gesture reading so far comes from short deliberate testing, not a sustained session. Whether pinch and fist hold up over the length of a real study session is a Phase 8 question.

### Phase Details

**Phase 0: Gesture spike**
- **Goal**: Find out whether webcam gesture manipulation of a 3D object is pleasant or merely possible.
- **Scope**: MediaPipe HandLandmarker + a spinning cube. Measure fps and p95 latency on the actual target laptop. Prototype all four gestures — two-hand zoom, pinch-drag, palm rotate, swipe spin — and deliberately try to make them interfere with each other. Test the clutch, especially for palm rotate.
- **Success signal**: A written verdict with numbers, per gesture, plus a first pass at arbitration thresholds. "It works" is not a verdict; "p95 latency 62 ms, two-hand zoom felt natural, palm rotate false-fired constantly at rest and needs an explicit engage" is.

**Phase 1: Chemistry spike**
- **Goal**: Prove the chemistry pipeline and settle the sidecar question.
- **Scope**: Minimal Electron app, bundled Python + RDKit. SMILES in → 3D coords, descriptors, sanitization out. Measure bundle size and cold-start time. **Independently verify** whether current RDKit.js exposes 3D embedding.
- **Success signal**: Water, benzene, and caffeine each render with correct geometry from a round-trip through the sidecar. Bundle size and startup latency recorded.

**Phase 2: Decision gate**
- **Goal**: Convert spike findings into committed architecture.
- **Scope**: No code. Update this PRD with resolved decisions and revised metrics.
- **Success signal**: Gestures explicitly confirmed or killed. If killed, the product is still a good molecular playground — say so, and continue.

**Phase 3: App shell + viewer**
- **Goal**: A real app that renders a molecule and is fully usable with a mouse.
- **Scope**: Electron shell, NGL integration, orbit/zoom/pan, preset molecule loading, camera permission plumbing (unused for now).
- **Success signal**: Caffeine loads and orbits smoothly at ≥ 30 fps on integrated graphics.

**Phase 4: Builder UI**
- **Goal**: The interaction the product exists for.
- **Scope**: Periodic table palette, drag-to-place, proximity bonding, bond order, delete, undo, molecular graph data model.
- **Success signal**: A user assembles water from three atoms without instruction.

**Phase 5: Chemistry integration**
- **Goal**: The built graph becomes real chemistry.
- **Scope**: Productionized sidecar. Graph → geometry solve. Live valence validation. Descriptor computation. PubChem identification with throttle + cache + offline fallback.
- **Success signal**: 95% of a 100-common-compound fixture set resolves to the correct name; every invalid structure produces a readable reason.

**Phase 6: Property panel**
- **Goal**: Present chemistry honestly, without crowding the molecule.
- **Scope**: Three-section honesty contract (computed / retrieved / estimated) rendered on a detail screen. Always-on minimal strip: formula, name, valence warning. Toggleable overlay framework with per-overlay state persisted across sessions. Pin-to-viewport mechanism. Source attribution; error bounds on anything estimated.
- **Success signal**: A chemist reviewing the panel finds nothing overstated, **and** the default viewport shows the molecule with only formula, name, and any valence warning visible.

**Phase 7: Gesture layer**
- **Goal**: The full four-gesture vocabulary, arbitrated so it does not fight itself.
- **Scope**: Two-hand zoom, pinch-drag translate, palm rotate, speed-proportional swipe spin. Strict single-active-gesture arbitration with the documented priority order and neutral-state transitions — **designed up front**, since build order puts a second gesture in play before tuning is proven. Per-gesture clutch, with explicit engage for palm rotate. EMA smoothing. Latency instrumentation. Test fixtures covering each gesture plus idle-hands recordings for false positives. Camera-denied path verified. Build order: pinch-drag, zoom, palm rotate, swipe spin.
- **Success signal**: ≥ 90% precision per gesture; ≤ 1 false positive per 60 s idle **across the whole vocabulary**; p95 latency < 80 ms; and no gesture fires while another is engaged.

**Phase 8: Usability test**
- **Goal**: Test the hypothesis rather than assume it.
- **Scope**: n≥5 first-time users, moderated, against the metrics table. Follow up a week later for return rate.
- **Success signal**: An honest verdict. A failure here is a successful phase — it is cheaper to learn it now than after building proteins.

**Phase 9: Playground polish**
- **Goal**: Deliver the "playground" the vision describes.
- **Scope**: Duplicate molecules, multi-molecule scenes, save/load, preset library, representation toggle.
- **Success signal**: A user builds three different compounds in one session and keeps them.

**Phase 10: Geometry overlays**
- **Goal**: Make the geometry the app already computes visible and named.
- **Scope**: Bond angle overlay toggle via `rdMolTransforms.GetAngleDeg`. VSEPR classifier from steric number, main-group elements only. Aromatic-heteroatom and transition-metal detection that displays "not applicable" instead of guessing.
- **Success signal**: Water reads 104.5° and *bent*; methane reads 109.5° and *tetrahedral*; ammonia reads *trigonal pyramidal*; benzene's carbons and ferrocene's iron both correctly decline to be classified.

**Phase 11: Formula input + isomers**
- **Goal**: Type a formula, explore what exists with it.
- **Scope**: Formula parser and validator. Async PubChem formula search with ListKey polling, loading state, and cache. Ranked, capped result list with the cap disclosed. Isomer switcher in the viewer. Constitutional-vs-stereo classification by canonical SMILES and InChI layer comparison, plus R/S and E/Z labels. **Lazy generation throughout** — the result list is metadata only; conformers are solved on selection and cached. **First task: resolve the `EnumerateStereoisomers` dispute** — it determines whether stereo enumeration is 50 lines of our code or one import.
- **Success signal**: C₄H₁₀ returns butane and isobutane, correctly labelled constitutional isomers, switchable in 3D. A large formula returns a capped list that visibly says it is a sample rather than the complete isomer space. **Instrumented proof of laziness: a formula returning 40 compounds triggers exactly one conformer solve when the user opens one result, and zero before that.**

**Phase 12: Proteins**
- **Goal**: The deferred half of the vision.
- **Scope**: RCSB search-by-name, UniProt accession resolution, AlphaFold fetch, Mol\* for large structures, pLDDT confidence surfaced as predicted-not-measured.
- **Success signal**: Typing "hemoglobin" renders a structure that can be manipulated at ≥ 30 fps.

### Phase Dependency Graph

```mermaid
flowchart TD
  P0[0 · Gesture spike<br/>throwaway] --> GATE{2 · Decision gate<br/>gestures live or dead?}
  P1[1 · Chemistry spike<br/>throwaway] --> GATE
  GATE --> P3[3 · App shell + viewer<br/>mouse control complete]
  P3 --> P4[4 · Builder UI]
  P3 --> P5[5 · Chemistry integration]
  P4 --> P7[7 · Gesture layer<br/>one tuned gesture]
  P5 --> P6[6 · Property panel<br/>honesty contract]
  P6 --> P7
  P7 --> P8{8 · Usability test<br/>validate or kill hypothesis}
  P8 --> P9[9 · Playground polish]
  P8 --> P10[10 · Geometry overlays<br/>bond angles + VSEPR]
  P8 --> P11[11 · Formula input + isomers]
  P9 --> P12[12 · Proteins]

  style GATE fill:#4a3b00,stroke:#c9a227,color:#fff
  style P8 fill:#4a3b00,stroke:#c9a227,color:#fff
  style P0 fill:#3a2a3a,stroke:#a06ba0,color:#fff
  style P1 fill:#3a2a3a,stroke:#a06ba0,color:#fff
```

Purple nodes are throwaway spikes whose only deliverable is a decision. Amber nodes are gates where the project is allowed to change direction — including stopping.

### Parallelism Notes

Phases 0 and 1 are the two independent unknowns and must run concurrently and *first* — both are throwaway code whose only deliverable is a decision. Phases 4 and 5 parallelize cleanly because the molecular graph data model is the contract between them: define it at the end of Phase 3 and the builder and the chemistry engine can be built against it independently. Phases 10 and 11 are independent of each other — one is a pure local computation over an existing conformer, the other is a network-and-classification feature — and both depend only on the app being real and validated. Everything else is serial.

---

## Decisions Log

| Decision | Choice | Alternatives | Rationale |
|---|---|---|---|
| Desktop shell | Electron for MVP | Tauri v2, pure web | Guaranteed Chromium removes WASM SIMD / WebGL variance from the riskiest subsystem. Tauri's size win shrinks once a Python sidecar ships anyway. Revisit post-gesture-spike |
| 3D viewer | NGL Viewer | Mol\*, 3Dmol.js, miew | Only candidate with verified programmatic camera control, which gestures require. Mol\* is the successor when proteins arrive |
| Chemistry runtime | Bundled Python + RDKit sidecar | RDKit.js WASM, OpenBabel WASM, server API | RDKit.js lacks 3D embedding and force fields; Pyodide cannot host RDKit; OpenBabel WASM is ~50 MB, GPL-3.0, and its npm package is dead. A server API would break local-first |
| Hand tracking | MediaPipe Tasks Vision | TF.js hand-pose-detection, Leap Motion, Apple Vision | Commodity webcam requirement rules out Leap hardware; cross-platform rules out Apple Vision; MediaPipe is the best-supported and is Apache 2.0 |
| Gesture recognition | Hand-written from landmark geometry | MediaPipe GestureRecognizer, custom-trained model | The built-in recognizer ships only 7 static poses (thumbs up/down, peace, point, fist, wave, ILY) — none of the ones wanted. Model Maker training is premature before the spike |
| Gesture count in MVP | **Four — full vocabulary** | One tuned gesture | Stakeholder override, 2026-07-30. The analysis that argued for one still stands (each gesture multiplies false-positive surface and tuning cost), but gestures are the reason the project exists and shipping a single one would not test the actual product. Mitigated by strict arbitration, build-in-reliability-order sequencing, and a vocabulary-wide false-positive budget rather than a per-gesture one |
| "Stability" definition | Valence-legal, via `SanitizeMol()` | Thermodynamic, xTB/GFN2 energy | The only definition that is cheap, honest, instant, and pedagogically useful. No WASM xTB exists |
| Melting point | **Ships as an uncertainty range** | Excluded entirely; shown as a bare number | Stakeholder decision, 2026-07-30, reversing the earlier cut. A range whose width scales with model confidence is honest and useful; a clean point value at ±40 °C RMSE is neither. The range *is* the value, not a caveat attached to one |
| Predicted-property presentation | Range display, width from model confidence | Point value plus error bar in a footnote | A student reads the number and not the footnote. Encoding uncertainty in the visual makes it unmissable |
| Mouse input status | First-class, complete | Gesture-primary with mouse fallback | Published SUS evidence puts gesture at 56.5 vs mouse 72.4. Gestures are a core purpose here rather than an input optimization, but accessibility and precision work both need the mouse |
| Idle auto-rotate axis | Yaw only (horizontal) | Two-axis tumble, user-selectable axis | A turntable presents the object; tumbling reads as drift and costs the user their orientation. One axis keeps the structure legible |
| Idle auto-rotate default | Off, and disabled under `prefers-reduced-motion` | On by default | Continuous motion can provoke vestibular symptoms and distracts while building. Disabling rather than unchecking prevents overriding a stated system preference by accident |
| Gesture build order | Pinch, zoom, palm rotate, swipe | Difficulty order (zoom, pinch, swipe, palm rotate) | Stakeholder decision, 2026-07-30. Product-led: pinch carries the product's promise, swipe is most dispensable and most tolerant of imprecision. Cost is that arbitration must be designed up front rather than discovered |
| Proteins | Phase 12, behind a gate | MVP inclusion | Stakeholder deferred them; they are also a different data path and performance class |
| Builder UI | Custom-built | Ketcher, JSME, Kekule.js | All are 2D and none has a periodic-table palette. This is the one place custom code is genuinely warranted |
| Formula → structures | Retrieve known compounds from PubChem, ranked and capped | Exhaustive enumeration via MAYGEN, MOLGEN, SURGE | C₂₀H₄₂ has ~600,000 constitutional isomers. MAYGEN is MIT but unmaintained and drags in a JVM; SURGE is dead; MOLGEN is non-redistributable. Retrieval is honest, fast, and covers real learner input |
| Formula search execution | Async with polling + cache | Synchronous on the interactive path | PubChem formula search returns a `ListKey` requiring polling, 2–4 s minimum. It cannot block the UI |
| Information density | Three tiers — minimal always-on strip, toggleable overlays off by default, detail screen with pin-to-viewport | Full property panel always visible | A stats panel competing with the 3D view undercuts the spatial-intuition thesis and reproduces the research tools this is trying not to be. Also cheaper: a disabled overlay is not computed. Valence warnings are the exception and are never hidden |
| Conformer and descriptor computation | Lazy — on view, per molecule, cached by canonical SMILES | Precompute the whole result set | ETKDG + MMFF94 is the most expensive operation in the app. A 40-result formula would mean 40 solves for the ~1 the user looks at. No batch sidecar endpoint exists, deliberately |
| Isomer classification depth | Constitutional-vs-stereo + R/S + E/Z first; subtypes later | Full taxonomy immediately | The first set is reliable RDKit and InChI-layer work. Chain/positional/functional needs custom graph heuristics that we would own and maintain |
| VSEPR scope | Main-group elements only, explicit "not applicable" otherwise | Classify everything | Aromatic heteroatoms delocalize lone pairs and transition metals need crystal field theory. A confident wrong shape is worse than an honest refusal |

---

## Research Summary

**Market Context**

Gesture-controlled molecular visualization already exists — ChimeraX has had Leap Motion support since 2020, Nanome sells hand-tracked VR molecular manipulation, and the research literature goes back to at least 2015. The gap is not the interaction model; it is that every existing implementation demands either specialized hardware or research-tool expertise. Meanwhile the visualization tools (Mol\*, MolView, PyMOL) do not build molecules and the educational builders (PhET) do not free-form build. MoleQL's defensible position is packaging: free-form building plus 3D manipulation plus honest chemistry on a laptop with a webcam.

The usability literature is a genuine warning. Leap Motion scored 56.5 SUS against a mouse's 72.4 and a 3D mouse's 88.7, with the slowest completion times and highest fatigue — but notably higher hedonic ("fun") ratings. That pattern describes an engagement feature, not a productivity feature, and the product should be built accordingly.

**Technical Context**

Every hard part has a mature open-source answer, which validates the "write as little as possible" instinct. RDKit provides 3D embedding, force fields, valence checking, and descriptors under BSD-3. NGL and Mol\* render under MIT. MediaPipe tracks hands under Apache 2.0. PubChem identifies compounds in the public domain. AlphaFold provides 214M protein structures under CC-BY-4.0.

Two research findings materially changed this document. First, **RDKit.js WASM cannot generate 3D conformers or run force fields** — the distance-geometry and force-field C++ does not compile cleanly under Emscripten, and Pyodide cannot host RDKit for the same reason. This forces a bundled Python sidecar and its 150–300 MB, which in turn undermines the case for Tauri over Electron. Second, **melting-point prediction is only accurate to about ±40 °C**, which disqualifies it as a headline statistic and prompted the three-section honesty contract for the property panel.

The gesture pipeline is technically sound — 35–70 ms end-to-end is achievable against a ~100 ms perceptual threshold — but the named failure modes (clutch ambiguity, gorilla-arm fatigue, landmark jitter, occlusion) are interaction-design problems rather than engineering problems, and none of them is solved by better code alone.

A later research pass on formula input, isomers, and VSEPR found the same shape of answer a third time: the feature as first described contains a trap, and the honest version is both smaller and more useful. Exhaustive isomer enumeration is combinatorially impossible in the general case and has no maintained open-source generator, so the feature becomes retrieval from PubChem. Isomer classification splits into a reliable RDKit-and-InChI half and a heuristic half that should not ship together. VSEPR has no library to borrow but is roughly 100 lines — provided it refuses to answer for aromatics and transition metals.

One research claim is recorded as **disputed rather than accepted**: that RDKit lacks `EnumerateStereoisomers`. It contradicts prior knowledge, it is trivially checkable, and it is flagged as a spike task rather than written into the plan as fact.

---

*Generated: 2026-07-29*
*Last updated: 2026-07-30 — canvas review closed. Lazy generation, three-tier information display, full four-gesture vocabulary with arbitration, primary user defined, melting point reinstated as an uncertainty range*
*Status: GATE PASSED — Phases 0–2 complete. Gestures validated at 12.7 ms p95 with zero idle false fires; sidecar and Electron confirmed. Phase 3 (app shell + viewer) is next.*
