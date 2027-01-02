import type { VhsEntry, VhsEpisode, VhsSeason } from '../types/vhs';

const WATCHED_STORAGE_KEY = 'vhs_archive_watched_v1';

type WatchedStore = Record<string, Record<string, boolean>>;

export function normalizeEpisodePath(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/\\/g, '/').toLowerCase();
}

export function formatEpisodeCode(seasonNumber: number, episodeNumber: number): string {
  return `S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(2, '0')}`;
}

export function parseEpisodeCode(code?: string): { season: number; ep: number } | null {
  if (!code) return null;
  const m = /S(\d+)E(\d+)/i.exec(code);
  if (!m) return null;
  return { season: parseInt(m[1], 10), ep: parseInt(m[2], 10) };
}

function readWatchedStore(): WatchedStore {
  try {
    const raw = localStorage.getItem(WATCHED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as WatchedStore;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeWatchedStore(store: WatchedStore): void {
  try {
    localStorage.setItem(WATCHED_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage restrictions
  }
}

export function getMergedWatchedMap(entry: Pick<VhsEntry, 'id' | 'watchedEpisodes'>): Record<string, boolean> {
  const store = readWatchedStore();
  return {
    ...(entry.watchedEpisodes || {}),
    ...(store[entry.id] || {}),
  };
}

export function isEpisodeWatched(
  entry: Pick<VhsEntry, 'id' | 'watchedEpisodes'>,
  seasonNumber: number,
  episode: Pick<VhsEpisode, 'episodeNumber' | 'localPath'>
): boolean {
  const map = getMergedWatchedMap(entry);
  const code = formatEpisodeCode(seasonNumber, episode.episodeNumber);
  const normPath = normalizeEpisodePath(episode.localPath);
  if (normPath && map[normPath] !== undefined) {
    return Boolean(map[normPath]);
  }
  return Boolean(map[code]);
}

export function setEpisodeWatchedState(
  entry: Pick<VhsEntry, 'id' | 'watchedEpisodes'>,
  seasonNumber: number,
  episode: Pick<VhsEpisode, 'episodeNumber' | 'localPath'>,
  watched: boolean
): Record<string, boolean> {
  const store = readWatchedStore();
  const nextSeriesMap: Record<string, boolean> = {
    ...(entry.watchedEpisodes || {}),
    ...(store[entry.id] || {}),
  };
  const code = formatEpisodeCode(seasonNumber, episode.episodeNumber);
  const normPath = normalizeEpisodePath(episode.localPath);

  if (watched) {
    if (normPath) nextSeriesMap[normPath] = true;
    nextSeriesMap[code] = true;
  } else {
    if (normPath) delete nextSeriesMap[normPath];
    delete nextSeriesMap[code];
  }

  store[entry.id] = nextSeriesMap;
  writeWatchedStore(store);
  return nextSeriesMap;
}

/**
 * Picks the best episode to auto-select when opening a TV series in Focus Mode:
 * 1. Next unwatched episode (preferring immediately after the latest watched episode,
 *    or the first unwatched episode in the series).
 * 2. Fallback to the last watched episode (or lastEpisodeCode) if all episodes are watched.
 */
export function resolveNextUnwatchedEpisode(
  entry: Pick<VhsEntry, 'id' | 'lastEpisodeCode' | 'watchedEpisodes'>,
  seasons: VhsSeason[]
): { seasonNumber: number; episodeNumber: number } {
  const flat: Array<{ seasonNumber: number; ep: VhsEpisode; watched: boolean }> = [];
  for (const s of seasons) {
    for (const ep of s.episodes) {
      flat.push({
        seasonNumber: s.seasonNumber,
        ep,
        watched: isEpisodeWatched(entry, s.seasonNumber, ep),
      });
    }
  }

  if (flat.length === 0) {
    return { seasonNumber: 1, episodeNumber: 1 };
  }

  let lastWatchedIdx = -1;
  for (let i = 0; i < flat.length; i++) {
    if (flat[i].watched) lastWatchedIdx = i;
  }

  // Look right after the last watched episode first ("next unwatched episode")
  if (lastWatchedIdx >= 0) {
    for (let i = lastWatchedIdx + 1; i < flat.length; i++) {
      if (!flat[i].watched) {
        return { seasonNumber: flat[i].seasonNumber, episodeNumber: flat[i].ep.episodeNumber };
      }
    }
  }

  // Otherwise pick the first unwatched episode in the series
  const firstUnwatched = flat.find((item) => !item.watched);
  if (firstUnwatched) {
    return {
      seasonNumber: firstUnwatched.seasonNumber,
      episodeNumber: firstUnwatched.ep.episodeNumber,
    };
  }

  // All episodes are watched -> fall back to last watched or lastEpisodeCode
  if (lastWatchedIdx >= 0) {
    return {
      seasonNumber: flat[lastWatchedIdx].seasonNumber,
      episodeNumber: flat[lastWatchedIdx].ep.episodeNumber,
    };
  }

  const parsed = parseEpisodeCode(entry.lastEpisodeCode);
  if (parsed) {
    return { seasonNumber: parsed.season, episodeNumber: parsed.ep };
  }

  return { seasonNumber: flat[0].seasonNumber, episodeNumber: flat[0].ep.episodeNumber };
}

export function formatTrackCode(trackNumber: number): string {
  return `T${String(trackNumber).padStart(2, '0')}`;
}

export function isTrackWatched(
  entry: Pick<VhsEntry, 'id' | 'watchedEpisodes'>,
  track: Pick<import('../types/vhs').VhsTrack, 'trackNumber' | 'localPath'>
): boolean {
  const map = getMergedWatchedMap(entry);
  const code = formatTrackCode(track.trackNumber);
  const normPath = normalizeEpisodePath(track.localPath);
  if (normPath && map[normPath] !== undefined) {
    return Boolean(map[normPath]);
  }
  return Boolean(map[code]);
}

export function setTrackWatchedState(
  entry: Pick<VhsEntry, 'id' | 'watchedEpisodes'>,
  track: Pick<import('../types/vhs').VhsTrack, 'trackNumber' | 'localPath'>,
  watched: boolean
): Record<string, boolean> {
  const store = readWatchedStore();
  const nextSeriesMap: Record<string, boolean> = {
    ...(entry.watchedEpisodes || {}),
    ...(store[entry.id] || {}),
  };
  const code = formatTrackCode(track.trackNumber);
  const normPath = normalizeEpisodePath(track.localPath);

  if (watched) {
    if (normPath) nextSeriesMap[normPath] = true;
    nextSeriesMap[code] = true;
  } else {
    if (normPath) delete nextSeriesMap[normPath];
    delete nextSeriesMap[code];
  }

  store[entry.id] = nextSeriesMap;
  writeWatchedStore(store);
  return nextSeriesMap;
}
