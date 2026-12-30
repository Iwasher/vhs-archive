import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppInfo,
  ArchiveDatabase,
  ExportImportResult,
  SaveAssetResult,
} from './types';

const vhsApi = {
  isElectron: true,
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke('app:getInfo'),
  loadDatabase: (): Promise<ArchiveDatabase | null> => ipcRenderer.invoke('db:load'),
  saveDatabase: (db: ArchiveDatabase): Promise<boolean> => ipcRenderer.invoke('db:save', db),
  saveAsset: (dataUrl: string, originalName?: string): Promise<SaveAssetResult> =>
    ipcRenderer.invoke('asset:save', { dataUrl, originalName }),
  deleteAsset: (url: string): Promise<boolean> => ipcRenderer.invoke('asset:delete', url),
  pickImageAsset: (): Promise<SaveAssetResult | null> => ipcRenderer.invoke('dialog:pickImage'),
  pickLocalPath: (mode: 'file' | 'folder'): Promise<string | null> =>
    ipcRenderer.invoke('dialog:pickPath', mode),
  openLocalPath: (targetPath: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('shell:openPath', targetPath),
  showInFolder: (targetPath: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('shell:showInFolder', targetPath),
  exportLibrary: (): Promise<ExportImportResult> => ipcRenderer.invoke('library:export'),
  importLibrary: (): Promise<ExportImportResult & { database?: ArchiveDatabase }> =>
    ipcRenderer.invoke('library:import'),
  openUserDataFolder: (): Promise<void> => ipcRenderer.invoke('shell:openUserData'),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:openExternal', url),
  quitApp: (): Promise<void> => ipcRenderer.invoke('app:quit'),
};

contextBridge.exposeInMainWorld('vhsApi', vhsApi);

export type VhsElectronApi = typeof vhsApi;
