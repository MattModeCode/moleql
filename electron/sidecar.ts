/**
 * Supervises the Python/RDKit chemistry process.
 *
 * The spike proved the transport (line-delimited JSON over stdio) and the
 * timings: a warm start costs ~490 ms and a conformer solve 0.4-5.5 ms. What it
 * did not do is survive anything going wrong, which is this module's whole job:
 * lazy start, one in-flight map keyed by request id, per-request timeouts, and
 * a bounded restart so a crash degrades the app instead of hanging it.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import * as path from 'node:path';
import { createInterface, type Interface } from 'node:readline';

import { err, ok, type Result, type SidecarOp } from '../src/shared/protocol';

/** Generous: an ETKDG solve is milliseconds, but a cold import of RDKit is not. */
const REQUEST_TIMEOUT_MS = 20_000;
const START_TIMEOUT_MS = 30_000;
/** Past this many crashes we stop trying and say so, rather than crash-looping. */
const MAX_RESTARTS = 3;

interface Pending {
  resolve: (value: Result<unknown>) => void;
  timer: NodeJS.Timeout;
}

export interface SidecarPaths {
  /** Directory containing the `moleql_sidecar` package. */
  root: string;
  python: string;
}

/**
 * Where the interpreter lives. Dev uses the project venv; a packaged build
 * ships one under resources. `MOLEQL_PYTHON` overrides both, which is how CI
 * points at its own interpreter.
 */
export function resolvePaths(appRoot: string, resourcesPath?: string): SidecarPaths {
  const packagedRoot = resourcesPath ? path.join(resourcesPath, 'sidecar') : null;
  const root =
    packagedRoot && existsSync(packagedRoot) ? packagedRoot : path.join(appRoot, 'sidecar');
  const override = process.env.MOLEQL_PYTHON;
  if (override) return { root, python: override };
  const venv = path.join(root, '.venv', 'bin', 'python');
  return { root, python: existsSync(venv) ? venv : 'python3' };
}

const SETUP_HINT =
  'chemistry engine unavailable — run `npm run setup:py` to install RDKit into sidecar/.venv';

export class Sidecar {
  private child: ChildProcess | null = null;
  private reader: Interface | null = null;
  private readonly pending = new Map<string, Pending>();
  private starting: Promise<Result<void>> | null = null;
  private restarts = 0;
  private seq = 0;
  private disposed = false;

  constructor(private readonly paths: SidecarPaths) {}

  async request<T>(op: SidecarOp, payload: Record<string, unknown> = {}): Promise<Result<T>> {
    if (this.disposed) return err('chemistry engine has shut down');
    const started = await this.ensureStarted();
    if (!started.ok) return started;

    const child = this.child;
    if (!child?.stdin?.writable) return err('chemistry engine is not accepting requests');

    const id = String(++this.seq);
    return new Promise<Result<T>>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(err(`chemistry engine timed out after ${REQUEST_TIMEOUT_MS / 1000}s (op: ${op})`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve: resolve as (value: Result<unknown>) => void, timer });

      child.stdin?.write(`${JSON.stringify({ ...payload, id, op })}\n`, (writeError) => {
        if (!writeError) return;
        this.settle(id, err(`could not reach chemistry engine: ${writeError.message}`));
      });
    });
  }

  dispose(): void {
    this.disposed = true;
    this.failAllPending('chemistry engine shut down');
    this.reader?.close();
    this.child?.kill();
    this.child = null;
    this.reader = null;
  }

  private ensureStarted(): Promise<Result<void>> {
    if (this.child && !this.child.killed) return Promise.resolve(ok(undefined));
    if (this.starting) return this.starting;
    if (this.restarts > MAX_RESTARTS) {
      return Promise.resolve(err(`chemistry engine failed ${this.restarts} times — ${SETUP_HINT}`));
    }
    this.starting = this.spawnChild().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  private spawnChild(): Promise<Result<void>> {
    const { python, root } = this.paths;
    if (python !== 'python3' && !existsSync(python)) {
      return Promise.resolve(err(SETUP_HINT));
    }

    let child: ChildProcess;
    try {
      // -u keeps stdout unbuffered, without which responses arrive in clumps.
      child = spawn(python, ['-u', '-m', 'moleql_sidecar'], {
        cwd: root,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONPATH: root, PYTHONUNBUFFERED: '1' },
      });
    } catch (cause) {
      return Promise.resolve(
        err(`could not start chemistry engine: ${String(cause)} — ${SETUP_HINT}`),
      );
    }

    this.child = child;
    this.restarts += 1;

    if (!child.stdout || !child.stderr) {
      return Promise.resolve(err('chemistry engine started without usable pipes'));
    }

    this.reader = createInterface({ input: child.stdout });
    this.reader.on('line', (line) => this.onLine(line));
    // Python's own diagnostics. Never silently dropped — a missing RDKit shows
    // up here and nowhere else.
    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString().trim();
      if (text) console.error('[sidecar]', text);
    });

    return new Promise<Result<void>>((resolve) => {
      let settled = false;
      const finish = (result: Result<void>) => {
        if (settled) return;
        settled = true;
        clearTimeout(startTimer);
        resolve(result);
      };
      const startTimer = setTimeout(
        () => finish(err('chemistry engine did not start in time')),
        START_TIMEOUT_MS,
      );

      child.once('spawn', () => finish(ok(undefined)));
      child.once('error', (cause) =>
        finish(err(`could not start chemistry engine: ${cause.message} — ${SETUP_HINT}`)),
      );
      child.once('exit', (code, signal) => {
        const how = signal ? `signal ${signal}` : `code ${code}`;
        if (this.child === child) this.child = null;
        this.reader?.close();
        this.reader = null;
        this.failAllPending(`chemistry engine exited (${how})`);
        finish(err(`chemistry engine exited immediately (${how}) — ${SETUP_HINT}`));
      });
    });
  }

  private onLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      console.error('[sidecar] unparseable response:', trimmed.slice(0, 400));
      return;
    }
    const id = typeof message.id === 'string' ? message.id : null;
    if (!id) {
      console.error('[sidecar] response without an id:', trimmed.slice(0, 200));
      return;
    }
    // A healthy answer resets the restart budget, so a long session that hits
    // one transient crash is not permanently one strike from giving up.
    this.restarts = 0;
    const { ok: succeeded, error, ...rest } = message;
    delete (rest as { id?: unknown }).id;
    this.settle(
      id,
      succeeded === true
        ? ok(rest)
        : err(typeof error === 'string' ? error : 'chemistry engine reported an unknown failure'),
    );
  }

  private settle(id: string, result: Result<unknown>): void {
    const waiting = this.pending.get(id);
    if (!waiting) return;
    this.pending.delete(id);
    clearTimeout(waiting.timer);
    waiting.resolve(result);
  }

  private failAllPending(reason: string): void {
    for (const [id, waiting] of this.pending) {
      clearTimeout(waiting.timer);
      waiting.resolve(err(reason));
      this.pending.delete(id);
    }
  }
}
