# MoleQL Sidecar — RDKit Chemistry Engine

Python/RDKit process supervised by the Electron main process over line-delimited JSON on stdin/stdout.

## Protocol

One request per line, one response per line:

```json
{"id": "1", "op": "ping"}
{"id": "1", "ok": true, "rdkitVersion": "2024.03.1", "protocolVersion": 1, "ms": 1.2}
```

## Ops

- **ping** → `rdkitVersion`, `protocolVersion`
- **analyze** → `valid`, `reason`, `problemType`, `formula`, `canonicalSmiles`, `molecularWeight`, `atomCount`, `bondCount`
- **conformer** → `molblock` (3D), `atoms`, `forcefield`, `fragments`
- **descriptors** → exact RDKit values only

## Design Notes

- **Builder input is explicit.** For a MOL block, every atom gets `SetNoImplicit(True)` before sanitization, so an oxygen the user dropped alone stays atomic oxygen.
- **Invalid is a first-class answer.** `analyze` never raises; it returns `valid: false` with RDKit's message.
- **Disconnected fragments each get embedded**, then translated apart so overlaps don't collapse the scene.
- **MMFF94 where parameterized, UFF otherwise**, and the choice is reported.
- **Fixed random seed** for reproducible ETKDG runs.
