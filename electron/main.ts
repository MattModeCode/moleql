import { ipcMain, app, BrowserWindow, session, shell, type IpcMainInvokeEvent } from 'electron';
import { writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { Sidecar, resolvePaths } from './sidecar';
import { PubChemClient } from './pubchem';
import { FormulaSearch } from './pubchem-formula';
import { Prefs } from './prefs';
import { Library } from './library';
import {
  type Result,
  type StructureInput,
  type Analysis,
  type BondAngles,
  type Conformer,
  type ComputedDescriptors,
  type FormulaResults,
  type NameResults,
  type Identity,
  type LibraryEntry,
  type Predictions,
  type SavedMolecule,
  type StereoInfo,
  type StoredGraph,
  type VseprShapes,
  ok,
  err,
} from '../src/shared/protocol';

let mainWindow: BrowserWindow | null = null;
let sidecar: Sidecar | null = null;
let pubchem: PubChemClient | null = null;
let formulaSearch: FormulaSearch | null = null;
let prefs: Prefs | null = null;
let library: Library | null = null;

const STRUCTURE_INPUT_MAX_MOLBLOCK = 512 * 1024; // 512 KB
const STRUCTURE_INPUT_MAX_SMILES = 4096; // 4 KB
/**
 * Upper bound on how many formula hits the renderer may ask for. The PRD's own
 * argument applies: a formula's isomer space can be enormous, so the answer is
 * always a disclosed sample rather than an unbounded list.
 */
const MAX_FORMULA_CAP = 100;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    backgroundColor: '#1a1a1a',
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools();
  } else {
    // Production: load from dist/index.html relative to app root
    const appRoot = path.join(__dirname, '..', '..');
    const rendererPath = path.join(appRoot, 'dist', 'index.html');
    mainWindow.loadFile(rendererPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (process.env.MOLEQL_SMOKE) attachSmokeCheck(mainWindow);
}

/**
 * `npm run smoke`: boot the real app, watch the renderer, and exit non-zero if
 * anything failed.
 *
 * The unit suites cannot see a preload that failed to load, a CSP that blocked
 * the stylesheet, or an IPC channel nobody registered — the window just comes up
 * wrong. This turns that class of failure into a build-breaking exit code.
 */
function attachSmokeCheck(window: BrowserWindow): void {
  const problems: string[] = [];

  window.webContents.on('console-message', (details) => {
    if (details.level === 'error') problems.push(`console: ${details.message}`);
  });
  window.webContents.on('preload-error', (_event, preloadPath, error) => {
    problems.push(`preload ${preloadPath}: ${error.message}`);
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    problems.push(`renderer gone: ${details.reason}`);
  });
  window.webContents.on('did-fail-load', (_event, code, description) => {
    problems.push(`load failed (${code}): ${description}`);
  });

  const settleFor = (ms: number) => new Promise((resume) => setTimeout(resume, ms));

  const finish = async (): Promise<void> => {
    try {
      // A screenshot is the only way to catch a molecule that "loaded"
      // successfully into an empty viewport.
      const image = await window.webContents.capturePage();
      const target = path.join(__dirname, '..', '..', 'dist', 'smoke.png');
      writeFileSync(target, image.toPNG());
      console.log(`[smoke] captured ${target}`);
    } catch (cause) {
      problems.push(`screenshot failed: ${String(cause)}`);
    }
    for (const problem of problems) console.error('[smoke]', problem);
    console.log(
      problems.length === 0
        ? '[smoke] renderer booted with no errors'
        : `[smoke] ${problems.length} problem(s) found`,
    );
    app.exit(problems.length === 0 ? 0 : 1);
  };

  window.webContents.once('did-finish-load', () => {
    void (async () => {
      // Long enough for boot to finish its async work: preferences, the chemistry
      // handshake, and the first preset's geometry solve.
      await settleFor(6000);
      // MOLEQL_SMOKE=panel also captures the detail screen, which starts closed
      // and so never appears otherwise. Its three honesty tiers are worth being
      // able to look at.
      if (process.env.MOLEQL_SMOKE === 'panel') {
        await window.webContents.executeJavaScript(
          "document.getElementById('panel-toggle')?.click(), true",
        );
        await settleFor(2500);
      }
      // MOLEQL_SMOKE=overlays switches both overlays on. They start off, so the
      // one thing they can get wrong — labels large enough to bury the molecule
      // they annotate — is invisible to every other smoke run.
      if (process.env.MOLEQL_SMOKE === 'overlays') {
        await window.webContents.executeJavaScript(
          `for (const id of ['overlay-bond-angles', 'overlay-vsepr', 'overlay-lone-pairs']) {
             const box = document.getElementById(id);
             if (box && !box.checked) { box.checked = true; box.dispatchEvent(new Event('change')); }
           }
           true`,
        );
        await settleFor(3500);
      }
      // MOLEQL_SMOKE=rotate spins the molecule half a turn and captures it
      // mid-rotation. Auto-rotate is a pure spin about the camera's pivot, so a
      // molecule that is properly centred stays put and one that is not swings
      // across the viewport — which is the difference a still screenshot of a
      // stationary scene cannot show.
      // panmouse pans, then rotates with the mouse rather than the turntable.
      // NGL binds left-drag straight to its own trackball, so this is the one
      // rotation path that never enters the viewer unless it is rebound.
      if (process.env.MOLEQL_SMOKE === 'panmouse') {
        await window.webContents.executeJavaScript(
          `(() => {
             const canvas = document.querySelector('#viewport canvas');
             const fire = (type, x, y, button) => canvas.dispatchEvent(new MouseEvent(type, {
               clientX: x, clientY: y, button, buttons: button === 2 ? 2 : 1,
               bubbles: true, cancelable: true,
             }));
             const x0 = canvas.getBoundingClientRect().left + 300;
             const y0 = 400;
             fire('mousedown', x0, y0, 2);
             for (let i = 1; i <= 12; i += 1) fire('mousemove', x0 - i * 14, y0 - i * 6, 2);
             fire('mouseup', x0 - 168, y0 - 72, 2);
             // Now a left-drag: a half turn or so of mouse rotation.
             fire('mousedown', x0, y0, 0);
             for (let i = 1; i <= 20; i += 1) fire('mousemove', x0 + i * 6, y0, 0);
             fire('mouseup', x0 + 120, y0, 0);
           })(), true`,
        );
        await settleFor(1200);
      }
      if (process.env.MOLEQL_SMOKE === 'rotate' || process.env.MOLEQL_SMOKE === 'panrotate') {
        // panrotate drags the molecule off the pivot first. That is the case
        // that was broken: rotation orbits the viewport centre, so a panned
        // molecule swings along an arc instead of turning in place.
        if (process.env.MOLEQL_SMOKE === 'panrotate') {
          // Real DOM events on the canvas: NGL's MouseObserver listens there,
          // and OS-level synthesized input did not reach it.
          await window.webContents.executeJavaScript(
            `(() => {
               const canvas = document.querySelector('#viewport canvas');
               const fire = (type, x, y) => canvas.dispatchEvent(new MouseEvent(type, {
                 clientX: x, clientY: y, button: 2, buttons: 2,
                 bubbles: true, cancelable: true,
               }));
               const x0 = canvas.getBoundingClientRect().left + 300;
               const y0 = 400;
               fire('mousedown', x0, y0);
               for (let i = 1; i <= 12; i += 1) fire('mousemove', x0 - i * 14, y0 - i * 6);
               fire('mouseup', x0 - 168, y0 - 72);
             })(), true`,
          );
          await settleFor(800);
        }
        await window.webContents.executeJavaScript(
          `(() => {
             const speed = document.getElementById('autorotate-speed');
             speed.value = '60';
             speed.dispatchEvent(new Event('input'));
             const box = document.getElementById('autorotate-enabled');
             if (!box.checked) { box.checked = true; box.dispatchEvent(new Event('change')); }
           })(), true`,
        );
        // Five of these seconds are the idle delay before the turntable starts.
        await settleFor(8000);
      }
      await finish();
    })();
  });
}

function setupCSP(): void {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;

  // Build CSP header
  let cspHeader = `
    default-src 'self';
    script-src 'self' 'wasm-unsafe-eval';
    img-src 'self' data: blob:;
    media-src 'self' blob:;
    connect-src 'self' blob: data:;
    worker-src 'self' blob:;
    object-src 'none';
    frame-src 'none'
  `;

  // Dev allows Vite server and unsafe-inline styles for HMR
  if (devServerUrl) {
    const viteOrigin = new URL(devServerUrl).origin;
    cspHeader = cspHeader.replace('default-src', `default-src 'self' ${viteOrigin}`);
    cspHeader = cspHeader.replace("script-src 'self'", `script-src 'self' ${viteOrigin}`);
    // Dev allows unsafe-inline for styles (HMR injects style tags)
    cspHeader = cspHeader.replace('img-src', "style-src 'self' 'unsafe-inline';\n    img-src");
    cspHeader = cspHeader.replace(
      'connect-src',
      `connect-src 'self' ${viteOrigin} ws: blob: data:`,
    );
  }

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [cspHeader],
      },
    });
  });
}

