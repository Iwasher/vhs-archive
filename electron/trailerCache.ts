import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { Readable } from 'stream';
import { app, protocol, type BrowserWindow } from 'electron';
import type { TrailerCachedEvent, TrailerCacheResult, TrailerCacheState, TrailerJobStatus } from './types';

export const MEDIA_PROTOCOL = 'vhs-media';
export const DEFAULT_TRAILER_CACHE_DIR = 'B:\\Trailers';
const MAX_CONCURRENT_DOWNLOADS = 2;

const ALLOWED_MEDIA_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

interface QueuedTrailerJob {
  entryId: string;
  url: string;
  cacheDir: string;
  force: boolean;
  resolve: (result: TrailerCacheResult) => void;
}

export function slugifyEntryId(entryId: string): string {
  const clean = entryId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return clean || 'trailer';
}

export function buildMediaUrl(filePath: string): string {
  return `${MEDIA_PROTOCOL}://local/?path=${encodeURIComponent(filePath)}`;
}

/**
 * Registers the Range-capable vhs-media:// protocol so local cached MP4s & episode
 * thumbnails stream instantaneously with HTTP 206 Partial Content support.
 */
export function registerMediaProtocol(): void {
  protocol.handle(MEDIA_PROTOCOL, (request) => {
    try {
      const parsed = new URL(request.url);
      const rawPath = parsed.searchParams.get('path');
      if (!rawPath) {
        return new Response('Missing media path', { status: 400 });
      }
      const filePath = path.resolve(rawPath);
      const ext = path.extname(filePath).toLowerCase();
      const contentType = ALLOWED_MEDIA_MIME[ext];
      if (!contentType) {
        return new Response('Unsupported media type', { status: 403 });
      }
      if (!fs.existsSync(filePath)) {
        return new Response('Media file not found', { status: 404 });
      }
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) {
        return new Response('Not a file', { status: 400 });
      }
      const fileSize = stat.size;
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = /bytes=(\d*)-(\d*)/i.exec(rangeHeader);
        if (!match) {
          return new Response('Invalid Range header', {
            status: 416,
            headers: { 'Content-Range': `bytes */${fileSize}` },
          });
        }
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(fileSize - 1, parseInt(match[2], 10)) : fileSize - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
          return new Response('Range not satisfiable', {
            status: 416,
            headers: { 'Content-Range': `bytes */${fileSize}` },
          });
        }
        const chunkSize = end - start + 1;
        const nodeStream = fs.createReadStream(filePath, { start, end });
        nodeStream.on('error', () => {
          if (!nodeStream.destroyed) nodeStream.destroy();
        });
        const webStream = Readable.toWeb(nodeStream) as unknown as ConstructorParameters<typeof Response>[0];
        return new Response(webStream, {
          status: 206,
          headers: {
            'Content-Type': contentType,
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(chunkSize),
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-cache',
          },
        });
      }

      const nodeStream = fs.createReadStream(filePath);
      nodeStream.on('error', () => {
        if (!nodeStream.destroyed) nodeStream.destroy();
      });
      const webStream = Readable.toWeb(nodeStream) as unknown as ConstructorParameters<typeof Response>[0];
      return new Response(webStream, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(fileSize),
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache',
        },
      });
    } catch (err) {
      console.error('[MediaProtocol] Error serving local media:', err);
      return new Response('Internal media error', { status: 500 });
    }
  });
}

function isHttpUrl(url?: string): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

export class TrailerCacheService {
  private queue: QueuedTrailerJob[] = [];
  private active = new Map<string, Promise<TrailerCacheResult>>();
  private queuedPromises = new Map<string, Promise<TrailerCacheResult>>();
  private statuses: Record<string, TrailerJobStatus> = {};
  private failed: Record<string, string> = {};
  private batchTotal = 0;
  private batchCompleted = 0;
  private getWindow: () => BrowserWindow | null;

  constructor(getWindow: () => BrowserWindow | null) {
    this.getWindow = getWindow;
  }

  public getFallbackCacheDir(): string {
    return path.join(app.getPath('userData'), 'trailers');
  }

  /**
   * Resolves the writable trailer cache directory, defaulting to B:\Trailers on Windows
   * and gracefully falling back to userData/trailers if B:\ is unavailable or unwritable.
   */
  public resolveCacheDir(configuredDir?: string): string {
    const preferred =
      configuredDir?.trim() || (process.platform === 'win32' ? DEFAULT_TRAILER_CACHE_DIR : this.getFallbackCacheDir());

    const tryDir = (dirPath: string): boolean => {
      try {
        // On Windows, fail fast if drive root doesn't exist before calling mkdir
        if (process.platform === 'win32') {
          const parsed = path.parse(dirPath);
          if (parsed.root && !fs.existsSync(parsed.root)) {
            return false;
          }
        }
        if (!fs.existsSync(dirPath)) {
          fs.mkdirSync(dirPath, { recursive: true });
        }
        fs.accessSync(dirPath, fs.constants.W_OK);
        return true;
      } catch {
        return false;
      }
    };

    if (tryDir(preferred)) return preferred;

    const fallback = this.getFallbackCacheDir();
    tryDir(fallback);
    return fallback;
  }

