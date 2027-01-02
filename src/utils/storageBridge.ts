import { createInitialDatabase } from '../data/sampleLibrary';
import type {
  AppInfo,
  ArchiveDatabase,
  ExportImportResult,
  SaveAssetResult,
} from '../types/vhs';

const LOCAL_STORAGE_KEY = 'vhs_archive_db_v2';

export const isElectronEnv = (): boolean => Boolean(window.vhsApi?.isElectron);

export async function getAppInfo(): Promise<AppInfo> {
  if (window.vhsApi) {
    return window.vhsApi.getAppInfo();
  }
  return {
    version: '1.0.0',
    platform: 'browser-preview',
    userDataPath: 'IndexedDB / localStorage (browser preview)',
    assetsPath: 'inline data URLs (browser preview)',
    databasePath: LOCAL_STORAGE_KEY,
    isElectron: false,
  };
}

export async function loadDatabase(): Promise<ArchiveDatabase> {
  if (window.vhsApi) {
    const loaded = await window.vhsApi.loadDatabase();
    if (loaded && Array.isArray(loaded.entries) && loaded.entries.length >= 0) {
      return loaded;
    }
    const seeded = createInitialDatabase();
    await window.vhsApi.saveDatabase(seeded);
    return seeded;
  }

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ArchiveDatabase;
      if (parsed && Array.isArray(parsed.entries)) {
        return parsed;
      }
    }
  } catch {
    // Fall back to sample seed
  }
  const seeded = createInitialDatabase();
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(seeded));
  } catch {
    // Ignore storage quota errors
  }
  return seeded;
}

