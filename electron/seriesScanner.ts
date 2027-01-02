import fs from 'fs';
import path from 'path';
import type { SyncSeriesResult, VhsEpisode, VhsSeason } from './types';
import { buildMediaUrl } from './trailerCache';

const VIDEO_EXTS = new Set(['.mkv', '.mp4', '.avi', '.mov', '.m4v', '.wmv', '.mpeg', '.mpg', '.lnk']);
const THUMB_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_DEPTH = 4;

interface ParsedEp {
  seasonNumber: number;
  episodeNumber: number;
  title: string;
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/^[._\-\s]+|[._\-\s]+$/g, '')
    .replace(/[._]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizePathKey(p: string): string {
  const cleaned = path.normalize(p.trim());
  return process.platform === 'win32' ? cleaned.toLowerCase() : cleaned;
}

function parseSeasonFromFolderName(folderName: string): number | null {
  const m = /(?:^|[\s._-])(?:season|s)\s*0*(\d{1,2})(?:$|[\s._-])/i.exec(folderName);
  if (m) return parseInt(m[1], 10);
  return null;
}

function parseEpisodeFromFilename(filename: string, inheritedSeason: number | null): ParsedEp | null {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);

  // Pattern 1: S01E02 / s1.e02 / S01 E02
  const seMatch = /(?:^|[\s._-])s0*(\d{1,2})[\s._-]*e0*(\d{1,3})(?:[\s._-]+(.*))?$/i.exec(base);
  if (seMatch) {
    const seasonNumber = parseInt(seMatch[1], 10);
    const episodeNumber = parseInt(seMatch[2], 10);
    const rawRest = seMatch[3] ? cleanTitle(seMatch[3]) : '';
    return {
      seasonNumber,
      episodeNumber,
      title: rawRest || filename,
    };
  }

  // Pattern 2: 1x02
  const xMatch = /(?:^|[\s._-])(\d{1,2})x0*(\d{1,3})(?:[\s._-]+(.*))?$/i.exec(base);
  if (xMatch) {
    const seasonNumber = parseInt(xMatch[1], 10);
    const episodeNumber = parseInt(xMatch[2], 10);
    const rawRest = xMatch[3] ? cleanTitle(xMatch[3]) : '';
    return {
      seasonNumber,
      episodeNumber,
      title: rawRest || filename,
    };
  }

  // Pattern 3: Ep# / E## / eps1.0 (works in Season subfolders or defaults to Season 1)
  const epExplicitMatch =
    /(?:^|[\s._-])(?:ep|eps|episode|e)[\s._-]*0*(\d{1,3})(?:[._](\d+))?(?:[\s._-]+(.*))?$/i.exec(
      base
    );
  if (epExplicitMatch) {
    const epNum =
      epExplicitMatch[2] !== undefined
        ? parseInt(epExplicitMatch[2], 10) + 1
        : parseInt(epExplicitMatch[1], 10);
    if (epNum > 0 && epNum < 300) {
      const rawRest = epExplicitMatch[3] ? cleanTitle(epExplicitMatch[3]) : '';
      return {
        seasonNumber: inheritedSeason ?? 1,
        episodeNumber: epNum,
        title: rawRest || filename,
      };
    }
  }

  // Pattern 4: _## suffix/separator (e.g. Show_08.mkv or Show_08_Title.mkv)
  const underMatch = /_0*(\d{1,3})(?:[._\s-]+(.*))?$/i.exec(base);
  if (underMatch) {
    const epNum = parseInt(underMatch[1], 10);
    if (epNum > 0 && epNum < 300) {
      const rawRest = underMatch[2] ? cleanTitle(underMatch[2]) : '';
      return {
        seasonNumber: inheritedSeason ?? 1,
        episodeNumber: epNum,
        title: rawRest || filename,
      };
    }
  }

  // Pattern 5: Inside a Season folder -> leading numeric 01 / 01 - Title
  if (inheritedSeason !== null) {
    const numMatch = /^\s*0*(\d{1,3})(?:[\s._-]+(.*))?$/i.exec(base);
    if (numMatch) {
      const epNum = parseInt(numMatch[1], 10);
      if (epNum > 0 && epNum < 300) {
        const rawRest = numMatch[2] ? cleanTitle(numMatch[2]) : '';
        return {
          seasonNumber: inheritedSeason,
          episodeNumber: epNum,
          title: rawRest || filename,
        };
      }
    }
  }

  return null;
}

