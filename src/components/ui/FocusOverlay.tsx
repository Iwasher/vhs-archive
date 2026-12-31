import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Link2,
  Pencil,
  Play,
  Square,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { TextZoomZone, VhsAlbumItem, VhsEntry } from '../../types/vhs';
import type { VcrPhase } from '../three/ArchiveStage';
import { generateAlbumStillDataUrl } from '../../utils/proceduralTextures';

interface FocusOverlayProps {
  entry: VhsEntry;
  focusStep: 0 | 1 | 2;
  zoomZone: TextZoomZone | null;
  vcrPhase: VcrPhase;
  infoOpen: boolean;
  soundMuted: boolean;
  onToggleMute: () => void;
  onToggleInfo: () => void;
  onPlayVcr: () => void;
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

  if (/^(https?:|file:|vhs-asset:|blob:|data:)/i.test(url)) {
    return { kind: 'video', src: url, aspect: 'landscape' };
  }
  return { kind: 'none', src: '', aspect: 'landscape' };
}

const FEATHERED_MASK_STYLE: React.CSSProperties = {
  WebkitMaskImage:
    'linear-gradient(to right, transparent 0%, black 14%, black 86%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
  WebkitMaskComposite: 'source-in',
  maskImage:
    'linear-gradient(to right, transparent 0%, black 14%, black 86%, transparent 100%), linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
  maskComposite: 'intersect',
};

