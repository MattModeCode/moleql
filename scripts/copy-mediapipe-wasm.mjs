/**
 * Copies MediaPipe's WASM runtime into `assets/mediapipe/` so it ships with the
 * app instead of being read out of node_modules.
 *
 * Two reasons this is a copy rather than an import. The Phase 0 spike found that
 * CDN-rewritten builds of @mediapipe/tasks-vision detach the WASM loader from its
 * own directory and throw "ModuleFactory not set", and the app's CSP blocks
 * external hosts anyway — so the files have to be local. And node_modules is not
 * present in a packaged build, so a path into it resolves at build time and fails
 * at runtime, silently taking hand tracking with it.
 *
 * Vite's publicDir is `assets/`, so these land at `./mediapipe/*` in both the dev
 * server and the production bundle.
 */

import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const destination = path.join(root, 'assets', 'mediapipe');

if (!existsSync(source)) {
  console.warn(
    '[mediapipe] @mediapipe/tasks-vision is not installed, so its WASM runtime was not copied.\n' +
      '            Hand gestures stay unavailable until `npm install` then `npm run copy:wasm`.',
  );
  process.exit(0);
}

mkdirSync(destination, { recursive: true });
cpSync(source, destination, { recursive: true });

const files = readdirSync(destination);
const wasm = files.filter((name) => name.endsWith('.wasm'));
console.log(
  `[mediapipe] copied ${files.length} runtime files (${wasm.length} .wasm) to assets/mediapipe/`,
);