export async function saveDatabase(db: ArchiveDatabase): Promise<boolean> {
  if (window.vhsApi) {
    return window.vhsApi.saveDatabase(db);
  }
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(db));
    return true;
  } catch {
    return false;
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export async function saveImageFile(file: File): Promise<SaveAssetResult> {
  const dataUrl = await fileToDataUrl(file);
  if (window.vhsApi) {
    return window.vhsApi.saveAsset(dataUrl, file.name);
  }
  return {
    filename: file.name,
    url: dataUrl,
  };
}

export async function pickImageAsset(): Promise<SaveAssetResult | null> {
  if (window.vhsApi) {
    return window.vhsApi.pickImageAsset();
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp,image/svg+xml,image/gif';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const res = await saveImageFile(file);
      resolve(res);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export async function pickLocalPath(mode: 'file' | 'folder'): Promise<string | null> {
  if (window.vhsApi) {
    return window.vhsApi.pickLocalPath(mode);
  }
  return null;
}

export async function openLocalPath(
  targetPath: string
): Promise<{ ok: boolean; error?: string }> {
  if (window.vhsApi) {
    return window.vhsApi.openLocalPath(targetPath);
  }
  return {
    ok: false,
    error: 'Native file launching requires the packaged Electron desktop app.',
  };
}

export async function showInFolder(
  targetPath: string
): Promise<{ ok: boolean; error?: string }> {
  if (window.vhsApi) {
    return window.vhsApi.showInFolder(targetPath);
  }
  return {
    ok: false,
    error: 'Explorer integration requires the packaged Electron desktop app.',
  };
}

export async function exportLibrary(currentDb: ArchiveDatabase): Promise<ExportImportResult> {
  if (window.vhsApi) {
    return window.vhsApi.exportLibrary();
  }
  const blob = new Blob([JSON.stringify(currentDb, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vhs-archive-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true, path: a.download, count: currentDb.entries.length };
}

export async function importLibrary(): Promise<ExportImportResult> {
  if (window.vhsApi) {
    return window.vhsApi.importLibrary();
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve({ ok: false, canceled: true });
        return;
      }
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as ArchiveDatabase;
        if (!parsed || !Array.isArray(parsed.entries)) {
          resolve({ ok: false, error: 'Invalid archive JSON file.' });
          return;
        }
        await saveDatabase(parsed);
        resolve({ ok: true, path: file.name, count: parsed.entries.length, database: parsed });
      } catch (err) {
        resolve({ ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    };
    input.oncancel = () => resolve({ ok: false, canceled: true });
    input.click();
  });
}

export async function openUserDataFolder(): Promise<void> {
  if (window.vhsApi) {
    await window.vhsApi.openUserDataFolder();
  }
}

export async function quitApp(): Promise<void> {
  if (window.vhsApi?.quitApp) {
    await window.vhsApi.quitApp();
    return;
  }
  try {
    window.close();
  } catch {
    // Ignore in sandboxed browser tabs
  }
}

export async function cacheTrailer(payload: {
  entryId: string;
  url: string;
  cacheDir?: string;
  priority?: boolean;
  force?: boolean;
}): Promise<import('../types/vhs').TrailerCacheResult> {
  if (window.vhsApi?.cacheTrailer) {
    return window.vhsApi.cacheTrailer(payload);
  }
  return {
    ok: false,
    entryId: payload.entryId,
    error: 'Local yt-dlp trailer caching requires the packaged Electron desktop app.',
  };
}

export async function cacheAllTrailers(payload: {
  entries: Array<{ id: string; trailerUrl?: string; cachedTrailerPath?: string }>;
  cacheDir?: string;
}): Promise<import('../types/vhs').TrailerCacheState> {
  if (window.vhsApi?.cacheAllTrailers) {
    return window.vhsApi.cacheAllTrailers(payload);
  }
  return {
    active: [],
    queued: [],
    completed: 0,
    total: 0,
    failed: {},
    statuses: {},
    resolvedCacheDir: payload.cacheDir || 'B:\\Trailers',
  };
}

export async function getTrailerCacheState(): Promise<import('../types/vhs').TrailerCacheState> {
  if (window.vhsApi?.getTrailerCacheState) {
    return window.vhsApi.getTrailerCacheState();
  }
  return {
    active: [],
    queued: [],
    completed: 0,
    total: 0,
    failed: {},
    statuses: {},
    resolvedCacheDir: 'B:\\Trailers',
  };
}

export async function resolveCachedTrailerUrl(
  filePath?: string
): Promise<{ exists: boolean; mediaUrl?: string }> {
  if (!filePath) return { exists: false };
  if (window.vhsApi?.resolveCachedTrailerUrl) {
    return window.vhsApi.resolveCachedTrailerUrl(filePath);
  }
  return { exists: false };
}

export async function scanSeriesFolder(
  folderPath: string
): Promise<import('../types/vhs').VhsSeason[]> {
  if (window.vhsApi?.scanSeriesFolder) {
    return window.vhsApi.scanSeriesFolder(folderPath);
  }
  return [];
}

export async function syncSeriesEpisodes(payload: {
  id: string;
  seasons?: import('../types/vhs').VhsSeason[];
  localPath?: string;
  localPathType?: 'file' | 'folder';
}): Promise<import('../types/vhs').SyncSeriesResult> {
  if (window.vhsApi?.syncSeriesEpisodes) {
    return window.vhsApi.syncSeriesEpisodes(payload);
  }
  return {
    seasons: payload.seasons || [],
    changed: false,
    removedCount: 0,
    addedCount: 0,
  };
}

export async function scanAlbumFolder(
  folderPath: string
): Promise<import('../types/vhs').VhsTrack[]> {
  if (window.vhsApi?.scanAlbumFolder) {
    return window.vhsApi.scanAlbumFolder(folderPath);
  }
  return [];
}

export async function syncAlbumTracks(payload: {
  id: string;
  tracks?: import('../types/vhs').VhsTrack[];
  localPath?: string;
  localPathType?: 'file' | 'folder';
}): Promise<import('../types/vhs').SyncAlbumResult> {
  if (window.vhsApi?.syncAlbumTracks) {
    return window.vhsApi.syncAlbumTracks(payload);
  }
  return {
    tracks: payload.tracks || [],
    changed: false,
    removedCount: 0,
    addedCount: 0,
  };
}

export function onTrailerProgress(
  cb: (state: import('../types/vhs').TrailerCacheState) => void
): () => void {
  if (window.vhsApi?.onTrailerProgress) {
    return window.vhsApi.onTrailerProgress(cb);
  }
  return () => {};
}

export function onTrailerCached(
  cb: (ev: import('../types/vhs').TrailerCachedEvent) => void
): () => void {
  if (window.vhsApi?.onTrailerCached) {
    return window.vhsApi.onTrailerCached(cb);
  }
  return () => {};
}

export async function isAppFullscreen(): Promise<boolean> {
  if (window.vhsApi?.isFullscreen) {
    return window.vhsApi.isFullscreen();
  }
  return typeof document !== 'undefined' && Boolean(document.fullscreenElement);
}

export async function toggleAppFullscreen(): Promise<boolean> {
  if (window.vhsApi?.toggleFullscreen) {
    return window.vhsApi.toggleFullscreen();
  }
  if (typeof document !== 'undefined') {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return false;
      }
      await document.documentElement.requestFullscreen();
      return true;
    } catch {
      return Boolean(document.fullscreenElement);
    }
  }
  return false;
}

export function onAppFullscreenChanged(cb: (full: boolean) => void): () => void {
  if (window.vhsApi?.onFullscreenChanged) {
    return window.vhsApi.onFullscreenChanged(cb);
  }
  if (typeof document === 'undefined') return () => {};
  const handler = () => cb(Boolean(document.fullscreenElement));
  document.addEventListener('fullscreenchange', handler);
  return () => document.removeEventListener('fullscreenchange', handler);
}
