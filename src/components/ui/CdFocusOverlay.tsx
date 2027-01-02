import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  ExternalLink,
  FolderOpen,
  Link2,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  SkipBack,
  SkipForward,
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
  VhsTrack,
} from '../../types/vhs';
import type { CdFocusView } from '../three/ArchiveStage';
import { generateAlbumStillDataUrl } from '../../utils/proceduralTextures';
import { isElectronEnv } from '../../utils/storageBridge';
import { playShelfTick } from '../../utils/soundFx';
import { formatTrackCode, isTrackWatched } from '../../utils/watchedStorage';

interface CdFocusOverlayProps {
  entry: VhsEntry;
  indexLabel: string;
  cdFocusView: CdFocusView;
  focusStep: 0 | 1 | 2;
  zoomZone: TextZoomZone | null;
  infoOpen: boolean;
  soundMuted: boolean;
  playing: boolean;
  videoMuted: boolean;
  currentTime: number;
  duration: number;
  activeTrackIndex: number;
  trailerStatus?: TrailerJobStatus;
  syncingTracks?: boolean;
  calloutAnchorRef: React.MutableRefObject<HTMLDivElement | null>;
  onSelectTrack: (idx: number, launchLocal?: boolean) => void;
  onSyncTracks?: () => void;
  onToggleWatchedTrack: (entryId: string, track: VhsTrack, nextWatched: boolean) => void;
  onRefetchMusicVideo: (entryId: string, url: string) => void;
  onTogglePlayPause: () => void;
  onRestart: () => void;
  onStop: () => void;
  onSeekRatio: (ratio: number) => void;
  onToggleVideoMute: () => void;
  onToggleSoundMute: () => void;
  onToggleInfo: () => void;
  onToggleCaseInspect: () => void;
  onAdvanceCaseStep: () => void;
  onBack: () => void;
  onLaunchLocal: (pathOverride?: string) => void;
  onShowInFolder: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildDotWaveformColumns(seedKey: string, count = 56): number[] {
  let s = hashSeed(seedKey) || 42;
  const cols: number[] = [];
  for (let i = 0; i < count; i++) {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    // Organic dome + rhythmic envelope like kid-b waveform in dot-matrix height 2..9
    const env = Math.sin((i / Math.max(1, count - 1)) * Math.PI);
    const bar = Math.round(2 + (0.25 + 0.75 * env) * (1.8 + r * 5.2));
    cols.push(Math.max(2, Math.min(9, bar)));
  }
  return cols;
}

function formatClockTime(seconds: number): string {
  const clean = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clean / 60);
  const secs = clean % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const CdFocusOverlay: React.FC<CdFocusOverlayProps> = ({
  entry,
  indexLabel,
  cdFocusView,
  focusStep,
  zoomZone,
  infoOpen,
  soundMuted,
  playing,
  videoMuted,
  currentTime,
  duration,
  activeTrackIndex,
  trailerStatus = 'idle',
  syncingTracks = false,
  calloutAnchorRef,
  onSelectTrack,
  onSyncTracks,
  onToggleWatchedTrack,
  onRefetchMusicVideo,
  onTogglePlayPause,
  onRestart,
  onStop,
  onSeekRatio,
  onToggleVideoMute,
  onToggleSoundMute,
  onToggleInfo,
  onToggleCaseInspect,
  onAdvanceCaseStep,
  onBack,
  onLaunchLocal,
  onShowInFolder,
  onEdit,
  onDelete,
}) => {
  const [logoFailed, setLogoFailed] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [entry.id, entry.logoDecalUrl]);

