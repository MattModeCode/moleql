# MoleQL — project contract

3D rendering of molecules, controllable with hand gestures.

## Memory & context navigation

Persistent memory lives in **`~/chin/brain`** — the only vault. Its contract is
`~/chin/brain/AGENTS.md`; read that before writing to it. A machine-wide SessionStart hook
(`~/chin/scripts/brain-hook inject`) injects this project's brain page automatically, if one
exists yet — it doesn't as of this file's creation. Compiled knowledge, not ground truth: if a
brain page ever contradicts this repo, the repo wins, and say so.

## Status

Repo is a bare scaffold (no source, no stack chosen yet). Fill in as the project takes shape:

- **Stack:** TBD
- **Build:** TBD
- **Test:** TBD
- **Lint/typecheck:** TBD
- **Dev server:** TBD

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
