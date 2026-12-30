import React from 'react';
import { ArrowLeft, ArrowRight, Eye } from 'lucide-react';
import { CASE_STYLE_META, type VhsEntry } from '../../types/vhs';

interface MetadataBarProps {
  entry: VhsEntry | null;
  currentIndex: number;
  totalCount: number;
  onPrev: () => void;
  onNext: () => void;
  onInspect: () => void;
}

export const MetadataBar: React.FC<MetadataBarProps> = ({
  entry,
  currentIndex,
  totalCount,
  onPrev,
  onNext,
  onInspect,
}) => {
  const canPrev = currentIndex > 0;
  const canNext = currentIndex < totalCount - 1;

  return (
    <section className="relative z-20 flex w-full shrink-0 items-center justify-between px-6 pb-4 pt-1 sm:px-10">
      {/* Left Arrow */}
      <button
        id="btn-shelf-prev"
        type="button"
        onClick={onPrev}
        disabled={!canPrev}
        aria-label="Previous VHS tape"
        className="flex h-10 w-10 items-center justify-center text-[#f0ede6]/65 transition-all hover:text-[#f0ede6] disabled:opacity-20 disabled:hover:text-[#f0ede6]/65"
      >
        <ArrowLeft className="h-4 w-4 stroke-[1.5]" />
      </button>

      {/* Center Minimalist Title Stack */}
      <div className="flex flex-col items-center text-center">
        {entry ? (
          <>
            <button
              id="btn-inspect-active"
              type="button"
              onClick={onInspect}
              className="group flex flex-col items-center focus:outline-none"
              title="Click to inspect 3D VHS case"
            >
              <h1 className="font-display text-2xl font-medium tracking-[0.02em] text-[#f0ede6] transition-colors group-hover:text-white sm:text-3xl">
                {entry.title}
              </h1>
              <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.22em] text-[#c9382a] sm:text-[11px]">
                {entry.subtitle}
              </p>
              <div className="mt-1.5 flex items-center gap-2.5 text-[10px] font-mono tracking-[0.18em] text-[#9b968c]">
                <span>{entry.year}</span>
                <span className="opacity-35">/</span>
                <span>{CASE_STYLE_META[entry.caseStyle].shortLabel}</span>
                {entry.localPath && (
                  <>
                    <span className="opacity-35">/</span>
                    <span className="text-[#f0ede6]/65">LINKED</span>
                  </>
                )}
              </div>
              <span className="mt-2 inline-flex items-center gap-1.5 text-[9px] uppercase tracking-[0.24em] text-[#f0ede6]/40 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                <Eye className="h-2.5 w-2.5" />
                Inspect 3D Case
              </span>
            </button>
          </>
        ) : (
          <p className="text-xs uppercase tracking-[0.22em] text-[#9b968c]">
            No tapes in this category
          </p>
        )}
      </div>

      {/* Right Arrow */}
      <button
        id="btn-shelf-next"
        type="button"
        onClick={onNext}
        disabled={!canNext}
        aria-label="Next VHS tape"
        className="flex h-10 w-10 items-center justify-center text-[#f0ede6]/65 transition-all hover:text-[#f0ede6] disabled:opacity-20 disabled:hover:text-[#f0ede6]/65"
      >
        <ArrowRight className="h-4 w-4 stroke-[1.5]" />
      </button>
    </section>
  );
};
