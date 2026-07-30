# MoleQL — project contract

3D rendering of molecules, controllable with hand gestures.

## Memory & context navigation

Persistent memory lives in **`~/chin/brain`** — the only vault. Its contract is
`~/chin/brain/AGENTS.md`; read that before writing to it. A machine-wide SessionStart hook
(`~/chin/scripts/brain-hook inject`) injects this project's brain page automatically, if one
exists yet — it doesn't as of this file's creation. Compiled knowledge, not ground truth: if a
brain page ever contradicts this repo, the repo wins, and say so.

## Status

MVP built: PRD phases 0–7, 9–11 complete.
- Phases 0–7: chemistry, builder, viewer, property panel, gestures.
- Phases 9–11: playground (multi-molecule save/load, representation toggle); geometry overlays
  (bond angles, VSEPR shape classification); formula search + isomer switcher (stereo classification
  with R/S and E/Z labels); melting-point prediction (Joback group contribution, displayed as a
  range with ±40 °C uncertainty).

Phase 8 — a moderated usability session with n≥5 first-time users, building and manipulating
molecules unprompted — remains the open gate on the core hypothesis. It has not been run.
`docs/architecture.md` holds the module contracts; the PRD (`.claude/PRPs/prds/moleql.prd.md`) holds the reasoning.

- **Stack:** Electron + TypeScript + Vite; NGL for 3D; RDKit in a bundled Python sidecar
  (JSON lines over stdio); MediaPipe Tasks Vision for hand landmarks; PubChem PUG-REST for names
- **Build:** `npm run build` (`build:main` = tsc for the main process, `build:renderer` = Vite)
- **Test:** `npm test` (vitest) and `npm run test:py` (pytest, needs `npm run setup:py` first)
- **Lint/typecheck:** `npm run typecheck` (both tsconfigs, strict)
- **Dev server:** `npm run dev`; `npm start` runs a built app; `npm run smoke` boots it,
  screenshots it, and exits non-zero on any renderer error

Three rules are load-bearing and not up for casual revision: the renderer never reaches the
network (the main process owns the one PubChem call), nothing expensive is computed until someone
will look at it (cache by canonical SMILES), and the gesture layer only emits the camera commands
the mouse already emits. The tuned gesture constants in `src/gesture/` came from a measured
spike — changing one requires re-running the 60-second idle test, not a code review.

**Honesty contract note:** The estimated tier now has a real occupant (melting point via Joback),
displayed as a range whose width reflects model uncertainty. The model's published error is ±40 °C,
and that width is neither a placeholder nor conservative — it is the honest band that a learner
sees at a glance.

## Git workflow

Auto-ship, no confirmation needed: after any feature, fix, or other logical unit of work,
automatically stage, commit, branch (if not already on a feature branch), push to GitHub, and
open a PR. User confirmed explicitly (2026-07-29) — do not ask again per change. Still ask before
force-push, `reset --hard`, history rewrites, or deleting branches.

## Notes

- Hand-gesture input and 3D rendering are the two hard technical surfaces — expect this to land
  on WebXR/Three.js (web) or a native engine with a hand-tracking SDK (e.g. MediaPipe, Leap
  Motion). Pick one before scaffolding further.
- No ECC project-local install here — ECC already runs globally via the `ecc@ecc` plugin
  (`~/.claude`), so `/ecc:*` skills, agents, and rules are already available in every session.
  Revisit a `claude-project` install only if this repo needs stack-specific rules the global
  plugin doesn't cover.
