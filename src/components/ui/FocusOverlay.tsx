import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Link2,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Square,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  TextZoomZone,
  TrailerJobStatus,
  VhsAlbumItem,
  VhsEntry,
  VhsEpisode,
} from '../../types/vhs';
import type { VcrPhase } from '../three/ArchiveStage';
import { generateAlbumStillDataUrl } from '../../utils/proceduralTextures';
import { isElectronEnv } from '../../utils/storageBridge';
import { playShelfTick } from '../../utils/soundFx';
import {
  formatEpisodeCode,
  isEpisodeWatched,
  resolveNextUnwatchedEpisode,
} from '../../utils/watchedStorage';

export interface EpisodePlayRequest {
  seasonNumber: number;
  episode: VhsEpisode;
  code: string;
  localPath: string;
  title: string;
}

interface FocusOverlayProps {
  entry: VhsEntry;
  focusStep: 0 | 1 | 2;
  zoomZone: TextZoomZone | null;
  vcrPhase: VcrPhase;
  infoOpen: boolean;
  soundMuted: boolean;
  /** Resolved vhs-media:// URL when local cached MP4 exists */
  cachedMediaUrl?: string;
  /** Current yt-dlp job status for this entry */
  trailerStatus?: TrailerJobStatus;
  /** True while filesystem syncSeriesEpisodes is running */
  syncingEpisodes?: boolean;
  onSyncEpisodes?: () => void;
  onToggleWatchedEpisode: (
    entryId: string,
    seasonNumber: number,
    episode: VhsEpisode,
    nextWatched: boolean
  ) => void;
  onRefetchTrailer: (entryId: string, url: string) => void;
  onSelectEpisode: (entryId: string, episodeCode: string) => void;
  onToggleMute: () => void;
  onToggleInfo: () => void;
  onPlayVcr: (episodeOverride?: EpisodePlayRequest) => void;
  onEjectVcr: () => void;
  onBack: () => void;
  onLaunchFile: () => void;
  onShowInFolder: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

type TrailerEmbedInfo = {
  kind: 'iframe' | 'video' | 'none';
  src: string;
  aspect: 'landscape' | 'vertical';
};

function getTrailerEmbedInfo(raw?: string): TrailerEmbedInfo {
  const url = raw?.trim();
  if (!url) return { kind: 'none', src: '', aspect: 'landscape' };

  const ytMatch =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/i.exec(url);
  if (ytMatch) {
    const id = ytMatch[1];
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&loop=1&playlist=${id}`,
      aspect: 'landscape',
    };
  }

  const ttMatch = /tiktok\.com\/(?:@[^/]+\/video\/|embed\/(?:v2\/)?)(\d{6,})/i.exec(url);
  if (ttMatch) {
    const id = ttMatch[1];
    return {
      kind: 'iframe',
      src: `https://www.tiktok.com/player/v1/${id}?autoplay=1&loop=1&music_info=0&description=0`,
      aspect: 'vertical',
    };
  }

