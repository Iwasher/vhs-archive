import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createInitialDatabase } from './data/sampleLibrary';
import { SAMPLE_CD_ENTRIES } from './data/sampleCdLibrary';
import type {
  ArchiveDatabase,
  ArchiveMediaType,
  ArchiveSettings,
  TextZoomZone,
  TrailerCacheState,
  VhsEntry,
  VhsEpisode,
  VhsTrack,
} from './types/vhs';
import {
  cacheAllTrailers,
  cacheTrailer,
  exportLibrary,
  getTrailerCacheState,
  importLibrary,
  isAppFullscreen,
  isElectronEnv,
  loadDatabase,
  onAppFullscreenChanged,
  onTrailerCached,
  onTrailerProgress,
  openLocalPath,
  quitApp,
  resolveCachedTrailerUrl,
  saveDatabase,
  scanAlbumFolder,
  scanSeriesFolder,
  showInFolder,
  syncAlbumTracks,
  syncSeriesEpisodes,
  toggleAppFullscreen,
} from './utils/storageBridge';
import { importZipPack } from './utils/zipPack';
import { sortEntriesByYear } from './utils/sortEntries';
import {
  formatTrackCode,
  setEpisodeWatchedState,
  setTrackWatchedState,
} from './utils/watchedStorage';
import {
  isSoundMuted,
  playCassetteClack,
  playExitFocus,
  playShelfTick,
  playSlipcaseOpen,
  playVcrLoad,
  primeSoundEngine,
  toggleSoundMuted,
} from './utils/soundFx';
import { invalidateEntryTextures, releaseFocusEntryTextures } from './utils/textureCache';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/ui/Header';
import { WaveCallout } from './components/ui/WaveCallout';
import { BrowseBottomHud } from './components/ui/BrowseBottomHud';
import { FocusOverlay, type EpisodePlayRequest } from './components/ui/FocusOverlay';
import { CdMusicVideoBackdrop } from './components/ui/CdMusicVideoBackdrop';
import { CdFocusOverlay } from './components/ui/CdFocusOverlay';
import { AddEditModal } from './components/ui/AddEditModal';
import { SettingsModal } from './components/ui/SettingsModal';
import { LibraryDrawer } from './components/ui/LibraryDrawer';
import {
  ArchiveStage,
  type CdFocusView,
  type VcrPhase,
} from './components/three/ArchiveStage';

interface ToastState {
  message: string;
  tone: 'info' | 'error';
}

function parseDurationSec(raw?: string): number {
  if (!raw) return 240;
  const trimmed = raw.trim();
  const colon = trimmed.match(/(\d+)\s*:\s*(\d{1,2})/);
  if (colon) {
    return Math.max(15, parseInt(colon[1], 10) * 60 + parseInt(colon[2], 10));
  }
  const mins = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:min|m\b)/i);
  if (mins) {
    return Math.max(15, Math.round(parseFloat(mins[1]) * 60));
  }
  const secs = trimmed.match(/(\d+)\s*(?:sec|s\b)/i);
  if (secs) {
    return Math.max(15, parseInt(secs[1], 10));
  }
  return 240;
}

