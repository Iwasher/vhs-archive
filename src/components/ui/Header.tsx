import React from 'react';
import { FolderKanban, Plus, SlidersHorizontal } from 'lucide-react';
import type { ArchiveSettings } from '../../types/vhs';

interface HeaderProps {
  settings: ArchiveSettings;
  onOpenSettings: () => void;
  onOpenLibrary: () => void;
  onOpenAdd: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  onOpenSettings,
  onOpenLibrary,
  onOpenAdd,
}) => {
  return (
    <header className="relative z-20 flex h-16 w-full shrink-0 items-center justify-between px-6 sm:px-8">
      {/* Left Quick Controls */}
      <div className="flex items-center gap-2">
        <button
          id="btn-open-settings"
          type="button"
          onClick={onOpenSettings}
          className="gallery-btn flex items-center gap-1.5"
          title="Settings & Branding"
        >
          <SlidersHorizontal className="h-3 w-3" />
          <span className="hidden md:inline">Settings</span>
        </button>
        <button
          id="btn-open-library"
          type="button"
          onClick={onOpenLibrary}
          className="gallery-btn flex items-center gap-1.5"
          title="Manage Library"
        >
          <FolderKanban className="h-3 w-3" />
          <span className="hidden md:inline">Library</span>
        </button>
        <button
          id="btn-add-vhs"
          type="button"
          onClick={onOpenAdd}
          className="gallery-btn flex items-center gap-1.5 border-[#f0ede6]/40 text-[#f0ede6]"
          title="Add New VHS Tape"
        >
          <Plus className="h-3 w-3 text-[#c9382a]" />
          <span>Add VHS</span>
        </button>
      </div>

      {/* Center Brand Logo (Custom PNG/SVG or Gallery Typography Mark) */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center">
        {settings.brandLogoUrl ? (
          <img
            src={settings.brandLogoUrl}
            alt={settings.brandTitle}
            className="max-h-10 max-w-[200px] object-contain"
          />
        ) : (
          <div className="flex items-center gap-2.5">
            {settings.brandAccent && (
              <span className="font-display text-2xl font-bold leading-none tracking-[0.06em] text-[#c9382a]">
                {settings.brandAccent}
              </span>
            )}
            <div className="flex flex-col leading-none">
              <span className="text-[12px] font-bold uppercase tracking-[0.26em] text-[#f0ede6]">
                {settings.brandTitle || 'ARCHIVE'}
              </span>
              <span className="mt-1 text-[8px] font-medium uppercase tracking-[0.24em] text-[#9b968c]">
                {settings.brandSubtitle || 'VHS COLLECTION'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Right Collection Subtitle / Date Range */}
      <div className="hidden text-right text-[10px] font-normal uppercase tracking-[0.22em] text-[#f0ede6]/65 sm:block">
        {settings.headerRightText}
      </div>
    </header>
  );
};