function findSidecarThumbnail(videoPath: string): string | undefined {
  const dir = path.dirname(videoPath);
  const base = path.basename(videoPath, path.extname(videoPath));
  const candidateDirs = [dir, path.join(dir, 'thumbs'), path.join(dir, 'thumbnails')];
  for (const d of candidateDirs) {
    for (const ext of THUMB_EXTS) {
      const p = path.join(d, `${base}${ext}`);
      if (fs.existsSync(p)) {
        return buildMediaUrl(p);
      }
    }
  }
  return undefined;
}

function walkFolder(
  dirPath: string,
  depth: number,
  inheritedSeason: number | null,
  map: Map<number, VhsEpisode[]>
): void {
  if (depth > MAX_DEPTH) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  const fallbackFiles: Array<{ fullPath: string; name: string }> = [];

  for (const dirent of entries) {
    if (dirent.name.startsWith('.')) continue;
    const fullPath = path.join(dirPath, dirent.name);
    if (dirent.isDirectory()) {
      const lower = dirent.name.toLowerCase();
      if (lower === 'thumbs' || lower === 'thumbnails' || lower === 'extras' || lower === 'featurettes') {
        continue;
      }
      const nextSeason = parseSeasonFromFolderName(dirent.name) ?? inheritedSeason;
      walkFolder(fullPath, depth + 1, nextSeason, map);
    } else if (dirent.isFile()) {
      const ext = path.extname(dirent.name).toLowerCase();
      if (!VIDEO_EXTS.has(ext)) continue;
      const parsed = parseEpisodeFromFilename(dirent.name, inheritedSeason);
      if (parsed) {
        const list = map.get(parsed.seasonNumber) || [];
        list.push({
          episodeNumber: parsed.episodeNumber,
          title: parsed.title,
          localPath: fullPath,
          thumbnail: findSidecarThumbnail(fullPath),
        });
        map.set(parsed.seasonNumber, list);
      } else {
        fallbackFiles.push({ fullPath, name: dirent.name });
      }
    }
  }

  // Fallback for video files inside a Season folder that didn't match standard episode numbering
  if (fallbackFiles.length > 0 && inheritedSeason !== null) {
    fallbackFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const list = map.get(inheritedSeason) || [];
    let nextEp = list.length + 1;
    for (const f of fallbackFiles) {
      list.push({
        episodeNumber: nextEp++,
        title: f.name,
        localPath: f.fullPath,
        thumbnail: findSidecarThumbnail(f.fullPath),
      });
    }
    map.set(inheritedSeason, list);
  }
}

export function scanSeriesFolder(rootFolderPath: string): VhsSeason[] {
  if (!rootFolderPath || typeof rootFolderPath !== 'string') return [];
  if (!fs.existsSync(rootFolderPath)) return [];
  try {
    if (!fs.statSync(rootFolderPath).isDirectory()) return [];
  } catch {
    return [];
  }

  const seasonMap = new Map<number, VhsEpisode[]>();
  const rootSeason = parseSeasonFromFolderName(path.basename(rootFolderPath));
  walkFolder(rootFolderPath, 0, rootSeason, seasonMap);

  const seasons: VhsSeason[] = [...seasonMap.entries()]
    .sort(([a], [b]) => a - b)
    .map(([seasonNumber, episodes]) => ({
      seasonNumber,
      episodes: episodes.sort((a, b) => {
        if (a.episodeNumber !== b.episodeNumber) return a.episodeNumber - b.episodeNumber;
        return a.title.localeCompare(b.title, undefined, { numeric: true });
      }),
    }));

  return seasons;
}

/**
 * Live filesystem verification & merge for TV series episodes:
 * 1. Prunes any saved episodes whose `localPath` no longer exists on disk.
 * 2. When `localPathType === 'folder'`, recursively scans for newly added video/.lnk files
 *    and merges them into existing seasons without wiping saved titles/runtimes/thumbnails.
 */
