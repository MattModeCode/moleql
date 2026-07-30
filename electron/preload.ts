import { contextBridge, ipcRenderer } from 'electron';
import type {
  MoleQLApi,
  StructureInput,
  Analysis,
  BondAngles,
  Conformer,
  ComputedDescriptors,
  FormulaResults,
  Identity,
  LibraryEntry,
  Predictions,
  Result,
  SavedMolecule,
  StereoInfo,
  StoredGraph,
  VseprShapes,
} from '../src/shared/protocol';

const api: MoleQLApi = {
  chem: {
    async info(): Promise<Result<{ rdkitVersion: string; protocolVersion: number }>> {
      return ipcRenderer.invoke('chem:info');
    },
    async analyze(input: StructureInput): Promise<Result<Analysis>> {
      return ipcRenderer.invoke('chem:analyze', input);
    },
    async conformer(input: StructureInput): Promise<Result<Conformer>> {
      return ipcRenderer.invoke('chem:conformer', input);
    },
    async descriptors(input: StructureInput): Promise<Result<ComputedDescriptors>> {
      return ipcRenderer.invoke('chem:descriptors', input);
    },
    async angles(input: StructureInput): Promise<Result<BondAngles>> {
      return ipcRenderer.invoke('chem:angles', input);
    },
    async vsepr(input: StructureInput): Promise<Result<VseprShapes>> {
      return ipcRenderer.invoke('chem:vsepr', input);
    },
    async stereo(input: StructureInput & { compareTo?: string }): Promise<Result<StereoInfo>> {
      return ipcRenderer.invoke('chem:stereo', input);
    },
    async predict(input: StructureInput): Promise<Result<Predictions>> {
      return ipcRenderer.invoke('chem:predict', input);
    },
  },
  async identify(smiles: string): Promise<Result<Identity | null>> {
    return ipcRenderer.invoke('identify', smiles);
  },
  async searchFormula(formula: string, cap: number): Promise<Result<FormulaResults>> {
    return ipcRenderer.invoke('searchFormula', formula, cap);
  },
  library: {
    async list(): Promise<Result<readonly LibraryEntry[]>> {
      return ipcRenderer.invoke('library:list');
    },
    async save(name: string, graph: StoredGraph): Promise<Result<void>> {
      return ipcRenderer.invoke('library:save', name, graph);
    },
    async load(name: string): Promise<Result<SavedMolecule>> {
      return ipcRenderer.invoke('library:load', name);
    },
    async remove(name: string): Promise<Result<void>> {
      return ipcRenderer.invoke('library:remove', name);
    },
  },
  prefs: {
    async getAll(): Promise<Record<string, unknown>> {
      return ipcRenderer.invoke('prefs:getAll');
    },
    async set(key: string, value: unknown): Promise<void> {
      return ipcRenderer.invoke('prefs:set', key, value);
    },
  },
};

contextBridge.exposeInMainWorld('moleql', api);
