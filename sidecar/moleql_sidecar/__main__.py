"""Transport layer: line-delimited JSON stdin/stdout protocol."""

import json
import sys
import time

from rdkit import RDLogger

from .ops import (
    op_analyze,
    op_angles,
    op_conformer,
    op_descriptors,
    op_ping,
    op_predict,
    op_stereo,
    op_vsepr,
)

# Disable RDKit's verbose logging to stdout/stderr.
RDLogger.DisableLog("rdApp.*")

# Operation dispatch table.
OPS = {
    "ping": op_ping,
    "analyze": op_analyze,
    "conformer": op_conformer,
    "descriptors": op_descriptors,
    "angles": op_angles,
    "vsepr": op_vsepr,
    "stereo": op_stereo,
    "predict": op_predict,
}


def main() -> None:
    """
    Read JSON requests from stdin, dispatch to operations, write JSON responses to stdout.

    One request per line, one response per line. Never die on a bad request;
    catch everything and respond with ok: false.
    """
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue

        try:
            req = json.loads(line)
        except json.JSONDecodeError as e:
            resp = {
                "ok": False,
                "error": f"JSONDecodeError: {str(e)}",
                "id": None,
            }
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()
            continue

        # Extract request metadata.
        req_id = req.get("id")
        op_name = req.get("op")
        started = time.perf_counter()

        try:
            # Dispatch to operation handler.
            handler = OPS.get(op_name)
            if handler is None:
                resp = {
                    "ok": False,
                    "error": f"unknown op: {op_name}",
                }
            else:
                # Call handler with all keyword arguments from request.
                # Exclude 'id' and 'op' from the payload.
                # Convert camelCase to snake_case for addHs -> add_hs.
                payload = {k: v for k, v in req.items() if k not in ("id", "op")}
                if "addHs" in payload:
                    payload["add_hs"] = payload.pop("addHs")
                resp = handler(**payload)

        except Exception as e:
            # Catch all exceptions and report them.
            resp = {
                "ok": False,
                "error": f"{type(e).__name__}: {str(e)}",
            }

        # Add timing and ID.
        resp["ms"] = round((time.perf_counter() - started) * 1000, 1)
        resp["id"] = req_id

        # Write response and flush immediately.
        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