export const FocusOverlay: React.FC<FocusOverlayProps> = ({
  entry,
  focusStep,
  zoomZone,
  vcrPhase,
  infoOpen,
  soundMuted,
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

  const trailerInfo = useMemo(() => getTrailerEmbedInfo(entry.trailerUrl), [entry.trailerUrl]);

  // Use uploaded/zipped album photos, or generate 3 crisp widescreen procedural stills automatically
  const album: VhsAlbumItem[] = useMemo(() => {
    if (entry.albumImages && entry.albumImages.length > 0) return entry.albumImages;
    return [0, 1, 2].map((idx) => ({
      url: generateAlbumStillDataUrl(entry, idx),
      caption: `Archive Still 0${idx + 1} — ${entry.title} (${entry.year})`,
    }));
  }, [entry]);

  const hintText =
    vcrPhase !== 'idle'
      ? vcrPhase === 'playing'
        ? 'Now playing on Sharp VC-779E · Click Eject to return'
        : 'Loading cassette into Sharp VC-779E…'
      : zoomZone
        ? 'Click text or empty space to zoom out · Esc to return'
        : focusStep === 0
          ? 'Click top flap to open · Click text to zoom · Drag to rotate centered'
          : focusStep === 1
            ? 'Click tape to unbox & focus cassette · Right-click to close'
            : 'Click cassette to put back in sleeve · Click label to zoom · Right-click to step back';

  const appDesc = entry.appDescription?.trim() || entry.description;
  const isVcrActive = vcrPhase !== 'idle';
  const showRightColumn = !isVcrActive && !zoomZone && !infoOpen;

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* Quiet top-left Back link + compact SFX toggle */}
      <div className="pointer-events-auto fixed left-6 top-6 flex items-center gap-4">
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

      {/* Right-Hand Column: Top-Right Title + Feathered Borderless Autoplay Video Player */}
      {showRightColumn && (
        <div
          id="focus-right-column"
          className="pointer-events-none fixed right-6 top-6 z-20 flex w-[340px] max-w-[38vw] flex-col items-end text-right sm:right-8 xl:w-[390px]"
        >
          <h2
            id="focus-top-right-title"
            className="font-display text-3xl font-semibold leading-[1.04] tracking-[0.01em] text-white/95 drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)] sm:text-[38px]"
          >
            {entry.title}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-white/50">
            <span>{entry.year}</span>
            {entry.runtime && <span>· {entry.runtime}</span>}
            {entry.rating && <span>· {entry.rating}</span>}
            {entry.imdbScore && (
              <span className="inline-flex items-center gap-1 text-[#e6bd78]">
                · <Star className="h-2.5 w-2.5 fill-[#d6a456] text-[#d6a456]" />
                {entry.imdbScore}
              </span>
            )}
          </div>

          {trailerInfo.kind !== 'none' && (
            <div
              id="focus-autoplay-player"
              className={[
                'pointer-events-auto relative mt-5 overflow-hidden bg-transparent',
                trailerInfo.aspect === 'vertical'
                  ? 'aspect-[9/16] w-[220px] max-h-[54vh] xl:w-[244px]'
                  : 'aspect-video w-full',
              ].join(' ')}
              style={FEATHERED_MASK_STYLE}
            >
              {trailerInfo.kind === 'iframe' ? (
                <iframe
                  key={trailerInfo.src}
                  src={trailerInfo.src}
                  title={`${entry.title} Trailer`}
                  className="h-full w-full border-0 bg-transparent"
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              ) : (
                <video
                  key={trailerInfo.src}
                  src={trailerInfo.src}
                  autoPlay
                  loop
                  playsInline
                  className="h-full w-full bg-transparent object-cover"
                />
              )}
              {/* Soft radial OLED black vignette dissolving all edges into #000000 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse at center, transparent 48%, rgba(0,0,0,0.62) 79%, #000000 100%)',
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Whisper-quiet bottom-left gesture cue (capped so it never overlaps center button) */}
      <p className="pointer-events-none fixed bottom-6 left-6 hidden max-w-[calc(50vw-138px)] truncate font-mono text-[10px] tracking-[0.08em] text-white/38 md:block sm:left-8">
        {hintText}
      </p>

      {/* Minimalist Bottom-Center Play / Eject VCR Button */}
      {!zoomZone && (
        <div className="pointer-events-auto fixed bottom-6 left-1/2 -translate-x-1/2">
          {!isVcrActive ? (
            <button
              id="btn-focus-play-vcr"
              type="button"
              onClick={onPlayVcr}
              className="group flex items-center gap-2.5 border border-[#ffca7a]/70 bg-[#120b05]/90 px-6 py-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#fff2d6] shadow-[0_0_24px_rgba(255,168,66,0.34),inset_0_0_12px_rgba(255,168,66,0.12)] backdrop-blur-md transition-all hover:border-[#ffdca0] hover:bg-[#ffcf84] hover:text-black hover:shadow-[0_0_32px_rgba(255,180,82,0.58)]"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Play in VCR</span>
            </button>
          ) : (
            <button
              id="btn-focus-eject-vcr"
              type="button"
              onClick={onEjectVcr}
              disabled={vcrPhase !== 'playing'}
              className="flex items-center gap-2.5 border border-[#56ffa8]/65 bg-[#06120c]/92 px-6 py-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#66ffb2] shadow-[0_0_22px_rgba(62,255,156,0.28),inset_0_0_12px_rgba(62,255,156,0.12)] backdrop-blur-md transition-all hover:border-[#66ffb2] hover:bg-[#56ffa8] hover:text-black disabled:opacity-60"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>{vcrPhase === 'playing' ? 'Eject Tape' : 'Inserting…'}</span>
            </button>
          )}
        </div>
      )}

      {/* Corner Clickable Logo Decal (keeps focused VHS unobstructed!) */}
      {!zoomZone && (
        <div
          className={[
            'pointer-events-auto fixed bottom-6 right-6 flex max-w-[260px] flex-col items-end text-right transition-all duration-300 sm:right-8',
            infoOpen ? 'pointer-events-none scale-95 opacity-0' : 'scale-100 opacity-100',
          ].join(' ')}
        >
          <button
            id="btn-focus-logo-decal"
            type="button"
            onClick={() => {
              setTrailerActive(false);
              onToggleInfo();
            }}
            className="group flex flex-col items-end focus:outline-none"
            title="Click logo for summary, album & trailer"
          >
            {entry.logoDecalUrl ? (
              <img
                src={entry.logoDecalUrl}
                alt={entry.title}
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
        className={[
          'pointer-events-auto fixed bottom-6 right-6 top-6 z-40 flex w-[430px] max-w-[calc(100vw-3rem)] flex-col border border-white/18 bg-[#050505]/96 backdrop-blur-md transition-all duration-300 sm:right-8',
          infoOpen
            ? 'translate-x-0 opacity-100'
            : 'pointer-events-none translate-x-6 opacity-0',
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