export function syncSeriesEpisodes(entry: {
  id: string;
  seasons?: VhsSeason[];
  localPath?: string;
  localPathType?: 'file' | 'folder';
}): SyncSeriesResult {
  const originalSeasons = Array.isArray(entry.seasons) ? entry.seasons : [];
  let originalCount = 0;
  let removedCount = 0;
  let addedCount = 0;

  const seasonMap = new Map<number, Map<string, VhsEpisode>>();
  const prevBySlot = new Map<string, VhsEpisode>();

  for (const s of originalSeasons) {
    if (!s || typeof s.seasonNumber !== 'number' || !Array.isArray(s.episodes)) continue;
    for (const ep of s.episodes) {
      if (!ep) continue;
      originalCount += 1;
      prevBySlot.set(`${s.seasonNumber}:${ep.episodeNumber}`, ep);

      const existsOnDisk = Boolean(ep.localPath && fs.existsSync(ep.localPath));
      if (!existsOnDisk) {
        removedCount += 1;
        continue;
      }

      let epMap = seasonMap.get(s.seasonNumber);
      if (!epMap) {
        epMap = new Map();
        seasonMap.set(s.seasonNumber, epMap);
      }
      epMap.set(normalizePathKey(ep.localPath), { ...ep });
    }
  }

  if (
    entry.localPathType === 'folder' &&
    entry.localPath &&
    fs.existsSync(entry.localPath)
  ) {
    const scanned = scanSeriesFolder(entry.localPath);
    for (const s of scanned) {
      let epMap = seasonMap.get(s.seasonNumber);
      if (!epMap) {
        epMap = new Map();
        seasonMap.set(s.seasonNumber, epMap);
      }
      for (const scannedEp of s.episodes) {
        const key = normalizePathKey(scannedEp.localPath);
        const existing = epMap.get(key);
        if (existing) {
          if (!existing.thumbnail && scannedEp.thumbnail) {
            existing.thumbnail = scannedEp.thumbnail;
          }
          continue;
        }
        // Preserve custom title/runtime/thumbnail if replacing same slot number
        const slotSaved = prevBySlot.get(`${s.seasonNumber}:${scannedEp.episodeNumber}`);
        epMap.set(key, {
          ...scannedEp,
          title: slotSaved?.title || scannedEp.title,
          runtime: slotSaved?.runtime || scannedEp.runtime,
          thumbnail: slotSaved?.thumbnail || scannedEp.thumbnail,
        });
        addedCount += 1;
      }
    }
  }

  const seasons: VhsSeason[] = [...seasonMap.entries()]
    .filter(([, epMap]) => epMap.size > 0)
    .sort(([a], [b]) => a - b)
    .map(([seasonNumber, epMap]) => ({
      seasonNumber,
      episodes: [...epMap.values()].sort((a, b) => {
        if (a.episodeNumber !== b.episodeNumber) return a.episodeNumber - b.episodeNumber;
        return a.title.localeCompare(b.title, undefined, { numeric: true });
      }),
    }));

  const changed =
    removedCount > 0 ||
    addedCount > 0 ||
    seasons.length !== originalSeasons.length ||
    seasons.reduce((sum, s) => sum + s.episodes.length, 0) !== originalCount;

  return {
    seasons,
    changed,
    removedCount,
    addedCount,
  };
}

const AUDIO_VIDEO_EXTS = new Set([
  '.flac',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.opus',
  '.alac',
  '.aiff',
  '.mp4',
  '.mkv',
  '.webm',
  '.mov',
  '.lnk',
]);

function parseTrackFromFilename(filename: string): { trackNumber: number | null; title: string } {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);

  // Match "1-02 Title", "01 - Title", "01. Title", "Track 02 - Title"
  const discTrack = /^\s*(\d{1,2})[-.](\d{2,3})[\s._-]+(.+)$/i.exec(base);
  if (discTrack) {
    const disc = parseInt(discTrack[1], 10);
    const tr = parseInt(discTrack[2], 10);
    return {
      trackNumber: disc > 1 ? (disc - 1) * 20 + tr : tr,
      title: cleanTitle(discTrack[3]) || filename,
    };
  }

  const trackPrefix = /^\s*(?:track\s*)?0*(\d{1,3})[\s._-]+(.+)$/i.exec(base);
  if (trackPrefix) {
    const tr = parseInt(trackPrefix[1], 10);
    if (tr > 0 && tr < 500) {
      return {
        trackNumber: tr,
        title: cleanTitle(trackPrefix[2]) || filename,
      };
    }
  }

  return {
    trackNumber: null,
    title: cleanTitle(base) || filename,
  };
}

