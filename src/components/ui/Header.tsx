import React from 'react';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import type { ArchiveSettings } from '../../types/vhs';

interface HeaderProps {
  settings: ArchiveSettings;
  soundMuted: boolean;
  isFullscreen?: boolean;
  onToggleMute: () => void;
  onToggleFullscreen?: () => void;
  onOpenSettings: () => void;
  onOpenLibrary: () => void;
  onOpenAdd: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  soundMuted,
  isFullscreen = false,
  onToggleMute,
  onToggleFullscreen,
  onOpenSettings,
  onOpenLibrary,
  onOpenAdd,
}) => {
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

      {/* Right minimal OLED controls (SFX toggle + Fullscreen toggle) */}
      <div className="pointer-events-auto flex items-center gap-2.5">
        {settings.headerRightText && (
          <span className="hidden font-mono text-[10px] tracking-[0.14em] text-white/40 sm:inline">
            {settings.headerRightText}
          </span>
        )}
        <button
          id="btn-toggle-sfx"
          type="button"
          onClick={onToggleMute}
          title={soundMuted ? 'Unmute VHS/VCR sound effects' : 'Mute VHS/VCR sound effects'}
          aria-label={soundMuted ? 'Unmute sound effects' : 'Mute sound effects'}
          aria-pressed={!soundMuted}
          className="flex items-center gap-2 border border-white/18 bg-black/80 px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-white/65 backdrop-blur-sm transition-colors hover:border-white/45 hover:text-white"
        >
          {soundMuted ? (
            <VolumeX className="h-3.5 w-3.5 text-white/45" />
          ) : (
            <Volume2 className="h-3.5 w-3.5 text-white/85" />
          )}
          <span>{soundMuted ? 'SFX Off' : 'SFX On'}</span>
        </button>
        {onToggleFullscreen && (
          <button
            id="btn-toggle-fullscreen"
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen (F11)' : 'Enter Fullscreen (F11)'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            aria-pressed={isFullscreen}
            className="flex h-[28px] w-[28px] items-center justify-center border border-white/18 bg-black/80 text-white/65 backdrop-blur-sm transition-colors hover:border-white/45 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>
    </header>
  );
};
