import React, { useEffect, useState } from 'react';
import type { VhsEntry } from '../../types/vhs';

interface BrowseBottomHudProps {
  entries: VhsEntry[];
  activeIndex: number;
  activeEntry: VhsEntry | null;
  categories: string[];
  activeCategory: string;
  onSelectCategory: (cat: string) => void;
  onSelectIndex: (index: number) => void;
  onInspect: () => void;
}

/**
 * Minimalist OLED bottom HUD for Shelf-only layout:
 * - Subtle tick & year scrubber across lower center
 * - Bottom-left: compact catalog index + movie logo decal (falling back to styled title text)
 * - Bottom-right: concise muted blurb
 */
export const BrowseBottomHud: React.FC<BrowseBottomHudProps> = ({
  entries,
  activeIndex,
  activeEntry,
  categories,
  activeCategory,
  onSelectCategory,
  onSelectIndex,
  onInspect,
}) => {
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [activeEntry?.id, activeEntry?.logoDecalUrl]);

  const showLogoDecal = Boolean(activeEntry?.logoDecalUrl && !logoFailed);

  const indexLabel =
    entries.length > 0
      ? `${String(activeIndex + 1).padStart(2, '0')} / ${String(entries.length).padStart(2, '0')}`
      : '00 / 00';

  const summary = activeEntry?.appDescription || activeEntry?.description || '';
  const shortSummary =
    summary.length > 135 ? `${summary.slice(0, 132).trimEnd()}…` : summary;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col justify-end px-6 pb-6 sm:px-8 sm:pb-7">
      {/* Subtle minimalist year tick scrubber */}
      {entries.length > 0 && (
        <div className="pointer-events-auto mx-auto mb-5 flex w-full max-w-3xl flex-col items-center">
          <div className="relative flex w-full items-end justify-between border-b border-white/15 pb-1.5">
            {entries.map((entry, idx) => {
              const isActive = idx === activeIndex;
              const dist = Math.abs(idx - activeIndex);
              const opacity = isActive ? 1 : Math.max(0.22, 0.72 - dist * 0.16);
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onSelectIndex(idx)}
                  style={{ opacity }}
                  className="group flex flex-col items-center gap-1 transition-all duration-200 hover:opacity-100"
                >
                  {isActive && (
                    <span className="h-1 w-1 rounded-full bg-[#ffe8be] shadow-[0_0_10px_rgba(255,196,108,0.95)]" />
                  )}
                  <span
                    className={[
                      'font-mono text-[10px] tracking-[0.12em]',
                      isActive
                        ? 'font-semibold text-[#fff1d6] drop-shadow-[0_0_8px_rgba(255,190,96,0.5)]'
                        : 'text-white/65',
                    ].join(' ')}
                  >
                    {entry.year}
                  </span>
                  <span
                    className={[
                      'w-px transition-all',
                      isActive
                        ? 'h-3 bg-[#ffe2a8] shadow-[0_0_8px_rgba(255,192,102,0.85)]'
                        : 'h-1.5 bg-white/40 group-hover:bg-white',
                    ].join(' ')}
                  />
                </button>
              );
            })}
          </div>

          {/* Ultra-quiet category links directly under the tick line */}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[9px] uppercase tracking-[0.18em]">
            {['ALL', ...categories].map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelectCategory(cat)}
                  className={
                    active
                      ? 'font-semibold text-white'
                      : 'text-white/35 transition-colors hover:text-white/75'
                  }
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Bottom Row: Logo Decal Left / Muted Blurb Right */}
      <div className="flex items-end justify-between gap-6">
        <div className="pointer-events-auto min-w-0 max-w-xl">
          {activeEntry ? (
            <button
              id="btn-inspect-active"
              type="button"
              onClick={onInspect}
              className="group flex flex-col items-start text-left focus:outline-none"
              title="Click to enter Focus Mode"
            >
              <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] tracking-[0.12em] text-white/55">
                <span className="text-white/85">{indexLabel}</span>
                <span>
                  {activeEntry.mediaType === 'cd'
                    ? activeEntry.artist || activeEntry.label || activeEntry.studio || 'DISC™'
                    : activeEntry.studio || 'ARCHIVE'}
                </span>
                <span>{activeEntry.catalogNumber || `ARC-${activeEntry.year}`}</span>
                {activeEntry.mediaType === 'cd' && activeEntry.tracks && activeEntry.tracks.length > 0 && (
                  <span>
                    {activeEntry.tracks.length} tracks
                    {activeEntry.runtime ? `, ${activeEntry.runtime}` : ''}
                  </span>
                )}
                {(activeEntry.mediaType !== 'cd' || !activeEntry.tracks?.length) &&
                  activeEntry.runtime && <span>{activeEntry.runtime}</span>}
              </div>
              {showLogoDecal ? (
                <img
                  src={activeEntry.logoDecalUrl}
                  alt={activeEntry.title}
                  onError={() => setLogoFailed(true)}
                  className="mt-2 max-h-[110px] max-w-[340px] object-contain object-left-bottom transition-opacity group-hover:opacity-85"
                  style={{ filter: 'drop-shadow(0 4px 14px rgba(0,0,0,0.85))' }}
                />
              ) : (
                <h1 className="mt-1 truncate text-3xl font-semibold tracking-[-0.025em] text-white transition-opacity group-hover:opacity-85 sm:text-[42px] sm:leading-[1.04]">
                  {activeEntry.title}
                </h1>
              )}
            </button>
          ) : (
            <p className="text-sm text-white/55">No items in this category.</p>
          )}
        </div>

        <div className="pointer-events-auto flex items-end">
          {shortSummary && (
            <p className="hidden max-w-xs text-right text-[11px] leading-relaxed text-white/48 md:block">
              {shortSummary}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
