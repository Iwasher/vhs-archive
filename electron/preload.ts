import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppInfo,
  ArchiveDatabase,
  ExportImportResult,
  SaveAssetResult,
  SyncAlbumResult,
  SyncSeriesResult,
  TrailerCachedEvent,
  TrailerCacheResult,
  TrailerCacheState,
  VhsSeason,
  VhsTrack,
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
  isFullscreen: (): Promise<boolean> => ipcRenderer.invoke('app:isFullscreen'),
  toggleFullscreen: (): Promise<boolean> => ipcRenderer.invoke('app:toggleFullscreen'),
  onFullscreenChanged: (cb: (isFullscreen: boolean) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, full: boolean) => cb(full);
    ipcRenderer.on('app:fullscreenChanged', handler);
    return () => ipcRenderer.removeListener('app:fullscreenChanged', handler);
  },
  cacheTrailer: (payload: {
    entryId: string;
    url: string;
    cacheDir?: string;
    priority?: boolean;
    force?: boolean;
  }): Promise<TrailerCacheResult> => ipcRenderer.invoke('trailer:cache', payload),
  cacheAllTrailers: (payload: {
    entries: Array<{ id: string; trailerUrl?: string; cachedTrailerPath?: string }>;
    cacheDir?: string;
  }): Promise<TrailerCacheState> => ipcRenderer.invoke('trailer:cacheAll', payload),
  getTrailerCacheState: (): Promise<TrailerCacheState> => ipcRenderer.invoke('trailer:getState'),
  resolveCachedTrailerUrl: (filePath: string): Promise<{ exists: boolean; mediaUrl?: string }> =>
    ipcRenderer.invoke('trailer:resolveUrl', filePath),
  scanSeriesFolder: (folderPath: string): Promise<VhsSeason[]> =>
    ipcRenderer.invoke('series:scanFolder', folderPath),
  syncSeriesEpisodes: (payload: {
    id: string;
    seasons?: VhsSeason[];
    localPath?: string;
    localPathType?: 'file' | 'folder';
  }): Promise<SyncSeriesResult> => ipcRenderer.invoke('series:syncEpisodes', payload),
  scanAlbumFolder: (folderPath: string): Promise<VhsTrack[]> =>
    ipcRenderer.invoke('album:scanFolder', folderPath),
  syncAlbumTracks: (payload: {
    id: string;
    tracks?: VhsTrack[];
    localPath?: string;
    localPathType?: 'file' | 'folder';
  }): Promise<SyncAlbumResult> => ipcRenderer.invoke('album:syncTracks', payload),
  onTrailerProgress: (cb: (state: TrailerCacheState) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: TrailerCacheState) => cb(state);
    ipcRenderer.on('trailer:progress', handler);
    return () => ipcRenderer.removeListener('trailer:progress', handler);
  },
  onTrailerCached: (cb: (ev: TrailerCachedEvent) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, ev: TrailerCachedEvent) => cb(ev);
    ipcRenderer.on('trailer:cached', handler);
    return () => ipcRenderer.removeListener('trailer:cached', handler);
  },
};

contextBridge.exposeInMainWorld('vhsApi', vhsApi);

export type VhsElectronApi = typeof vhsApi;
