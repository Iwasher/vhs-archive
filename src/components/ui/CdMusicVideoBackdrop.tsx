import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { TrailerJobStatus, VhsEntry } from '../../types/vhs';
import { generateAlbumStillDataUrl } from '../../utils/proceduralTextures';
import { isElectronEnv } from '../../utils/storageBridge';

interface CdMusicVideoBackdropProps {
  entry: VhsEntry;
  cachedMediaUrl?: string;
  trailerStatus?: TrailerJobStatus;
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  playing: boolean;
  muted: boolean;
  /** Dim backdrop slightly further when 360° Jewel Case or Liner Notes drawer is open */
  dimForCaseInspect?: boolean;
  pauseCue: 'play' | 'pause' | null;
  onVideoReadyChange?: (ready: boolean) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onPlayStateSync?: (playing: boolean) => void;
}

function resolveMusicVideoEmbed(raw?: string): { kind: 'iframe' | 'video' | 'none'; src: string } {
  const url = raw?.trim();
  if (!url) return { kind: 'none', src: '' };

  const ytMatch =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/i.exec(url);
  if (ytMatch) {
    const id = ytMatch[1];
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&loop=1&playlist=${id}`,
    };
  }

  const ttMatch = /tiktok\.com\/(?:@[^/]+\/video\/|embed\/(?:v2\/)?)(\d{6,})/i.exec(url);
  if (ttMatch) {
    const id = ttMatch[1];
    return {
      kind: 'iframe',
      src: `https://www.tiktok.com/player/v1/${id}?autoplay=1&loop=1&music_info=0&description=0`,
    };
  }

  const vimeoMatch = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(url);
  if (vimeoMatch) {
    return {
      kind: 'iframe',
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1&loop=1`,
    };
  }

  if (/^(https?:|file:|vhs-asset:|vhs-media:|blob:|data:)/i.test(url)) {
    return { kind: 'video', src: url };
  }
  return { kind: 'none', src: '' };
}

export const CdMusicVideoBackdrop: React.FC<CdMusicVideoBackdropProps> = ({
  entry,
  cachedMediaUrl,
  trailerStatus = 'idle',
  videoRef,
  playing,
  muted,
  dimForCaseInspect = false,
  pauseCue,
  onVideoReadyChange,
  onTimeUpdate,
  onPlayStateSync,
}) => {
  const [videoReady, setVideoReady] = useState(false);
  const [kenBurnsIdx, setKenBurnsIdx] = useState(0);
  const fallbackMutedOnceRef = useRef(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const volumeRampRafRef = useRef<number | null>(null);

  const isElectron = isElectronEnv();
  const hasRemoteUrl = Boolean(entry.trailerUrl && /^https?:\/\//i.test(entry.trailerUrl.trim()));
  const embedInfo = useMemo(() => resolveMusicVideoEmbed(entry.trailerUrl), [entry.trailerUrl]);

  const album = useMemo(() => {
    if (entry.albumImages && entry.albumImages.length > 0) return entry.albumImages;
    return [0, 1, 2].map((idx) => ({
      url: generateAlbumStillDataUrl(entry, idx),
      caption: `${entry.title} — Visual Plate 0${idx + 1}`,
    }));
  }, [entry]);

  const nativeVideoUrl = useMemo(() => {
    if (cachedMediaUrl) return cachedMediaUrl;
    if (embedInfo.kind === 'video' && embedInfo.src) return embedInfo.src;
    return '';
  }, [cachedMediaUrl, embedInfo]);

  const isCaching =
    trailerStatus === 'queued' ||
    trailerStatus === 'downloading' ||
    (isElectron && hasRemoteUrl && !cachedMediaUrl && trailerStatus !== 'error');

  const showIframeFallback =
    !isElectron && !nativeVideoUrl && embedInfo.kind === 'iframe' && !isCaching;

  useEffect(() => {
    setVideoReady(false);
    setKenBurnsIdx(0);
    fallbackMutedOnceRef.current = false;
    onVideoReadyChange?.(false);
  }, [entry.id, nativeVideoUrl, onVideoReadyChange]);

  // Soft Ken Burns loop of album visuals when no video URL or while yt-dlp downloads MP4
  useEffect(() => {
    if ((nativeVideoUrl && videoReady) || showIframeFallback || album.length <= 1) return;
    const id = window.setInterval(() => {
      setKenBurnsIdx((i) => (i + 1) % album.length);
    }, 5800);
    return () => window.clearInterval(id);
  }, [nativeVideoUrl, videoReady, showIframeFallback, album.length]);

  // Bind src, load(), Range audio sync, and unmount disposal cleanly
  useEffect(() => {
    const v = videoRef.current;
    if (!nativeVideoUrl || !v) {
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

    let cancelled = false;

    const tryPlay = () => {
      if (cancelled || !playingRef.current) return;
      if (!v.paused && v.readyState >= 2) return;
      v.muted = fallbackMutedOnceRef.current ? true : mutedRef.current;
      const p = v.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (cancelled || !playingRef.current) return;
          if (!fallbackMutedOnceRef.current && !v.muted) {
            fallbackMutedOnceRef.current = true;
            v.muted = true;
            void v.play().catch(() => {});
          }
        });
      }
    };

    const onLoadedData = () => tryPlay();
    const onCanPlay = () => tryPlay();

    v.pause();
    v.src = nativeVideoUrl;
    v.load();
    v.muted = mutedRef.current;
    v.volume = 0;

    v.addEventListener('loadeddata', onLoadedData);
    v.addEventListener('canplay', onCanPlay);
    if (v.readyState >= 2) tryPlay();

    return () => {
      cancelled = true;
      v.removeEventListener('loadeddata', onLoadedData);
      v.removeEventListener('canplay', onCanPlay);
      if (volumeRampRafRef.current !== null) {
        cancelAnimationFrame(volumeRampRafRef.current);
        volumeRampRafRef.current = null;
      }
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [nativeVideoUrl, entry.id, videoRef]);

  // Sync play/pause transitions with underlying native <video>
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !nativeVideoUrl) return;
    if (playing) {
      if (v.paused) {
        v.muted = mutedRef.current;
        void v.play().catch(() => {});
      }
    } else if (!v.paused) {
      v.pause();
    }
  }, [playing, nativeVideoUrl, videoRef]);

  // Sync mute toggle seamlessly
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = muted;
    if (!muted && v.volume < 0.05) {
      v.volume = 1;
    }
  }, [muted, videoRef]);

  return (
    <div
      id="cd-music-video-backdrop"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#000000]"
    >
      {/* Animated Ken Burns visual plates when no music video URL or while yt-dlp downloads */}
      {(!videoReady || !nativeVideoUrl) && !showIframeFallback && (
        <div
          className={[
            'absolute inset-0 transition-opacity duration-700',
            dimForCaseInspect ? 'opacity-20' : playing ? 'opacity-60' : 'opacity-35',
          ].join(' ')}
        >
          <img
            key={`${entry.id}-cd-kb-${kenBurnsIdx}`}
            src={album[kenBurnsIdx % album.length]?.url}
            alt=""
            className="ken-burns-loop h-full w-full object-cover blur-[1px] saturate-110"
          />
        </div>
      )}

      {/* Full-bleed background Music Video */}
      {nativeVideoUrl && (
        <video
          ref={videoRef}
          key={nativeVideoUrl}
          loop
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) {
              onTimeUpdate?.(v.currentTime, v.duration);
            }
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) {
              onTimeUpdate?.(v.currentTime, v.duration);
            }
          }}
          onPlay={() => onPlayStateSync?.(true)}
          onPause={() => onPlayStateSync?.(false)}
          onPlaying={(e) => {
            const v = e.currentTarget;
            setVideoReady(true);
            onVideoReadyChange?.(true);
            if (fallbackMutedOnceRef.current && !mutedRef.current) {
              fallbackMutedOnceRef.current = false;
              v.muted = false;
              if (v.paused) {
                v.muted = true;
                void v.play().catch(() => {});
                return;
              }
            } else {
              v.muted = mutedRef.current;
            }
            if (!v.muted) {
              if (volumeRampRafRef.current !== null) {
                cancelAnimationFrame(volumeRampRafRef.current);
              }
              v.volume = 0;
              const start = performance.now();
              const ramp = (now: number) => {
                const progress = Math.min(1, (now - start) / 280);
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
            'h-full w-full object-cover transition-all duration-700',
            videoReady
              ? dimForCaseInspect
                ? 'opacity-25'
                : playing
                  ? 'opacity-80'
                  : 'opacity-45'
              : 'opacity-0',
          ].join(' ')}
        />
      )}

      {/* Browser preview iframe fallback for YouTube / TikTok / Vimeo outside Electron */}
      {showIframeFallback && (
        <div
          className={[
            'h-full w-full scale-[1.12] transition-opacity duration-700',
            dimForCaseInspect ? 'opacity-25' : playing ? 'opacity-75' : 'opacity-30',
          ].join(' ')}
        >
          <iframe
            src={embedInfo.src}
            title={`${entry.title} Music Video`}
            className="h-full w-full border-0 bg-black"
            allow="autoplay; encrypted-media; picture-in-picture"
          />
        </div>
      )}

      {/* Theatrical OLED vignetting + lower-left legibility gradient so CD & kid-b player pop clearly */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 44%, rgba(0,0,0,0.08) 25%, rgba(0,0,0,0.58) 76%, #000000 100%)',
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.42) 32%, rgba(0,0,0,0.12) 60%, rgba(0,0,0,0.55) 100%)',
        }}
      />

      {isCaching && !nativeVideoUrl && (
        <div className="fixed left-1/2 top-20 z-20 flex -translate-x-1/2 items-center gap-2 border border-white/15 bg-black/70 px-3.5 py-1.5 backdrop-blur-md">
          <RefreshCw className="h-3 w-3 animate-spin text-white/80" />
          <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/80">
            Caching music video via yt-dlp…
          </span>
        </div>
      )}

      {pauseCue && (
        <div className="fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25 bg-black/65 px-5 py-2 font-mono text-[10px] uppercase tracking-[0.22em] text-white backdrop-blur-md">
          {pauseCue === 'pause' ? 'Paused' : 'Playing'}
        </div>
      )}
    </div>
  );
};
