# Spikes — Phase 0 and Phase 1

Throwaway prototypes. Their only deliverable is a decision, per the PRD's
decision gate. Do not build on this code.

## Phase 1 — chemistry (COMPLETE)

```bash
cd spikes/chemistry
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python rdkit

node probe-rdkitjs.mjs      # RDKit.js capability probe
.venv/bin/python verdict.py # sidecar round-trip + all Phase 1 questions
```

**Verdict:** RDKit.js cannot embed 3D conformers or run force fields, so the
Python sidecar is required — which also removes the case for Tauri over
Electron. Conformer solves run 0.4–5.5 ms; sidecar warm start ~490 ms.
`EnumerateStereoisomers` does exist, contrary to the research claim.

## Phase 0 — gesture (NEEDS A HUMAN + WEBCAM)

Dependencies are vendored locally rather than loaded from a CDN: esm.sh
rewrites the MediaPipe package in a way that detaches its WASM loader from the
`wasm/` directory, throwing `ModuleFactory not set`. Local files also let the
spike run offline and match the eventual Electron CSP.

```bash
cd spikes/gesture
npm install                 # @mediapipe/tasks-vision + three

# the 7.5 MB model is gitignored — fetch it once
mkdir -p models && curl -sSL -o models/hand_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task

python3 -m http.server 8127
```

Open <http://127.0.0.1:8127/>, click **Start camera**, exercise each gesture,
then run the **60 s idle test** with hands resting in frame.

Record: p95 latency, fps, which delegate loaded (GPU or CPU fallback), how each
gesture *feels*, and the idle false-positive count.

`file://` will not work — ES modules and the WASM fetch both need HTTP.
