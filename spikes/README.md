# Spikes — Phase 0 and Phase 1

Throwaway prototypes. Their only deliverable is a decision, per the PRD's
decision gate. Do not build on this code.

## Phase 1 — chemistry (COMPLETE)

```bash
cd spikes/chemistry
uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python rdkit
node probe-rdkitjs.mjs     # RDKit.js capability probe
.venv/bin/python verdict.py # sidecar round-trip + all Phase 1 questions
```

## Phase 0 — gesture (NEEDS A HUMAN + WEBCAM)

```bash
cd spikes/gesture && python3 -m http.server 8127
# then open http://127.0.0.1:8127/
```

Click **Start camera**, exercise each gesture, then run the **60s idle test**
with hands resting in frame. Record: p95 latency, fps, per-gesture feel, and
idle false-positive count.