  const isElectron = isElectronEnv();
  const hasRemoteVideo = Boolean(entry.trailerUrl && /^https?:\/\//i.test(entry.trailerUrl.trim()));
  const tracks = useMemo(() => entry.tracks || [], [entry.tracks]);
  const activeTrack = tracks[activeTrackIndex] || tracks[0] || null;
  const artistName = entry.artist || entry.director || 'Unknown Artist';
  const labelName = entry.label || entry.studio || 'DISC™ ARCHIVE';

  const dotCols = useMemo(
    () => buildDotWaveformColumns(`${entry.id}:${activeTrack?.trackNumber || 0}`),
    [entry.id, activeTrack?.trackNumber]
  );

  const album: VhsAlbumItem[] = useMemo(() => {
    if (entry.albumImages && entry.albumImages.length > 0) return entry.albumImages;
    return [0, 1, 2].map((idx) => ({
      url: generateAlbumStillDataUrl(entry, idx),
      caption: `Fig. 0${idx + 1} — ${entry.title} (${entry.year})`,
    }));
  }, [entry]);

  const progressRatio = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const activeDotCol = Math.floor(progressRatio * dotCols.length);
  const showDecalImage = Boolean(entry.logoDecalUrl && !logoFailed);
  const appDesc = entry.appDescription?.trim() || entry.description;

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const scrubAtClientX = (clientX: number) => {
    const el = waveformRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeekRatio(ratio);
  };

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (!scrubbingRef.current) return;
      scrubAtClientX(e.clientX);
    };
    const handleUp = () => {
      scrubbingRef.current = false;
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  });

  const lidButtonLabel =
    focusStep === 0 ? 'Open the lid' : focusStep === 1 ? 'Take disc out' : 'Return disc to tray';

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* Top-Left Navigation Pill & SFX Toggle (discarchive.art style) */}
      <div className="pointer-events-auto fixed left-6 top-6 z-[35] flex items-center gap-3">
        <button
          id="btn-inspect-back"
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 rounded-full border border-white/18 bg-black/75 px-3.5 py-1.5 text-[11px] font-medium tracking-[0.06em] text-white/85 backdrop-blur-md transition-colors hover:border-white/50 hover:bg-black hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>

        <button
          id="btn-focus-toggle-sfx"
          type="button"
          onClick={onToggleSoundMute}
          title={soundMuted ? 'Unmute interface SFX' : 'Mute interface SFX'}
          className="flex items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-white/60 backdrop-blur-md transition-colors hover:border-white/40 hover:text-white"
        >
          {soundMuted ? (
            <VolumeX className="h-3 w-3 text-white/45" />
          ) : (
            <Volume2 className="h-3 w-3 text-white/80" />
          )}
          <span className="hidden sm:inline">{soundMuted ? 'SFX Off' : 'SFX'}</span>
        </button>
      </div>

      {/* Top-Right Compact Utility Actions */}
      {!infoOpen && !zoomZone && (
        <div
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={stopBubble}
          className="pointer-events-auto fixed right-6 top-6 z-[35] flex flex-wrap items-center justify-end gap-2"
        >
          <button
            id="btn-cd-toggle-case"
            type="button"
            onClick={() => {
              playShelfTick();
              onToggleCaseInspect();
            }}
            className="flex items-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-3.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-white/85 backdrop-blur-md transition-colors hover:border-white/55 hover:text-white"
          >
            <Disc3 className="h-3 w-3" />
            <span>{cdFocusView === 'corner' ? '360° Jewel Case' : 'Spin in Corner'}</span>
          </button>

          <button
            id="btn-cd-liner-notes"
            type="button"
            onClick={() => {
              playShelfTick();
              onToggleInfo();
            }}
            className="flex items-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-3.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-white/85 backdrop-blur-md transition-colors hover:border-white/55 hover:text-white"
          >
            <span>Liner Notes</span>
            {tracks.length > 0 && (
              <span className="text-white/45">({tracks.length})</span>
            )}
          </button>

          {hasRemoteVideo && isElectron && (
            <button
              id="btn-video-refetch"
              type="button"
              onClick={() => onRefetchMusicVideo(entry.id, entry.trailerUrl!.trim())}
              title="Re-fetch background music video via yt-dlp"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/75 text-white/80 backdrop-blur-md transition-colors hover:border-white/55 hover:text-white"
            >
              <RefreshCw
                className={[
                  'h-3 w-3',
                  trailerStatus === 'queued' || trailerStatus === 'downloading'
                    ? 'animate-spin'
                    : '',
                ].join(' ')}
              />
            </button>
          )}

          {(activeTrack?.localPath || entry.localPath) && (
            <button
              id="btn-cd-launch-local"
              type="button"
              onClick={() => onLaunchLocal(activeTrack?.localPath || entry.localPath)}
              title="Open linked local audio track or album folder"
              className="flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-white backdrop-blur-md transition-colors hover:bg-white hover:text-black"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Play Local</span>
            </button>
          )}
        </div>
      )}

      {/* ======================== KID-B INSPIRED CORNER SPIN PLAYER HUD (LOWER-LEFT OVER MUSIC VIDEO) ======================== */}
      {cdFocusView === 'corner' && !zoomZone && !infoOpen && (
        <div
          id="cd-player-hud"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={stopBubble}
          className="pointer-events-auto fixed bottom-7 left-6 z-[35] flex max-w-[min(470px,82vw)] flex-col items-start text-left sm:left-8"
        >
          {/* Catalog & Technical Line */}
          <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10px] tracking-[0.14em] text-white/55">
            <span className="text-white/85">{indexLabel}</span>
            <span>·</span>
            <span>{entry.catalogNumber || `ARC-${entry.year}`}</span>
            {entry.runtime && (
              <>
                <span>·</span>
                <span>{entry.runtime}</span>
              </>
            )}
            {entry.imdbScore && (
              <span className="inline-flex items-center gap-1 text-white/85">
                · <Star className="h-2.5 w-2.5 fill-white text-white" />
                {entry.imdbScore}
              </span>
            )}
          </div>

          {/* Logo Decal or Crisp Switzer-Inspired Title */}
          <button
            id="btn-focus-logo-decal"
            type="button"
            onClick={() => {
              playShelfTick();
              onToggleInfo();
            }}
            title="Open Liner Notes, Tracklist & Plates"
            className="group mt-1.5 flex cursor-pointer flex-col items-start border-0 bg-transparent p-0 text-left focus:outline-none"
          >
            {showDecalImage ? (
              <img
                src={entry.logoDecalUrl}
                alt={entry.title}
                onError={() => setLogoFailed(true)}
                className="max-h-[84px] max-w-[300px] object-contain object-left transition-transform duration-200 group-hover:scale-[1.02]"
                style={{ filter: 'drop-shadow(0 6px 18px rgba(0,0,0,0.9))' }}
              />
            ) : (
              <h2 className="font-sans text-4xl font-bold leading-[1.02] tracking-[-0.03em] text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)] sm:text-[46px]">
                {entry.title}
              </h2>
            )}
          </button>

          {/* Subtitle Row matching Kid B: "Artist · Year · Audio credits" */}
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-white/60">
            <span>{artistName}</span>
            <span>·</span>
            <span>{entry.year}</span>
            <span>·</span>
            <button
              type="button"
              onClick={() => {
                playShelfTick();
                onToggleInfo();
              }}
              className="underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-white"
            >
              Audio credits & liner notes
            </button>
          </div>

          {/* Active Track Switcher Strip when Album has Tracks */}
          {tracks.length > 0 && activeTrack && (
            <div className="mt-3 flex items-center gap-2 rounded-full border border-white/15 bg-black/65 px-2.5 py-1 backdrop-blur-md">
              <button
                type="button"
                onClick={() => {
                  playShelfTick();
                  const prev = (activeTrackIndex - 1 + tracks.length) % tracks.length;
                  onSelectTrack(prev, false);
                }}
                className="p-0.5 text-white/55 transition-colors hover:text-white"
                aria-label="Previous track"
              >
                <SkipBack className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  playShelfTick();
                  onToggleInfo();
                }}
                className="max-w-[230px] truncate font-mono text-[10px] tracking-[0.08em] text-white/90 hover:text-white"
                title="View full tracklist"
              >
                {String(activeTrack.trackNumber).padStart(2, '0')} / {String(tracks.length).padStart(2, '0')} ·{' '}
                {activeTrack.title}
              </button>
              <button
                type="button"
                onClick={() => {
                  playShelfTick();
                  const next = (activeTrackIndex + 1) % tracks.length;
                  onSelectTrack(next, false);
                }}
                className="p-0.5 text-white/55 transition-colors hover:text-white"
                aria-label="Next track"
              >
                <SkipForward className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Kid-B Dot-Matrix Waveform Progress Scrubber */}
          <div className="mt-4 w-[min(420px,82vw)] select-none">
            <div
              id="cd-dot-waveform"
              ref={waveformRef}
              role="slider"
              tabIndex={0}
              aria-label="Music video playback progress"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration || 100)}
              aria-valuenow={Math.round(currentTime)}
              onPointerDown={(e) => {
                e.stopPropagation();
                scrubbingRef.current = true;
                scrubAtClientX(e.clientX);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') onSeekRatio(Math.max(0, progressRatio - 0.05));
                else if (e.key === 'ArrowRight') onSeekRatio(Math.min(1, progressRatio + 0.05));
              }}
              className="flex h-10 w-full cursor-pointer items-center justify-between gap-[2px] py-1"
            >
              {dotCols.map((dotHeight, colIdx) => {
                const filled = colIdx <= activeDotCol && (currentTime > 0 || playing);
                return (
                  <div
                    key={colIdx}
                    className="flex h-full flex-1 flex-col items-center justify-center gap-[2px]"
                  >
                    {Array.from({ length: dotHeight }).map((_, dotIdx) => (
                      <span
                        key={dotIdx}
                        className={[
                          'h-[2.5px] w-[2.5px] rounded-full transition-colors duration-150',
                          filled ? 'bg-white' : 'bg-white/24',
                        ].join(' ')}
                      />
                    ))}
                  </div>
                );
              })}
            </div>

            <div className="mt-1 flex items-center justify-between font-mono text-[10px] tabular-nums tracking-[0.06em] text-white/55">
              <span>{formatClockTime(currentTime)}</span>
              <span>{formatClockTime(duration)}</span>
            </div>
          </div>

          {/* Kid-B Circular Transport Controls */}
          <div className="mt-3.5 flex items-center gap-3">
            <button
              id="btn-cd-restart"
              type="button"
              onClick={() => {
                playShelfTick();
                onRestart();
              }}
              title="Restart"
              aria-label="Restart playback"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/16 bg-white/[0.08] text-white/85 backdrop-blur-md transition-all hover:border-white/45 hover:bg-white/[0.16] hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              id="btn-cd-play-pause"
              type="button"
              onClick={() => {
                playShelfTick();
                onTogglePlayPause();
              }}
              title={playing ? 'Pause' : 'Play'}
              aria-label={playing ? 'Pause music video' : 'Play music video'}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/28 bg-white/[0.14] text-white backdrop-blur-md transition-all hover:border-white hover:bg-white hover:text-black"
            >
              {playing ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </button>

            <button
              id="btn-cd-stop"
              type="button"
              onClick={() => {
                playShelfTick();
                onStop();
              }}
              title="Stop & Reset"
              aria-label="Stop playback"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/16 bg-white/[0.08] text-white/85 backdrop-blur-md transition-all hover:border-white/45 hover:bg-white/[0.16] hover:text-white"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>

            <button
              id="btn-video-mute"
              type="button"
              onClick={() => {
                playShelfTick();
                onToggleVideoMute();
              }}
              title={videoMuted ? 'Unmute music video' : 'Mute music video'}
              aria-label={videoMuted ? 'Unmute music video' : 'Mute music video'}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/16 bg-white/[0.08] text-white/85 backdrop-blur-md transition-all hover:border-white/45 hover:bg-white/[0.16] hover:text-white"
            >
              {videoMuted ? (
                <VolumeX className="h-3.5 w-3.5 text-white/55" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-white" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Subtle Corner Spinning CD Caption */}
      {cdFocusView === 'corner' && !zoomZone && !infoOpen && (
        <button
          type="button"
          onClick={onToggleCaseInspect}
          className="pointer-events-auto fixed bottom-4 right-7 z-[35] font-mono text-[9px] uppercase tracking-[0.18em] text-white/38 transition-colors hover:text-white/85"
        >
          Click CD · Inspect 360° Case
        </button>
      )}

      {/* ======================== KID-B INSPIRED 360° JEWEL CASE INSPECT CALLOUT ======================== */}
      {cdFocusView === 'case' && !zoomZone && !infoOpen && (
        <>
          <div
            ref={calloutAnchorRef}
            className="pointer-events-none fixed left-0 top-0 z-[35] will-change-transform"
            style={{ opacity: 0, transform: 'translate3d(60vw, 34vh, 0)' }}
          >
            <div className="relative flex items-start -translate-y-1/2">
              <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full border-2 border-white bg-black/80 shadow-[0_0_10px_rgba(255,255,255,0.85)]" />
              <span className="mt-[12px] h-px w-10 shrink-0 bg-white/85" />
              <div className="pointer-events-auto flex flex-col items-start gap-1.5">
                <span
                  className="bg-white px-2.5 py-0.5 text-[14px] font-semibold italic tracking-[0.01em] text-black shadow-lg"
                  style={{ fontFamily: '"Segoe Print", "Caveat", cursive, Georgia, serif' }}
                >
                  Drag to rotate 360°
                </span>
                <button
                  id="btn-cd-open-lid"
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdvanceCaseStep();
                  }}
                  className="border border-white/60 bg-black/90 px-2.5 py-1 font-mono text-[10px] tracking-[0.06em] text-white/90 transition-colors hover:border-white hover:bg-white hover:text-black"
                >
                  {lidButtonLabel}
                </button>
              </div>
            </div>
          </div>

          <div className="pointer-events-auto fixed bottom-6 left-1/2 z-[35] -translate-x-1/2">
            <button
              id="btn-cd-return-corner"
              type="button"
              onClick={onToggleCaseInspect}
              className="rounded-full border border-white/30 bg-black/85 px-5 py-2 font-mono text-[10px] uppercase tracking-[0.2em] text-white backdrop-blur-md transition-colors hover:border-white hover:bg-white hover:text-black"
            >
              Spin CD in Corner
            </button>
          </div>
        </>
      )}

      {/* ======================== SWISS LINER NOTES & TRACKLIST DRAWER (KID-B INSPIRED) ======================== */}
      <aside
        id="focus-details-overlay"
        data-scroll-isolated="true"
        aria-hidden={!infoOpen}
        onWheel={stopBubble}
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        className={[
          'fixed bottom-6 right-6 top-6 z-40 flex w-[450px] max-w-[calc(100vw-3rem)] flex-col border border-white/18 bg-[#050505]/96 backdrop-blur-md transition-all duration-300 sm:right-8',
          infoOpen
            ? 'pointer-events-auto visible translate-x-0 opacity-100'
            : 'pointer-events-none invisible translate-x-6 opacity-0',
        ].join(' ')}
      >
        <div className="flex items-start justify-between border-b border-white/12 px-6 py-5">
          <div className="min-w-0 pr-3">
            {showDecalImage ? (
              <img
                src={entry.logoDecalUrl}
                alt={entry.title}
                className="max-h-11 max-w-[210px] object-contain"
              />
            ) : (
              <h2 className="font-sans text-3xl font-bold leading-tight tracking-[-0.02em] text-white">
                {entry.title}
              </h2>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">
              <span>{artistName}</span>
              <span>·</span>
              <span>{entry.year}</span>
              <span>·</span>
              <span>{labelName}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setLightboxIdx(null);
              onToggleInfo();
            }}
            aria-label="Close liner notes overlay"
            className="p-1 text-white/45 transition-colors hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Swiss Stats Rule Grid */}
          <div className="grid grid-cols-3 gap-3 border-y border-white/12 py-3.5 font-mono">
            <div>
              <span className="block text-[8px] uppercase tracking-[0.18em] text-white/40">
                Released
              </span>
              <span className="mt-0.5 block text-xs text-white/90">{entry.year}</span>
            </div>
            <div>
              <span className="block text-[8px] uppercase tracking-[0.18em] text-white/40">
                Length
              </span>
              <span className="mt-0.5 block text-xs text-white/90">
                {entry.runtime || `${tracks.length || 1} Tracks`}
              </span>
            </div>
            <div>
              <span className="block text-[8px] uppercase tracking-[0.18em] text-white/40">
                Catalog
              </span>
              <span className="mt-0.5 block truncate text-xs text-white/90">
                {entry.catalogNumber || 'DISC-001'}
              </span>
            </div>
          </div>

          {entry.imdbScore && (
            <div className="inline-flex items-center gap-2.5 border border-white/25 bg-white/[0.04] px-3 py-1.5">
              <Star className="h-3.5 w-3.5 fill-white text-white" />
              <span className="font-mono text-xs font-semibold text-white">
                {entry.imdbScore}
                <span className="text-white/45"> / 10</span>
              </span>
              <span className="border-l border-white/15 pl-2.5 font-mono text-[9px] uppercase tracking-[0.2em] text-white/60">
                Rating
              </span>
            </div>
          )}

          {/* (Album / Liner Notes) */}
          <div>
            <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-white/45">
              (Liner Notes)
            </p>
            <p className="text-[13px] leading-relaxed text-white/85">{appDesc}</p>
          </div>

          {/* (Tracklist) */}
          {tracks.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/45">
                  (Tracklist · {tracks.length})
                </p>
                {onSyncTracks && (
                  <button
                    type="button"
                    onClick={() => {
                      playShelfTick();
                      onSyncTracks();
                    }}
                    title="Rescan local album folder for tracks"
                    className="flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.14em] text-white/45 hover:text-white"
                  >
                    <RefreshCw
                      className={[
                        'h-3 w-3',
                        syncingTracks ? 'animate-spin text-white' : '',
                      ].join(' ')}
                    />
                    <span>Sync</span>
                  </button>
                )}
              </div>

              <div className="divide-y divide-white/[0.08] border-y border-white/[0.12]">
                {tracks.map((tr, idx) => {
                  const isActiveTr = idx === activeTrackIndex;
                  const played = isTrackWatched(entry, tr);
                  const trCode = formatTrackCode(tr.trackNumber);
                  return (
                    <div
                      key={`${trCode}-${tr.localPath || tr.title}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectTrack(idx, false)}
                      onDoubleClick={() => onSelectTrack(idx, Boolean(tr.localPath))}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        playShelfTick();
                        onToggleWatchedTrack(entry.id, tr, !played);
                      }}
                      className={[
                        'group flex cursor-pointer items-center gap-2.5 px-2 py-2 transition-colors',
                        isActiveTr
                          ? 'bg-white/[0.09] text-white'
                          : 'text-white/75 hover:bg-white/[0.04]',
                      ].join(' ')}
                    >
                      <span className="w-6 shrink-0 font-mono text-[10px] text-white/45">
                        {String(tr.trackNumber).padStart(2, '0')}
                      </span>
                      <span
                        className={[
                          'min-w-0 flex-1 truncate text-[12px]',
                          played && !isActiveTr ? 'opacity-65' : '',
                        ].join(' ')}
                      >
                        {tr.title}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playShelfTick();
                          onToggleWatchedTrack(entry.id, tr, !played);
                        }}
                        title={played ? 'Mark unplayed' : 'Mark played'}
                        className={[
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border transition-opacity',
                          played
                            ? 'border-white/40 bg-white/15 text-white opacity-100'
                            : 'border-white/15 text-white/40 opacity-0 group-hover:opacity-100',
                        ].join(' ')}
                      >
                        <Check className="h-3 w-3" />
                      </button>
                      {tr.duration && (
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-white/45">
                          {tr.duration}
                        </span>
                      )}
                      {tr.localPath && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTrack(idx, true);
                          }}
                          title="Open local track file"
                          className="text-white/60 hover:text-white"
                        >
                          <Play className="h-3 w-3 fill-current" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* (Plates / Album Gallery) */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/45">
                (Plates · {album.length})
              </p>
              <span className="font-mono text-[9px] text-white/30">Click plate to expand</span>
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
                    alt={item.caption || `Plate ${idx + 1}`}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Extra Links */}
          {entry.extraLinks && entry.extraLinks.length > 0 && (
            <div>
              <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-white/45">
                (Links)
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

          {/* Linked Local Folder / File Launcher */}
          {entry.localPath && (
            <div className="border-t border-white/12 pt-4">
              <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-white/45">
                Linked {entry.localPathType === 'folder' ? 'Album Folder' : 'Audio File'}
              </p>
              <p className="mb-3 break-all border border-white/12 bg-black px-2.5 py-2 font-mono text-[10px] text-white/65">
                {entry.localPath}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onLaunchLocal()}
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

      {/* Album Plates Lightbox Modal */}
      {lightboxIdx !== null && album[lightboxIdx] && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/95 p-6 backdrop-blur-md"
          onClick={() => setLightboxIdx(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            className="fixed right-6 top-6 p-2 text-white/60 hover:text-white"
            aria-label="Close plate viewer"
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
              aria-label="Previous plate"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="flex flex-col items-center">
              <img
                src={album[lightboxIdx].url}
                alt={album[lightboxIdx].caption || 'Album plate'}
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
              aria-label="Next plate"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
