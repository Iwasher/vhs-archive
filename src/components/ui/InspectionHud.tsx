import React from 'react';
import {
  ArrowLeft,
  Box,
  Disc,
  ExternalLink,
  FolderOpen,
  Info,
  Pencil,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { CASE_STYLE_META, type VhsEntry } from '../../types/vhs';
import type { CameraPreset } from '../three/InspectionStage';

interface InspectionHudProps {
  entry: VhsEntry;
  isOpen: boolean;
  isTapeOut: boolean;
  isPlaying: boolean;
  drawerOpen: boolean;
  activePreset: CameraPreset;
  onBack: () => void;
  onToggleOpen: () => void;
  onToggleTapeOut: () => void;
  onPreset: (preset: CameraPreset) => void;
  onToggleDrawer: () => void;
  onLaunch: () => void;
  onShowInFolder: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

const PRESET_BUTTONS: { id: CameraPreset; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'spine', label: 'Spine' },
  { id: 'cassette', label: 'Cassette' },
  { id: 'pair', label: 'Both' },
];

export const InspectionHud: React.FC<InspectionHudProps> = ({
  entry,
  isOpen,
  isTapeOut,
  isPlaying,
  drawerOpen,
  activePreset,
  onBack,
  onToggleOpen,
  onToggleTapeOut,
  onPreset,
  onToggleDrawer,
  onLaunch,
  onShowInFolder,
  onEdit,
  onDelete,
}) => {
  const styleMeta = CASE_STYLE_META[entry.caseStyle];

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
      {/* Top Inspection Bar */}
      <div className="pointer-events-auto flex h-16 items-center justify-between px-6 sm:px-8">
        <button
          id="btn-inspect-back"
          type="button"
          onClick={onBack}
          className="gallery-btn flex items-center gap-2 bg-[#121212]/75 backdrop-blur-sm"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Shelf</span>
        </button>

        <div className="hidden flex-col items-center text-center md:flex">
          <span className="font-display text-xl font-medium tracking-[0.03em] text-[#f0ede6]">
            {entry.title}
          </span>
          <span className="text-[9px] font-mono uppercase tracking-[0.22em] text-[#c9382a]">
            {styleMeta.label} · {entry.year}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            id="btn-inspect-edit"
            type="button"
            onClick={onEdit}
            className="gallery-btn flex items-center gap-1.5 bg-[#121212]/75 backdrop-blur-sm"
          >
            <Pencil className="h-3 w-3" />
            <span className="hidden sm:inline">Edit</span>
          </button>
          <button
            id="btn-inspect-drawer"
            type="button"
            onClick={onToggleDrawer}
            className={[
              'gallery-btn flex items-center gap-1.5 backdrop-blur-sm',
              drawerOpen ? 'gallery-btn-active' : 'bg-[#121212]/75',
            ].join(' ')}
          >
            <Info className="h-3 w-3" />
            <span>Details</span>
          </button>
        </div>
      </div>

      {/* Collapsible Right Synopsis & Launcher Drawer */}
      <aside
        className={[
          'pointer-events-auto fixed bottom-24 right-4 top-20 z-40 flex w-[340px] max-w-[calc(100vw-2rem)] flex-col border border-[#f0ede6]/20 bg-[#141414]/92 backdrop-blur-md transition-transform duration-300',
          drawerOpen ? 'translate-x-0' : 'translate-x-[calc(100%+2rem)]',
        ].join(' ')}
      >
        <div className="flex items-center justify-between border-b border-[#f0ede6]/15 px-5 py-4">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-[#c9382a]">
              {entry.catalogNumber || 'ARCHIVE ENTRY'}
            </p>
            <h2 className="mt-0.5 font-display text-2xl font-medium leading-tight text-[#f0ede6]">
              {entry.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onToggleDrawer}
            aria-label="Close details drawer"
            className="p-1 text-[#9b968c] hover:text-[#f0ede6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#c9382a]">
            {entry.subtitle}
          </p>

          <p className="mt-4 font-display text-[17px] leading-relaxed text-[#f0ede6]/90">
            {entry.description || 'No synopsis provided for this VHS entry.'}
          </p>

          {/* Technical Spec Grid */}
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[#f0ede6]/15 pt-4 text-[10px]">
            <div>
              <span className="block font-mono uppercase tracking-[0.16em] text-[#9b968c]">
                Director
              </span>
              <span className="mt-0.5 block text-[#f0ede6]">{entry.director || '—'}</span>
            </div>
            <div>
              <span className="block font-mono uppercase tracking-[0.16em] text-[#9b968c]">
                Runtime
              </span>
              <span className="mt-0.5 block text-[#f0ede6]">{entry.runtime || '—'}</span>
            </div>
            <div>
              <span className="block font-mono uppercase tracking-[0.16em] text-[#9b968c]">
                Format
              </span>
              <span className="mt-0.5 block text-[#f0ede6]">{entry.format || 'SP / NTSC'}</span>
            </div>
            <div>
              <span className="block font-mono uppercase tracking-[0.16em] text-[#9b968c]">
                Case Style
              </span>
              <span className="mt-0.5 block text-[#f0ede6]">{styleMeta.label}</span>
            </div>
            <div>
              <span className="block font-mono uppercase tracking-[0.16em] text-[#9b968c]">
                Studio
              </span>
              <span className="mt-0.5 block text-[#f0ede6]">{entry.studio || '—'}</span>
            </div>
            <div>
              <span className="block font-mono uppercase tracking-[0.16em] text-[#9b968c]">
                Category
              </span>
              <span className="mt-0.5 block text-[#f0ede6]">{entry.category}</span>
            </div>
          </div>

          {/* Tags */}
          {entry.tags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {entry.tags.map((tag) => (
                <span
                  key={tag}
                  className="border border-[#f0ede6]/18 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-[#9b968c]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Local File Link */}
          <div className="mt-5 border-t border-[#f0ede6]/15 pt-4">
            <span className="block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
              Linked Local {entry.localPathType === 'folder' ? 'Folder' : 'File'}
            </span>
            {entry.localPath ? (
              <p className="mt-1.5 break-all border border-[#f0ede6]/15 bg-[#0e0e0e] px-2.5 py-2 font-mono text-[10px] text-[#f0ede6]/80">
                {entry.localPath}
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-[#9b968c]">
                No local file or folder linked yet. Click Edit to connect a video, executable, ROM,
                or folder.
              </p>
            )}

            <div className="mt-3 flex flex-col gap-2">
              <button
                id="btn-drawer-launch"
                type="button"
                onClick={onLaunch}
                disabled={isPlaying}
                className="flex w-full items-center justify-center gap-2 border border-[#c9382a] bg-[#c9382a] px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5f0e6] transition-colors hover:bg-[#df4535] disabled:opacity-60"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>{entry.localPath ? 'Launch / Open File' : 'Link Local File'}</span>
                {entry.localPath && <ExternalLink className="h-3 w-3 opacity-80" />}
              </button>

              {entry.localPath && (
                <button
                  type="button"
                  onClick={onShowInFolder}
                  className="gallery-btn flex w-full items-center justify-center gap-2 py-2"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Show in File Explorer</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#f0ede6]/15 px-5 py-3">
          <button
            type="button"
            onClick={onEdit}
            className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-[#f0ede6]/75 hover:text-[#f0ede6]"
          >
            <Pencil className="h-3 w-3" />
            Edit Entry
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-[#c9382a]/85 hover:text-[#e24b3c]"
          >
            <Trash2 className="h-3 w-3" />
            Delete
          </button>
        </div>
      </aside>

      {/* Bottom Floating Inspection Dock */}
      <div className="pointer-events-auto flex w-full flex-col items-center gap-2.5 px-4 pb-5">
        <div className="flex flex-wrap items-center justify-center gap-2 border border-[#f0ede6]/20 bg-[#121212]/88 p-1.5 backdrop-blur-md">
          {/* Case & Cassette Actions */}
          <button
            id="btn-toggle-case"
            type="button"
            onClick={onToggleOpen}
            className={[
              'gallery-btn flex items-center gap-1.5 border-[#f0ede6]/30',
              isOpen ? 'gallery-btn-active' : '',
            ].join(' ')}
          >
            <Box className="h-3 w-3" />
            <span>{isOpen ? 'Close Case' : styleMeta.animationLabel}</span>
          </button>

          <button
            id="btn-toggle-tape"
            type="button"
            onClick={onToggleTapeOut}
            className={[
              'gallery-btn flex items-center gap-1.5 border-[#f0ede6]/30',
              isTapeOut ? 'gallery-btn-active' : '',
            ].join(' ')}
          >
            <Disc className="h-3 w-3" />
            <span>{isTapeOut ? 'Put Tape Back' : 'Take Tape Out'}</span>
          </button>

          <div className="mx-1 hidden h-5 w-px bg-[#f0ede6]/20 sm:block" />

          {/* Smart Zoom Presets */}
          <div className="flex items-center">
            {PRESET_BUTTONS.map((btn, idx) => (
              <button
                key={btn.id}
                id={`btn-preset-${btn.id}`}
                type="button"
                onClick={() => onPreset(btn.id)}
                className={[
                  'px-2.5 py-1.5 text-[9px] font-medium uppercase tracking-[0.16em] transition-colors',
                  idx > 0 ? 'border-l border-[#f0ede6]/15' : '',
                  activePreset === btn.id
                    ? 'bg-[#f0ede6]/18 text-[#f0ede6]'
                    : 'text-[#9b968c] hover:text-[#f0ede6]',
                ].join(' ')}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="mx-1 hidden h-5 w-px bg-[#f0ede6]/20 sm:block" />

          <button
            id="btn-dock-play"
            type="button"
            onClick={onLaunch}
            disabled={isPlaying}
            className="flex items-center gap-1.5 border border-[#c9382a] bg-[#c9382a] px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f5f0e6] transition-colors hover:bg-[#df4535] disabled:opacity-60"
          >
            <Play className="h-3 w-3 fill-current" />
            <span>{isPlaying ? 'Loading...' : entry.localPath ? 'Play' : 'Link File'}</span>
          </button>
        </div>

        <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-[#9b968c]/65">
          Drag to orbit 360° · Scroll to zoom · Esc to return
        </p>
      </div>
    </div>
  );
};
