import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FolderOpen,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppInfo, ArchiveSettings } from '../../types/vhs';
import {
  getAppInfo,
  openUserDataFolder,
  pickImageAsset,
} from '../../utils/storageBridge';

interface SettingsModalProps {
  open: boolean;
  settings: ArchiveSettings;
  onClose: () => void;
  onSave: (settings: ArchiveSettings) => void;
  onExport: () => Promise<void>;
  onImport: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onSave,
  onExport,
  onImport,
}) => {
  const [draft, setDraft] = useState<ArchiveSettings>(settings);
  const [newCategory, setNewCategory] = useState('');
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    if (open) {
      setDraft({ ...settings, categories: [...settings.categories] });
      void getAppInfo().then(setAppInfo);
    }
  }, [open, settings]);

  if (!open) return null;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col border border-[#f0ede6]/25 bg-[#161616] text-[#f0ede6] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#f0ede6]/15 px-6 py-4">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-[#c9382a]">
              Global Branding & Storage
            </p>
            <h2 className="mt-0.5 font-display text-2xl font-medium">Archive Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 text-[#9b968c] hover:text-[#f0ede6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Header Logo & Branding */}
          <section>
            <h3 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#f0ede6]/80">
              Branding & Header Typography
            </h3>
            <div className="mb-3 flex items-center gap-4 border border-[#f0ede6]/15 bg-[#121212] p-3">
              <div className="flex h-12 w-36 shrink-0 items-center justify-center border border-[#f0ede6]/15 bg-[#0c0c0c] px-2">
                {draft.brandLogoUrl ? (
                  <img
                    src={draft.brandLogoUrl}
                    alt="Custom logo"
                    className="max-h-10 max-w-full object-contain"
                  />
                ) : (
                  <span className="font-display text-lg tracking-wider text-[#c9382a]">
                    {draft.brandAccent || draft.brandTitle}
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
                <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.16em] text-[#9b968c]">
                  Brand Title
                </label>
                <input
                  className="gallery-input"
                  value={draft.brandTitle}
                  onChange={(e) => setDraft({ ...draft, brandTitle: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.16em] text-[#9b968c]">
                  Red Accent Mark
                </label>
                <input
                  className="gallery-input"
                  value={draft.brandAccent}
                  onChange={(e) => setDraft({ ...draft, brandAccent: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.16em] text-[#9b968c]">
                  Right Header Subtitle
                </label>
                <input
                  className="gallery-input"
                  value={draft.headerRightText}
                  onChange={(e) => setDraft({ ...draft, headerRightText: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.16em] text-[#9b968c]">
                  Logo Sub-Label
                </label>
                <input
                  className="gallery-input"
                  value={draft.brandSubtitle}
                  onChange={(e) => setDraft({ ...draft, brandSubtitle: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.16em] text-[#9b968c]">
                  Footer Left Text
                </label>
                <input
                  className="gallery-input"
                  value={draft.footerLeftText}
                  onChange={(e) => setDraft({ ...draft, footerLeftText: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.16em] text-[#9b968c]">
                  Footer Right Text
                </label>
                <input
                  className="gallery-input"
                  value={draft.footerRightText}
                  onChange={(e) => setDraft({ ...draft, footerRightText: e.target.value })}
                />
              </div>
            </div>
          </section>

          {/* Filter Categories */}
          <section className="border-t border-[#f0ede6]/15 pt-5">
            <h3 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#f0ede6]/80">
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
          <section className="border-t border-[#f0ede6]/15 pt-5">
            <h3 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#f0ede6]/80">
              3D Shelf & Texture Aging
            </h3>
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center justify-between text-xs text-[#f0ede6]/85">
                <span>Subtle mouse perspective parallax</span>
                <input
                  type="checkbox"
                  checked={draft.enableParallax}
                  onChange={(e) => setDraft({ ...draft, enableParallax: e.target.checked })}
                  className="accent-[#c9382a]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-xs text-[#f0ede6]/85">
                <span>Global cassette play animation on file launch</span>
                <input
                  type="checkbox"
                  checked={draft.enablePlayAnimation}
                  onChange={(e) =>
                    setDraft({ ...draft, enablePlayAnimation: e.target.checked })
                  }
                  className="accent-[#c9382a]"
                />
              </label>
              <div>
                <div className="mb-1 flex items-center justify-between text-xs text-[#f0ede6]/85">
                  <span>Procedural cardboard edge wear</span>
                  <span className="font-mono text-[10px] text-[#9b968c]">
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
                  className="w-full accent-[#c9382a]"
                />
              </div>
            </div>
          </section>

          {/* Backup & Local Database */}
          <section className="border-t border-[#f0ede6]/15 pt-5">
            <h3 className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#f0ede6]/80">
              Backup & Local Library Storage
            </h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void onExport()}
                className="gallery-btn flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                Export Library Backup
              </button>
              <button
                type="button"
                onClick={() => void onImport()}
                className="gallery-btn flex items-center gap-1.5"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Backup Folder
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
              <p className="mt-3 break-all font-mono text-[10px] text-[#9b968c]">
                DB: {appInfo.databasePath}
              </p>
            )}
          </section>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-[#f0ede6]/15 px-6 py-4">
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
            className="border border-[#c9382a] bg-[#c9382a] px-6 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5f0e6] transition-colors hover:bg-[#df4535]"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
