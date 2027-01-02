import React from 'react';
import { CASE_STYLE_META, type VhsEntry } from '../../types/vhs';

interface WaveCalloutProps {
  anchorRef: React.MutableRefObject<HTMLDivElement | null>;
  entry: VhsEntry | null;
  visible: boolean;
}

/**
 * Floating minimalist technical callout attached with a thin leader line
 * and anchor dot directly to the active 3D VHS case in Browse Mode.
 */
export const WaveCallout: React.FC<WaveCalloutProps> = ({ anchorRef, entry, visible }) => {
  if (!entry || !visible) return null;

  const isCd = entry.mediaType === 'cd';
  const styleLabel = isCd ? 'JEWEL CASE' : CASE_STYLE_META[entry.caseStyle].shortLabel;
  const tagline = entry.calloutNote || entry.subtitle.split('/')[0].trim().toLowerCase();
  const trackInfo =
    isCd && entry.tracks?.length ? ` · ${entry.tracks.length} TRACKS` : '';
  const metaLine = `${styleLabel} · ${entry.year}${trackInfo}${entry.runtime ? ` · ${entry.runtime}` : ''}`;

  return (
    <div
      ref={anchorRef}
      className="pointer-events-none fixed left-0 top-0 z-20 will-change-transform transition-opacity duration-300"
      style={{ opacity: 0, transform: 'translate3d(50vw, 40vh, 0)' }}
    >
      <div className="relative flex items-center -translate-y-1/2">
        {/* Crisp square anchor dot sitting on the active case corner */}
        <span className="h-1.5 w-1.5 shrink-0 border border-black bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)]" />
        {/* Thin horizontal leader line */}
        <span className="h-px w-10 shrink-0 bg-white/80 sm:w-12" />
        {/* Stylized callout card */}
        <div className="flex flex-col items-start">
          <span className="bg-white px-2.5 py-0.5 text-[11px] font-bold italic leading-tight tracking-[0.01em] text-black">
            {tagline}
          </span>
          <span className="border border-white/60 bg-black/92 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-white/90">
            {metaLine}
          </span>
        </div>
      </div>
    </div>
  );
};
