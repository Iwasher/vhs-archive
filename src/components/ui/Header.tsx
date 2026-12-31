import React from 'react';
import type { ArchiveSettings } from '../../types/vhs';

interface HeaderProps {
  settings: ArchiveSettings;
  parallaxIntensity: number;
  onChangeParallaxIntensity: (val: number) => void;
  onOpenSettings: () => void;
  onOpenLibrary: () => void;
  onOpenAdd: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  parallaxIntensity,
  onChangeParallaxIntensity,
  onOpenSettings,
  onOpenLibrary,
  onOpenAdd,
}) => {
  const pct = Math.round(parallaxIntensity * 100);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between px-6 sm:px-8">
      {/* Left minimal wordmark & text nav */}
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

      {/* Right minimal OLED Parallax Intensity slider (0%–100%, persisted in localStorage) */}
      <div className="pointer-events-auto flex items-center gap-2.5 border border-white/18 bg-black/80 px-3 py-1.5 backdrop-blur-sm">
        <label
          htmlFor="slider-parallax"
          className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/50"
        >
          Parallax
        </label>
        <input
          id="slider-parallax"
          type="range"
          min={0}
          max={100}
          step={1}
          value={pct}
          onChange={(e) => onChangeParallaxIntensity(Number(e.target.value) / 100)}
          className="h-[2px] w-20 cursor-pointer appearance-none bg-white/25 accent-white"
        />
        <span className="w-7 text-right font-mono text-[9px] text-white/75">{pct}%</span>
      </div>
    </header>
  );
};
