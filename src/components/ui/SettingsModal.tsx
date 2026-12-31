import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  FileArchive,
  FolderOpen,
  HardDrive,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppInfo, ArchiveSettings, TrailerCacheState } from '../../types/vhs';
import {
  getAppInfo,
  openUserDataFolder,
  pickImageAsset,
  pickLocalPath,
} from '../../utils/storageBridge';
import { AI_PROMPT_SNIPPET, downloadTemplateZipPack } from '../../utils/zipPack';

interface SettingsModalProps {
  open: boolean;
  settings: ArchiveSettings;
  trailerCacheState: TrailerCacheState | null;
  cachedCount: number;
  totalWithRemoteTrailer: number;
  onSyncAllTrailers: (cacheDir?: string) => void;
  onClose: () => void;
  onSave: (settings: ArchiveSettings) => void;
  onExport: () => Promise<void>;
  onImport: () => Promise<void>;
  onImportZip: (file: File) => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  trailerCacheState,
  cachedCount,
  totalWithRemoteTrailer,
  onSyncAllTrailers,
  onClose,
  onSave,
  onExport,
  onImport,
  onImportZip,
}) => {
  const [draft, setDraft] = useState<ArchiveSettings>(settings);
  const [newCategory, setNewCategory] = useState('');
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft({ ...settings, categories: [...settings.categories] });
      void getAppInfo().then(setAppInfo);
      setCopiedPrompt(false);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleUploadZip = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,application/zip';
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) void onImportZip(f);
    };
    input.click();
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_PROMPT_SNIPPET);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2400);
    } catch {
      // Fallback ignored
    }
  };

  const handleUploadLogo = async () => {
    const res = await pickImageAsset();
    if (res) {
      setDraft((prev) => ({ ...prev, brandLogoUrl: res.url }));
    }
  };

  const addCategory = () => {
    const clean = newCategory.trim();
    if (!clean || draft.categories.includes(clean)) return;
    setDraft((prev) => ({ ...prev, categories: [...prev.categories, clean] }));
    setNewCategory('');
  };

  const moveCategory = (idx: number, delta: number) => {
    const target = idx + delta;
    if (target < 0 || target >= draft.categories.length) return;
    const next = [...draft.categories];
    [next[idx], next[target]] = [next[target], next[idx]];
    setDraft((prev) => ({ ...prev, categories: next }));
  };

  const renameCategory = (idx: number, val: string) => {
    const next = [...draft.categories];
    next[idx] = val;
    setDraft((prev) => ({ ...prev, categories: next }));
  };

  const removeCategory = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      categories: prev.categories.filter((_, i) => i !== idx),
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col border border-white/20 bg-[#050505] text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/12 px-6 py-4">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-white/45">
              Global Branding, Zip Packs & Storage
            </p>
            <h2 className="mt-0.5 font-display text-2xl font-medium">Archive Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 text-white/45 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* AI Zip Pack Upload Section */}
          <section className="border border-white/15 bg-black p-4">
            <h3 className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-white">
              Import VHS Pack (.zip) — AI-Friendly Format
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-white/50">
              Upload a <code className="text-white/80">.zip</code> containing{' '}
              <code className="text-white/80">manifest.json</code>, cover/cassette art, transparent
              title logo decal, photo album stills, summary, IMDb score, and links.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                id="btn-import-zip"
                type="button"
                onClick={handleUploadZip}
                className="gallery-btn gallery-btn-active flex items-center gap-1.5"
              >
                <FileArchive className="h-3.5 w-3.5" />
                Upload VHS Pack (.zip)
              </button>
              <button
                type="button"
                onClick={() => void downloadTemplateZipPack()}
                className="gallery-btn flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                Download Template (.zip)
              </button>
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                className="gallery-btn flex items-center gap-1.5"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#56ffa8]" />
                    Copied Schema Prompt
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy AI Prompt / Schema
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Header Logo & Branding */}
          <section>
            <h3 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-white/80">
              Branding & Header Typography
            </h3>
            <div className="mb-3 flex items-center gap-4 border border-white/15 bg-black p-3">
              <div className="flex h-12 w-36 shrink-0 items-center justify-center border border-white/12 bg-[#050505] px-2">
                {draft.brandLogoUrl ? (
                  <img
                    src={draft.brandLogoUrl}
                    alt="Custom logo"
                    className="max-h-10 max-w-full object-contain"
                  />
                ) : (
                  <span className="font-display text-lg tracking-wider text-white/85">
                    {draft.brandTitle}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleUploadLogo()}
                  className="gallery-btn flex items-center gap-1.5"
                >
                  <Upload className="h-3 w-3" />
                  Upload PNG / SVG Logo
                </button>
                {draft.brandLogoUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, brandLogoUrl: '' })}
                    className="gallery-btn flex items-center gap-1.5 text-[#c9382a]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset to Text
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.16em] text-white/45">
                  Brand Title
                </label>
                <input
                  className="gallery-input"
                  value={draft.brandTitle}
                  onChange={(e) => setDraft({ ...draft, brandTitle: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.16em] text-white/45">
                  Right Header Subtitle
                </label>
                <input
                  className="gallery-input"
                  value={draft.headerRightText}
                  onChange={(e) => setDraft({ ...draft, headerRightText: e.target.value })}
                />
              </div>
            </div>
          </section>

          {/* Filter Categories */}
          <section className="border-t border-white/12 pt-5">
            <h3 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-white/80">
              Filter Categories (Reorder or Rename)
            </h3>
            <div className="space-y-2">
              {draft.categories.map((cat, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    className="gallery-input flex-1 py-1.5"
                    value={cat}
                    onChange={(e) => renameCategory(idx, e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => moveCategory(idx, -1)}
                    disabled={idx === 0}
                    className="gallery-btn p-1.5 disabled:opacity-25"
                    title="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveCategory(idx, 1)}
                    disabled={idx === draft.categories.length - 1}
                    className="gallery-btn p-1.5 disabled:opacity-25"
                    title="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeCategory(idx)}
                    className="gallery-btn p-1.5 text-[#c9382a]"
                    title="Remove category"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <input
                  className="gallery-input flex-1 py-1.5"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCategory();
                    }
                  }}
                  placeholder="Add category (e.g. Horror, Anime, Games)"
                />
                <button
                  type="button"
                  onClick={addCategory}
                  className="gallery-btn flex items-center gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            </div>
          </section>

          {/* 3D Display Controls */}
          <section className="border-t border-white/12 pt-5">
            <h3 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-white/80">
              3D Shelf & Texture Aging
            </h3>
            <div className="space-y-3">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs text-white/85">
                  <span>Mouse Scroll Speed</span>
                  <span className="font-mono text-[10px] text-white/75" id="label-scroll-speed">
                    {(draft.scrollSpeed ?? 1.0).toFixed(2)}x
                  </span>
                </div>
                <input
                  id="slider-scroll-speed"
                  type="range"
                  min={0.25}
                  max={3.0}
                  step={0.05}
                  value={draft.scrollSpeed ?? 1.0}
                  onChange={(e) =>
                    setDraft({ ...draft, scrollSpeed: parseFloat(e.target.value) })
                  }
                  className="w-full accent-white"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-xs text-white/85">
                  <span>Cardboard edge wear intensity</span>
                  <span className="font-mono text-[10px] text-white/50">
                    {Math.round(draft.wearLevel * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={draft.wearLevel}
                  onChange={(e) =>
                    setDraft({ ...draft, wearLevel: parseFloat(e.target.value) })
                  }
                  className="w-full accent-white"
                />
              </div>
            </div>
          </section>

          {/* Local yt-dlp Trailer Cache */}
          <section className="border-t border-white/12 pt-5">
            <h3 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-white/80">
              Trailer Cache (yt-dlp)
            </h3>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.16em] text-white/50">
                  Cache Directory (falls back to AppData/trailers if unavailable)
                </label>
                <div className="flex gap-2">
                  <input
                    id="input-trailer-cache-dir"
                    className="gallery-input flex-1 font-mono text-[11px]"
                    value={draft.trailerCacheDir ?? 'B:\\Trailers'}
                    onChange={(e) =>
                      setDraft({ ...draft, trailerCacheDir: e.target.value })
                    }
                    placeholder="B:\Trailers"
                  />
                  {appInfo?.isElectron && (
                    <button
                      type="button"
                      onClick={async () => {
                        const dir = await pickLocalPath('folder');
                        if (dir) setDraft((prev) => ({ ...prev, trailerCacheDir: dir }));
                      }}
                      className="gallery-btn flex shrink-0 items-center gap-1.5"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Browse
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  id="btn-sync-trailers"
                  type="button"
                  onClick={() => onSyncAllTrailers(draft.trailerCacheDir)}
                  className="gallery-btn flex items-center gap-1.5"
                >
                  <RefreshCw
                    className={[
                      'h-3.5 w-3.5',
                      trailerCacheState &&
                      (trailerCacheState.active.length > 0 ||
                        trailerCacheState.queued.length > 0)
                        ? 'animate-spin text-[#f5a64a]'
                        : '',
                    ].join(' ')}
                  />
                  <span>Sync / Cache Trailers</span>
                </button>

                <span className="flex items-center gap-1.5 font-mono text-[10px] text-white/55">
                  <HardDrive className="h-3 w-3 text-white/40" />
                  {trailerCacheState &&
                  (trailerCacheState.active.length > 0 ||
                    trailerCacheState.queued.length > 0)
                    ? `Caching trailers: ${trailerCacheState.completed}/${trailerCacheState.total}`
                    : `${cachedCount}/${totalWithRemoteTrailer} cached`}
                </span>
              </div>
              {appInfo?.trailerCacheDir && (
                <p className="break-all font-mono text-[9px] text-white/38">
                  Active cache path: {appInfo.trailerCacheDir}
                </p>
              )}
            </div>
          </section>

          {/* Folder Backup & Local Database */}
          <section className="border-t border-white/12 pt-5">
            <h3 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-white/80">
              Folder Backup & Storage
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void onExport()}
                className="gallery-btn flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                Export Library Folder
              </button>
              <button
                type="button"
                onClick={() => void onImport()}
                className="gallery-btn flex items-center gap-1.5"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Folder Backup
              </button>
              {appInfo?.isElectron && (
                <button
                  type="button"
                  onClick={() => void openUserDataFolder()}
                  className="gallery-btn flex items-center gap-1.5"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Open Data Folder
                </button>
              )}
            </div>
            {appInfo && (
              <p className="mt-3 break-all font-mono text-[10px] text-white/40">
                DB: {appInfo.databasePath}
              </p>
            )}
          </section>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-white/12 px-6 py-4">
          <button type="button" onClick={onClose} className="gallery-btn px-5 py-2">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({
                ...draft,
                categories: draft.categories.map((c) => c.trim()).filter(Boolean),
              });
            }}
            className="gallery-btn gallery-btn-active px-6 py-2"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