function walkAlbumFolder(
  dirPath: string,
  depth: number,
  collected: Array<{ trackNumber: number | null; title: string; localPath: string; thumbnail?: string }>
): void {
  if (depth > 3) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const dirent of entries) {
    if (dirent.name.startsWith('.')) continue;
    const fullPath = path.join(dirPath, dirent.name);
    if (dirent.isDirectory()) {
      const lower = dirent.name.toLowerCase();
      if (lower === 'artwork' || lower === 'scans' || lower === 'covers' || lower === 'thumbs') {
        continue;
      }
      walkAlbumFolder(fullPath, depth + 1, collected);
    } else if (dirent.isFile()) {
      const ext = path.extname(dirent.name).toLowerCase();
      if (!AUDIO_VIDEO_EXTS.has(ext)) continue;
      const parsed = parseTrackFromFilename(dirent.name);
      collected.push({
        trackNumber: parsed.trackNumber,
        title: parsed.title,
        localPath: fullPath,
        thumbnail: findSidecarThumbnail(fullPath),
      });
    }
  }
}

export function scanAlbumFolder(rootFolderPath: string): import('./types').VhsTrack[] {
  if (!rootFolderPath || typeof rootFolderPath !== 'string') return [];
  if (!fs.existsSync(rootFolderPath)) return [];
  try {
    if (!fs.statSync(rootFolderPath).isDirectory()) return [];
  } catch {
    return [];
  }

  const raw: Array<{ trackNumber: number | null; title: string; localPath: string; thumbnail?: string }> = [];
  walkAlbumFolder(rootFolderPath, 0, raw);

  raw.sort((a, b) => {
    if (a.trackNumber !== null && b.trackNumber !== null && a.trackNumber !== b.trackNumber) {
      return a.trackNumber - b.trackNumber;
    }
    if (a.trackNumber !== null && b.trackNumber === null) return -1;
    if (a.trackNumber === null && b.trackNumber !== null) return 1;
    return a.title.localeCompare(b.title, undefined, { numeric: true });
  });

  let seq = 1;
  return raw.map((item) => {
    const num = item.trackNumber ?? seq;
    seq = Math.max(seq + 1, num + 1);
    return {
      trackNumber: num,
      title: item.title,
      localPath: item.localPath,
      thumbnail: item.thumbnail,
    };
  });
}

export function syncAlbumTracks(entry: {
  id: string;
  tracks?: import('./types').VhsTrack[];
  localPath?: string;
  localPathType?: 'file' | 'folder';
}): import('./types').SyncAlbumResult {
  const originalTracks = Array.isArray(entry.tracks) ? entry.tracks : [];
  let removedCount = 0;
  let addedCount = 0;

  const byPath = new Map<string, import('./types').VhsTrack>();
  const prevByNum = new Map<number, import('./types').VhsTrack>();

  for (const tr of originalTracks) {
    if (!tr) continue;
    prevByNum.set(tr.trackNumber, tr);
    // Keep track rows that either don't use a localPath yet (editorial tracklist) or still exist on disk
    if (tr.localPath && !fs.existsSync(tr.localPath)) {
      removedCount += 1;
      continue;
    }
    const key = tr.localPath ? normalizePathKey(tr.localPath) : `editorial:${tr.trackNumber}`;
    byPath.set(key, { ...tr });
  }

  if (entry.localPathType === 'folder' && entry.localPath && fs.existsSync(entry.localPath)) {
    const scanned = scanAlbumFolder(entry.localPath);
    for (const sc of scanned) {
      const key = normalizePathKey(sc.localPath);
      if (byPath.has(key)) continue;
      // Drop pure editorial placeholder at same trackNumber when superseded by a scanned disk file
      const editorialKey = `editorial:${sc.trackNumber}`;
      const prev = byPath.get(editorialKey) || prevByNum.get(sc.trackNumber);
      if (byPath.has(editorialKey)) {
        byPath.delete(editorialKey);
      }
      byPath.set(key, {
        ...sc,
        title: prev?.title || sc.title,
        duration: prev?.duration || sc.duration,
        thumbnail: prev?.thumbnail || sc.thumbnail,
        musicVideoUrl: prev?.musicVideoUrl,
      });
      addedCount += 1;
    }
  }

  const tracks = [...byPath.values()].sort((a, b) => {
    if (a.trackNumber !== b.trackNumber) return a.trackNumber - b.trackNumber;
    return a.title.localeCompare(b.title, undefined, { numeric: true });
  });

  const changed = removedCount > 0 || addedCount > 0 || tracks.length !== originalTracks.length;
  return { tracks, changed, removedCount, addedCount };
}
