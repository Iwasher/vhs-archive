import React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { VhsEntry } from '../../types/vhs';

interface BrowseBottomHudProps {
  entries: VhsEntry[];
  activeIndex: number;
  activeEntry: VhsEntry | null;
  categories: string[];
  activeCategory: string;
  onSelectCategory: (cat: string) => void;
  onSelectIndex: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onInspect: () => void;
}

/**
 * Minimalist OLED bottom HUD matching Reference Image 2 (DISC™ Wave):
 * - Subtle curved/flat tick & year scrubber across lower center
 * - Bottom-left: compact catalog index + large bold grotesk title
 * - Bottom-right: concise muted blurb + minimal square ← → buttons
 */
export const BrowseBottomHud: React.FC<BrowseBottomHudProps> = ({
  entries,
  activeIndex,
  activeEntry,
  categories,
  activeCategory,
  onSelectCategory,
  onSelectIndex,
  onPrev,
  onNext,
  onInspect,
}) => {
  const canPrev = activeIndex > 0;
  const canNext = activeIndex < entries.length - 1;
  const indexLabel =
    entries.length > 0
      ? `${String(activeIndex + 1).padStart(2, '0')} / ${String(entries.length).padStart(2, '0')}`
      : '00 / 00';

  const summary =
    activeEntry?.appDescription || activeEntry?.description || '';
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
                      ? 'text-white font-semibold'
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

      {/* Main Bottom Row: Bold Title Left / Muted Blurb + Arrows Right */}
      <div className="flex items-end justify-between gap-6">
        {/* Bottom Left */}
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
                <span>{activeEntry.studio || 'ARCHIVE'}</span>
                <span>{activeEntry.catalogNumber || `VHA-${activeEntry.year}`}</span>
                {activeEntry.runtime && <span>{activeEntry.runtime}</span>}
              </div>
              <h1 className="mt-1 truncate text-3xl font-semibold tracking-[-0.025em] text-white transition-opacity group-hover:opacity-85 sm:text-[42px] sm:leading-[1.04]">
                {activeEntry.title}
              </h1>
            </button>
          ) : (
            <p className="text-sm text-white/55">No tapes in this category.</p>
          )}
        </div>

        {/* Bottom Right */}
        <div className="pointer-events-auto flex items-end gap-5">
          {shortSummary && (
            <p className="hidden max-w-xs text-right text-[11px] leading-relaxed text-white/48 md:block">
              {shortSummary}
            </p>
          )}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              id="btn-shelf-prev"
              type="button"
              onClick={onPrev}
              disabled={!canPrev}
              aria-label="Previous VHS tape"
              className="flex h-8 w-8 items-center justify-center border border-white/18 bg-white/5 text-white/75 transition-colors hover:border-white/55 hover:bg-white/12 hover:text-white disabled:opacity-20"
            >
              <ArrowLeft className="h-3.5 w-3.5 stroke-[1.5]" />
            </button>
            <button
              id="btn-shelf-next"
              type="button"
              onClick={onNext}
              disabled={!canNext}
              aria-label="Next VHS tape"
              className="flex h-8 w-8 items-center justify-center border border-white/18 bg-white/5 text-white/75 transition-colors hover:border-white/55 hover:bg-white/12 hover:text-white disabled:opacity-20"
            >
              <ArrowRight className="h-3.5 w-3.5 stroke-[1.5]" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
