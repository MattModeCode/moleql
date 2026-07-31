#!/usr/bin/env node
/**
 * Builds a self-contained Python for the packaged app.
 *
 * The development sidecar is a uv virtualenv whose interpreter is a symlink
 * into `~/.local/share/uv`, so copying it into a .app produces a bundle that
 * only runs on the machine that built it. This copies the whole relocatable
 * python-build-standalone interpreter instead, installs RDKit and the sidecar
 * package into it, and leaves the result at `dist-sidecar/.venv` — the exact
 * layout `resolvePaths` looks for under `Contents/Resources/sidecar`.
 *
 * Run before `npm run package`. Takes a few minutes and about 400 MB.
 */

import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outRoot = path.join(repoRoot, 'dist-sidecar');
const outVenv = path.join(outRoot, '.venv');

/** RDKit 2024.03.1 is compiled against NumPy 1.x and warns loudly under 2.x. */
const REQUIREMENTS = ['numpy<2', 'rdkit==2024.03.1'];

/** Apple Silicon. An Intel build would need its own run of this script. */
const PYTHON_BUILD = process.env.MOLEQL_PYTHON_BUILD ?? 'cpython-3.12-macos-aarch64-none';

function run(command, args, options = {}) {
  return execFileSync(command, args, { stdio: 'inherit', ...options });
}

function capture(command, args) {
  return execFileSync(command, args, { encoding: 'utf8' }).trim();
}

function findInterpreter() {
  // `uv python find` prints the interpreter; its parent's parent is the
  // relocatable install root. Resolve symlinks: uv keeps a versionless alias
  // (cpython-3.12-macos-aarch64-none) pointing at the real, versioned
  // directory, and copying the alias copies a link to a path the target
  // machine will not have.
  // `uv python find` may print a shim in ~/.local/bin, so resolve the binary
  // itself before walking up to the install root.
  const binary = realpathSync(capture('uv', ['python', 'find', PYTHON_BUILD]));
  const installRoot = realpathSync(path.dirname(path.dirname(binary)));
  if (!existsSync(path.join(installRoot, 'lib'))) {
    throw new Error(`${installRoot} does not look like a standalone Python install`);
  }
  return installRoot;
}

/**
 * Rewrites absolute symlinks that point back into the source install.
 *
 * uv's `bin/python3` is an absolute link into its own store. Copied as-is, the
 * bundle silently runs the *build machine's* interpreter — it works here and
 * fails on the first machine that downloads it, which is the worst possible
 * place to find out. Pointing them at their neighbours makes the copy stand on
 * its own.
 */
function relink(dir, sourceRoot, targetRoot) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      relink(full, sourceRoot, targetRoot);
    } else if (entry.isSymbolicLink()) {
      const target = readlinkSync(full);
      if (!path.isAbsolute(target) || !target.startsWith(sourceRoot)) continue;
      const moved = path.join(targetRoot, path.relative(sourceRoot, target));
      rmSync(full);
      symlinkSync(path.relative(path.dirname(full), moved), full);
    }
  }
}

function directorySize(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += directorySize(full);
    else if (entry.isFile()) total += statSync(full).size;
  }
  return total;
}

console.log(`[sidecar] python build: ${PYTHON_BUILD}`);
const installRoot = findInterpreter();
console.log(`[sidecar] copying ${installRoot}`);

rmSync(outRoot, { recursive: true, force: true });
mkdirSync(outRoot, { recursive: true });
cpSync(installRoot, outVenv, { recursive: true });
relink(outVenv, installRoot, outVenv);

// uv marks its interpreters as externally managed so nobody installs into the
// shared copy. This is our private copy, and installing into it is the point.
rmSync(path.join(outVenv, 'lib', 'python3.12', 'EXTERNALLY-MANAGED'), { force: true });

const python = path.join(outVenv, 'bin', 'python3');
console.log('[sidecar] installing RDKit and the sidecar package');
run(python, ['-m', 'pip', 'install', '--no-input', '--no-cache-dir', ...REQUIREMENTS]);
run(python, ['-m', 'pip', 'install', '--no-input', '--no-cache-dir', path.join(repoRoot, 'sidecar')]);

// Trim what a shipped interpreter never needs. The test trees alone are tens
// of megabytes, and every megabyte here is a megabyte of download.
for (const junk of [
  path.join(outVenv, 'lib', 'python3.12', 'test'),
  path.join(outVenv, 'lib', 'python3.12', 'idlelib'),
  path.join(outVenv, 'lib', 'python3.12', 'tkinter'),
  path.join(outVenv, 'lib', 'python3.12', 'site-packages', 'pip'),
  path.join(outVenv, 'share'),
]) {
  rmSync(junk, { recursive: true, force: true });
}

console.log('[sidecar] verifying the bundled engine answers');
const reply = execFileSync(python, ['-u', '-m', 'moleql_sidecar'], {
  input: '{"id":"1","op":"analyze","smiles":"CCO","addHs":true}\n',
  encoding: 'utf8',
});
const parsed = JSON.parse(reply.trim().split('\n').pop());
if (parsed.formula !== 'C2H6O') {
  throw new Error(`bundled sidecar answered wrongly: ${reply}`);
}

const megabytes = (directorySize(outVenv) / 1024 / 1024).toFixed(0);
console.log(`[sidecar] ready at ${outVenv} (${megabytes} MB)`);