  public getOutputPath(entryId: string, configuredDir?: string): string {
    const dir = this.resolveCacheDir(configuredDir);
    return path.join(dir, `${slugifyEntryId(entryId)}.mp4`);
  }

  public isCachedFileValid(filePath?: string): boolean {
    if (!filePath) return false;
    try {
      return fs.existsSync(filePath) && fs.statSync(filePath).isFile() && fs.statSync(filePath).size > 0;
    } catch {
      return false;
    }
  }

  public getState(): TrailerCacheState {
    return {
      active: [...this.active.keys()],
      queued: this.queue.map((j) => j.entryId),
      completed: this.batchCompleted,
      total: this.batchTotal,
      failed: { ...this.failed },
      statuses: { ...this.statuses },
      resolvedCacheDir: this.resolveCacheDir(),
    };
  }

  private emitProgress(): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('trailer:progress', this.getState());
  }

  private emitCached(ev: TrailerCachedEvent): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('trailer:cached', ev);
  }

  public async cacheTrailer(payload: {
    entryId: string;
    url: string;
    cacheDir?: string;
    priority?: boolean;
    force?: boolean;
  }): Promise<TrailerCacheResult> {
    const { entryId, url, cacheDir, priority = false, force = false } = payload;
    const cleanUrl = url?.trim();

    if (!entryId || !isHttpUrl(cleanUrl)) {
      return {
        ok: false,
        entryId,
        error: 'Trailer URL must be an http:// or https:// link to cache via yt-dlp.',
      };
    }

    const resolvedDir = this.resolveCacheDir(cacheDir);
    const outPath = path.join(resolvedDir, `${slugifyEntryId(entryId)}.mp4`);

    // Immediate hit if cached & non-empty (unless force re-fetch requested)
    if (!force && this.isCachedFileValid(outPath)) {
      this.statuses[entryId] = 'cached';
      delete this.failed[entryId];
      const mediaUrl = buildMediaUrl(outPath);
      this.emitCached({ entryId, localPath: outPath, mediaUrl });
      this.emitProgress();
      return { ok: true, entryId, localPath: outPath, mediaUrl, cached: true };
    }

    // Reuse active download if already running
    const activePromise = this.active.get(entryId);
    if (activePromise && !force) {
      return activePromise;
    }

    // If already queued, bump priority to front if requested
    const existingIdx = this.queue.findIndex((j) => j.entryId === entryId);
    if (existingIdx >= 0 && !force) {
      if (priority && existingIdx > 0) {
        const [job] = this.queue.splice(existingIdx, 1);
        this.queue.unshift(job);
        this.emitProgress();
      }
      return this.queuedPromises.get(entryId)!;
    }

    // If forcing re-fetch, clear old file so yt-dlp writes a fresh copy
    if (force && fs.existsSync(outPath)) {
      try {
        fs.unlinkSync(outPath);
      } catch {
        // Ignore unlink errors; yt-dlp will handle overwrite or report error
      }
    }

    // Reset batch counters when starting fresh idle queue
    if (this.active.size === 0 && this.queue.length === 0) {
      this.batchTotal = 0;
      this.batchCompleted = 0;
    }
    this.batchTotal += 1;
    this.statuses[entryId] = 'queued';
    delete this.failed[entryId];

    const promise = new Promise<TrailerCacheResult>((resolve) => {
      const job: QueuedTrailerJob = {
        entryId,
        url: cleanUrl,
        cacheDir: resolvedDir,
        force,
        resolve,
      };
      if (priority) {
        this.queue.unshift(job);
      } else {
        this.queue.push(job);
      }
    });

    this.queuedPromises.set(entryId, promise);
    this.emitProgress();
    this.drainQueue();
    return promise;
  }

  public cacheAllTrailers(
    entries: Array<{ id: string; trailerUrl?: string; cachedTrailerPath?: string }>,
    cacheDir?: string
  ): TrailerCacheState {
    for (const entry of entries) {
      if (!entry.id || !isHttpUrl(entry.trailerUrl)) continue;
      if (this.isCachedFileValid(entry.cachedTrailerPath)) {
        this.statuses[entry.id] = 'cached';
        continue;
      }
      const expectedPath = this.getOutputPath(entry.id, cacheDir);
      if (this.isCachedFileValid(expectedPath)) {
        this.statuses[entry.id] = 'cached';
        this.emitCached({
          entryId: entry.id,
          localPath: expectedPath,
          mediaUrl: buildMediaUrl(expectedPath),
        });
        continue;
      }
      void this.cacheTrailer({ entryId: entry.id, url: entry.trailerUrl!, cacheDir, priority: false });
    }
    this.emitProgress();
    return this.getState();
  }

  private drainQueue(): void {
    while (this.active.size < MAX_CONCURRENT_DOWNLOADS && this.queue.length > 0) {
      const job = this.queue.shift()!;
      this.queuedPromises.delete(job.entryId);
      const runPromise = this.executeJob(job);
      this.active.set(job.entryId, runPromise);
      this.statuses[job.entryId] = 'downloading';
      this.emitProgress();

      void runPromise.finally(() => {
        this.active.delete(job.entryId);
        this.batchCompleted += 1;
        this.emitProgress();
        this.drainQueue();
      });
    }
  }

  private resolveBinary(tool: 'yt-dlp' | 'ffmpeg'): { command: string; dir?: string; bundled: boolean } {
    const exeName = process.platform === 'win32' ? `${tool}.exe` : tool;
    const candidates = [
      path.join(process.resourcesPath || '', 'bin', exeName),
      path.join(app.getAppPath(), 'resources', 'bin', exeName),
      path.join(process.cwd(), 'resources', 'bin', exeName),
    ];
    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) {
        return { command: candidate, dir: path.dirname(candidate), bundled: true };
      }
    }
    return { command: tool, bundled: false };
  }

  private executeJob(job: QueuedTrailerJob): Promise<TrailerCacheResult> {
    return new Promise((resolve) => {
      const outPath = path.join(job.cacheDir, `${slugifyEntryId(job.entryId)}.mp4`);
      const ytdlp = this.resolveBinary('yt-dlp');
      const ffmpeg = this.resolveBinary('ffmpeg');

      const args = [
        '-S',
        'res:720,vcodec:h264,ext:mp4:m4a',
        '--merge-output-format',
        'mp4',
        '--remux-video',
        'mp4',
        '--no-playlist',
        ...(ffmpeg.dir ? ['--ffmpeg-location', ffmpeg.dir] : []),
        '-o',
        outPath,
        job.url,
      ];

      let stderr = '';
      let settled = false;

      const finish = (result: TrailerCacheResult) => {
        if (settled) return;
        settled = true;
        if (result.ok && result.localPath) {
          this.statuses[job.entryId] = 'cached';
          delete this.failed[job.entryId];
          this.emitCached({
            entryId: job.entryId,
            localPath: result.localPath,
            mediaUrl: result.mediaUrl,
          });
        } else {
          this.statuses[job.entryId] = 'error';
          this.failed[job.entryId] = result.error || 'Download failed';
          this.emitCached({ entryId: job.entryId, error: result.error });
        }
        job.resolve(result);
        resolve(result);
      };

      let child;
      try {
        child = spawn(ytdlp.command, args, { windowsHide: true });
      } catch (err) {
        const msg =
          err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT'
            ? 'yt-dlp not found on PATH. Install yt-dlp and ffmpeg to cache trailers locally.'
            : `Failed to start yt-dlp: ${err instanceof Error ? err.message : String(err)}`;
        finish({ ok: false, entryId: job.entryId, error: msg });
        return;
      }

      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf-8');
        if (stderr.length > 8000) stderr = stderr.slice(-8000);
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        const msg =
          err.code === 'ENOENT'
            ? 'yt-dlp not found on PATH. Install yt-dlp and ffmpeg to cache trailers locally.'
            : `yt-dlp error: ${err.message}`;
        finish({ ok: false, entryId: job.entryId, error: msg });
      });

      child.on('close', (code) => {
        if (code === 0 && this.isCachedFileValid(outPath)) {
          finish({
            ok: true,
            entryId: job.entryId,
            localPath: outPath,
            mediaUrl: buildMediaUrl(outPath),
            cached: false,
          });
          return;
        }
        const lowerErr = stderr.toLowerCase();
        let friendlyError = `yt-dlp exited with code ${code ?? 'unknown'}.`;
        if (lowerErr.includes('ffmpeg') && (lowerErr.includes('not found') || lowerErr.includes('not installed') || lowerErr.includes('missing'))) {
          friendlyError = 'ffmpeg not found on PATH. Install ffmpeg alongside yt-dlp to remux MP4 trailers.';
        } else if (stderr.trim()) {
          const lastLine = stderr.trim().split('\n').pop() || '';
          friendlyError = lastLine.slice(0, 180);
        }
        finish({ ok: false, entryId: job.entryId, error: friendlyError });
      });
    });
  }
}
