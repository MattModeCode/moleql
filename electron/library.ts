/**
 * Persists molecular graphs to disk, one JSON file per molecule.
 *
 * Stores the GRAPH, never the conformer (3D geometry). The conformer is
 * derived and lazy: caching it on disk would violate the project's rule.
 *
 * Validation is the point of this module, because save files are untrusted
 * input the moment a user hand-edits them. Every load reconstructs the data
 * type-by-type, bounds-checking coordinates and charges, verifying atom and
 * bond references, and rejecting any breach before it reaches the renderer.
 *
 * Filenames are sanitized to prevent directory traversal and other surprises;
 * corrupt JSON files are skipped by list() and reported clearly by load().
 */

import { readFileSync, renameSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import {
  err,
  ok,
  type LibraryEntry,
  type SavedMolecule,
  type StoredAtom,
  type StoredBond,
  type StoredGraph,
  type Result,
} from '../src/shared/protocol';

const MOLECULES_DIR = 'molecules';
const MAX_FILENAME_LENGTH = 128;
const MAX_PAYLOAD_KB = 512;
/** Ample for anything the app can put on the stage, but still a bound. */
const MAX_SMILES_LENGTH = 400;

/**
 * Locally persists molecular graphs under a userDataDir/molecules/ directory.
 * Each molecule is one .json file, named by sanitized user input.
 *
 * This class is a thin wrapper over POSIX file operations with one invariant:
 * a name that traverses the directory (contains `..'` or leading `/`) is
 * rejected, not sanitized into something surprising. The sanitization is a
 * safety net, not the primary defense.
 */
export class Library {
  private moleculesPath: string;

  constructor(userDataDir: string) {
    this.moleculesPath = join(userDataDir, MOLECULES_DIR);
    // Ensure the directory exists on startup
    try {
      mkdirSync(this.moleculesPath, { recursive: true });
    } catch (cause) {
      // If creation fails, it will be caught on the first write attempt
    }
  }

  /**
   * List all saved molecules, reading metadata only.
   * Corrupt files are silently skipped and logged to stderr, not returned.
   */
  async list(): Promise<Result<readonly LibraryEntry[]>> {
    try {
      const files = readdirSync(this.moleculesPath);
      const entries: LibraryEntry[] = [];

      for (const filename of files) {
        if (!filename.endsWith('.json')) continue;
        const path = join(this.moleculesPath, filename);
        try {
          const content = readFileSync(path, 'utf8');
          const parsed = JSON.parse(content) as unknown;
          const saved = this.validateSavedMolecule(parsed);
          if (!saved) continue;

          entries.push({
            name: saved.name,
            savedAt: saved.savedAt,
            atomCount: saved.graph.atoms.length,
            // Carried into the list so the library screen can tell a built
            // molecule from a saved compound without opening every file.
            canonicalSmiles: saved.canonicalSmiles ?? null,
          });
        } catch (cause) {
          // A single corrupt file must not make the whole library unreadable.
          // Log and move on — the human can fix it, or it is already unrecoverable.
          console.error(`[library] could not parse ${path}:`, cause);
        }
      }

      return ok(Object.freeze(entries));
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      return err(`could not list molecules: ${reason}`);
    }
  }

  /**
   * Save a new molecule or overwrite an existing one.
   * The name is sanitized; an unsafe name returns an error, not a surprise file.
   */
  async save(
    name: string,
    graph: StoredGraph,
    canonicalSmiles?: string | null,
  ): Promise<Result<void>> {
    // Sanitize the filename: no path separators, no traversal, length-capped
    const sanitized = this.sanitizeName(name);
    if (!sanitized.ok) return sanitized;

    // Untrusted at this boundary like everything else that crosses it.
    if (canonicalSmiles != null) {
      if (typeof canonicalSmiles !== 'string') {
        return err('canonical SMILES must be a string');
      }
      if (canonicalSmiles.length > MAX_SMILES_LENGTH) {
        return err(`canonical SMILES exceeds ${MAX_SMILES_LENGTH} characters`);
      }
    }

    // The graph arrives across an IPC boundary, so its shape is a claim rather
    // than a fact. This check has to come before the emptiness test below,
    // which is the first code here ever to read into it.
    if (graph === null || typeof graph !== 'object' || !Array.isArray(graph.atoms)) {
      return err('molecule has no atom list');
    }

    // An entry with no atoms and no SMILES could never be reloaded, so writing
    // it would only produce a library row that opens onto nothing.
    const smiles = typeof canonicalSmiles === 'string' ? canonicalSmiles.trim() : '';
    if (graph.atoms.length === 0 && smiles === '') {
      return err('nothing to save — the stage is empty');
    }

    const filename = `${sanitized.value}.json`;
    const filePath = join(this.moleculesPath, filename);

    // Verify the path is still under molecules/ after sanitizing and joining
    if (!filePath.startsWith(this.moleculesPath + '/')) {
      return err('name would escape the molecules directory');
    }

    const saved: SavedMolecule = {
      version: 2,
      name,
      savedAt: Date.now(),
      graph,
      // Omitted rather than written as null for a built molecule, so a file
      // says only what is true of it.
      ...(smiles === '' ? {} : { canonicalSmiles: smiles }),
    };

    const serialized = JSON.stringify(saved);
    const sizeKb = serialized.length / 1024;
    if (sizeKb > MAX_PAYLOAD_KB) {
      return err(`molecule too large (${Math.ceil(sizeKb)} KB exceeds ${MAX_PAYLOAD_KB} KB)`);
    }

    try {
      const tempPath = `${filePath}.tmp`;
      writeFileSync(tempPath, serialized, { mode: 0o600 });
      renameSync(tempPath, filePath);
      return ok(undefined);
    } catch (cause) {
      // Clean up any stray temp file
      try {
        rmSync(`${filePath}.tmp`, { force: true });
      } catch {
        // Already gone
      }
      const reason = cause instanceof Error ? cause.message : String(cause);
      return err(`could not save molecule: ${reason}`);
    }
  }

  /**
   * Load a saved molecule by name.
   * The name is sanitized the same way as save(); a corrupt or invalid
   * file is rejected with a readable error, never thrown.
   */
  async load(name: string): Promise<Result<SavedMolecule>> {
    const sanitized = this.sanitizeName(name);
    if (!sanitized.ok) return sanitized;

    const filename = `${sanitized.value}.json`;
    const filePath = join(this.moleculesPath, filename);

    if (!filePath.startsWith(this.moleculesPath + '/')) {
      return err('name would escape the molecules directory');
    }

    try {
      const content = readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(content) as unknown;
      const saved = this.validateSavedMolecule(parsed);
      if (!saved) {
        return err('molecule file has invalid structure');
      }
      return ok(saved);
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return err(`molecule "${name}" not found`);
      }
      const reason = cause instanceof Error ? cause.message : String(cause);
      return err(`could not load molecule: ${reason}`);
    }
  }

  /**
   * Remove a saved molecule by name.
   * The name is sanitized the same way as save() and load().
   */
  async remove(name: string): Promise<Result<void>> {
    const sanitized = this.sanitizeName(name);
    if (!sanitized.ok) return sanitized;

    const filename = `${sanitized.value}.json`;
    const filePath = join(this.moleculesPath, filename);

    if (!filePath.startsWith(this.moleculesPath + '/')) {
      return err('name would escape the molecules directory');
    }

    try {
      rmSync(filePath);
      return ok(undefined);
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return err(`molecule "${name}" not found`);
      }
      const reason = cause instanceof Error ? cause.message : String(cause);
      return err(`could not remove molecule: ${reason}`);
    }
  }

  /**
   * Validate a parsed molecule structure.
   * Returns the structure if valid, null if any field is missing or wrong.
   * Never throws: a bad load is a normal outcome, not an exceptional one.
   */
  private validateSavedMolecule(parsed: unknown): SavedMolecule | null {
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    const obj = parsed as Record<string, unknown>;

    // Version 1 predates SMILES-only saves and is still perfectly readable.
    // Rejecting it would hide somebody's existing library behind a format bump.
    if (obj.version !== 1 && obj.version !== 2) return null;
    if (typeof obj.name !== 'string' || obj.name.trim() === '') return null;
    if (typeof obj.savedAt !== 'number' || !Number.isFinite(obj.savedAt)) return null;

    // Validate the graph
    const graphResult = this.validateStoredGraph(obj.graph);
    if (!graphResult) return null;

    // A hand-edited file could carry anything here, and a bad value must not
    // become a structure request later.
    const smiles = obj.canonicalSmiles;
    const validSmiles =
      typeof smiles === 'string' && smiles.trim() !== '' && smiles.length <= MAX_SMILES_LENGTH
        ? smiles.trim()
        : null;

    return {
      version: obj.version as 1 | 2,
      name: obj.name as string,
      savedAt: obj.savedAt as number,
      graph: graphResult,
      canonicalSmiles: validSmiles,
    };
  }

  /**
   * Validate a stored graph structure completely.
   * Every atom and bond is checked; any inconsistency returns null.
   */
  private validateStoredGraph(graph: unknown): StoredGraph | null {
    if (graph === null || typeof graph !== 'object' || Array.isArray(graph)) {
      return null;
    }

    const obj = graph as Record<string, unknown>;

    // Check atoms array
    if (!Array.isArray(obj.atoms)) return null;
    const atoms = obj.atoms as readonly unknown[];

    const atomMap = new Set<string>();
    const validatedAtoms: StoredAtom[] = [];

    for (const atom of atoms) {
      if (atom === null || typeof atom !== 'object' || Array.isArray(atom)) {
        return null;
      }

      const a = atom as Record<string, unknown>;

      // Validate atom fields
      if (typeof a.id !== 'string' || a.id.trim() === '') return null;
      if (typeof a.element !== 'string' || a.element.length < 1 || a.element.length > 2) {
        return null;
      }
      if (!this.isPlausibleElement(a.element)) return null;

      if (typeof a.x !== 'number' || !Number.isFinite(a.x)) return null;
      if (typeof a.y !== 'number' || !Number.isFinite(a.y)) return null;
      if (typeof a.z !== 'number' || !Number.isFinite(a.z)) return null;

      if (typeof a.charge !== 'number' || !Number.isFinite(a.charge)) return null;

      // Check for duplicate IDs
      if (atomMap.has(a.id as string)) return null;
      atomMap.add(a.id as string);

      validatedAtoms.push({
        id: a.id as string,
        element: a.element as string,
        x: a.x as number,
        y: a.y as number,
        z: a.z as number,
        charge: a.charge as number,
      });
    }

    // Check bonds array
    if (!Array.isArray(obj.bonds)) return null;
    const bonds = obj.bonds as readonly unknown[];
    const validatedBonds: StoredBond[] = [];

    for (const bond of bonds) {
      if (bond === null || typeof bond !== 'object' || Array.isArray(bond)) {
        return null;
      }

      const b = bond as Record<string, unknown>;

      if (typeof b.id !== 'string' || b.id.trim() === '') return null;
      if (typeof b.a !== 'string' || b.a.trim() === '') return null;
      if (typeof b.b !== 'string' || b.b.trim() === '') return null;

      // Validate bond order
      if (typeof b.order !== 'number' || ![1, 2, 3].includes(b.order as number)) {
        return null;
      }

      // Validate that bond endpoints exist
      if (!atomMap.has(b.a as string)) {
        return null;
      }
      if (!atomMap.has(b.b as string)) {
        return null;
      }

      validatedBonds.push({
        id: b.id as string,
        a: b.a as string,
        b: b.b as string,
        order: b.order as 1 | 2 | 3,
      });
    }

    // Check seq
    if (typeof obj.seq !== 'number' || obj.seq < 0 || !Number.isInteger(obj.seq)) {
      return null;
    }

    return {
      atoms: Object.freeze(validatedAtoms),
      bonds: Object.freeze(validatedBonds),
      seq: obj.seq as number,
    };
  }

  /**
   * Heuristic element validation: 1-2 chars, capital then optional lowercase.
   * We cannot import the real element table (tsconfig boundary), so this is
   * a shape check only. The chemistry layer downstream will reject genuinely
   * unknown elements and user-defined symbols.
   */
  private isPlausibleElement(symbol: string): boolean {
    if (symbol.length < 1 || symbol.length > 2) return false;
    const first = symbol.charCodeAt(0);
    if (first < 65 || first > 90) return false; // Not A-Z
    if (symbol.length === 2) {
      const second = symbol.charCodeAt(1);
      if (second < 97 || second > 122) return false; // Not a-z
    }
    return true;
  }

  /**
   * Sanitize a name into a safe filename.
   * A name that traverses the directory (contains `..`, starts with `/`, etc.)
   * is rejected, not sanitized into something surprising.
   * The name is trimmed, length-capped, and whitespace normalized.
   */
  private sanitizeName(name: string): Result<string> {
    if (typeof name !== 'string') {
      return err('name must be a string');
    }

    const trimmed = name.trim();
    if (trimmed === '') {
      return err('name cannot be empty');
    }

    if (trimmed.length > MAX_FILENAME_LENGTH) {
      return err(`name exceeds ${MAX_FILENAME_LENGTH} characters`);
    }

    // Reject path separators, dots, and traversal patterns
    if (
      trimmed.includes('/') ||
      trimmed.includes('\\') ||
      trimmed.includes('..') ||
      trimmed.includes('\0') ||
      trimmed.startsWith('.')
    ) {
      return err('name contains invalid characters or traversal patterns');
    }

    // Reject strings that normalize to empty
    const safe = basename(trimmed);
    if (safe === '' || safe === '.' || safe === '..') {
      return err('name is not safe as a filename');
    }

    return ok(safe);
  }
}
