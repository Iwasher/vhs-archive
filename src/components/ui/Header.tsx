import React from 'react';
import type { ArchiveSettings, ShelfViewMode } from '../../types/vhs';

interface HeaderProps {
  settings: ArchiveSettings;
  viewMode: ShelfViewMode;
  onChangeViewMode: (mode: ShelfViewMode) => void;
  onOpenSettings: () => void;
  onOpenLibrary: () => void;
  onOpenAdd: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  viewMode,
  onChangeViewMode,
  onOpenSettings,
  onOpenLibrary,
  onOpenAdd,
}) => {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between px-6 sm:px-8">
      {/* Left minimal wordmark & text nav (matching DISC™ reference) */}
      <div className="pointer-events-auto flex items-center gap-5">
        <span className="text-[13px] font-bold tracking-[0.04em] text-white">
          {settings.brandTitle || 'VHS™'}
        </span>
        <nav className="flex items-center gap-4 text-[11px] font-normal text-white/55">
          <button
            id="btn-open-library"
            type="button"
            onClick={onOpenLibrary}
            className="transition-colors hover:text-white"
          >
            Index
          </button>
          <button
            id="btn-open-settings"
            type="button"
            onClick={onOpenSettings}
            className="transition-colors hover:text-white"
          >
            Settings
          </button>
          <button
            id="btn-add-vhs"
            type="button"
            onClick={onOpenAdd}
            className="transition-colors hover:text-white"
          >
            + Add
          </button>
        </nav>
      </div>

      {/* Center geometric emblem (or custom uploaded brand logo) */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center">
        {settings.brandLogoUrl ? (
          <img
            src={settings.brandLogoUrl}
            alt={settings.brandTitle}
            className="max-h-7 max-w-[140px] object-contain opacity-90"
          />
        ) : (
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            className="text-white/75"
            aria-hidden="true"
          >
            <rect x="2.5" y="2.5" width="19" height="19" stroke="currentColor" strokeWidth="1.1" />
            <circle cx="12" cy="12" r="6.5" stroke="currentColor" strokeWidth="1.1" />
            <line x1="2.5" y1="12" x2="21.5" y2="12" stroke="currentColor" strokeWidth="0.9" />
            <line x1="12" y1="2.5" x2="12" y2="21.5" stroke="currentColor" strokeWidth="0.9" />
          </svg>
        )}
      </div>

      {/* Right Wave | Shelf view mode switch */}
      <div className="pointer-events-auto flex items-center border border-white/18 bg-black/75 p-0.5 backdrop-blur-sm">
        <button
          id="btn-view-wave"
          type="button"
          onClick={() => onChangeViewMode('wave')}
          className={[
            'px-3 py-1 text-[10px] font-medium tracking-[0.06em] transition-colors',
            viewMode === 'wave' ? 'bg-white/16 text-white' : 'text-white/45 hover:text-white/80',
          ].join(' ')}
        >
          Wave
        </button>
        <button
          id="btn-view-shelf"
          type="button"
          onClick={() => onChangeViewMode('shelf')}
          className={[
            'px-3 py-1 text-[10px] font-medium tracking-[0.06em] transition-colors',
            viewMode === 'shelf' ? 'bg-white/16 text-white' : 'text-white/45 hover:text-white/80',
          ].join(' ')}
        >
          Shelf
        </button>
      </div>
    </header>
  );
};