  const vimeoMatch = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(url);
  if (vimeoMatch) {
    return {
      kind: 'iframe',
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1&loop=1`,
      aspect: 'landscape',
    };
  }

  if (/^(https?:|file:|vhs-asset:|vhs-media:|blob:|data:)/i.test(url)) {
    return { kind: 'video', src: url, aspect: 'landscape' };
  }
  return { kind: 'none', src: '', aspect: 'landscape' };
}

const FEATHERED_MASK_STYLE: React.CSSProperties = {
  WebkitMaskImage:
    'linear-gradient(to right, transparent 0%, black 15%, black 85%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
  WebkitMaskComposite: 'source-in',
  maskImage:
    'linear-gradient(to right, transparent 0%, black 15%, black 85%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
  maskComposite: 'intersect',
};

const EPISODES_BOTTOM_FADE_STYLE: React.CSSProperties = {
  WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 82%, transparent 100%)',
  maskImage: 'linear-gradient(to bottom, black 0%, black 82%, transparent 100%)',
  overscrollBehavior: 'contain',
};

export const FocusOverlay: React.FC<FocusOverlayProps> = ({
  entry,
  zoomZone,
  vcrPhase,
  infoOpen,
  soundMuted,
  cachedMediaUrl,
  trailerStatus = 'idle',
  syncingEpisodes = false,
  onSyncEpisodes,
  onToggleWatchedEpisode,
  onRefetchTrailer,
  onSelectEpisode,
  onToggleMute,
  onToggleInfo,
  onPlayVcr,
  onEjectVcr,
  onBack,
  onLaunchFile,
  onShowInFolder,
  onEdit,
  onDelete,
}) => {
  const [trailerActive, setTrailerActive] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [videoMuted, setVideoMuted] = useState<boolean>(soundMuted);
  const [videoReady, setVideoReady] = useState(false);
  const [videoAspect, setVideoAspect] = useState<number | null>(null);
  const [isVideoPaused, setIsVideoPaused] = useState(false);
  const [pauseFadeIcon, setPauseFadeIcon] = useState<'play' | 'pause' | null>(null);
  const [kenBurnsIdx, setKenBurnsIdx] = useState(0);
  const [logoFailed, setLogoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const episodeRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const autoScrolledEntryRef = useRef<string | null>(null);
  const fallbackMutedOnceRef = useRef(false);
  const pausedByUserRef = useRef(false);
  const userToggledMuteRef = useRef(false);
  const pauseFadeTimerRef = useRef<number | null>(null);
  const volumeRampRafRef = useRef<number | null>(null);
  const videoMutedRef = useRef<boolean>(soundMuted);
  videoMutedRef.current = videoMuted;

  useEffect(() => {
    if (!userToggledMuteRef.current) {
      setVideoMuted(soundMuted);
    }
  }, [soundMuted]);

  useEffect(() => {
    userToggledMuteRef.current = false;
    setVideoMuted(soundMuted);
  }, [entry.id, soundMuted]);

  const isElectron = isElectronEnv();
  const hasRemoteTrailer = Boolean(entry.trailerUrl && /^https?:\/\//i.test(entry.trailerUrl.trim()));
  const trailerInfo = useMemo(() => getTrailerEmbedInfo(entry.trailerUrl), [entry.trailerUrl]);

  useEffect(() => {
    setLogoFailed(false);
  }, [entry.id, entry.logoDecalUrl]);

  // Use uploaded/zipped album photos, or generate 3 crisp widescreen procedural stills automatically
  const album: VhsAlbumItem[] = useMemo(() => {
    if (entry.albumImages && entry.albumImages.length > 0) return entry.albumImages;
    return [0, 1, 2].map((idx) => ({
      url: generateAlbumStillDataUrl(entry, idx),
      caption: `Archive Still 0${idx + 1} — ${entry.title} (${entry.year})`,
    }));
  }, [entry]);

  // TV Series seasons / episodes resolution
  const seasons = useMemo(() => entry.seasons || [], [entry.seasons]);
  const hasEpisodes = seasons.length > 0 && seasons.some((s) => s.episodes.length > 0);

  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number>(() => {
    const pick = resolveNextUnwatchedEpisode(entry, seasons);
    return pick.seasonNumber;
  });
  const [selectedEpNum, setSelectedEpNum] = useState<number>(() => {
    const pick = resolveNextUnwatchedEpisode(entry, seasons);
    return pick.episodeNumber;
  });

  // When entering a series in Focus Mode, pick next unwatched episode (or last watched) & scroll into view
  useEffect(() => {
    if (!hasEpisodes) {
      autoScrolledEntryRef.current = null;
      return;
    }
    const pick = resolveNextUnwatchedEpisode(entry, seasons);
    setSelectedSeasonNum(pick.seasonNumber);
    setSelectedEpNum(pick.episodeNumber);
    autoScrolledEntryRef.current = entry.id;

    const code = formatEpisodeCode(pick.seasonNumber, pick.episodeNumber);
    requestAnimationFrame(() => {
      const row = episodeRowRefs.current.get(code);
      row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.id]);

  // If live sync removes/updates the currently selected episode so it no longer exists, select first remaining unwatched
  useEffect(() => {
    if (!hasEpisodes) return;
    const currentSeason = seasons.find((s) => s.seasonNumber === selectedSeasonNum);
    const stillExists = Boolean(
      currentSeason?.episodes.some((e) => e.episodeNumber === selectedEpNum)
    );
    if (!stillExists) {
      const pick = resolveNextUnwatchedEpisode(entry, seasons);
      setSelectedSeasonNum(pick.seasonNumber);
      setSelectedEpNum(pick.episodeNumber);
      const code = formatEpisodeCode(pick.seasonNumber, pick.episodeNumber);
      requestAnimationFrame(() => {
        episodeRowRefs.current.get(code)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }
  }, [seasons, hasEpisodes, selectedSeasonNum, selectedEpNum, entry]);

  const activeSeason = useMemo(
    () => seasons.find((s) => s.seasonNumber === selectedSeasonNum) || seasons[0] || null,
    [seasons, selectedSeasonNum]
  );

  const activeEpisode: VhsEpisode | null = useMemo(() => {
    if (!activeSeason) return null;
    return (
      activeSeason.episodes.find((e) => e.episodeNumber === selectedEpNum) ||
      activeSeason.episodes[0] ||
      null
    );
  }, [activeSeason, selectedEpNum]);

  const activeEpisodeCode =
    hasEpisodes && activeSeason && activeEpisode
      ? formatEpisodeCode(activeSeason.seasonNumber, activeEpisode.episodeNumber)
      : null;

  const isVcrActive = vcrPhase !== 'idle';
  const showRightColumn = !isVcrActive && !zoomZone && !infoOpen;

  // Determine active native <video> URL (cached vhs-media:// preferred, or direct file/mp4 URL)
  const nativeVideoUrl = useMemo(() => {
    if (cachedMediaUrl) return cachedMediaUrl;
    if (trailerInfo.kind === 'video' && trailerInfo.src) return trailerInfo.src;
    return '';
  }, [cachedMediaUrl, trailerInfo]);

  const isCachingInProgress =
    trailerStatus === 'queued' ||
    trailerStatus === 'downloading' ||
    (isElectron && hasRemoteTrailer && !cachedMediaUrl && trailerStatus !== 'error');

  const showKenBurns = Boolean(isCachingInProgress && !nativeVideoUrl);
  const showIframeFallback =
    !isElectron && !nativeVideoUrl && trailerInfo.kind === 'iframe' && !showKenBurns;
  const showPreviewSlot =
    Boolean(nativeVideoUrl) || showKenBurns || showIframeFallback;

  // Rotate Ken Burns album stills gently while caching trailer
  useEffect(() => {
    if (!showKenBurns || album.length <= 1) return;
    const id = window.setInterval(() => {
      setKenBurnsIdx((idx) => (idx + 1) % album.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, [showKenBurns, album.length]);

  // Reset video state when switching entries or media URLs
  useEffect(() => {
    pausedByUserRef.current = false;
    fallbackMutedOnceRef.current = false;
    setVideoReady(false);
    setVideoAspect(null);
    setIsVideoPaused(false);
    setPauseFadeIcon(null);
    setKenBurnsIdx(0);
  }, [entry.id, nativeVideoUrl]);

  // Imperatively configure video.src, load(), muted sync, autoplay retry, and immediate memory release on exit
  useEffect(() => {
    if (!showRightColumn || !nativeVideoUrl) {
      const v = videoRef.current;
      if (v) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {
          // Ignore cleanup errors
        }
      }
      return;
    }

    const v = videoRef.current;
    if (!v) return;

    let cancelled = false;

    const tryPlay = () => {
      if (cancelled || pausedByUserRef.current) return;
      if (!v.paused && v.readyState >= 2) return;
      v.muted = fallbackMutedOnceRef.current ? true : videoMutedRef.current;
      const playPromise = v.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (cancelled || pausedByUserRef.current) return;
          if (!fallbackMutedOnceRef.current && !v.muted) {
            fallbackMutedOnceRef.current = true;
            v.muted = true;
            void v.play().catch(() => {
              // Ignore secondary play block
            });
          }
        });
      }
    };

    const handleLoadedData = () => tryPlay();
    const handleCanPlay = () => tryPlay();

    v.pause();
    v.src = nativeVideoUrl;
    v.load();
    v.muted = videoMutedRef.current;
    v.volume = 0;

    v.addEventListener('loadeddata', handleLoadedData);
    v.addEventListener('canplay', handleCanPlay);
    if (v.readyState >= 2) {
      tryPlay();
    }

    return () => {
      cancelled = true;
      v.removeEventListener('loadeddata', handleLoadedData);
      v.removeEventListener('canplay', handleCanPlay);
      if (volumeRampRafRef.current !== null) {
        cancelAnimationFrame(volumeRampRafRef.current);
        volumeRampRafRef.current = null;
      }
      if (pauseFadeTimerRef.current !== null) {
        window.clearTimeout(pauseFadeTimerRef.current);
        pauseFadeTimerRef.current = null;
      }
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [nativeVideoUrl, showRightColumn, entry.id]);

  // Keep <video>.muted synced live with mute button / app mute state
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = videoMuted;
    if (!videoMuted && v.volume < 0.05) {
      v.volume = 1;
    }
  }, [videoMuted]);

  const triggerPauseFade = (kind: 'play' | 'pause') => {
    if (pauseFadeTimerRef.current !== null) {
      window.clearTimeout(pauseFadeTimerRef.current);
    }
    setPauseFadeIcon(kind);
    pauseFadeTimerRef.current = window.setTimeout(() => {
      setPauseFadeIcon(null);
      pauseFadeTimerRef.current = null;
    }, 650);
  };

  const toggleVideoPlayPause = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      pausedByUserRef.current = false;
      v.muted = videoMutedRef.current;
      v.volume = 1;
      void v.play().catch(() => {
        // Ignore play block
      });
      setIsVideoPaused(false);
      triggerPauseFade('play');
    } else {
      pausedByUserRef.current = true;
      v.pause();
      setIsVideoPaused(true);
      triggerPauseFade('pause');
    }
  };

  const isVerticalPlayer =
    (videoAspect !== null && videoAspect < 0.85) ||
    (!nativeVideoUrl && trailerInfo.aspect === 'vertical');

  const appDesc = entry.appDescription?.trim() || entry.description;
  const showDecalImage = Boolean(entry.logoDecalUrl && !logoFailed);

  const handleEpisodePick = (seasonNum: number, ep: VhsEpisode, launchNow = false) => {
    setSelectedSeasonNum(seasonNum);
    setSelectedEpNum(ep.episodeNumber);
    const code = formatEpisodeCode(seasonNum, ep.episodeNumber);
    playShelfTick();
    onSelectEpisode(entry.id, code);
    if (launchNow) {
      onPlayVcr({
        seasonNumber: seasonNum,
        episode: ep,
        code,
        localPath: ep.localPath,
        title: ep.title,
      });
    }
  };

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const renderVideoInner = () => (
    <>
      {/* Soft Ken Burns album still loop shown while yt-dlp caches the MP4 */}
      {(showKenBurns || (Boolean(nativeVideoUrl) && !videoReady)) && (
        <div
          className={[
            'pointer-events-none absolute inset-0 overflow-hidden bg-black transition-opacity duration-700',
            videoReady ? 'opacity-0' : 'opacity-100',
          ].join(' ')}
        >
          <img
            key={`${entry.id}-kb-${kenBurnsIdx}`}
            src={album[kenBurnsIdx % album.length]?.url}
            alt={entry.title}
            className="ken-burns-loop h-full w-full object-cover opacity-80"
          />
          {isCachingInProgress && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 border border-white/15 bg-black/55 px-3 py-1.5 backdrop-blur-md">
              <RefreshCw className="h-3 w-3 animate-spin text-[#f5a64a]" />
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/85">
                Caching trailer...
              </span>
            </div>
          )}
        </div>
      )}

      {/* Native local <video> (instant Range seeking, click-to-pause/resume & volume fade) */}
      {nativeVideoUrl && (
        <video
          ref={videoRef}
          key={nativeVideoUrl}
          loop
          playsInline
          preload="auto"
          onClick={toggleVideoPlayPause}
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setVideoAspect(v.videoWidth / v.videoHeight);
            }
          }}
          onPlay={() => setIsVideoPaused(false)}
          onPause={() => setIsVideoPaused(true)}
          onPlaying={(e) => {
            const v = e.currentTarget;
            setVideoReady(true);
            setIsVideoPaused(false);
            if (fallbackMutedOnceRef.current && !videoMutedRef.current) {
              fallbackMutedOnceRef.current = false;
              v.muted = false;
              if (v.paused) {
                v.muted = true;
                userToggledMuteRef.current = true;
                setVideoMuted(true);
                void v.play().catch(() => {});
                return;
              }
            } else {
              v.muted = videoMutedRef.current;
            }
            if (!v.muted) {
              if (volumeRampRafRef.current !== null) {
                cancelAnimationFrame(volumeRampRafRef.current);
              }
              v.volume = 0;
              const start = performance.now();
              const ramp = (now: number) => {
                const progress = Math.min(1, (now - start) / 260);
                if (videoRef.current && !videoRef.current.muted) {
                  videoRef.current.volume = progress;
                }
                if (progress < 1 && videoRef.current && !videoRef.current.muted) {
                  volumeRampRafRef.current = requestAnimationFrame(ramp);
                } else {
                  volumeRampRafRef.current = null;
                }
              };
              volumeRampRafRef.current = requestAnimationFrame(ramp);
            } else {
              v.volume = 1;
            }
          }}
          className={[
            'h-full w-full cursor-pointer bg-transparent object-cover transition-opacity duration-700',
            videoReady ? 'opacity-100' : 'opacity-0',
          ].join(' ')}
        />
      )}

      {/* Browser-preview iframe fallback when running outside Electron without local MP4 */}
      {showIframeFallback && (
        <iframe
          key={trailerInfo.src}
          src={trailerInfo.src}
          title={`${entry.title} Trailer`}
          className="h-full w-full border-0 bg-transparent"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      )}

      {/* Minimal centered Play/Pause fade cue (non-blocking, zero persistent border) */}
      {pauseFadeIcon && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white/90 backdrop-blur-sm transition-opacity duration-200"
        >
          {pauseFadeIcon === 'pause' ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </div>
      )}

      {/* Soft radial OLED black vignette dissolving all edges seamlessly into #000000 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 48%, rgba(0,0,0,0.62) 79%, #000000 100%)',
        }}
      />

      {/* Hover-only Play/Pause, Mute/Unmute & Re-fetch Trailer controls inside 15%-85% unmasked corner */}
      <div
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        onClick={stopBubble}
        className={[
          'pointer-events-auto absolute bottom-[16%] right-[16%] z-20 flex items-center gap-1.5 transition-opacity duration-200',
          isVideoPaused ? 'opacity-90' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100',
        ].join(' ')}
      >
        {nativeVideoUrl && (
          <>
            <button
              id="btn-video-playpause"
              type="button"
              onClick={toggleVideoPlayPause}
              title={isVideoPaused ? 'Resume trailer' : 'Pause trailer'}
              className="flex h-7 w-7 cursor-pointer items-center justify-center border border-white/25 bg-black/80 text-white/90 backdrop-blur-sm transition-colors hover:border-[#f5a64a] hover:text-white focus:outline-none focus-visible:ring-1 focus-visible:ring-[#f5a64a]"
            >
              {isVideoPaused ? (
                <Play className="ml-0.5 h-3 w-3 fill-current" />
              ) : (
                <Pause className="h-3 w-3 fill-current" />
              )}
            </button>
            <button
              id="btn-video-mute"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                userToggledMuteRef.current = true;
                setVideoMuted((m) => !m);
              }}
              title={videoMuted ? 'Unmute trailer' : 'Mute trailer'}
              className="flex h-7 w-7 cursor-pointer items-center justify-center border border-white/25 bg-black/80 text-white/90 backdrop-blur-sm transition-colors hover:border-[#f5a64a] hover:text-white focus:outline-none focus-visible:ring-1 focus-visible:ring-[#f5a64a]"
            >
              {videoMuted ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
          </>
        )}
        {hasRemoteTrailer && isElectron && (
          <button
            id="btn-video-refetch"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRefetchTrailer(entry.id, entry.trailerUrl!.trim());
            }}
            title="Re-fetch trailer via yt-dlp"
            className="flex h-7 w-7 cursor-pointer items-center justify-center border border-white/25 bg-black/80 text-white/90 backdrop-blur-sm transition-colors hover:border-[#f5a64a] hover:text-[#f5a64a] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#f5a64a]"
          >
            <RefreshCw
              className={[
                'h-3 w-3',
                isCachingInProgress ? 'animate-spin text-[#f5a64a]' : '',
              ].join(' ')}
            />
          </button>
        )}
      </div>
    </>
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* Quiet top-left Back link + compact SFX toggle */}
      <div className="pointer-events-auto fixed left-6 top-6 z-[35] flex items-center gap-4">
        <button
          id="btn-inspect-back"
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-white/55 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>

        <button
          id="btn-focus-toggle-sfx"
          type="button"
          onClick={onToggleMute}
          title={soundMuted ? 'Unmute VHS/VCR sound effects' : 'Mute VHS/VCR sound effects'}
          aria-label={soundMuted ? 'Unmute sound effects' : 'Mute sound effects'}
          aria-pressed={!soundMuted}
          className="flex items-center gap-1.5 border border-white/15 bg-black/75 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-white/55 transition-colors hover:border-white/40 hover:text-white"
        >
          {soundMuted ? (
            <VolumeX className="h-3 w-3 text-white/45" />
          ) : (
            <Volume2 className="h-3 w-3 text-white/80" />
          )}
          <span className="hidden sm:inline">{soundMuted ? 'Muted' : 'SFX'}</span>
        </button>
      </div>

      {/* Right-Hand Column: Full-height anti-clipping flex column */}
      {showRightColumn && (
        <div
          id="focus-right-column"
          style={{
            position: 'fixed',
            right: '3vw',
            top: '24px',
            bottom: '24px',
            zIndex: 35,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
          }}
          className="pointer-events-auto max-w-[94vw]"
        >
          {/* Top-Right Title & Metadata */}
          <div className="flex shrink-0 flex-col items-end text-right">
            <h2
              id="focus-top-right-title"
              className="font-display text-3xl font-semibold leading-[1.04] tracking-[0.01em] text-white/95 drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)] sm:text-[38px]"
            >
              {entry.title}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-white/50">
              <span>{entry.year}</span>
              {hasEpisodes ? (
                <span>
                  · {seasons.length} {seasons.length === 1 ? 'SEASON' : 'SEASONS'}
                </span>
              ) : (
                entry.runtime && <span>· {entry.runtime}</span>
              )}
              {entry.rating && <span>· {entry.rating}</span>}
              {entry.imdbScore && (
                <span className="inline-flex items-center gap-1 text-[#e6bd78]">
                  · <Star className="h-2.5 w-2.5 fill-[#d6a456] text-[#d6a456]" />
                  {entry.imdbScore}
                </span>
              )}
            </div>
          </div>

          {hasEpisodes && activeSeason ? (
            /* ================= TV SERIES MODE (ANTI-CLIPPING FLEX LAYOUT) ================= */
            <>
              <div
                style={{ width: 'clamp(380px, 40vw, 660px)' }}
                className="my-2 flex min-h-0 max-w-full flex-1 flex-col items-end justify-start"
              >
                {/* Compact Feathered Preview Video */}
                {showPreviewSlot && (
                  <div
                    id="focus-autoplay-player"
                    className={[
                      'group pointer-events-auto relative shrink-0 overflow-hidden bg-black',
                      isVerticalPlayer ? '' : 'w-full',
                    ].join(' ')}
                    style={{
                      ...(isVerticalPlayer
                        ? { height: 'min(27vh, 240px)', aspectRatio: '9 / 16' }
                        : { maxHeight: '27vh', aspectRatio: '16 / 9' }),
                      ...FEATHERED_MASK_STYLE,
                    }}
                  >
                    {renderVideoInner()}
                  </div>
                )}

                {/* Scrollable & Clickable Episodes List */}
                <div
                  id="focus-episodes-panel"
                  data-scroll-isolated="true"
                  onWheel={stopBubble}
                  onPointerDown={stopBubble}
                  onMouseDown={stopBubble}
                  onClick={stopBubble}
                  className="pointer-events-auto mt-3 flex min-h-0 max-h-[36vh] w-full flex-1 flex-col text-left"
                >
                  {/* Season Tab Bar */}
                  <div className="pointer-events-auto flex shrink-0 items-center justify-between gap-3 border-b border-white/10">
                    <div className="flex items-center gap-4 overflow-x-auto">
                      {seasons.map((s) => {
                        const isActiveSeason = s.seasonNumber === activeSeason.seasonNumber;
                        return (
                          <button
                            key={s.seasonNumber}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playShelfTick();
                              setSelectedSeasonNum(s.seasonNumber);
                              const first = s.episodes[0];
                              if (first) {
                                setSelectedEpNum(first.episodeNumber);
                                onSelectEpisode(
                                  entry.id,
                                  formatEpisodeCode(s.seasonNumber, first.episodeNumber)
                                );
                              }
                            }}
                            className={[
                              'pointer-events-auto shrink-0 cursor-pointer pb-2 font-mono text-[11px] uppercase tracking-[0.14em] transition-colors',
                              isActiveSeason
                                ? 'border-b-2 border-[#f5a64a] font-semibold text-[#f5a64a]'
                                : 'border-b-2 border-transparent text-white/45 hover:text-white/85',
                            ].join(' ')}
                          >
                            S{String(s.seasonNumber).padStart(2, '0')}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex shrink-0 items-center gap-2 pb-2">
                      <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/45">
                        {activeSeason.episodes.length}{' '}
                        {activeSeason.episodes.length === 1 ? 'EPISODE' : 'EPISODES'}
                      </span>
                      {onSyncEpisodes && (
                        <button
                          id="btn-sync-episodes"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            playShelfTick();
                            onSyncEpisodes();
                          }}
                          title="Refresh & verify episode files on disk"
                          className="pointer-events-auto text-white/40 transition-colors hover:text-[#f5a64a]"
                        >
                          <RefreshCw
                            className={[
                              'h-3 w-3',
                              syncingEpisodes ? 'animate-spin text-[#f5a64a]' : '',
                            ].join(' ')}
                          />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Scrollable Episode Rows */}
                  <div
                    onWheel={stopBubble}
                    onPointerDown={stopBubble}
                    onMouseDown={stopBubble}
                    onClick={stopBubble}
                    className="episodes-scroll pointer-events-auto min-h-0 flex-1 pb-7 pt-1"
                    style={EPISODES_BOTTOM_FADE_STYLE}
                  >
                    {activeSeason.episodes.map((ep, idx) => {
                      const code = formatEpisodeCode(activeSeason.seasonNumber, ep.episodeNumber);
                      const isActiveEp =
                        activeEpisode?.episodeNumber === ep.episodeNumber &&
                        activeSeason.seasonNumber === selectedSeasonNum;
                      const watched = isEpisodeWatched(entry, activeSeason.seasonNumber, ep);
                      const thumbSrc =
                        ep.thumbnail || album[idx % album.length]?.url || undefined;

                      const leftBorderStyle = isActiveEp
                        ? 'border-l-2 border-l-[#f5a64a] bg-[#f5a64a]/[0.09] shadow-[inset_4px_0_14px_rgba(245,166,74,0.22)]'
                        : watched
                          ? 'border-l-2 border-l-[rgba(110,210,160,0.75)] hover:bg-white/[0.035]'
                          : 'border-l-2 border-l-transparent hover:bg-white/[0.035]';

                      return (
                        <div
                          key={`${activeSeason.seasonNumber}-${ep.episodeNumber}-${ep.localPath || ep.title}`}
                          ref={(el) => {
                            if (el) episodeRowRefs.current.set(code, el);
                            else episodeRowRefs.current.delete(code);
                          }}
                          role="button"
                          tabIndex={0}
                          onPointerDown={stopBubble}
                          onMouseDown={stopBubble}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEpisodePick(activeSeason.seasonNumber, ep, false);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            handleEpisodePick(activeSeason.seasonNumber, ep, true);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            playShelfTick();
                            onToggleWatchedEpisode(
                              entry.id,
                              activeSeason.seasonNumber,
                              ep,
                              !watched
                            );
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleEpisodePick(activeSeason.seasonNumber, ep, e.key === 'Enter');
                            }
                          }}
                          title="Click to select · Double-click to play · Right-click to toggle watched"
                          className={[
                            'group pointer-events-auto relative flex cursor-pointer items-center gap-2.5 border-b border-white/[0.08] px-2.5 py-2 transition-colors',
                            leftBorderStyle,
                          ].join(' ')}
                        >
                          {/* Compact 16:9 dark thumbnail + watched progress bar */}
                          <div className="relative h-8 w-14 shrink-0 overflow-hidden bg-[#101010]">
                            {thumbSrc && (
                              <img
                                src={thumbSrc}
                                alt={ep.title}
                                className={[
                                  'h-full w-full object-cover transition-opacity',
                                  isActiveEp
                                    ? 'opacity-100'
                                    : watched
                                      ? 'opacity-[0.62] group-hover:opacity-100'
                                      : 'opacity-85 group-hover:opacity-100',
                                ].join(' ')}
                              />
                            )}
                            {watched && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#6ed2a0]/85"
                              />
                            )}
                          </div>

                          {/* Episode Code */}
                          <span
                            className={[
                              'shrink-0 font-mono text-[10px] tracking-[0.08em]',
                              isActiveEp
                                ? 'font-semibold text-[#f5a64a]'
                                : watched
                                  ? 'text-[#6ed2a0]/85'
                                  : 'text-white/45',
                            ].join(' ')}
                          >
                            E{String(ep.episodeNumber).padStart(2, '0')}
                          </span>

                          {/* Episode Title */}
                          <span
                            className={[
                              'min-w-0 flex-1 truncate font-mono text-[11px] transition-opacity',
                              isActiveEp
                                ? 'text-white/95 opacity-100'
                                : watched
                                  ? 'text-white opacity-[0.62] group-hover:opacity-100'
                                  : 'text-white/70 group-hover:text-white/95',
                            ].join(' ')}
                          >
                            {ep.title}
                          </span>

                          {/* Persistent Watched Pill */}
                          {watched && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[#6ed2a0]/35 bg-[#6ed2a0]/10 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.1em] text-[#6ed2a0]">
                              <Check className="h-2.5 w-2.5" />
                              WATCHED
                            </span>
                          )}

                          {/* Hover-Only Watch Toggle Button */}
                          <button
                            type="button"
                            onPointerDown={stopBubble}
                            onMouseDown={stopBubble}
                            onClick={(e) => {
                              e.stopPropagation();
                              playShelfTick();
                              onToggleWatchedEpisode(
                                entry.id,
                                activeSeason.seasonNumber,
                                ep,
                                !watched
                              );
                            }}
                            title={watched ? 'Mark as unwatched' : 'Mark as watched'}
                            aria-label={watched ? 'Mark as unwatched' : 'Mark as watched'}
                            className={[
                              'pointer-events-auto flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border transition-opacity opacity-0 group-hover:opacity-100',
                              watched
                                ? 'border-[#6ed2a0]/60 bg-[#6ed2a0]/15 text-[#6ed2a0] hover:bg-[#6ed2a0]/30'
                                : 'border-white/20 text-white/55 hover:border-[#6ed2a0]/70 hover:text-[#6ed2a0]',
                            ].join(' ')}
                          >
                            <Check className="h-3 w-3" />
                          </button>

                          {/* Right-aligned Runtime */}
                          {ep.runtime && (
                            <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] text-white/40">
                              {ep.runtime}
                            </span>
                          )}

                          {/* Amber Play Indicator (instant launch on click) */}
                          <button
                            type="button"
                            onPointerDown={stopBubble}
                            onMouseDown={stopBubble}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEpisodePick(activeSeason.seasonNumber, ep, true);
                            }}
                            title={`Play ${code} in VCR`}
                            className={[
                              'pointer-events-auto flex h-5 w-5 shrink-0 items-center justify-center transition-opacity',
                              isActiveEp
                                ? 'text-[#f5a64a] opacity-100'
                                : 'text-white/50 opacity-0 hover:text-[#f5a64a] group-hover:opacity-100',
                            ].join(' ')}
                          >
                            <Play className="h-2.5 w-2.5 fill-current" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Compact Bottom Logo Decal with >=16px clearance */}
              <div className="pointer-events-auto relative z-40 flex shrink-0 flex-col items-end pb-4 text-right">
                <button
                  id="btn-focus-logo-decal"
                  type="button"
                  onPointerDown={stopBubble}
                  onMouseDown={stopBubble}
                  onClick={(e) => {
                    e.stopPropagation();
                    setTrailerActive(false);
                    onToggleInfo();
                  }}
                  className="group flex cursor-pointer select-none flex-col items-end border-0 bg-transparent p-1.5 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-white/35"
                  title="Click logo for summary, album & trailer"
                >
                  {showDecalImage ? (
                    <img
                      src={entry.logoDecalUrl}
                      alt={entry.title}
                      onError={() => setLogoFailed(true)}
                      className="w-auto object-contain opacity-90 transition-all duration-200 group-hover:scale-[1.04] group-hover:opacity-100"
                      style={{
                        maxWidth: 'clamp(180px, 18vw, 280px)',
                        maxHeight: '54px',
                        filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.85))',
                      }}
                    />
                  ) : (
                    <span
                      className="text-[9px] font-medium uppercase tracking-[0.22em] transition-opacity group-hover:opacity-100"
                      style={{ color: entry.palette.accent || '#d9483b' }}
                    >
                      Summary & Album
                    </span>
                  )}
                  <div className="mt-1 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.18em] text-white/45 transition-colors group-hover:text-white/85">
                    {entry.imdbScore && (
                      <span className="inline-flex items-center gap-1 text-white/75">
                        <Star className="h-2.5 w-2.5 fill-[#d6a456] text-[#d6a456]" />
                        {entry.imdbScore}
                      </span>
                    )}
                    <span>OPEN SUMMARY</span>
                  </div>
                </button>
              </div>
            </>
          ) : (
            /* ================= MOVIE MODE (PROMINENT VIDEO + CENTERED LOGO UNDERNEATH) ================= */
            <>
              <div
                style={{ width: 'clamp(460px, 46vw, 820px)' }}
                className="my-auto flex max-w-full flex-col items-center pb-4"
              >
                {showPreviewSlot && (
                  <div
                    id="focus-autoplay-player"
                    className="group pointer-events-auto relative shrink-0 overflow-hidden bg-black"
                    style={
                      isVerticalPlayer
                        ? {
                            height: 'min(48vh, 460px)',
                            aspectRatio: '9 / 16',
                            ...FEATHERED_MASK_STYLE,
                          }
                        : {
                            width: 'min(clamp(460px, 46vw, 820px), calc(46vh * 16 / 9))',
                            aspectRatio: '16 / 9',
                            ...FEATHERED_MASK_STYLE,
                          }
                    }
                  >
                    {renderVideoInner()}
                  </div>
                )}

                {/* Prominent Logo Decal Centered Directly Underneath Video */}
                <div className="pointer-events-auto relative z-40 mt-3.5 flex flex-col items-center text-center">
                  <button
                    id="btn-focus-logo-decal"
                    type="button"
                    onPointerDown={stopBubble}
                    onMouseDown={stopBubble}
                    onClick={(e) => {
                      e.stopPropagation();
                      setTrailerActive(false);
                      onToggleInfo();
                    }}
                    className="group flex cursor-pointer select-none flex-col items-center border-0 bg-transparent p-1.5 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-white/35"
                    title="Click logo for summary, album & trailer"
                  >
                    {showDecalImage ? (
                      <img
                        src={entry.logoDecalUrl}
                        alt={entry.title}
                        onError={() => setLogoFailed(true)}
                        className="w-auto object-contain opacity-95 transition-all duration-200 group-hover:scale-[1.04] group-hover:opacity-100"
                        style={{
                          maxWidth: 'clamp(280px, 28vw, 440px)',
                          maxHeight: '115px',
                          filter: 'drop-shadow(0 6px 18px rgba(0,0,0,0.9))',
                        }}
                      />
                    ) : (
                      <div className="flex flex-col items-center">
                        <span
                          className="font-display text-3xl font-semibold tracking-[0.04em] text-white/95 transition-opacity group-hover:opacity-85 sm:text-4xl"
                          style={{ maxWidth: 'clamp(280px, 28vw, 440px)' }}
                        >
                          {entry.title}
                        </span>
                        {entry.subtitle && (
                          <span
                            className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] opacity-85"
                            style={{ color: entry.palette.accent || '#d96c2b' }}
                          >
                            {entry.subtitle}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="mt-1.5 flex items-center justify-center gap-2 font-mono text-[9px] uppercase tracking-[0.18em] text-white/45 transition-colors group-hover:text-white/85">
                      {entry.imdbScore && (
                        <span className="inline-flex items-center gap-1 text-white/75">
                          <Star className="h-2.5 w-2.5 fill-[#d6a456] text-[#d6a456]" />
                          {entry.imdbScore}
                        </span>
                      )}
                      <span>OPEN SUMMARY</span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Flex balancer so middle stack stays vertically poised without touching edges */}
              <div className="h-2 shrink-0" aria-hidden="true" />
            </>
          )}
        </div>
      )}

      {/* Pinned Bottom-Center Play / Eject VCR Button (never clipped on any viewport) */}
      {!zoomZone && (
        <div
          style={{
            position: 'fixed',
            bottom: '22px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 40,
          }}
          className="pointer-events-auto"
        >
          {!isVcrActive ? (
            <button
              id="btn-focus-play-vcr"
              type="button"
              onClick={() =>
                onPlayVcr(
                  activeEpisodeCode && activeEpisode && activeSeason
                    ? {
                        seasonNumber: activeSeason.seasonNumber,
                        episode: activeEpisode,
                        code: activeEpisodeCode,
                        localPath: activeEpisode.localPath,
                        title: activeEpisode.title,
                      }
                    : undefined
                )
              }
              className="group flex items-center gap-2.5 whitespace-nowrap border border-[#ffca7a]/70 bg-[#120b05]/92 px-6 py-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#fff2d6] shadow-[0_0_24px_rgba(255,168,66,0.34),inset_0_0_12px_rgba(255,168,66,0.12)] backdrop-blur-md transition-all hover:border-[#ffdca0] hover:bg-[#ffcf84] hover:text-black hover:shadow-[0_0_32px_rgba(255,180,82,0.58)]"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>
                {activeEpisodeCode ? `Play ${activeEpisodeCode} in VCR` : 'Play in VCR'}
              </span>
            </button>
          ) : (
            <button
              id="btn-focus-eject-vcr"
              type="button"
              onClick={onEjectVcr}
              disabled={vcrPhase !== 'playing'}
              className="flex items-center gap-2.5 whitespace-nowrap border border-[#56ffa8]/65 bg-[#06120c]/92 px-6 py-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#66ffb2] shadow-[0_0_22px_rgba(62,255,156,0.28),inset_0_0_12px_rgba(62,255,156,0.12)] backdrop-blur-md transition-all hover:border-[#66ffb2] hover:bg-[#56ffa8] hover:text-black disabled:opacity-60"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>{vcrPhase === 'playing' ? 'Eject Tape' : 'Inserting…'}</span>
            </button>
          )}
        </div>
      )}

      {/* Corner Clickable Logo Decal shown only when VCR is active (right column hidden) */}
      {!zoomZone && !showRightColumn && !infoOpen && (
        <div className="pointer-events-auto fixed bottom-6 right-6 z-40 flex max-w-[260px] flex-col items-end text-right sm:right-8">
          <button
            id="btn-focus-logo-decal"
            type="button"
            onPointerDown={stopBubble}
            onMouseDown={stopBubble}
            onClick={(e) => {
              e.stopPropagation();
              setTrailerActive(false);
              onToggleInfo();
            }}
            className="group flex cursor-pointer select-none flex-col items-end border-0 bg-transparent p-1.5 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-white/35"
            title="Click logo for summary, album & trailer"
          >
            {showDecalImage ? (
              <img
                src={entry.logoDecalUrl}
                alt={entry.title}
                onError={() => setLogoFailed(true)}
                className="max-h-14 max-w-[220px] object-contain opacity-90 transition-all duration-200 group-hover:scale-[1.04] group-hover:opacity-100"
              />
            ) : (
              <span
                className="text-[9px] font-medium uppercase tracking-[0.22em] transition-opacity group-hover:opacity-100"
                style={{ color: entry.palette.accent || '#d9483b' }}
              >
                Summary & Album
              </span>
            )}
            <div className="mt-1.5 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.18em] text-white/40 transition-colors group-hover:text-white/80">
              {entry.imdbScore && (
                <span className="inline-flex items-center gap-1 text-white/70">
                  <Star className="h-2.5 w-2.5 fill-[#d6a456] text-[#d6a456]" />
                  {entry.imdbScore}
                </span>
              )}
              <span>Open Summary</span>
            </div>
          </button>
        </div>
      )}

      {/* ======================== LOGO-TRIGGERED SUMMARY, ALBUM & TRAILER OVERLAY ======================== */}
      <aside
        id="focus-details-overlay"
        data-scroll-isolated="true"
        aria-hidden={!infoOpen}
        onWheel={stopBubble}
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        className={[
          'fixed bottom-6 right-6 top-6 z-40 flex w-[430px] max-w-[calc(100vw-3rem)] flex-col border border-white/18 bg-[#050505]/96 backdrop-blur-md transition-all duration-300 sm:right-8',
          infoOpen
            ? 'pointer-events-auto visible translate-x-0 opacity-100'
            : 'pointer-events-none invisible translate-x-6 opacity-0',
        ].join(' ')}
      >
        <div className="flex items-start justify-between border-b border-white/12 px-6 py-5">
          <div className="min-w-0 pr-3">
            {entry.logoDecalUrl ? (
              <img
                src={entry.logoDecalUrl}
                alt={entry.title}
                className="max-h-12 max-w-[210px] object-contain"
              />
            ) : (
              <h2 className="font-display text-3xl font-medium leading-tight text-white">
                {entry.title}
              </h2>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">
              <span>{entry.year}</span>
              {entry.runtime && <span>· {entry.runtime}</span>}
              {entry.director && <span>· {entry.director}</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setTrailerActive(false);
              setLightboxIdx(null);
              onToggleInfo();
            }}
            aria-label="Close summary overlay"
            className="p-1 text-white/45 transition-colors hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* IMDb Rating */}
          {entry.imdbScore && (
            <div className="inline-flex items-center gap-2.5 border border-[#d6a456]/40 bg-[#d6a456]/10 px-3 py-1.5">
              <Star className="h-3.5 w-3.5 fill-[#d6a456] text-[#d6a456]" />
              <span className="font-mono text-xs font-semibold text-white">
                {entry.imdbScore}
                <span className="text-white/45"> / 10</span>
              </span>
              <span className="border-l border-white/15 pl-2.5 font-mono text-[9px] uppercase tracking-[0.2em] text-[#d6a456]">
                IMDb
              </span>
            </div>
          )}

          {/* Summary (Separate from Physical VHS Cover Copy) */}
          <div>
            <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-white/40">
              Summary
            </p>
            <p className="text-[13px] leading-relaxed text-white/85">{appDesc}</p>
          </div>

          {/* Photo Album Strip */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/40">
                Album ({album.length})
              </p>
              <span className="font-mono text-[9px] text-white/30">Click still to expand</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {album.map((item, idx) => (
                <button
                  key={`${item.url}-${idx}`}
                  type="button"
                  onClick={() => setLightboxIdx(idx)}
                  className="group relative aspect-video overflow-hidden border border-white/15 bg-black transition-colors hover:border-white/60"
                >
                  <img
                    src={item.url}
                    alt={item.caption || `Still ${idx + 1}`}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Lazy-Loaded Trailer Slot */}
          <div>
            <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-white/40">
              Trailer
            </p>
            {trailerInfo.kind === 'none' ? (
              <div className="border border-dashed border-white/15 bg-black px-4 py-4 text-center">
                <p className="text-[11px] text-white/40">
                  No trailer linked yet. Add one in Edit or via a .zip pack.
                </p>
              </div>
            ) : !trailerActive ? (
              <button
                type="button"
                onClick={() => setTrailerActive(true)}
                className="group flex aspect-video w-full flex-col items-center justify-center gap-2 border border-white/18 bg-black transition-colors hover:border-white/55"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-white/10 text-white transition-transform group-hover:scale-105">
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/55 group-hover:text-white">
                  Load Trailer
                </span>
              </button>
            ) : trailerInfo.kind === 'iframe' ? (
              <div className="aspect-video w-full overflow-hidden border border-white/20 bg-black">
                <iframe
                  src={trailerInfo.src}
                  title={`${entry.title} Trailer`}
                  className="h-full w-full"
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="aspect-video w-full overflow-hidden border border-white/20 bg-black">
                <video src={trailerInfo.src} controls autoPlay className="h-full w-full object-contain" />
              </div>
            )}
          </div>

          {/* Extra Links from ZIP / Editor */}
          {entry.extraLinks && entry.extraLinks.length > 0 && (
            <div>
              <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-white/40">
                Links
              </p>
              <div className="flex flex-wrap gap-2">
                {entry.extraLinks.map((lnk, idx) => (
                  <a
                    key={idx}
                    href={lnk.url}
                    target="_blank"
                    rel="noreferrer"
                    className="gallery-btn inline-flex items-center gap-1.5"
                  >
                    <Link2 className="h-3 w-3" />
                    {lnk.label}
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Local File Launcher */}
          {entry.localPath && (
            <div className="border-t border-white/12 pt-4">
              <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-white/40">
                Linked {entry.localPathType === 'folder' ? 'Folder' : 'File'}
              </p>
              <p className="mb-3 break-all border border-white/12 bg-black px-2.5 py-2 font-mono text-[10px] text-white/65">
                {entry.localPath}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onLaunchFile}
                  className="gallery-btn gallery-btn-active flex flex-1 items-center justify-center gap-1.5"
                >
                  <ExternalLink className="h-3 w-3" />
                  Launch
                </button>
                <button
                  type="button"
                  onClick={onShowInFolder}
                  className="gallery-btn flex items-center justify-center gap-1.5"
                >
                  <FolderOpen className="h-3 w-3" />
                  Reveal
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/12 px-6 py-3">
          <button
            type="button"
            onClick={onEdit}
            className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-white/60 hover:text-white"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-[#d9483b]/80 hover:text-[#f05c4f]"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      </aside>

      {/* Album Lightbox Modal */}
      {lightboxIdx !== null && album[lightboxIdx] && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/95 p-6 backdrop-blur-md"
          onClick={() => setLightboxIdx(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            className="fixed right-6 top-6 p-2 text-white/60 hover:text-white"
            aria-label="Close album viewer"
          >
            <X className="h-6 w-6" />
          </button>

          <div
            className="relative flex max-w-4xl items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxIdx((i) => (i! - 1 + album.length) % album.length)}
              className="gallery-btn p-2"
              aria-label="Previous image"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="flex flex-col items-center">
              <img
                src={album[lightboxIdx].url}
                alt={album[lightboxIdx].caption || 'Album still'}
                className="max-h-[75vh] w-auto border border-white/20 object-contain"
              />
              {album[lightboxIdx].caption && (
                <p className="mt-3 font-mono text-[11px] tracking-[0.1em] text-white/65">
                  {album[lightboxIdx].caption}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLightboxIdx((i) => (i! + 1) % album.length)}
              className="gallery-btn p-2"
              aria-label="Next image"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