function setupPermissions(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    // Allow only media permission (camera)
    if (permission === 'media') {
      callback(true);
    } else {
      callback(false);
    }
  });

  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'media';
  });
}

/**
 * The only external link the app has any business opening: the attribution link
 * in the retrieved tier of the property panel. Everything else is refused, so a
 * compromised renderer cannot use the shell as an arbitrary URL opener.
 */
const ATTRIBUTION_HOST = 'pubchem.ncbi.nlm.nih.gov';

function isSameOriginAsApp(url: string): boolean {
  const appUrl = mainWindow?.webContents.getURL();
  if (!appUrl) return false; // Cannot verify, so do not permit.
  try {
    return new URL(url).origin === new URL(appUrl).origin;
  } catch {
    // An unparseable URL is not the app's own origin.
    return false;
  }
}

function isAttributionLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === ATTRIBUTION_HOST;
  } catch {
    return false;
  }
}

function setupNavigation(): void {
  if (!mainWindow) return;

  // Both handlers fail CLOSED: anything not provably the app's own origin is
  // denied, including a URL that will not parse.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSameOriginAsApp(url)) return { action: 'allow' };
    if (isAttributionLink(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isSameOriginAsApp(url)) event.preventDefault();
  });
}

function validateStructureInput(input: unknown): Result<StructureInput> {
  if (typeof input !== 'object' || input === null) {
    return err('StructureInput must be an object');
  }

  const obj = input as Record<string, unknown>;
  const result: StructureInput = {};

  if (obj.molblock !== undefined) {
    if (typeof obj.molblock !== 'string') {
      return err('molblock must be a string');
    }
    if (obj.molblock.length > STRUCTURE_INPUT_MAX_MOLBLOCK) {
      return err(`molblock exceeds ${STRUCTURE_INPUT_MAX_MOLBLOCK} bytes`);
    }
    result.molblock = obj.molblock;
  }

  if (obj.smiles !== undefined) {
    if (typeof obj.smiles !== 'string') {
      return err('smiles must be a string');
    }
    if (obj.smiles.length > STRUCTURE_INPUT_MAX_SMILES) {
      return err(`smiles exceeds ${STRUCTURE_INPUT_MAX_SMILES} characters`);
    }
    result.smiles = obj.smiles;
  }

  if (obj.addHs !== undefined) {
    if (typeof obj.addHs !== 'boolean') {
      return err('addHs must be a boolean');
    }
    result.addHs = obj.addHs;
  }

  if (!result.molblock && !result.smiles) {
    return err('StructureInput must have molblock or smiles');
  }

  return ok(result);
}

