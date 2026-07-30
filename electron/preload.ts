import { contextBridge, ipcRenderer } from 'electron';
import type { MoleQLApi, StructureInput, Analysis, Conformer, ComputedDescriptors, Identity, Result } from '../src/shared/protocol';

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
  },
  async identify(smiles: string): Promise<Result<Identity | null>> {
    return ipcRenderer.invoke('identify', smiles);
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