const ArchiveApp: React.FC = () => {
  const [db, setDb] = useState<ArchiveDatabase>(() => createInitialDatabase());
  const dbRef = useRef<ArchiveDatabase>(db);
  dbRef.current = db;
  const [hydrated, setHydrated] = useState(false);

  // Archive section: 'vhs' (CRT/tape library) | 'cd' (DISC album library)
  const [activeSection, setActiveSection] = useState<ArchiveMediaType>('vhs');
  const lastSectionIndexRef = useRef<Record<ArchiveMediaType, number>>({ vhs: 0, cd: 0 });
  const cdVisitedRef = useRef(false);

  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [activeIndex, setActiveIndex] = useState<number>(0);

  // Sound FX state (Web Audio API, persisted in localStorage)
  const [soundMuted, setSoundMuted] = useState<boolean>(() => isSoundMuted());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Trailer cache & TV/Album filesystem sync state
  const [trailerCacheState, setTrailerCacheState] = useState<TrailerCacheState | null>(null);
  const [cachedMediaUrls, setCachedMediaUrls] = useState<Record<string, string>>({});
  const [syncingEpisodes, setSyncingEpisodes] = useState(false);
  const [syncingTracks, setSyncingTracks] = useState(false);

  // Focus Mode state (shared + VHS VCR + CD player)
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [focusStep, setFocusStep] = useState<0 | 1 | 2>(0);
  const [zoomZone, setZoomZone] = useState<TextZoomZone | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [vcrPhase, setVcrPhase] = useState<VcrPhase>('idle');
  const vcrTimersRef = useRef<number[]>([]);

  // CD Focus Mode state (music video backdrop + corner spinning disc + jewel case inspect)
  const [cdFocusView, setCdFocusView] = useState<CdFocusView>('corner');
  const [cdPlaying, setCdPlaying] = useState<boolean>(false);
  const [cdVideoMuted, setCdVideoMuted] = useState<boolean>(false);
  const [cdCurrentTime, setCdCurrentTime] = useState<number>(0);
  const [cdDuration, setCdDuration] = useState<number>(240);
  const [cdActiveTrackIndex, setCdActiveTrackIndex] = useState<number>(0);
  const [cdPauseCue, setCdPauseCue] = useState<'play' | 'pause' | null>(null);
  const [cdHasNativeVideo, setCdHasNativeVideo] = useState<boolean>(false);
  const cdVideoRef = useRef<HTMLVideoElement | null>(null);
  const cdCueTimerRef = useRef<number | null>(null);

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<VhsEntry | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const calloutAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void isAppFullscreen().then(setIsFullscreen);
    return onAppFullscreenChanged(setIsFullscreen);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    void toggleAppFullscreen().then(setIsFullscreen);
  }, []);

  const clearVcrTimers = useCallback(() => {
    for (const id of vcrTimersRef.current) window.clearTimeout(id);
    vcrTimersRef.current = [];
  }, []);

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }, []);

  const persistDb = useCallback(async (next: ArchiveDatabase) => {
    const sortedNext: ArchiveDatabase = {
      ...next,
      entries: sortEntriesByYear(next.entries),
    };
    dbRef.current = sortedNext;
    setDb(sortedNext);
    await saveDatabase(sortedNext);
  }, []);

  // Keep Web Audio unlocked/resumed across pointer, keyboard, and window refocus interactions
  useEffect(() => {
    const unlock = () => {
      primeSoundEngine();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        primeSoundEngine();
      }
    };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('mousedown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('mousedown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Subscribe to Electron yt-dlp trailer cache progress & completion events (defer initial state check after first frame)
  useEffect(() => {
    if (!isElectronEnv()) return;
    let cancelled = false;
    let idleTimer: number | null = null;
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idleId: number | null = null;

    const kickInitialSync = () => {
      if (cancelled) return;
      void getTrailerCacheState().then((state) => {
        if (!cancelled) setTrailerCacheState(state);
      });
    };

    if (typeof w.requestIdleCallback === 'function') {
      idleTimer = window.setTimeout(() => {
        idleId = w.requestIdleCallback!(kickInitialSync, { timeout: 1500 });
      }, 1200);
    } else {
      idleTimer = window.setTimeout(kickInitialSync, 1400);
    }

    const offProgress = onTrailerProgress((state) => {
      setTrailerCacheState(state);
    });

    const offCached = onTrailerCached((ev) => {
      if (ev.localPath && ev.mediaUrl) {
        setCachedMediaUrls((prev) => ({ ...prev, [ev.entryId]: ev.mediaUrl! }));
        const current = dbRef.current;
        const idx = current.entries.findIndex((e) => e.id === ev.entryId);
        if (idx >= 0 && current.entries[idx].cachedTrailerPath !== ev.localPath) {
          const nextEntries = current.entries.map((e) =>
            e.id === ev.entryId ? { ...e, cachedTrailerPath: ev.localPath } : e
          );
          void persistDb({ ...current, entries: nextEntries });
        }
      } else if (ev.error) {
        notify(ev.error, 'error');
      }
    });

    return () => {
      cancelled = true;
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      if (idleId !== null && typeof w.cancelIdleCallback === 'function') {
        w.cancelIdleCallback(idleId);
      }
      offProgress();
      offCached();
    };
  }, [persistDb, notify]);

  useEffect(() => {
    void loadDatabase().then((loaded) => {
      const defaults = createInitialDatabase().settings;
      const hasCdEntries = loaded.entries.some((e) => e.mediaType === 'cd');
      const shouldSeedCd = !hasCdEntries && !loaded.settings?.seededCdSamples;
      const combinedEntries = shouldSeedCd
        ? [...loaded.entries, ...SAMPLE_CD_ENTRIES.map((e) => ({ ...e }))]
        : loaded.entries;
      const sortedEntries = sortEntriesByYear(combinedEntries);

      const mergedSettings: ArchiveSettings = {
        ...defaults,
        ...loaded.settings,
        shelfViewMode: 'shelf',
        enableParallax: false,
        trailerCacheDir: loaded.settings?.trailerCacheDir || 'B:\\Trailers',
        scrollSpeed: loaded.settings?.scrollSpeed ?? 1.0,
        cdBrandTitle: loaded.settings?.cdBrandTitle || defaults.cdBrandTitle,
        cdHeaderRightText: loaded.settings?.cdHeaderRightText || defaults.cdHeaderRightText,
        cdCategories:
          loaded.settings?.cdCategories && loaded.settings.cdCategories.length > 0
            ? loaded.settings.cdCategories
            : defaults.cdCategories,
        seededCdSamples: loaded.settings?.seededCdSamples || shouldSeedCd || hasCdEntries,
      };

      const nextDb = { ...loaded, settings: mergedSettings, entries: sortedEntries };
      dbRef.current = nextDb;
      setDb(nextDb);
      if (shouldSeedCd) {
        void saveDatabase(nextDb);
      }

      const vhsEntries = sortedEntries.filter((e) => (e.mediaType || 'vhs') === 'vhs');
      const heroIdx = vhsEntries.findIndex((e) => e.id === 'vhs-throne-of-blood-1957');
      if (heroIdx >= 0) setActiveIndex(heroIdx);
      else setActiveIndex(0);
      setHydrated(true);
    });
    return () => {
      clearVcrTimers();
      if (cdCueTimerRef.current !== null) window.clearTimeout(cdCueTimerRef.current);
    };
  }, [clearVcrTimers]);

  const handleToggleMute = useCallback(() => {
    primeSoundEngine();
    const nextMuted = toggleSoundMuted();
    setSoundMuted(nextMuted);
    if (!nextMuted) playShelfTick();
  }, []);

  const sectionEntries = useMemo(
    () => db.entries.filter((e) => (e.mediaType || 'vhs') === activeSection),
    [db.entries, activeSection]
  );

  const activeCategories = useMemo(
    () =>
      activeSection === 'cd'
        ? db.settings.cdCategories ?? createInitialDatabase().settings.cdCategories ?? []
        : db.settings.categories,
    [activeSection, db.settings.cdCategories, db.settings.categories]
  );

  const filteredEntries = useMemo(() => {
    if (activeCategory === 'ALL') return sectionEntries;
    return sectionEntries.filter((e) => e.category === activeCategory);
  }, [sectionEntries, activeCategory]);

  const clampedIndex = Math.max(
    0,
    Math.min(Math.max(0, filteredEntries.length - 1), activeIndex)
  );
  const activeEntry = filteredEntries[clampedIndex] || null;
  const focusedEntry = useMemo(
    () => (focusedId ? db.entries.find((e) => e.id === focusedId) || null : null),
    [db.entries, focusedId]
  );

  const totalWithRemoteTrailer = useMemo(
    () =>
      db.entries.filter((e) => Boolean(e.trailerUrl && /^https?:\/\//i.test(e.trailerUrl.trim())))
        .length,
    [db.entries]
  );

  const cachedCount = useMemo(
    () =>
      db.entries.filter(
        (e) =>
          Boolean(e.trailerUrl && /^https?:\/\//i.test(e.trailerUrl.trim())) &&
          Boolean(e.cachedTrailerPath || cachedMediaUrls[e.id])
      ).length,
    [db.entries, cachedMediaUrls]
  );

  const handleSelectSection = useCallback(
    (nextSection: ArchiveMediaType) => {
      if (nextSection === activeSection) return;
      primeSoundEngine();
      playCassetteClack();
      lastSectionIndexRef.current[activeSection] = clampedIndex;
      clearVcrTimers();
      setFocusedId(null);
      setFocusStep(0);
      setZoomZone(null);
      setInfoOpen(false);
      setVcrPhase('idle');
      setCdPlaying(false);
      setActiveSection(nextSection);
      setActiveCategory('ALL');

      const nextList = dbRef.current.entries.filter(
        (e) => (e.mediaType || 'vhs') === nextSection
      );
      if (nextSection === 'cd' && !cdVisitedRef.current) {
        cdVisitedRef.current = true;
        const kidBIdx = nextList.findIndex((e) => e.id === 'cd-kid-b-2000');
        setActiveIndex(kidBIdx >= 0 ? kidBIdx : 0);
      } else {
        const saved = lastSectionIndexRef.current[nextSection] ?? 0;
        setActiveIndex(Math.max(0, Math.min(Math.max(0, nextList.length - 1), saved)));
      }
    },
    [activeSection, clampedIndex, clearVcrTimers]
  );

  const handleSelectCategory = (cat: string) => {
    setActiveCategory(cat);
    setActiveIndex(0);
    playShelfTick();
  };

  const handleRefetchTrailer = useCallback(
    (entryId: string, url: string) => {
      if (!isElectronEnv()) {
        notify('yt-dlp trailer caching requires the packaged Electron desktop app.', 'error');
        return;
      }
      setCachedMediaUrls((prev) => {
        const next = { ...prev };
        delete next[entryId];
        return next;
      });
      notify('Re-fetching trailer via yt-dlp…');
      void cacheTrailer({
        entryId,
        url,
        cacheDir: dbRef.current.settings.trailerCacheDir,
        priority: true,
        force: true,
      }).then((res) => {
        if (!res.ok && res.error) notify(res.error, 'error');
      });
    },
    [notify]
  );

  const handleSyncAllTrailers = useCallback(
    (cacheDirOverride?: string) => {
      if (!isElectronEnv()) {
        notify('yt-dlp trailer caching requires the packaged Electron desktop app.', 'error');
        return;
      }
      const targetDir = cacheDirOverride?.trim() || dbRef.current.settings.trailerCacheDir;
      void cacheAllTrailers({
        entries: dbRef.current.entries.map((e) => ({
          id: e.id,
          trailerUrl: e.trailerUrl,
          cachedTrailerPath: e.cachedTrailerPath,
        })),
        cacheDir: targetDir,
      }).then((state) => {
        setTrailerCacheState(state);
        if (state.active.length === 0 && state.queued.length === 0) {
          notify('All remote trailers are already cached.');
        } else {
          notify(`Caching ${state.total} trailer(s) in background…`);
        }
      });
    },
    [notify]
  );

  const handleSelectEpisode = useCallback(
    (entryId: string, episodeCode: string) => {
      const current = dbRef.current;
      const target = current.entries.find((e) => e.id === entryId);
      if (!target || target.lastEpisodeCode === episodeCode) return;
      const nextEntries = current.entries.map((e) =>
        e.id === entryId ? { ...e, lastEpisodeCode: episodeCode } : e
      );
      void persistDb({ ...current, entries: nextEntries });
    },
    [persistDb]
  );

  const handleToggleWatchedEpisode = useCallback(
    (entryId: string, seasonNumber: number, episode: VhsEpisode, nextWatched: boolean) => {
      const current = dbRef.current;
      const target = current.entries.find((e) => e.id === entryId);
      if (!target) return;
      const watchedEpisodes = setEpisodeWatchedState(target, seasonNumber, episode, nextWatched);
      const nextEntries = current.entries.map((e) =>
        e.id === entryId ? { ...e, watchedEpisodes } : e
      );
      void persistDb({ ...current, entries: nextEntries });
    },
    [persistDb]
  );

  const handleToggleWatchedTrack = useCallback(
    (entryId: string, track: VhsTrack, nextWatched: boolean) => {
      const current = dbRef.current;
      const target = current.entries.find((e) => e.id === entryId);
      if (!target) return;
      const watchedEpisodes = setTrackWatchedState(target, track, nextWatched);
      const nextEntries = current.entries.map((e) =>
        e.id === entryId ? { ...e, watchedEpisodes } : e
      );
      void persistDb({ ...current, entries: nextEntries });
    },
    [persistDb]
  );

  const runSyncEpisodes = useCallback(
    async (entry: VhsEntry, manual = false) => {
      if (!isElectronEnv()) return;
      if (entry.localPathType !== 'folder' && !entry.seasons?.length) return;
      setSyncingEpisodes(true);
      try {
        const res = await syncSeriesEpisodes({
          id: entry.id,
          seasons: entry.seasons,
          localPath: entry.localPath,
          localPathType: entry.localPathType,
        });
        if (res.changed) {
          const current = dbRef.current;
          const nextEntries = current.entries.map((e) =>
            e.id === entry.id
              ? { ...e, seasons: res.seasons.length > 0 ? res.seasons : undefined }
              : e
          );
          await persistDb({ ...current, entries: nextEntries });
          const parts: string[] = [];
          if (res.addedCount > 0) parts.push(`+${res.addedCount} added`);
          if (res.removedCount > 0) parts.push(`${res.removedCount} missing removed`);
          if (parts.length > 0) notify(`Episodes synced: ${parts.join(', ')}`);
        } else if (manual) {
          notify('All episode files verified on disk.');
        }
      } finally {
        setSyncingEpisodes(false);
      }
    },
    [persistDb, notify]
  );

  const runSyncTracks = useCallback(
    async (entry: VhsEntry, manual = false) => {
      if (!isElectronEnv()) return;
      if (entry.localPathType !== 'folder' && !entry.tracks?.length) return;
      setSyncingTracks(true);
      try {
        const res = await syncAlbumTracks({
          id: entry.id,
          tracks: entry.tracks,
          localPath: entry.localPath,
          localPathType: entry.localPathType,
        });
        if (res.changed) {
          const current = dbRef.current;
          const nextEntries = current.entries.map((e) =>
            e.id === entry.id
              ? { ...e, tracks: res.tracks.length > 0 ? res.tracks : undefined }
              : e
          );
          await persistDb({ ...current, entries: nextEntries });
          const parts: string[] = [];
          if (res.addedCount > 0) parts.push(`+${res.addedCount} added`);
          if (res.removedCount > 0) parts.push(`${res.removedCount} missing removed`);
          if (parts.length > 0) notify(`Tracks synced: ${parts.join(', ')}`);
        } else if (manual) {
          notify('All audio tracks verified on disk.');
        }
      } finally {
        setSyncingTracks(false);
      }
    },
    [persistDb, notify]
  );

  const enterFocus = useCallback(
    (entry: VhsEntry) => {
      clearVcrTimers();
      playSlipcaseOpen();
      setFocusedId(entry.id);
      setFocusStep(0);
      setZoomZone(null);
      setInfoOpen(false);
      setVcrPhase('idle');

      const isCd = (entry.mediaType || 'vhs') === 'cd';
      if (isCd) {
        let initialTrackIdx = 0;
        if (entry.tracks?.length && entry.lastTrackCode) {
          const found = entry.tracks.findIndex(
            (t) => formatTrackCode(t.trackNumber) === entry.lastTrackCode
          );
          if (found >= 0) initialTrackIdx = found;
        }
        setCdFocusView('corner');
        setCdPlaying(true);
        setCdVideoMuted(false);
        setCdCurrentTime(0);
        setCdHasNativeVideo(false);
        setCdActiveTrackIndex(initialTrackIdx);
        setCdDuration(
          parseDurationSec(entry.tracks?.[initialTrackIdx]?.duration || entry.runtime)
        );
      } else {
        setCdPlaying(false);
        setCdFocusView('corner');
      }

      // On-demand priority trailer/music-video caching & live folder sync (Electron only)
      if (isElectronEnv()) {
        if (isCd) {
          if (entry.localPathType === 'folder' || entry.tracks?.length) {
            void runSyncTracks(entry, false);
          }
        } else if (entry.localPathType === 'folder' || entry.seasons?.length) {
          void runSyncEpisodes(entry, false);
        }

        const remoteUrl = entry.trailerUrl?.trim();
        const isHttp = Boolean(remoteUrl && /^https?:\/\//i.test(remoteUrl));
        if (entry.cachedTrailerPath) {
          void resolveCachedTrailerUrl(entry.cachedTrailerPath).then((res) => {
            if (res.exists && res.mediaUrl) {
              setCachedMediaUrls((prev) => ({ ...prev, [entry.id]: res.mediaUrl! }));
            } else if (isHttp && remoteUrl) {
              void cacheTrailer({
                entryId: entry.id,
                url: remoteUrl,
                cacheDir: dbRef.current.settings.trailerCacheDir,
                priority: true,
              });
            }
          });
        } else if (isHttp && remoteUrl) {
          void cacheTrailer({
            entryId: entry.id,
            url: remoteUrl,
            cacheDir: dbRef.current.settings.trailerCacheDir,
            priority: true,
          });
        }
      }
    },
    [clearVcrTimers, runSyncEpisodes, runSyncTracks]
  );

  const exitFocus = useCallback(() => {
    const closingId = focusedId;
    clearVcrTimers();
    playExitFocus();
    setFocusedId(null);
    setFocusStep(0);
    setZoomZone(null);
    setInfoOpen(false);
    setVcrPhase('idle');
    setCdPlaying(false);
    setCdFocusView('corner');
    setCdHasNativeVideo(false);
    if (cdVideoRef.current) {
      try {
        cdVideoRef.current.pause();
        cdVideoRef.current.removeAttribute('src');
        cdVideoRef.current.load();
      } catch {
        // ignore video cleanup errors
      }
    }
    if (closingId) {
      window.setTimeout(() => {
        releaseFocusEntryTextures(closingId);
      }, 240);
    }
  }, [clearVcrTimers, focusedId]);

  // Simulated waveform progress clock when CD music video uses embed or animated stills fallback
  useEffect(() => {
    if (!focusedEntry || focusedEntry.mediaType !== 'cd' || !cdPlaying || cdHasNativeVideo) {
      return;
    }
    const timer = window.setInterval(() => {
      setCdCurrentTime((prev) => {
        const dur = Math.max(15, cdDuration);
        const next = prev + 0.25;
        return next >= dur ? 0 : next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [focusedEntry, cdPlaying, cdHasNativeVideo, cdDuration]);

  const triggerCdPauseCue = useCallback((cue: 'play' | 'pause') => {
    if (cdCueTimerRef.current !== null) window.clearTimeout(cdCueTimerRef.current);
    setCdPauseCue(cue);
    cdCueTimerRef.current = window.setTimeout(() => {
      setCdPauseCue(null);
      cdCueTimerRef.current = null;
    }, 750);
  }, []);

  const handleToggleCdPlayPause = useCallback(() => {
    primeSoundEngine();
    playShelfTick();
    setCdPlaying((prev) => {
      const next = !prev;
      triggerCdPauseCue(next ? 'play' : 'pause');
      const videoEl = cdVideoRef.current;
      if (videoEl) {
        if (next) void videoEl.play().catch(() => {});
        else videoEl.pause();
      }
      return next;
    });
  }, [triggerCdPauseCue]);

  const handleRestartCd = useCallback(() => {
    primeSoundEngine();
    playCassetteClack();
    setCdCurrentTime(0);
    setCdPlaying(true);
    triggerCdPauseCue('play');
    const videoEl = cdVideoRef.current;
    if (videoEl) {
      videoEl.currentTime = 0;
      void videoEl.play().catch(() => {});
    }
  }, [triggerCdPauseCue]);

  const handleStopCd = useCallback(() => {
    primeSoundEngine();
    playCassetteClack();
    setCdPlaying(false);
    setCdCurrentTime(0);
    triggerCdPauseCue('pause');
    const videoEl = cdVideoRef.current;
    if (videoEl) {
      videoEl.pause();
      videoEl.currentTime = 0;
    }
  }, [triggerCdPauseCue]);

  const handleSeekCdRatio = useCallback(
    (ratio: number) => {
      primeSoundEngine();
      playShelfTick();
      const clamped = Math.max(0, Math.min(1, ratio));
      const nextTime = clamped * Math.max(1, cdDuration);
      setCdCurrentTime(nextTime);
      const videoEl = cdVideoRef.current;
      if (videoEl && Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
        videoEl.currentTime = clamped * videoEl.duration;
      }
    },
    [cdDuration]
  );

  const handleToggleCdVideoMute = useCallback(() => {
    primeSoundEngine();
    playShelfTick();
    setCdVideoMuted((prev) => !prev);
  }, []);

  const handleSelectTrack = useCallback(
    (idx: number, launchLocal = false) => {
      if (!focusedEntry || !focusedEntry.tracks?.length) return;
      const track = focusedEntry.tracks[idx];
      if (!track) return;
      primeSoundEngine();
      playShelfTick();
      setCdActiveTrackIndex(idx);
      setCdCurrentTime(0);
      setCdPlaying(true);
      if (!cdHasNativeVideo) {
        setCdDuration(parseDurationSec(track.duration || focusedEntry.runtime));
      }
      const code = formatTrackCode(track.trackNumber);
      const current = dbRef.current;
      const watchedEpisodes = launchLocal
        ? setTrackWatchedState(focusedEntry, track, true)
        : focusedEntry.watchedEpisodes;
      const nextEntries = current.entries.map((e) =>
        e.id === focusedEntry.id
          ? { ...e, lastTrackCode: code, watchedEpisodes }
          : e
      );
      void persistDb({ ...current, entries: nextEntries });
      if (launchLocal) {
        const targetPath = track.localPath || focusedEntry.localPath;
        if (targetPath) {
          void openLocalPath(targetPath).then((res) => {
            if (!res.ok) notify(res.error || 'Could not launch audio track', 'error');
          });
        } else {
          notify(`No local file linked for "${track.title}"`);
        }
      }
    },
    [focusedEntry, cdHasNativeVideo, persistDb, notify]
  );

  const handleToggleCdCaseInspect = useCallback(() => {
    setZoomZone(null);
    setInfoOpen(false);
    setCdFocusView((prev) => {
      if (prev === 'corner') {
        playSlipcaseOpen();
        setFocusStep(0);
        return 'case';
      }
      playExitFocus();
      setFocusStep(0);
      return 'corner';
    });
  }, []);

  // Choreographed 3D VCR insertion sequence (supports single-file movies & TV episodes)
  const handlePlayInVcr = useCallback(
    (episodeOverride?: EpisodePlayRequest) => {
      if (!focusedEntry || vcrPhase !== 'idle') return;
      clearVcrTimers();
      playVcrLoad();
      setInfoOpen(false);
      setZoomZone(null);
      setFocusStep(1);
      setVcrPhase('eject');

      // Automatically mark launched episode as watched and persist selection
      if (episodeOverride) {
        const watchedEpisodes = setEpisodeWatchedState(
          focusedEntry,
          episodeOverride.seasonNumber,
          episodeOverride.episode,
          true
        );
        const current = dbRef.current;
        const nextEntries = current.entries.map((e) =>
          e.id === focusedEntry.id
            ? { ...e, lastEpisodeCode: episodeOverride.code, watchedEpisodes }
            : e
        );
        void persistDb({ ...current, entries: nextEntries });
      }

      const launchPath = episodeOverride?.localPath || focusedEntry.localPath;
      const playLabel = episodeOverride
        ? `${focusedEntry.title} ${episodeOverride.code}`
        : focusedEntry.title;

      const t1 = window.setTimeout(() => setVcrPhase('align'), 650);
      const t2 = window.setTimeout(() => setVcrPhase('insert'), 1380);
      const t3 = window.setTimeout(() => {
        setVcrPhase('playing');
        if (launchPath) {
          void openLocalPath(launchPath).then((res) => {
            if (!res.ok) {
              notify(res.error || 'Could not launch linked file', 'error');
            } else {
              notify(`Playing ${playLabel} — closing launcher…`);
              // Minimal delay guarantees OS shell handoff completes cleanly before app exits
              const tQuit = window.setTimeout(() => {
                void quitApp();
              }, 480);
              vcrTimersRef.current.push(tQuit);
            }
          });
        } else {
          notify(`Loaded "${playLabel}" into VCR (link a local file to launch & auto-close)`);
        }
      }, 2160);

      vcrTimersRef.current = [t1, t2, t3];
    },
    [focusedEntry, vcrPhase, clearVcrTimers, notify, persistDb]
  );

  const handleEjectVcr = useCallback(() => {
    clearVcrTimers();
    playCassetteClack();
    setVcrPhase('align');
    const t1 = window.setTimeout(() => setVcrPhase('eject'), 520);
    const t2 = window.setTimeout(() => {
      setVcrPhase('idle');
      setFocusStep(1);
    }, 1150);
    vcrTimersRef.current = [t1, t2];
  }, [clearVcrTimers]);

  const handleDirectCaseClick = useCallback(() => {
    if (vcrPhase !== 'idle') return;
    if (zoomZone) {
      setZoomZone(null);
      return;
    }
    setFocusStep((step) => {
      if (step === 0) {
        playSlipcaseOpen();
        return 1;
      }
      playCassetteClack();
      if (step === 1) return 2;
      return 1;
    });
  }, [zoomZone, vcrPhase]);

  const handleDirectCassetteClick = useCallback(() => {
    if (vcrPhase !== 'idle') return;
    if (zoomZone) {
      setZoomZone(null);
      return;
    }
    setFocusStep((step) => {
      if (step === 0) {
        playSlipcaseOpen();
        return 1;
      }
      playCassetteClack();
      if (step === 1) return 2;
      return 1;
    });
  }, [zoomZone, vcrPhase]);

  const handleTextZoneClick = useCallback((zone: TextZoomZone) => {
    setInfoOpen(false);
    playShelfTick();
    setZoomZone((prev) => (prev === zone ? null : zone));
  }, []);

  const handleEmptyClick = useCallback(() => {
    if (zoomZone) setZoomZone(null);
    else if (infoOpen) setInfoOpen(false);
    else if (focusedEntry?.mediaType === 'cd' && cdFocusView === 'corner') {
      handleToggleCdPlayPause();
    }
  }, [zoomZone, infoOpen, focusedEntry, cdFocusView, handleToggleCdPlayPause]);

  const handleStepBack = useCallback(() => {
    if (vcrPhase === 'playing') {
      handleEjectVcr();
    } else if (infoOpen) {
      setInfoOpen(false);
    } else if (zoomZone) {
      setZoomZone(null);
    } else if (focusedEntry?.mediaType === 'cd' && cdFocusView === 'case') {
      if (focusStep === 2) {
        playCassetteClack();
        setFocusStep(1);
      } else if (focusStep === 1) {
        playExitFocus();
        setFocusStep(0);
      } else {
        playExitFocus();
        setCdFocusView('corner');
      }
    } else if (focusStep === 2) {
      playCassetteClack();
      setFocusStep(1);
    } else if (focusStep === 1) {
      playExitFocus();
      setFocusStep(0);
    } else if (focusedId) {
      exitFocus();
    }
  }, [
    vcrPhase,
    handleEjectVcr,
    infoOpen,
    zoomZone,
    focusedEntry,
    cdFocusView,
    focusStep,
    focusedId,
    exitFocus,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editorOpen || settingsOpen || libraryOpen) {
        if (e.key === 'Escape') {
          setEditorOpen(false);
          setSettingsOpen(false);
          setLibraryOpen(false);
        }
        return;
      }

      if (focusedEntry) {
        if (e.key === 'Escape') {
          handleStepBack();
        } else if (focusedEntry.mediaType === 'cd' && e.code === 'Space') {
          e.preventDefault();
          handleToggleCdPlayPause();
        }
        return;
      }

      if (e.key === 'ArrowLeft') {
        setActiveIndex((idx) => {
          const next = Math.max(0, idx - 1);
          if (next !== idx) playShelfTick();
          return next;
        });
      } else if (e.key === 'ArrowRight') {
        setActiveIndex((idx) => {
          const next = Math.min(Math.max(0, filteredEntries.length - 1), idx + 1);
          if (next !== idx) playShelfTick();
          return next;
        });
      } else if ((e.key === 'Enter' || e.key === ' ') && activeEntry) {
        e.preventDefault();
        enterFocus(activeEntry);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editorOpen,
    settingsOpen,
    libraryOpen,
    focusedEntry,
    filteredEntries.length,
    activeEntry,
    handleStepBack,
    handleToggleCdPlayPause,
    enterFocus,
  ]);

  const handleSaveEntry = (entry: VhsEntry) => {
    invalidateEntryTextures(entry.id);
    const prevEntry = db.entries.find((e) => e.id === entry.id);
    const exists = Boolean(prevEntry);
    const entrySection: ArchiveMediaType = entry.mediaType || 'vhs';
    const trailerChanged =
      (prevEntry?.trailerUrl?.trim() || '') !== (entry.trailerUrl?.trim() || '');
    const folderChanged =
      entry.localPathType === 'folder' &&
      ((prevEntry?.localPath || '') !== entry.localPath || prevEntry?.localPathType !== 'folder');

    const cleanedEntry: VhsEntry = trailerChanged
      ? { ...entry, cachedTrailerPath: undefined }
      : entry;

    if (trailerChanged) {
      setCachedMediaUrls((prev) => {
        const next = { ...prev };
        delete next[entry.id];
        return next;
      });
    }

    const rawEntries = exists
      ? db.entries.map((e) => (e.id === entry.id ? cleanedEntry : e))
      : [...db.entries, cleanedEntry];
    const sorted = sortEntriesByYear(rawEntries);
    void persistDb({ ...db, entries: sorted });
    setEditorOpen(false);
    setEditingEntry(null);
    notify(exists ? `Saved "${entry.title}"` : `Added "${entry.title}"`);
    if (!exists) {
      if (entrySection !== activeSection) {
        setActiveSection(entrySection);
      }
      setActiveCategory('ALL');
      const sectionList = sorted.filter((e) => (e.mediaType || 'vhs') === entrySection);
      const idx = sectionList.findIndex((e) => e.id === entry.id);
      setActiveIndex(idx >= 0 ? idx : 0);
    }

    // Automatic background triggers on save (Electron only)
    if (isElectronEnv()) {
      const remoteUrl = cleanedEntry.trailerUrl?.trim();
      if (
        remoteUrl &&
        /^https?:\/\//i.test(remoteUrl) &&
        (trailerChanged || !cleanedEntry.cachedTrailerPath)
      ) {
        void cacheTrailer({
          entryId: cleanedEntry.id,
          url: remoteUrl,
          cacheDir: dbRef.current.settings.trailerCacheDir,
          priority: false,
          force: trailerChanged,
        });
      }
      if (
        entrySection === 'cd' &&
        folderChanged &&
        cleanedEntry.localPath &&
        !cleanedEntry.tracks?.length
      ) {
        void scanAlbumFolder(cleanedEntry.localPath).then((tracks) => {
          if (tracks.length > 0) {
            const current = dbRef.current;
            const nextEntries = current.entries.map((e) =>
              e.id === cleanedEntry.id ? { ...e, tracks } : e
            );
            void persistDb({ ...current, entries: nextEntries });
          }
        });
      } else if (
        entrySection === 'vhs' &&
        folderChanged &&
        cleanedEntry.localPath &&
        !cleanedEntry.seasons?.length
      ) {
        void scanSeriesFolder(cleanedEntry.localPath).then((seasons) => {
          if (seasons.length > 0) {
            const current = dbRef.current;
            const nextEntries = current.entries.map((e) =>
              e.id === cleanedEntry.id ? { ...e, seasons } : e
            );
            void persistDb({ ...current, entries: nextEntries });
          }
        });
      }
    }
  };

  const handleDeleteEntry = (id: string) => {
    const target = db.entries.find((e) => e.id === id);
    if (!target) return;
    if (!window.confirm(`Remove "${target.title}" from your archive?`)) return;
    invalidateEntryTextures(id);
    void persistDb({ ...db, entries: db.entries.filter((e) => e.id !== id) });
    if (focusedId === id) exitFocus();
    notify(`Removed "${target.title}"`);
  };

  const handleSaveSettings = (settings: ArchiveSettings) => {
    void persistDb({
      ...db,
      settings: {
        ...settings,
        enableParallax: false,
        trailerCacheDir: settings.trailerCacheDir?.trim() || 'B:\\Trailers',
        scrollSpeed: Math.max(0.25, Math.min(3.0, settings.scrollSpeed ?? 1.0)),
      },
    });
    setSettingsOpen(false);
    notify('Archive settings updated');
  };

  const handleExport = async () => {
    const res = await exportLibrary(db);
    if (res.canceled) return;
    if (res.ok) notify(`Exported ${res.count ?? db.entries.length} items`);
    else notify(res.error || 'Export failed', 'error');
  };

  const handleImport = async () => {
    const res = await importLibrary();
    if (res.canceled) return;
    if (res.ok && res.database) {
      const sortedEntries = sortEntriesByYear(res.database.entries);
      setDb({ ...res.database, entries: sortedEntries });
      setActiveCategory('ALL');
      setActiveIndex(0);
      setSettingsOpen(false);
      notify(`Imported ${res.count ?? sortedEntries.length} items`);
    } else {
      notify(res.error || 'Import failed', 'error');
    }
  };

  const handleImportZip = async (file: File, section: ArchiveMediaType) => {
    notify(`Importing ${file.name}…`);
    const res = await importZipPack(file, db, section);
    if (res.ok && res.database) {
      const sortedEntries = sortEntriesByYear(res.database.entries);
      for (const e of sortedEntries) invalidateEntryTextures(e.id);
      await persistDb({ ...res.database, entries: sortedEntries });
      setActiveSection(section);
      setActiveCategory('ALL');
      setActiveIndex(0);
      setSettingsOpen(false);
      notify(`Zip imported: ${res.addedCount} added, ${res.updatedCount} updated`);

      // Automatic background yt-dlp caching + folder scanning after .zip import (Electron only)
      if (isElectronEnv()) {
        void cacheAllTrailers({
          entries: sortedEntries.map((e) => ({
            id: e.id,
            trailerUrl: e.trailerUrl,
            cachedTrailerPath: e.cachedTrailerPath,
          })),
          cacheDir: res.database.settings.trailerCacheDir || dbRef.current.settings.trailerCacheDir,
        });
        for (const e of sortedEntries) {
          if (e.mediaType === 'cd' && e.localPathType === 'folder' && e.localPath && !e.tracks?.length) {
            void scanAlbumFolder(e.localPath).then((tracks) => {
              if (tracks.length > 0) {
                const current = dbRef.current;
                const nextEntries = current.entries.map((item) =>
                  item.id === e.id ? { ...item, tracks } : item
                );
                void persistDb({ ...current, entries: nextEntries });
              }
            });
          } else if (
            e.mediaType !== 'cd' &&
            e.localPathType === 'folder' &&
            e.localPath &&
            !e.seasons?.length
          ) {
            void scanSeriesFolder(e.localPath).then((seasons) => {
              if (seasons.length > 0) {
                const current = dbRef.current;
                const nextEntries = current.entries.map((item) =>
                  item.id === e.id ? { ...item, seasons } : item
                );
                void persistDb({ ...current, entries: nextEntries });
              }
            });
          }
        }
      }
    } else {
      notify(res.error || 'Zip import failed', 'error');
    }
  };

  const handleLaunchFile = async (pathOverride?: string) => {
    const targetPath = pathOverride || focusedEntry?.localPath;
    if (!targetPath) return;
    const res = await openLocalPath(targetPath);
    if (!res.ok) notify(res.error || 'Could not open linked file', 'error');
  };

  const handleShowInFolder = async () => {
    if (!focusedEntry?.localPath) return;
    const res = await showInFolder(focusedEntry.localPath);
    if (!res.ok) notify(res.error || 'Could not reveal file', 'error');
  };

  const focusedIndexLabel = useMemo(() => {
    if (!focusedEntry) return '01 / 01';
    const media: ArchiveMediaType = focusedEntry.mediaType || 'vhs';
    const list = db.entries.filter((e) => (e.mediaType || 'vhs') === media);
    const idx = list.findIndex((e) => e.id === focusedEntry.id);
    const pos = idx >= 0 ? idx + 1 : 1;
    const total = Math.max(1, list.length);
    return `${String(pos).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  }, [db.entries, focusedEntry]);

  return (
    <ErrorBoundary>
      <div className="oled-canvas relative h-screen w-screen overflow-hidden bg-[#000000] text-white">
        {focusedEntry?.mediaType === 'cd' && (
          <CdMusicVideoBackdrop
            entry={focusedEntry}
            cachedMediaUrl={cachedMediaUrls[focusedEntry.id]}
            trailerStatus={trailerCacheState?.statuses[focusedEntry.id]}
            videoRef={cdVideoRef}
            playing={cdPlaying}
            muted={cdVideoMuted}
            dimForCaseInspect={cdFocusView === 'case'}
            pauseCue={cdPauseCue}
            onVideoReadyChange={(ready) => setCdHasNativeVideo(ready)}
            onTimeUpdate={(t, d) => {
              setCdCurrentTime(t);
              if (d > 0) setCdDuration(d);
            }}
            onPlayStateSync={(isPlaying) => setCdPlaying(isPlaying)}
          />
        )}

        {hydrated && filteredEntries.length > 0 ? (
          <div className="relative z-10 h-full w-full">
            <ArchiveStage
              entries={filteredEntries}
              activeIndex={clampedIndex}
              wearLevel={db.settings.wearLevel}
              scrollSpeed={db.settings.scrollSpeed ?? 1.0}
              edgeScrollDisabled={Boolean(focusedId) || settingsOpen || libraryOpen || editorOpen}
              focusedId={focusedId}
              focusStep={focusStep}
              zoomZone={zoomZone}
              vcrPhase={vcrPhase}
              cdFocusView={cdFocusView}
              cdPlaying={cdPlaying}
              onToggleCdInspectView={handleToggleCdCaseInspect}
              calloutAnchorRef={calloutAnchorRef}
              onActiveIndexChange={setActiveIndex}
              onEnterFocus={enterFocus}
              onCaseClick={handleDirectCaseClick}
              onCassetteClick={handleDirectCassetteClick}
              onTextZoneClick={handleTextZoneClick}
              onEmptyClick={handleEmptyClick}
              onRightClickStepBack={handleStepBack}
              onEjectVcr={handleEjectVcr}
            />
          </div>
        ) : hydrated ? (
          <div className="relative z-10 flex h-full flex-col items-center justify-center gap-4 text-center">
            <p className="font-display text-2xl text-white/75">This category is empty.</p>
            <button
              type="button"
              onClick={() => {
                setEditingEntry(null);
                setEditorOpen(true);
              }}
              className="gallery-btn px-5 py-2"
            >
              {activeSection === 'cd' ? '+ Add CD' : '+ Add VHS'}
            </button>
          </div>
        ) : null}

        {!focusedEntry && (
          <>
            <Header
              settings={db.settings}
              activeSection={activeSection}
              soundMuted={soundMuted}
              isFullscreen={isFullscreen}
              onSelectSection={handleSelectSection}
              onToggleMute={handleToggleMute}
              onToggleFullscreen={handleToggleFullscreen}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenLibrary={() => setLibraryOpen(true)}
              onOpenAdd={() => {
                setEditingEntry(null);
                setEditorOpen(true);
              }}
            />

            <WaveCallout
              anchorRef={calloutAnchorRef}
              entry={activeEntry}
              visible={filteredEntries.length > 0}
            />

            <BrowseBottomHud
              entries={filteredEntries}
              activeIndex={clampedIndex}
              activeEntry={activeEntry}
              categories={activeCategories}
              activeCategory={activeCategory}
              onSelectCategory={handleSelectCategory}
              onSelectIndex={(idx) => {
                if (idx !== clampedIndex) playShelfTick();
                setActiveIndex(idx);
              }}
              onInspect={() => {
                if (activeEntry) enterFocus(activeEntry);
              }}
            />
          </>
        )}

        {focusedEntry && focusedEntry.mediaType === 'cd' && (
          <CdFocusOverlay
            entry={focusedEntry}
            indexLabel={focusedIndexLabel}
            cdFocusView={cdFocusView}
            focusStep={focusStep}
            zoomZone={zoomZone}
            infoOpen={infoOpen}
            soundMuted={soundMuted}
            playing={cdPlaying}
            videoMuted={cdVideoMuted}
            currentTime={cdCurrentTime}
            duration={cdDuration}
            activeTrackIndex={cdActiveTrackIndex}
            trailerStatus={trailerCacheState?.statuses[focusedEntry.id]}
            syncingTracks={syncingTracks}
            calloutAnchorRef={calloutAnchorRef}
            onSelectTrack={handleSelectTrack}
            onSyncTracks={
              isElectronEnv() ? () => void runSyncTracks(focusedEntry, true) : undefined
            }
            onToggleWatchedTrack={handleToggleWatchedTrack}
            onRefetchMusicVideo={handleRefetchTrailer}
            onTogglePlayPause={handleToggleCdPlayPause}
            onRestart={handleRestartCd}
            onStop={handleStopCd}
            onSeekRatio={handleSeekCdRatio}
            onToggleVideoMute={handleToggleCdVideoMute}
            onToggleSoundMute={handleToggleMute}
            onToggleInfo={() => setInfoOpen((o) => !o)}
            onToggleCaseInspect={handleToggleCdCaseInspect}
            onAdvanceCaseStep={handleDirectCaseClick}
            onBack={exitFocus}
            onLaunchLocal={(p) => void handleLaunchFile(p)}
            onShowInFolder={() => void handleShowInFolder()}
            onEdit={() => {
              setEditingEntry(focusedEntry);
              setEditorOpen(true);
            }}
            onDelete={() => handleDeleteEntry(focusedEntry.id)}
          />
        )}

        {focusedEntry && focusedEntry.mediaType !== 'cd' && (
          <FocusOverlay
            entry={focusedEntry}
            focusStep={focusStep}
            zoomZone={zoomZone}
            vcrPhase={vcrPhase}
            infoOpen={infoOpen}
            soundMuted={soundMuted}
            cachedMediaUrl={cachedMediaUrls[focusedEntry.id]}
            trailerStatus={trailerCacheState?.statuses[focusedEntry.id]}
            syncingEpisodes={syncingEpisodes}
            onSyncEpisodes={
              isElectronEnv() ? () => void runSyncEpisodes(focusedEntry, true) : undefined
            }
            onToggleWatchedEpisode={handleToggleWatchedEpisode}
            onRefetchTrailer={handleRefetchTrailer}
            onSelectEpisode={handleSelectEpisode}
            onToggleMute={handleToggleMute}
            onToggleInfo={() => setInfoOpen((o) => !o)}
            onPlayVcr={handlePlayInVcr}
            onEjectVcr={handleEjectVcr}
            onBack={exitFocus}
            onLaunchFile={() => void handleLaunchFile()}
            onShowInFolder={() => void handleShowInFolder()}
            onEdit={() => {
              setEditingEntry(focusedEntry);
              setEditorOpen(true);
            }}
            onDelete={() => handleDeleteEntry(focusedEntry.id)}
          />
        )}

        <AddEditModal
          open={editorOpen}
          initialEntry={editingEntry}
          activeSection={activeSection}
          categories={db.settings.categories}
          cdCategories={
            db.settings.cdCategories ?? createInitialDatabase().settings.cdCategories ?? []
          }
          defaultCaseStyle={db.settings.defaultCaseStyle}
          wearLevel={db.settings.wearLevel}
          onClose={() => {
            setEditorOpen(false);
            setEditingEntry(null);
          }}
          onSave={handleSaveEntry}
          onRefetchTrailer={handleRefetchTrailer}
        />

        <SettingsModal
          open={settingsOpen}
          activeSection={activeSection}
          settings={db.settings}
          trailerCacheState={trailerCacheState}
          cachedCount={cachedCount}
          totalWithRemoteTrailer={totalWithRemoteTrailer}
          onSyncAllTrailers={handleSyncAllTrailers}
          onClose={() => setSettingsOpen(false)}
          onSave={handleSaveSettings}
          onExport={handleExport}
          onImport={handleImport}
          onImportZip={handleImportZip}
        />

        <LibraryDrawer
          open={libraryOpen}
          activeSection={activeSection}
          entries={db.entries}
          onClose={() => setLibraryOpen(false)}
          onAdd={() => {
            setLibraryOpen(false);
            setEditingEntry(null);
            setEditorOpen(true);
          }}
          onInspect={(entry) => {
            const targetSection: ArchiveMediaType = entry.mediaType || 'vhs';
            if (targetSection !== activeSection) {
              setActiveSection(targetSection);
            }
            setActiveCategory('ALL');
            setLibraryOpen(false);
            const list = db.entries.filter((e) => (e.mediaType || 'vhs') === targetSection);
            const idx = list.findIndex((e) => e.id === entry.id);
            if (idx >= 0) setActiveIndex(idx);
            enterFocus(entry);
          }}
          onEdit={(entry) => {
            setLibraryOpen(false);
            setEditingEntry(entry);
            setEditorOpen(true);
          }}
          onDelete={handleDeleteEntry}
        />

        {toast && (
          <div
            className={[
              'fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 whitespace-pre-line border px-4 py-2 text-center text-[11px] tracking-[0.06em] shadow-xl backdrop-blur-md',
              toast.tone === 'error'
                ? 'border-[#c9382a]/80 bg-[#1a0706]/95 text-[#f7c1b9]'
                : 'border-white/25 bg-black/95 text-white',
            ].join(' ')}
          >
            {toast.message}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
};

export default ArchiveApp;