function setupIPC(): void {
  ipcMain.handle('chem:info', async (): Promise<Result<{ rdkitVersion: string; protocolVersion: number }>> => {
    if (!sidecar) return err('Chemistry engine not initialized');
    return sidecar.request('ping');
  });

  ipcMain.handle(
    'chem:analyze',
    async (_event: IpcMainInvokeEvent, input: unknown): Promise<Result<Analysis>> => {
      if (!sidecar) return err('Chemistry engine not initialized');

      const validated = validateStructureInput(input);
      if (!validated.ok) return validated;

      return sidecar.request<Analysis>('analyze', validated.value as Record<string, unknown>);
    },
  );

  ipcMain.handle(
    'chem:conformer',
    async (_event: IpcMainInvokeEvent, input: unknown): Promise<Result<Conformer>> => {
      if (!sidecar) return err('Chemistry engine not initialized');

      const validated = validateStructureInput(input);
      if (!validated.ok) return validated;

      return sidecar.request<Conformer>('conformer', validated.value as Record<string, unknown>);
    },
  );

  ipcMain.handle(
    'chem:descriptors',
    async (_event: IpcMainInvokeEvent, input: unknown): Promise<Result<ComputedDescriptors>> => {
      if (!sidecar) return err('Chemistry engine not initialized');

      const validated = validateStructureInput(input);
      if (!validated.ok) return validated;

      return sidecar.request<ComputedDescriptors>('descriptors', validated.value as Record<string, unknown>);
    },
  );

  ipcMain.handle(
    'chem:angles',
    async (_event: IpcMainInvokeEvent, input: unknown): Promise<Result<BondAngles>> => {
      if (!sidecar) return err('Chemistry engine not initialized');

      const validated = validateStructureInput(input);
      if (!validated.ok) return validated;

      return sidecar.request<BondAngles>('angles', validated.value as Record<string, unknown>);
    },
  );

  ipcMain.handle(
    'chem:vsepr',
    async (_event: IpcMainInvokeEvent, input: unknown): Promise<Result<VseprShapes>> => {
      if (!sidecar) return err('Chemistry engine not initialized');

      const validated = validateStructureInput(input);
      if (!validated.ok) return validated;

      return sidecar.request<VseprShapes>('vsepr', validated.value as Record<string, unknown>);
    },
  );

  ipcMain.handle(
    'chem:stereo',
    async (_event: IpcMainInvokeEvent, input: unknown): Promise<Result<StereoInfo>> => {
      if (!sidecar) return err('Chemistry engine not initialized');

      const validated = validateStructureInput(input);
      if (!validated.ok) return validated;

      // `compareTo` rides alongside the structure and is validated separately,
      // because the structure validator deliberately knows nothing about it.
      const payload: Record<string, unknown> = { ...validated.value };
      const compareTo = (input as { compareTo?: unknown }).compareTo;
      if (compareTo !== undefined) {
        if (typeof compareTo !== 'string') return err('compareTo must be a SMILES string');
        payload.compareTo = compareTo;
      }

      return sidecar.request<StereoInfo>('stereo', payload);
    },
  );

  ipcMain.handle(
    'chem:predict',
    async (_event: IpcMainInvokeEvent, input: unknown): Promise<Result<Predictions>> => {
      if (!sidecar) return err('Chemistry engine not initialized');

      const validated = validateStructureInput(input);
      if (!validated.ok) return validated;

      return sidecar.request<Predictions>('predict', validated.value as Record<string, unknown>);
    },
  );

  ipcMain.handle(
    'identify',
    async (_event: IpcMainInvokeEvent, smiles: unknown): Promise<Result<Identity | null>> => {
      if (!pubchem) return err('PubChem client not initialized');

      if (typeof smiles !== 'string') {
        return err('SMILES must be a string');
      }

      return pubchem.identify(smiles);
    },
  );

  ipcMain.handle(
    'searchFormula',
    async (
      _event: IpcMainInvokeEvent,
      formula: unknown,
      cap: unknown,
    ): Promise<Result<FormulaResults>> => {
      if (!formulaSearch) return err('Formula search not initialized');

      if (typeof formula !== 'string') return err('Formula must be a string');
      if (typeof cap !== 'number' || !Number.isInteger(cap) || cap < 1 || cap > MAX_FORMULA_CAP) {
        return err(`Cap must be a whole number between 1 and ${MAX_FORMULA_CAP}`);
      }

      return formulaSearch.search(formula, cap);
    },
  );

  ipcMain.handle(
    'searchName',
    async (
      _event: IpcMainInvokeEvent,
      name: unknown,
      cap: unknown,
    ): Promise<Result<NameResults>> => {
      if (!formulaSearch) return err('Compound search not initialized');

      if (typeof name !== 'string') return err('Name must be a string');
      if (typeof cap !== 'number' || !Number.isInteger(cap) || cap < 1 || cap > MAX_FORMULA_CAP) {
        return err(`Cap must be a whole number between 1 and ${MAX_FORMULA_CAP}`);
      }

      return formulaSearch.searchName(name, cap);
    },
  );

  ipcMain.handle('library:list', async (): Promise<Result<readonly LibraryEntry[]>> => {
    if (!library) return err('Library not initialized');
    return library.list();
  });

  ipcMain.handle(
    'library:save',
    async (
      _event: IpcMainInvokeEvent,
      name: unknown,
      graph: unknown,
      canonicalSmiles: unknown,
    ): Promise<Result<void>> => {
      if (!library) return err('Library not initialized');
      if (typeof name !== 'string') return err('Name must be a string');
      if (graph === null || typeof graph !== 'object') return err('Graph must be an object');
      if (canonicalSmiles != null && typeof canonicalSmiles !== 'string') {
        return err('Canonical SMILES must be a string');
      }
      // The library validates the graph's contents itself; a save file is
      // untrusted input the moment it reaches disk.
      return library.save(name, graph as StoredGraph, canonicalSmiles ?? null);
    },
  );

  ipcMain.handle(
    'library:load',
    async (_event: IpcMainInvokeEvent, name: unknown): Promise<Result<SavedMolecule>> => {
      if (!library) return err('Library not initialized');
      if (typeof name !== 'string') return err('Name must be a string');
      return library.load(name);
    },
  );

  ipcMain.handle(
    'library:remove',
    async (_event: IpcMainInvokeEvent, name: unknown): Promise<Result<void>> => {
      if (!library) return err('Library not initialized');
      if (typeof name !== 'string') return err('Name must be a string');
      return library.remove(name);
    },
  );

  ipcMain.handle(
    'prefs:getAll',
    async (): Promise<Record<string, unknown>> => {
      if (!prefs) return {};
      return prefs.getAll();
    },
  );

  ipcMain.handle(
    'prefs:set',
    async (_event: IpcMainInvokeEvent, key: unknown, value: unknown): Promise<void> => {
      if (!prefs) throw new Error('Prefs not initialized');

      try {
        prefs.set(key, value);
      } catch (cause) {
        throw new Error(cause instanceof Error ? cause.message : String(cause));
      }
    },
  );

  ipcMain.handle('prefs:clear', async (): Promise<void> => {
    if (!prefs) throw new Error('Prefs not initialized');

    try {
      prefs.clear();
    } catch (cause) {
      throw new Error(cause instanceof Error ? cause.message : String(cause));
    }
  });
}

