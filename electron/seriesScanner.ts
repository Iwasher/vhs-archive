import fs from 'fs';
import path from 'path';
import type { VhsEpisode, VhsSeason } from './types';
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

  // Pattern 3: Inside a Season folder -> E01 / Ep01 / eps1.0 / leading 01
  if (inheritedSeason !== null) {
    const epMatch = /(?:^|[\s._-])(?:ep|eps|e)?0*(\d{1,3})(?:[._](\d+))?(?:[\s._-]+(.*))?$/i.exec(base);
    if (epMatch) {
      const epNum = epMatch[2] !== undefined ? parseInt(epMatch[2], 10) + 1 : parseInt(epMatch[1], 10);
      if (epNum > 0 && epNum < 300) {
        return {
          seasonNumber: inheritedSeason,
          episodeNumber: epNum,
          title: filename,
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
