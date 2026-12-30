import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createInitialDatabase } from './data/sampleLibrary';
import type { ArchiveDatabase, ArchiveSettings, VhsEntry } from './types/vhs';
import {
  exportLibrary,
  importLibrary,
  loadDatabase,
  openLocalPath,
  saveDatabase,
  showInFolder,
} from './utils/storageBridge';
import { invalidateEntryTextures } from './utils/textureCache';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/ui/Header';
import { FilterBar } from './components/ui/FilterBar';
import { MetadataBar } from './components/ui/MetadataBar';
import { Footer } from './components/ui/Footer';
import { InspectionHud } from './components/ui/InspectionHud';
import { AddEditModal } from './components/ui/AddEditModal';
import { SettingsModal } from './components/ui/SettingsModal';
import { LibraryDrawer } from './components/ui/LibraryDrawer';
import { ShelfScene } from './components/three/ShelfScene';
import { InspectionStage, type CameraPreset } from './components/three/InspectionStage';

interface ToastState {
  message: string;
  tone: 'info' | 'error';
}

const ArchiveApp: React.FC = () => {
  const [db, setDb] = useState<ArchiveDatabase>(() => createInitialDatabase());
  const [hydrated, setHydrated] = useState(false);

  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [activeIndex, setActiveIndex] = useState<number>(3); // Start centered on Throne of Blood hero tape!

  // View mode
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [isCaseOpen, setIsCaseOpen] = useState(false);
  const [isTapeOut, setIsTapeOut] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPreset>('front');
  const [presetTrigger, setPresetTrigger] = useState(0);

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<VhsEntry | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3400);
  }, []);

  // Load persisted database from Electron userData (or browser preview fallback)
  useEffect(() => {
    void loadDatabase().then((loaded) => {
      setDb(loaded);
      const heroIdx = loaded.entries.findIndex((e) => e.id === 'vhs-throne-of-blood-1957');
      if (heroIdx >= 0) setActiveIndex(heroIdx);
      else setActiveIndex(Math.floor(loaded.entries.length / 2));
      setHydrated(true);
    });
  }, []);

  const persistDb = useCallback(async (next: ArchiveDatabase) => {
    setDb(next);
    await saveDatabase(next);
  }, []);

  const filteredEntries = useMemo(() => {
    if (activeCategory === 'ALL') return db.entries;
    return db.entries.filter((e) => e.category === activeCategory);
  }, [db.entries, activeCategory]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: db.entries.length };
    for (const e of db.entries) {
      counts[e.category] = (counts[e.category] || 0) + 1;
    }
    return counts;
  }, [db.entries]);

  const clampedIndex = Math.max(
    0,
    Math.min(Math.max(0, filteredEntries.length - 1), activeIndex)
  );
  const activeEntry = filteredEntries[clampedIndex] || null;
  const inspectedEntry = useMemo(
    () => (inspectedId ? db.entries.find((e) => e.id === inspectedId) || null : null),
    [db.entries, inspectedId]
  );

  // Reset shelf index when switching categories
  const handleSelectCategory = (cat: string) => {
    setActiveCategory(cat);
    const list = cat === 'ALL' ? db.entries : db.entries.filter((e) => e.category === cat);
    setActiveIndex(list.length > 2 ? Math.floor(list.length / 2) : 0);
  };

  const openInspection = useCallback((entry: VhsEntry) => {
    setInspectedId(entry.id);
    setIsCaseOpen(false);
    setIsTapeOut(false);
    setIsPlaying(false);
    setDrawerOpen(false);
    setActivePreset('front');
    setPresetTrigger((t) => t + 1);
  }, []);

  const closeInspection = useCallback(() => {
    setInspectedId(null);
    setIsCaseOpen(false);
    setIsTapeOut(false);
    setIsPlaying(false);
    setDrawerOpen(false);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editorOpen || settingsOpen || libraryOpen) {
        if (e.key === 'Escape') {
          setEditorOpen(false);
          setSettingsOpen(false);
          setLibraryOpen(false);
        }
        return;
      }

      if (inspectedEntry) {
        if (e.key === 'Escape') closeInspection();
        return;
      }

      if (e.key === 'ArrowLeft') {
        setActiveIndex((idx) => Math.max(0, idx - 1));
      } else if (e.key === 'ArrowRight') {
        setActiveIndex((idx) => Math.min(Math.max(0, filteredEntries.length - 1), idx + 1));
      } else if ((e.key === 'Enter' || e.key === ' ') && activeEntry) {
        e.preventDefault();
        openInspection(activeEntry);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editorOpen,
    settingsOpen,
    libraryOpen,
    inspectedEntry,
    filteredEntries.length,
    activeEntry,
    closeInspection,
    openInspection,
  ]);

  const handleSaveEntry = (entry: VhsEntry) => {
    invalidateEntryTextures(entry.id);
    const exists = db.entries.some((e) => e.id === entry.id);
    const entries = exists
      ? db.entries.map((e) => (e.id === entry.id ? entry : e))
      : [...db.entries, entry];
    const next: ArchiveDatabase = { ...db, entries };
    void persistDb(next);
    setEditorOpen(false);
    setEditingEntry(null);
    notify(exists ? `Saved "${entry.title}"` : `Added "${entry.title}" to archive`);

    if (!exists) {
      setActiveCategory('ALL');
      setActiveIndex(entries.length - 1);
    }
  };

  const handleDeleteEntry = (id: string) => {
    const target = db.entries.find((e) => e.id === id);
    if (!target) return;
    const confirmed = window.confirm(`Remove "${target.title}" from your VHS archive?`);
    if (!confirmed) return;
    invalidateEntryTextures(id);
    const next: ArchiveDatabase = {
      ...db,
      entries: db.entries.filter((e) => e.id !== id),
    };
    void persistDb(next);
    if (inspectedId === id) closeInspection();
    notify(`Removed "${target.title}"`);
  };

  const handleSaveSettings = (settings: ArchiveSettings) => {
    const next: ArchiveDatabase = { ...db, settings };
    void persistDb(next);
    setSettingsOpen(false);
    notify('Archive settings updated');
  };

  const handleExport = async () => {
    const res = await exportLibrary(db);
    if (res.canceled) return;
    if (res.ok) notify(`Exported ${res.count ?? db.entries.length} tapes successfully`);
    else notify(res.error || 'Export failed', 'error');
  };

  const handleImport = async () => {
    const res = await importLibrary();
    if (res.canceled) return;
    if (res.ok && res.database) {
      setDb(res.database);
      setActiveCategory('ALL');
      setActiveIndex(Math.floor(res.database.entries.length / 2));
      setSettingsOpen(false);
      notify(`Imported ${res.count ?? res.database.entries.length} tapes`);
    } else {
      notify(res.error || 'Import failed', 'error');
    }
  };

  const handlePreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    setPresetTrigger((t) => t + 1);
    if (preset === 'cassette') {
      setIsCaseOpen(true);
      setIsTapeOut(true);
    } else if (preset === 'pair') {
      setIsCaseOpen(true);
      setIsTapeOut(true);
    }
  };

  const handleToggleTapeOut = () => {
    const nextOut = !isTapeOut;
    setIsTapeOut(nextOut);
    if (nextOut && !isCaseOpen) {
      setIsCaseOpen(true);
    }
    if (nextOut) {
      setActivePreset('pair');
      setPresetTrigger((t) => t + 1);
    }
  };

  const handleLaunchEntry = async () => {
    if (!inspectedEntry) return;
    if (!inspectedEntry.localPath) {
      setEditingEntry(inspectedEntry);
      setEditorOpen(true);
      return;
    }

    if (db.settings.enablePlayAnimation && inspectedEntry.playAnimation) {
      setIsCaseOpen(true);
      setIsPlaying(true);
      await new Promise((r) => window.setTimeout(r, 700));
    }

    const res = await openLocalPath(inspectedEntry.localPath);
    if (!res.ok) {
      notify(res.error || 'Could not open linked local path', 'error');
    } else {
      notify(`Launched ${inspectedEntry.title}`);
    }
    setIsPlaying(false);
  };

  const handleShowInFolder = async () => {
    if (!inspectedEntry?.localPath) return;
    const res = await showInFolder(inspectedEntry.localPath);
    if (!res.ok) notify(res.error || 'Could not reveal file', 'error');
  };

  return (
    <ErrorBoundary>
      <div className="gallery-vignette relative flex h-screen w-screen flex-col overflow-hidden bg-[#121212] text-[#f0ede6]">
        {/* ======================== BROWSE / SHELF VIEW ======================== */}
        {!inspectedEntry && (
          <>
            <Header
              settings={db.settings}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenLibrary={() => setLibraryOpen(true)}
              onOpenAdd={() => {
                setEditingEntry(null);
                setEditorOpen(true);
              }}
            />

            <FilterBar
              categories={db.settings.categories}
              activeCategory={activeCategory}
              totalCounts={categoryCounts}
              onSelectCategory={handleSelectCategory}
            />

            <main className="relative flex-1 min-h-0 w-full">
              {hydrated && filteredEntries.length > 0 ? (
                <ShelfScene
                  entries={filteredEntries}
                  activeIndex={clampedIndex}
                  wearLevel={db.settings.wearLevel}
                  enableParallax={db.settings.enableParallax}
                  onActiveIndexChange={setActiveIndex}
                  onInspect={openInspection}
                />
              ) : hydrated ? (
                <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
                  <p className="font-display text-2xl text-[#f0ede6]/80">
                    This category shelf is empty.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEntry(null);
                      setEditorOpen(true);
                    }}
                    className="gallery-btn px-5 py-2"
                  >
                    + Add VHS Tape
                  </button>
                </div>
              ) : null}
            </main>

            <MetadataBar
              entry={activeEntry}
              currentIndex={clampedIndex}
              totalCount={filteredEntries.length}
              onPrev={() => setActiveIndex((i) => Math.max(0, i - 1))}
              onNext={() =>
                setActiveIndex((i) => Math.min(Math.max(0, filteredEntries.length - 1), i + 1))
              }
              onInspect={() => {
                if (activeEntry) openInspection(activeEntry);
              }}
            />

            <Footer
              leftText={db.settings.footerLeftText}
              rightText={db.settings.footerRightText}
              countLabel={
                filteredEntries.length > 0
                  ? `${String(clampedIndex + 1).padStart(2, '0')} / ${String(
                      filteredEntries.length
                    ).padStart(2, '0')}`
                  : '00 / 00'
              }
            />
          </>
        )}

        {/* ======================== 3D INSPECTION STAGE ======================== */}
        {inspectedEntry && (
          <div className="relative h-full w-full">
            <InspectionStage
              entry={inspectedEntry}
              wearLevel={db.settings.wearLevel}
              isOpen={isCaseOpen}
              isTapeOut={isTapeOut}
              isPlaying={isPlaying}
              preset={activePreset}
              presetTrigger={presetTrigger}
            />
            <InspectionHud
              entry={inspectedEntry}
              isOpen={isCaseOpen}
              isTapeOut={isTapeOut}
              isPlaying={isPlaying}
              drawerOpen={drawerOpen}
              activePreset={activePreset}
              onBack={closeInspection}
              onToggleOpen={() => {
                const nextOpen = !isCaseOpen;
                setIsCaseOpen(nextOpen);
                if (!nextOpen) setIsTapeOut(false);
              }}
              onToggleTapeOut={handleToggleTapeOut}
              onPreset={handlePreset}
              onToggleDrawer={() => setDrawerOpen((d) => !d)}
              onLaunch={() => void handleLaunchEntry()}
              onShowInFolder={() => void handleShowInFolder()}
              onEdit={() => {
                setEditingEntry(inspectedEntry);
                setEditorOpen(true);
              }}
              onDelete={() => handleDeleteEntry(inspectedEntry.id)}
            />
          </div>
        )}

        {/* ======================== MODALS & DRAWERS ======================== */}
        <AddEditModal
          open={editorOpen}
          initialEntry={editingEntry}
          categories={db.settings.categories}
          defaultCaseStyle={db.settings.defaultCaseStyle}
          wearLevel={db.settings.wearLevel}
          onClose={() => {
            setEditorOpen(false);
            setEditingEntry(null);
          }}
          onSave={handleSaveEntry}
        />

        <SettingsModal
          open={settingsOpen}
          settings={db.settings}
          onClose={() => setSettingsOpen(false)}
          onSave={handleSaveSettings}
          onExport={handleExport}
          onImport={handleImport}
        />

        <LibraryDrawer
          open={libraryOpen}
          entries={db.entries}
          onClose={() => setLibraryOpen(false)}
          onAdd={() => {
            setLibraryOpen(false);
            setEditingEntry(null);
            setEditorOpen(true);
          }}
          onInspect={openInspection}
          onEdit={(entry) => {
            setLibraryOpen(false);
            setEditingEntry(entry);
            setEditorOpen(true);
          }}
          onDelete={handleDeleteEntry}
        />

        {/* Toast Notification */}
        {toast && (
          <div
            className={[
              'fixed bottom-14 left-1/2 z-[60] -translate-x-1/2 whitespace-pre-line border px-4 py-2 text-center text-[11px] tracking-[0.06em] shadow-xl backdrop-blur-md',
              toast.tone === 'error'
                ? 'border-[#c9382a]/80 bg-[#2a1210]/95 text-[#f7c1b9]'
                : 'border-[#f0ede6]/30 bg-[#181818]/95 text-[#f0ede6]',
            ].join(' ')}
          >
            {toast.message}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
};

export default ArchiveApp;
