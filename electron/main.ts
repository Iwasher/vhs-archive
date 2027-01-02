import path from 'path';
import fs from 'fs';
import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron';
import { ASSET_PROTOCOL, LocalStorageManager } from './storage';
import {
  buildMediaUrl,
  MEDIA_PROTOCOL,
  registerMediaProtocol,
  TrailerCacheService,
} from './trailerCache';
import {
  scanAlbumFolder,
  scanSeriesFolder,
  syncAlbumTracks,
  syncSeriesEpisodes,
} from './seriesScanner';
import type { ArchiveDatabase } from './types';

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([
  {
    scheme: ASSET_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      bypassCSP: false,
      stream: true,
    },
  },
  {
    scheme: MEDIA_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      bypassCSP: false,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let storage: LocalStorageManager;
let trailerCache: TrailerCacheService;

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
};

function registerAssetProtocol(): void {
  protocol.handle(ASSET_PROTOCOL, async (request) => {
    try {
      const parsed = new URL(request.url);
      const filename = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
      const fullPath = storage.resolveAssetPath(filename);
      const ext = path.extname(fullPath).toLowerCase();
      const data = await fs.promises.readFile(fullPath);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if (code === 'ENOENT') {
        return new Response('Asset not found', { status: 404 });
      }
      console.error('[Protocol] Error serving asset:', err);
      return new Response('Forbidden', { status: 403 });
    }
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('app:getInfo', () => ({
    version: app.getVersion(),
    platform: process.platform,
    userDataPath: storage.userDataPath,
    assetsPath: storage.assetsPath,
    databasePath: storage.databasePath,
    trailerCacheDir: trailerCache.resolveCacheDir(),
    isElectron: true,
  }));

  ipcMain.handle('db:load', () => storage.loadDatabase());

  ipcMain.handle('db:save', (_event, db: ArchiveDatabase) => storage.saveDatabase(db));

  ipcMain.handle(
    'asset:save',
    (_event, payload: { dataUrl: string; originalName?: string }) => {
      return storage.saveAssetFromDataUrl(payload.dataUrl, payload.originalName);
    }
  );

  ipcMain.handle('asset:delete', (_event, url: string) => storage.deleteAssetByUrl(url));

  ipcMain.handle('dialog:pickImage', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Cover or Label Artwork',
      properties: ['openFile'],
      filters: [
        {
          name: 'Images',
          extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif'],
        },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return storage.saveAssetFromFilePath(result.filePaths[0]);
  });

  ipcMain.handle('dialog:pickPath', async (_event, mode: 'file' | 'folder') => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: mode === 'folder' ? 'Select Folder to Link' : 'Select Local File to Link',
      properties: mode === 'folder' ? ['openDirectory'] : ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('shell:openPath', async (_event, targetPath: string) => {
    if (!targetPath || typeof targetPath !== 'string') {
      return { ok: false, error: 'No local path is linked to this tape.' };
    }
    if (!fs.existsSync(targetPath)) {
      return { ok: false, error: `File or folder not found:\n${targetPath}` };
    }
    const errMessage = await shell.openPath(targetPath);
    if (errMessage) {
      return { ok: false, error: errMessage };
    }
    return { ok: true };
  });

  ipcMain.handle('shell:showInFolder', (_event, targetPath: string) => {
    if (!targetPath || typeof targetPath !== 'string') {
      return { ok: false, error: 'No local path is linked to this tape.' };
    }
    if (!fs.existsSync(targetPath)) {
      return { ok: false, error: `Path does not exist:\n${targetPath}` };
    }
    shell.showItemInFolder(targetPath);
    return { ok: true };
  });

  ipcMain.handle('library:export', async () => {
    if (!mainWindow) return { ok: false, error: 'Window unavailable' };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose Folder for VHS Archive Backup',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    try {
      const exported = storage.exportLibraryToDirectory(result.filePaths[0]);
      return { ok: true, path: exported.path, count: exported.count };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('library:import', async () => {
    if (!mainWindow) return { ok: false, error: 'Window unavailable' };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select VHS Archive Backup Folder (containing database.json)',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    try {
      const database = storage.importLibraryFromDirectory(result.filePaths[0]);
      return {
        ok: true,
        path: result.filePaths[0],
        count: database.entries.length,
        database,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('shell:openUserData', async () => {
    storage.ensureDirectories();
    await shell.openPath(storage.userDataPath);
  });

  ipcMain.handle('shell:openExternal', async (_event, url: string) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        await shell.openExternal(url);
      }
    } catch {
      // Ignore invalid URLs
    }
  });

  ipcMain.handle('app:quit', () => {
    // Allow brief IPC flush before shutting down Electron cleanly
    setTimeout(() => {
      app.quit();
    }, 60);
  });

  ipcMain.handle('app:isFullscreen', () => Boolean(mainWindow?.isFullScreen()));

  ipcMain.handle('app:toggleFullscreen', () => {
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle(
    'trailer:cache',
    (
      _event,
      payload: {
        entryId: string;
        url: string;
        cacheDir?: string;
        priority?: boolean;
        force?: boolean;
      }
    ) => {
      return trailerCache.cacheTrailer(payload);
    }
  );

  ipcMain.handle(
    'trailer:cacheAll',
    (
      _event,
      payload: {
        entries: Array<{ id: string; trailerUrl?: string; cachedTrailerPath?: string }>;
        cacheDir?: string;
      }
    ) => {
      return trailerCache.cacheAllTrailers(payload.entries || [], payload.cacheDir);
    }
  );

  ipcMain.handle('trailer:getState', () => trailerCache.getState());

  ipcMain.handle('trailer:resolveUrl', (_event, filePath: string) => {
    if (!filePath || !trailerCache.isCachedFileValid(filePath)) {
      return { exists: false };
    }
    return { exists: true, mediaUrl: buildMediaUrl(filePath) };
  });

  ipcMain.handle('series:scanFolder', (_event, folderPath: string) => {
    return scanSeriesFolder(folderPath);
  });

  ipcMain.handle(
    'series:syncEpisodes',
    (
      _event,
      payload: {
        id: string;
        seasons?: import('./types').VhsSeason[];
        localPath?: string;
        localPathType?: 'file' | 'folder';
      }
    ) => {
      return syncSeriesEpisodes(payload);
    }
  );

  ipcMain.handle('album:scanFolder', (_event, folderPath: string) => {
    return scanAlbumFolder(folderPath);
  });

  ipcMain.handle(
    'album:syncTracks',
    (
      _event,
      payload: {
        id: string;
        tracks?: import('./types').VhsTrack[];
        localPath?: string;
        localPathType?: 'file' | 'folder';
      }
    ) => {
      return syncAlbumTracks(payload);
    }
  );
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    fullscreen: true,
    fullscreenable: true,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    show: false,
    title: 'VHS Archive',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    if (!mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(true);
    }
    mainWindow.show();
  });

  mainWindow.on('enter-full-screen', () => {
    mainWindow?.webContents.send('app:fullscreenChanged', true);
  });

  mainWindow.on('leave-full-screen', () => {
    mainWindow?.webContents.send('app:fullscreenChanged', false);
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) {
      event.preventDefault();
      if (mainWindow) {
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  storage = new LocalStorageManager();
  trailerCache = new TrailerCacheService(() => mainWindow);
  registerAssetProtocol();
  registerMediaProtocol();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
