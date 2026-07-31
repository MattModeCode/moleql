import { readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PREFS_FILE_NAME = 'prefs.json';
const MAX_KEYS = 200;
const MAX_SIZE_KB = 256;

/**
 * Persists flat JSON preferences to disk with atomic writes (temp + rename),
 * mode 0o600, validation against __proto__/constructor/prototype, and
 * size caps. Corrupt files start from {} and log to stderr.
 */
export class Prefs {
  private data: Record<string, unknown> = {};
  private filePath: string;

  constructor(userDataDir: string) {
    this.filePath = join(userDataDir, PREFS_FILE_NAME);
    this.load();
  }

  private load(): void {
    try {
      const content = readFileSync(this.filePath, 'utf8');
      const parsed: unknown = JSON.parse(content);

      // A file holding an array, a string, or null parses fine and would then be
      // iterated as if it were settings, so the shape is checked, not assumed.
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        console.error(`[prefs] ${this.filePath} is not a settings object, starting fresh`);
        this.data = {};
        return;
      }

      // Rebuild key-by-key to prevent prototype pollution from a hand-edited file
      const rebuilt: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (!this.isDangerousKey(key)) {
          rebuilt[key] = value;
        }
      }
      this.data = rebuilt;
    } catch (cause) {
      // A missing file is simply a first run, and reporting it as a failure would
      // teach the user to ignore this channel. Anything else is worth saying.
      const missing = (cause as NodeJS.ErrnoException)?.code === 'ENOENT';
      if (!missing) console.error(`[prefs] could not read ${this.filePath}, starting fresh:`, cause);
      this.data = {};
    }
  }

  getAll(): Record<string, unknown> {
    return { ...this.data };
  }

  set(key: unknown, value: unknown): void {
    // Validate key type and length
    if (typeof key !== 'string') {
      throw new Error('Prefs key must be a string');
    }
    if (key.length === 0 || key.length > 128) {
      throw new Error('Prefs key must be 1–128 characters');
    }

    // Reject dangerous keys
    if (this.isDangerousKey(key)) {
      throw new Error(`Prefs key "${key}" is not allowed`);
    }

    // Check if adding this key would exceed the limit
    if (!this.data.hasOwnProperty(key) && Object.keys(this.data).length >= MAX_KEYS) {
      throw new Error(`Prefs: cannot exceed ${MAX_KEYS} keys`);
    }

    // Set the value
    this.data[key] = value;

    // Check total size before writing
    const serialized = JSON.stringify(this.data);
    const sizeKb = serialized.length / 1024;
    if (sizeKb > MAX_SIZE_KB) {
      // Rollback
      delete this.data[key];
      throw new Error(`Prefs: serialized size exceeds ${MAX_SIZE_KB} KB`);
    }

    // Atomic write: write to temp, then rename
    this.write(serialized);
  }

  /**
   * Drops every preference. Backs the Settings screen's reset button.
   *
   * Writes through the same atomic path as `set`, because a reset that only
   * emptied memory would reappear on the next launch. Saved molecules live in
   * their own file and are deliberately not touched: "reset settings" is not
   * "delete my work".
   */
  clear(): void {
    const previous = this.data;
    this.data = {};
    try {
      this.write(JSON.stringify(this.data));
    } catch (cause) {
      // Keep memory and disk agreeing: a failed write must not leave the
      // session believing it has been reset.
      this.data = previous;
      throw cause;
    }
  }

  /**
   * Write to a temp file, then rename over the real one.
   *
   * The rename is the whole point: it is atomic on POSIX, so a crash can leave
   * either the old file or the new one but never a half-written one. Writing the
   * destination directly — even after writing a temp copy — gives up that
   * guarantee and can leave settings truncated.
   */
  private write(serialized: string): void {
    const tempPath = `${this.filePath}.tmp`;
    try {
      writeFileSync(tempPath, serialized, { mode: 0o600 });
      renameSync(tempPath, this.filePath);
    } catch (cause) {
      // A failed write must not leave a stray temp file behind.
      try {
        unlinkSync(tempPath);
      } catch {
        // Already gone, or never created.
      }
      throw new Error(`Prefs: failed to write: ${String(cause)}`);
    }
  }

  private isDangerousKey(key: string): boolean {
    return key === '__proto__' || key === 'constructor' || key === 'prototype';
  }
}
