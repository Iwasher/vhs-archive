import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { app } from 'electron';
import type { ArchiveDatabase, SaveAssetResult } from './types';

export const DB_FILENAME = 'database.json';
export const ASSETS_DIRNAME = 'assets';
export const ASSET_PROTOCOL = 'vhs-asset';

const ALLOWED_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif']);

export class LocalStorageManager {
  public readonly userDataPath: string;
  public readonly databasePath: string;
  public readonly assetsPath: string;

  constructor() {
    this.userDataPath = app.getPath('userData');
    this.databasePath = path.join(this.userDataPath, DB_FILENAME);
    this.assetsPath = path.join(this.userDataPath, ASSETS_DIRNAME);
    this.ensureDirectories();
  }

  public ensureDirectories(): void {
    if (!fs.existsSync(this.userDataPath)) {
      fs.mkdirSync(this.userDataPath, { recursive: true });
    }
    if (!fs.existsSync(this.assetsPath)) {
      fs.mkdirSync(this.assetsPath, { recursive: true });
    }
  }

  public loadDatabase(): ArchiveDatabase | null {
    this.ensureDirectories();
    if (!fs.existsSync(this.databasePath)) {
      return null;
    }
    try {
      const raw = fs.readFileSync(this.databasePath, 'utf-8');
      const parsed = JSON.parse(raw) as ArchiveDatabase;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) {
        return null;
      }
      return parsed;
    } catch (err) {
      console.error('[Storage] Failed to load database.json:', err);
      return null;
    }
  }

  public saveDatabase(db: ArchiveDatabase): boolean {
    this.ensureDirectories();
    try {
      const tmpPath = `${this.databasePath}.tmp`;
      const payload = JSON.stringify(db, null, 2);
      fs.writeFileSync(tmpPath, payload, 'utf-8');
      fs.renameSync(tmpPath, this.databasePath);
      return true;
    } catch (err) {
      console.error('[Storage] Failed to save database.json:', err);
      return false;
    }
  }

  public saveAssetFromDataUrl(dataUrl: string, originalName = 'asset.png'): SaveAssetResult {
    this.ensureDirectories();
    const match = /^data:([^;,]+)?(?:;base64)?,([\s\S]*)$/i.exec(dataUrl);
    if (!match) {
      throw new Error('Invalid image data URL');
    }
    const mime = (match[1] || 'image/png').toLowerCase();
    const isBase64 = dataUrl.includes(';base64,');
    const buffer = isBase64
      ? Buffer.from(match[2], 'base64')
      : Buffer.from(decodeURIComponent(match[2]), 'utf-8');

    const extFromName = path.extname(originalName).toLowerCase();
    let ext = ALLOWED_IMAGE_EXTS.has(extFromName) ? extFromName : '';
    if (!ext) {
      if (mime.includes('jpeg') || mime.includes('jpg')) ext = '.jpg';
      else if (mime.includes('webp')) ext = '.webp';
      else if (mime.includes('svg')) ext = '.svg';
      else if (mime.includes('gif')) ext = '.gif';
      else ext = '.png';
    }

    const safePrefix = path
      .basename(originalName, path.extname(originalName))
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 24) || 'asset';
    const filename = `${safePrefix}-${crypto.randomUUID().slice(0, 8)}${ext}`;
    const fullPath = this.resolveAssetPath(filename);
    fs.writeFileSync(fullPath, buffer);

    return {
      filename,
      url: `${ASSET_PROTOCOL}://local/${encodeURIComponent(filename)}`,
    };
  }

  public saveAssetFromFilePath(sourcePath: string): SaveAssetResult {
    this.ensureDirectories();
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Source image does not exist: ${sourcePath}`);
    }
    const ext = path.extname(sourcePath).toLowerCase();
    const safeExt = ALLOWED_IMAGE_EXTS.has(ext) ? ext : '.png';
    const safePrefix = path
      .basename(sourcePath, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 24) || 'asset';
    const filename = `${safePrefix}-${crypto.randomUUID().slice(0, 8)}${safeExt}`;
    const destPath = this.resolveAssetPath(filename);
    fs.copyFileSync(sourcePath, destPath);
    return {
      filename,
      url: `${ASSET_PROTOCOL}://local/${encodeURIComponent(filename)}`,
    };
  }

  public deleteAssetByUrl(assetUrl: string): boolean {
    if (!assetUrl.startsWith(`${ASSET_PROTOCOL}://`)) return false;
    try {
      const parsed = new URL(assetUrl);
      const filename = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
      const fullPath = this.resolveAssetPath(filename);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  public resolveAssetPath(filename: string): string {
    const normalized = path.basename(filename);
    const fullPath = path.resolve(this.assetsPath, normalized);
    const base = path.resolve(this.assetsPath) + path.sep;
    if (!fullPath.startsWith(base)) {
      throw new Error('Blocked invalid asset path traversal attempt.');
    }
    return fullPath;
  }

  public exportLibraryToDirectory(targetRootDir: string): { path: string; count: number } {
    this.ensureDirectories();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const exportDir = path.join(targetRootDir, `VHS-Archive-Backup-${stamp}`);
    const exportAssetsDir = path.join(exportDir, ASSETS_DIRNAME);
    fs.mkdirSync(exportAssetsDir, { recursive: true });

    let count = 0;
    if (fs.existsSync(this.databasePath)) {
      fs.copyFileSync(this.databasePath, path.join(exportDir, DB_FILENAME));
      const db = this.loadDatabase();
      count = db?.entries?.length ?? 0;
    }

    if (fs.existsSync(this.assetsPath)) {
      const files = fs.readdirSync(this.assetsPath);
      for (const file of files) {
        const src = path.join(this.assetsPath, file);
        const stat = fs.statSync(src);
        if (stat.isFile()) {
          fs.copyFileSync(src, path.join(exportAssetsDir, file));
        }
      }
    }

    return { path: exportDir, count };
  }

  public importLibraryFromDirectory(sourceDir: string): ArchiveDatabase {
    const candidateDb = path.join(sourceDir, DB_FILENAME);
    if (!fs.existsSync(candidateDb)) {
      throw new Error('Selected folder does not contain a valid database.json file.');
    }
    const raw = fs.readFileSync(candidateDb, 'utf-8');
    const parsed = JSON.parse(raw) as ArchiveDatabase;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) {
      throw new Error('Invalid database.json structure.');
    }

    this.ensureDirectories();
    const candidateAssets = path.join(sourceDir, ASSETS_DIRNAME);
    if (fs.existsSync(candidateAssets) && fs.statSync(candidateAssets).isDirectory()) {
      const files = fs.readdirSync(candidateAssets);
      for (const file of files) {
        const src = path.join(candidateAssets, file);
        if (fs.statSync(src).isFile()) {
          const dest = this.resolveAssetPath(file);
          fs.copyFileSync(src, dest);
        }
      }
    }

    this.saveDatabase(parsed);
    return parsed;
  }
}
