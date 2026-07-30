#!/usr/bin/env node
/**
 * Development server launcher.
 *
 * Starts the Vite dev server, waits for it to be ready, compiles the Electron main
 * process, then spawns Electron with VITE_DEV_SERVER_URL set.
 * Forwards child output and exits cleanly on SIGINT.
 */

import { spawn } from 'child_process';
import http from 'http';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = join(__dirname, '..');

// Check if the port is ready
async function waitForPort(port, maxAttempts = 60) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      await new Promise((resolve, reject) => {
        const req = http.get(`http://localhost:${port}`, { timeout: 1000 }, (res) => {
          resolve();
          req.destroy();
        });
        req.on('error', reject);
      });
      console.log(`[dev] Vite server ready on port ${port}`);
      return;
    } catch {
      // Port not ready yet
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error(`Vite server did not become ready after ${maxAttempts * 100}ms`);
}

// Track spawned processes so we can clean up on exit
const children = [];

function cleanup() {
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  process.exit(0);
}

process.on('SIGINT', cleanup);

// Start Vite dev server
console.log('[dev] Starting Vite server...');
const viteProcess = spawn('npx', ['vite'], {
  cwd: projectRoot,
  stdio: 'inherit',
});
children.push(viteProcess);

viteProcess.on('error', (err) => {
  console.error('[dev] Failed to start Vite:', err.message);
  cleanup();
});

viteProcess.on('exit', (code) => {
  if (code !== null && code !== 0) {
    console.error(`[dev] Vite exited with code ${code}`);
    cleanup();
  }
});

// Wait for Vite to be ready, then start the main process build
await waitForPort(5273);

console.log('[dev] Compiling Electron main process...');
const tscProcess = spawn('npx', ['tsc', '-p', 'tsconfig.main.json'], {
  cwd: projectRoot,
  stdio: 'inherit',
});
children.push(tscProcess);

tscProcess.on('error', (err) => {
  console.error('[dev] Failed to run tsc:', err.message);
  cleanup();
});

tscProcess.on('exit', (code) => {
  if (code !== 0) {
    console.error(`[dev] TypeScript compilation failed (code ${code})`);
    cleanup();
    return;
  }

  // Main process compiled; spawn Electron
  console.log('[dev] Starting Electron...');
  const electronProcess = spawn('npx', ['electron', 'dist/electron/main.js'], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: 'http://localhost:5273',
    },
  });
  children.push(electronProcess);

  electronProcess.on('error', (err) => {
    console.error('[dev] Failed to start Electron:', err.message);
    cleanup();
  });

  electronProcess.on('exit', () => {
    cleanup();
  });
});
