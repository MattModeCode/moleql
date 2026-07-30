#!/usr/bin/env node
/**
 * Fetch MediaPipe's hand_landmarker.task model.
 *
 * Downloads from https://storage.googleapis.com/mediapipe-models/... to assets/models/.
 * Skips download if the file exists and is non-trivially sized.
 * Runs from postinstall, so must never fail the install: exits 0 on network errors
 * after printing a clear warning.
 * Verifies the download by using a temp file and rename, so an interrupted download
 * cannot leave a corrupt model.
 */

import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');
const assetsDir = path.join(projectRoot, 'assets', 'models');
const modelFile = path.join(assetsDir, 'hand_landmarker.task');
const tempFile = path.join(assetsDir, 'hand_landmarker.task.tmp');

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const MIN_SIZE = 1000000; // 1 MB

// Ensure assets/models directory exists
if (!fs.existsSync(assetsDir)) {
  fs.mkdirSync(assetsDir, { recursive: true });
}

// Check if we already have a good model
if (fs.existsSync(modelFile)) {
  const stats = fs.statSync(modelFile);
  if (stats.size > MIN_SIZE) {
    console.log('[fetch-model] hand_landmarker.task already exists');
    process.exit(0);
  }
}

console.log('[fetch-model] Downloading hand_landmarker.task...');

// Download to a temp file
https
  .get(MODEL_URL, (response) => {
    if (response.statusCode !== 200) {
      console.warn(`[fetch-model] WARNING: HTTP ${response.statusCode} downloading model`);
      console.warn('[fetch-model] Hand gesture tracking will be unavailable.');
      console.warn('[fetch-model] Run `npm run fetch:model` manually to retry.');
      process.exit(0); // Exit 0 to not fail the install
    }

    const writeStream = fs.createWriteStream(tempFile);

    response.pipe(writeStream);

    writeStream.on('finish', () => {
      const stats = fs.statSync(tempFile);
      if (stats.size < MIN_SIZE) {
        console.warn('[fetch-model] WARNING: Downloaded file is too small (corrupt or incomplete)');
        console.warn('[fetch-model] Hand gesture tracking will be unavailable.');
        console.warn('[fetch-model] Run `npm run fetch:model` manually to retry.');
        fs.unlinkSync(tempFile);
        process.exit(0); // Exit 0 to not fail the install
      }

      // Rename temp file to final location
      fs.renameSync(tempFile, modelFile);
      console.log(`[fetch-model] Downloaded ${stats.size} bytes to ${modelFile}`);
      process.exit(0);
    });

    writeStream.on('error', (err) => {
      console.warn(`[fetch-model] WARNING: Write error: ${err.message}`);
      console.warn('[fetch-model] Hand gesture tracking will be unavailable.');
      console.warn('[fetch-model] Run `npm run fetch:model` manually to retry.');
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
      process.exit(0); // Exit 0 to not fail the install
    });
  })
  .on('error', (err) => {
    console.warn(`[fetch-model] WARNING: Network error: ${err.message}`);
    console.warn('[fetch-model] Hand gesture tracking will be unavailable.');
    console.warn('[fetch-model] Run `npm run fetch:model` manually to retry.');
    if (fs.existsSync(tempFile)) {
      fs.unlinkSync(tempFile);
    }
    process.exit(0); // Exit 0 to not fail the install
  });
