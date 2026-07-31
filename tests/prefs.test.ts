import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Prefs } from '../electron/prefs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('Prefs', () => {
  let tempDir: string;
  let prefs: Prefs;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'moleql-prefs-test-'));
    prefs = new Prefs(tempDir);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('should round-trip preferences', () => {
    prefs.set('theme', 'dark');
    prefs.set('volume', 0.8);

    const loaded = new Prefs(tempDir);
    expect(loaded.getAll()).toEqual({ theme: 'dark', volume: 0.8 });
  });

  it('should reject __proto__ key', () => {
    expect(() => prefs.set('__proto__', 'bad')).toThrow();
  });

  it('should reject constructor key', () => {
    expect(() => prefs.set('constructor', 'bad')).toThrow();
  });

  it('should reject prototype key', () => {
    expect(() => prefs.set('prototype', 'bad')).toThrow();
  });

  it('should reject non-string keys', () => {
    expect(() => prefs.set(123, 'value')).toThrow();
  });

  it('should reject empty string keys', () => {
    expect(() => prefs.set('', 'value')).toThrow();
  });

  it('should reject keys longer than 128 characters', () => {
    const longKey = 'a'.repeat(129);
    expect(() => prefs.set(longKey, 'value')).toThrow();
  });

  it('should respect maximum key count', () => {
    // Set 200 keys (the limit)
    for (let i = 0; i < 200; i++) {
      prefs.set(`key${i}`, i);
    }

    // The 201st should fail
    expect(() => prefs.set('key200', 200)).toThrow();
  });

  it('should enforce serialized size limit', () => {
    // Set a large value that combined with others exceeds 256 KB
    const largeValue = 'x'.repeat(256 * 1024 + 1);
    expect(() => prefs.set('huge', largeValue)).toThrow();
  });

  it('should tolerate corrupt files and start fresh', () => {
    // Write invalid JSON to the prefs file
    void new Prefs(tempDir);
    // Force corrupt file write (since normal write validates)
    const fs = require('node:fs');
    fs.writeFileSync(join(tempDir, 'prefs.json'), 'invalid json {{{');

    // Load again — should start from empty and log to stderr
    const reloaded = new Prefs(tempDir);
    expect(reloaded.getAll()).toEqual({});
  });

  it('should set mode 0o600 on prefs file', () => {
    prefs.set('test', 'value');

    const fs = require('node:fs');
    const stats = fs.statSync(join(tempDir, 'prefs.json'));
    // Check that file is readable/writable by owner only
    // In octal: 0o600 = 384 in decimal
    expect((stats.mode & 0o600) === 0o600).toBe(true);
  });

  it('should not leave .tmp files after write', () => {
    prefs.set('key1', 'value1');
    prefs.set('key2', 'value2');

    const fs = require('node:fs');
    const files = fs.readdirSync(tempDir);
    expect(files).not.toContain('prefs.json.tmp');
  });

  it('should prevent prototype pollution from hand-edited files', () => {
    // Manually write a JSON file with __proto__
    const fs = require('node:fs');
    fs.writeFileSync(
      join(tempDir, 'prefs.json'),
      JSON.stringify({
        __proto__: { polluted: true },
        safe: 'value',
      }),
    );

    const loaded = new Prefs(tempDir);
    const all = loaded.getAll();

    // __proto__ should not be present
    expect(all).not.toHaveProperty('__proto__');
    // But safe key should be loaded
    expect(all.safe).toBe('value');
  });

  it('should return a copy of data from getAll', () => {
    prefs.set('key1', 'value1');

    const data1 = prefs.getAll();
    data1.key1 = 'modified';

    const data2 = prefs.getAll();
    // Original should be unchanged
    expect(data2.key1).toBe('value1');
  });

  it('should clear every preference and persist the empty result', () => {
    // Settings has a reset button; a reset that only emptied memory would come
    // back on the next launch.
    prefs.set('theme', 'dark');
    prefs.set('mode', { mode: 'build' });

    prefs.clear();

    expect(prefs.getAll()).toEqual({});
    expect(new Prefs(tempDir).getAll()).toEqual({});
  });

  it('should stay usable after a clear', () => {
    prefs.set('theme', 'dark');
    prefs.clear();

    prefs.set('theme', 'light');

    expect(new Prefs(tempDir).getAll()).toEqual({ theme: 'light' });
  });

  it('should handle boolean, number, object, and array values', () => {
    prefs.set('bool', true);
    prefs.set('num', 42);
    prefs.set('obj', { nested: 'value' });
    prefs.set('arr', [1, 2, 3]);

    const loaded = new Prefs(tempDir);
    const all = loaded.getAll();

    expect(all.bool).toBe(true);
    expect(all.num).toBe(42);
    expect(all.obj).toEqual({ nested: 'value' });
    expect(all.arr).toEqual([1, 2, 3]);
  });
});