async function initializeSidecar(): Promise<void> {
  const appRoot = path.join(__dirname, '..', '..');
  const paths = resolvePaths(appRoot, process.resourcesPath);
  sidecar = new Sidecar(paths);

  // Warm start, so the first molecule does not pay RDKit's import cost. A failure
  // here is reported but does NOT discard the supervisor: it owns its own restart
  // budget, and throwing the instance away would turn one transient failure into a
  // permanently dead chemistry engine for the rest of the session.
  const info = await sidecar.request('ping');
  if (!info.ok) console.error('[main] chemistry engine did not answer its first ping:', info.error);
}

async function initializeServices(): Promise<void> {
  pubchem = new PubChemClient();
  formulaSearch = new FormulaSearch();

  const userDataDir = app.getPath('userData');
  prefs = new Prefs(userDataDir);
  library = new Library(userDataDir);

  await initializeSidecar();
}

app.on('ready', async () => {
  setupCSP();
  setupPermissions();

  createWindow();
  setupNavigation();
  setupIPC();

  try {
    await initializeServices();
  } catch (cause) {
    console.error('[main] Failed to initialize services:', cause);
    // App continues with degraded functionality rather than crashing
  }
});

app.on('window-all-closed', () => {
  // On macOS, apps stay active until explicitly quit
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});

app.on('will-quit', () => {
  if (sidecar) {
    sidecar.dispose();
    sidecar = null;
  }
});

// Handle any unhandled exceptions to prevent crash-on-startup
process.on('uncaughtException', (error) => {
  console.error('[main] Uncaught exception:', error);
});
