import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  FolderOpen,
  Pencil,
  Play,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { TextZoomZone, VhsEntry } from '../../types/vhs';

interface FocusOverlayProps {
  entry: VhsEntry;
  focusStep: 0 | 1 | 2;
  zoomZone: TextZoomZone | null;
  infoOpen: boolean;
  onToggleInfo: () => void;
  onBack: () => void;
  onLaunchFile: () => void;
  onShowInFolder: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function getTrailerEmbedInfo(
  raw?: string
): { kind: 'iframe' | 'video' | 'none'; src: string } {
  const url = raw?.trim();
  if (!url) return { kind: 'none', src: '' };

  // YouTube standard/short links
  const ytMatch =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/i.exec(
      url
    );
  if (ytMatch) {
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0&modestbranding=1`,
    };
  }

  // Vimeo links
  const vimeoMatch = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(url);
  if (vimeoMatch) {
    return {
      kind: 'iframe',
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
    };
  }

  // Direct http(s) / file / vhs-asset video
  if (/^(https?:|file:|vhs-asset:|blob:|data:)/i.test(url)) {
    return { kind: 'video', src: url };
  }

  return { kind: 'none', src: '' };
}

/**
 * Pure OLED Focus Mode overlay with ZERO explicit 3D action buttons:
 * - Quiet top-left back glyph + whisper micro-hint for direct-click gestures
 * - Asymmetric right-side interactive Logo Decal floating in #000000 space
 * - Clicking the logo decal toggles a separate media info panel (App Description, IMDb score, lazy-loaded Trailer slot)
 */
export const FocusOverlay: React.FC<FocusOverlayProps> = ({
  entry,
  focusStep,
  zoomZone,
  infoOpen,
  onToggleInfo,
  onBack,
  onLaunchFile,
  onShowInFolder,
  onEdit,
  onDelete,
}) => {
  const [trailerActive, setTrailerActive] = useState(false);

  const trailerInfo = useMemo(() => getTrailerEmbedInfo(entry.trailerUrl), [entry.trailerUrl]);

  const hintText = zoomZone
    ? 'Click text or empty space to zoom out · Esc to return'
    : focusStep === 0
      ? 'Click flap to open · Click text to zoom · Drag to rotate'
      : focusStep === 1
        ? 'Click tape to slide out · Click text to zoom · Right-click to close'
        : 'Click cassette to re-insert · Click label to zoom · Right-click to step back';

  const appDesc = entry.appDescription?.trim() || entry.description;

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* Quiet top-left back link (no bulky button clutter) */}
      <button
        id="btn-inspect-back"
        type="button"
        onClick={onBack}
        className="pointer-events-auto fixed left-6 top-6 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-white/50 transition-colors hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back</span>
      </button>

      {/* Whisper-quiet bottom-left gesture cue */}
      <p className="pointer-events-none fixed bottom-6 left-6 font-mono text-[10px] tracking-[0.12em] text-white/32 sm:left-8">
        {hintText}
      </p>

      {/* ======================== ASYMMETRIC RIGHT-SIDE INTERACTIVE LOGO DECAL ======================== */}
      {!zoomZone && (
        <div
          className={[
            'pointer-events-auto fixed right-[7%] top-1/2 flex w-[340px] max-w-[40vw] -translate-y-1/2 flex-col items-center text-center transition-all duration-500 sm:right-[9%]',
            infoOpen ? 'opacity-0 pointer-events-none scale-95' : 'opacity-100 scale-100',
          ].join(' ')}
        >
          <button
            id="btn-focus-logo-decal"
            type="button"
            onClick={() => {
              setTrailerActive(false);
              onToggleInfo();
            }}
            className="group flex flex-col items-center focus:outline-none"
            title="Click logo for film info, IMDb score & trailer"
          >
            {entry.logoDecalUrl ? (
              <img
                src={entry.logoDecalUrl}
                alt={entry.title}
                className="max-h-36 max-w-full object-contain drop-shadow-[0_0_24px_rgba(255,255,255,0.08)] transition-transform duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="flex flex-col items-center transition-transform duration-300 group-hover:scale-[1.02]">
                <span className="font-mono text-[10px] uppercase tracking-[0.28em] text-white/40">
                  {entry.studio || 'ARCHIVE'} · {entry.year}
                </span>
                <h2 className="mt-3 font-display text-5xl font-semibold leading-[0.95] tracking-[0.02em] text-white sm:text-6xl">
                  {entry.title}
                </h2>
                <span
                  className="mt-3 text-[11px] font-medium uppercase tracking-[0.24em]"
                  style={{ color: entry.palette.accent || '#d9483b' }}
                >
                  {entry.subtitle}
                </span>
              </div>
            )}

            {/* Subtle IMDb pill peek & open affordance */}
            <div className="mt-6 flex items-center gap-3">
              {entry.imdbScore && (
                <span className="inline-flex items-center gap-1 border border-white/18 px-2 py-0.5 font-mono text-[10px] text-white/70">
                  <Star className="h-2.5 w-2.5 fill-[#d6a456] text-[#d6a456]" />
                  {entry.imdbScore}
                </span>
              )}
              <span className="font-mono text-[9px] uppercase tracking-[0.24em] text-white/35 transition-colors group-hover:text-white/80">
                Click decal for details
              </span>
            </div>
          </button>
        </div>
      )}

      {/* ======================== LOGO-TRIGGERED DETAILS OVERLAY ======================== */}
      <aside
        id="focus-details-overlay"
        className={[
          'pointer-events-auto fixed bottom-8 right-6 top-8 z-40 flex w-[410px] max-w-[calc(100vw-3rem)] flex-col border border-white/18 bg-[#050505]/95 backdrop-blur-md transition-all duration-300 sm:right-10',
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
                className="max-h-12 max-w-[200px] object-contain"
              />
            ) : (
              <h2 className="font-display text-3xl font-medium leading-tight text-white">
                {entry.title}
              </h2>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-white/50">
              <span>{entry.year}</span>
              {entry.runtime && <span>· {entry.runtime}</span>}
              {entry.director && <span>· {entry.director}</span>}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setTrailerActive(false);
              onToggleInfo();
            }}
            aria-label="Close details panel"
            className="p-1 text-white/45 transition-colors hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* IMDb Rating Badge */}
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

          {/* Separate App Description / Editorial Copy */}
          <div>
            <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-white/40">
              Editorial Notes
            </p>
            <p className="text-[13px] leading-relaxed text-white/82">
              {appDesc}
            </p>
          </div>

          {/* Lazy-Loaded Trailer Slot */}
          <div>
            <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-white/40">
              Trailer
            </p>
            {trailerInfo.kind === 'none' ? (
              <div className="border border-dashed border-white/15 bg-black px-4 py-5 text-center">
                <p className="text-[11px] text-white/40">
                  No trailer linked yet. Add a YouTube/Vimeo URL or video path in Edit.
                </p>
                <button
                  type="button"
                  onClick={onEdit}
                  className="mt-2.5 font-mono text-[9px] uppercase tracking-[0.2em] text-white/65 underline underline-offset-4 hover:text-white"
                >
                  Configure Trailer
                </button>
              </div>
            ) : !trailerActive ? (
              <button
                type="button"
                onClick={() => setTrailerActive(true)}
                className="group flex aspect-video w-full flex-col items-center justify-center gap-2 border border-white/18 bg-black transition-colors hover:border-white/50"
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
                <video
                  src={trailerInfo.src}
                  controls
                  autoPlay
                  className="h-full w-full object-contain"
                />
              </div>
            )}
          </div>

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

        {/* Footer actions tucked cleanly inside the overlay */}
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
    </div>
  );
};
