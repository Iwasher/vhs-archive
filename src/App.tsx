import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createInitialDatabase } from './data/sampleLibrary';
import type {
  ArchiveDatabase,
  ArchiveSettings,
  ShelfViewMode,
  TextZoomZone,
  VhsEntry,
} from './types/vhs';
import {
  exportLibrary,
  importLibrary,
  loadDatabase,
  openLocalPath,
  quitApp,
  saveDatabase,
  showInFolder,
} from './utils/storageBridge';
import { importZipPack } from './utils/zipPack';
import { invalidateEntryTextures } from './utils/textureCache';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/ui/Header';
import { WaveCallout } from './components/ui/WaveCallout';
import { BrowseBottomHud } from './components/ui/BrowseBottomHud';
import { FocusOverlay } from './components/ui/FocusOverlay';
import { CrtOverlay } from './components/ui/CrtOverlay';
import { AddEditModal } from './components/ui/AddEditModal';
import { SettingsModal } from './components/ui/SettingsModal';
import { LibraryDrawer } from './components/ui/LibraryDrawer';
import { ArchiveStage, type VcrPhase } from './components/three/ArchiveStage';

const CRT_STORAGE_KEY = 'vhs_archive_crt_enabled';

interface ToastState {
  message: string;
  tone: 'info' | 'error';
}

const ArchiveApp: React.FC = () => {
  const [db, setDb] = useState<ArchiveDatabase>(() => createInitialDatabase());
  const [hydrated, setHydrated] = useState(false);

  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [activeIndex, setActiveIndex] = useState<number>(3);

  // Focus Mode state
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [focusStep, setFocusStep] = useState<0 | 1 | 2>(0);
  const [zoomZone, setZoomZone] = useState<TextZoomZone | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [vcrPhase, setVcrPhase] = useState<VcrPhase>('idle');
  const vcrTimersRef = useRef<number[]>([]);

  // Global Retro CRT overlay persisted in localStorage
  const [crtEnabled, setCrtEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(CRT_STORAGE_KEY);
      return saved === null ? false : saved === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleCrt = useCallback(() => {
    setCrtEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CRT_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  }, []);

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<VhsEntry | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const calloutAnchorRef = useRef<HTMLDivElement | null>(null);

  const clearVcrTimers = useCallback(() => {
    for (const id of vcrTimersRef.current) window.clearTimeout(id);
    vcrTimersRef.current = [];
  }, []);

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  useEffect(() => {
    void loadDatabase().then((loaded) => {
      const mergedSettings: ArchiveSettings = {
        ...createInitialDatabase().settings,
        ...loaded.settings,
        shelfViewMode: loaded.settings.shelfViewMode || 'wave',
      };
      setDb({ ...loaded, settings: mergedSettings });
      const heroIdx = loaded.entries.findIndex((e) => e.id === 'vhs-throne-of-blood-1957');
      if (heroIdx >= 0) setActiveIndex(heroIdx);
      else setActiveIndex(Math.floor(loaded.entries.length / 2));
      setHydrated(true);
    });
    return () => clearVcrTimers();
  }, [clearVcrTimers]);

  const persistDb = useCallback(async (next: ArchiveDatabase) => {
    setDb(next);
    await saveDatabase(next);
  }, []);

  const viewMode: ShelfViewMode = db.settings.shelfViewMode || 'wave';

  const handleChangeViewMode = (mode: ShelfViewMode) => {
    void persistDb({
      ...db,
      settings: { ...db.settings, shelfViewMode: mode },
    });
  };

  const filteredEntries = useMemo(() => {
    if (activeCategory === 'ALL') return db.entries;
    return db.entries.filter((e) => e.category === activeCategory);
  }, [db.entries, activeCategory]);

  const clampedIndex = Math.max(
    0,
    Math.min(Math.max(0, filteredEntries.length - 1), activeIndex)
  );
  const activeEntry = filteredEntries[clampedIndex] || null;
  const focusedEntry = useMemo(
    () => (focusedId ? db.entries.find((e) => e.id === focusedId) || null : null),
    [db.entries, focusedId]
  );

  const handleSelectCategory = (cat: string) => {
    setActiveCategory(cat);
    const list = cat === 'ALL' ? db.entries : db.entries.filter((e) => e.category === cat);
    setActiveIndex(list.length > 2 ? Math.floor(list.length / 2) : 0);
  };

  const enterFocus = useCallback(
    (entry: VhsEntry) => {
      clearVcrTimers();
      setFocusedId(entry.id);
      setFocusStep(0);
      setZoomZone(null);
      setInfoOpen(false);
      setVcrPhase('idle');
    },
    [clearVcrTimers]
  );

  const exitFocus = useCallback(() => {
    clearVcrTimers();
    setFocusedId(null);
    setFocusStep(0);
    setZoomZone(null);
    setInfoOpen(false);
    setVcrPhase('idle');
  }, [clearVcrTimers]);

  // Choreographed 3D VCR insertion sequence
  const handlePlayInVcr = useCallback(() => {
    if (!focusedEntry || vcrPhase !== 'idle') return;
    clearVcrTimers();
    setInfoOpen(false);
    setZoomZone(null);
    setFocusStep(1);
    setVcrPhase('eject');

    const t1 = window.setTimeout(() => setVcrPhase('align'), 650);
    const t2 = window.setTimeout(() => setVcrPhase('insert'), 1380);
    const t3 = window.setTimeout(() => {
      setVcrPhase('playing');
      if (focusedEntry.localPath) {
        void openLocalPath(focusedEntry.localPath).then((res) => {
          if (!res.ok) {
            notify(res.error || 'Could not launch linked file', 'error');
          } else {
            notify(`Playing ${focusedEntry.title} — closing launcher…`);
            // Minimal delay guarantees OS shell handoff completes cleanly before app exits
            const tQuit = window.setTimeout(() => {
              void quitApp();
            }, 480);
            vcrTimersRef.current.push(tQuit);
          }
        });
      } else {
        notify(`Loaded "${focusedEntry.title}" into VCR (link a local file to launch & auto-close)`);
      }
    }, 2160);

    vcrTimersRef.current = [t1, t2, t3];
  }, [focusedEntry, vcrPhase, clearVcrTimers, notify]);

  const handleEjectVcr = useCallback(() => {
    clearVcrTimers();
    setVcrPhase('align');
    const t1 = window.setTimeout(() => setVcrPhase('eject'), 520);
    const t2 = window.setTimeout(() => {
      setVcrPhase('idle');
      setFocusStep(1);
    }, 1150);
    vcrTimersRef.current = [t1, t2];
  }, [clearVcrTimers]);

  const handleDirectCaseClick = useCallback(() => {
    if (vcrPhase !== 'idle') return;
    if (zoomZone) {
      setZoomZone(null);
      return;
    }
    setFocusStep((step) => {
      if (step === 0) return 1;
      if (step === 1) return 2;
      return 1;
    });
  }, [zoomZone, vcrPhase]);

  const handleDirectCassetteClick = useCallback(() => {
    if (vcrPhase !== 'idle') return;
    if (zoomZone) {
      setZoomZone(null);
      return;
    }
    setFocusStep((step) => {
      if (step === 0) return 1;
      if (step === 1) return 2;
      return 1;
    });
  }, [zoomZone, vcrPhase]);

  const handleTextZoneClick = useCallback((zone: TextZoomZone) => {
    setInfoOpen(false);
    setZoomZone((prev) => (prev === zone ? null : zone));
  }, []);

  const handleEmptyClick = useCallback(() => {
    if (zoomZone) setZoomZone(null);
    else if (infoOpen) setInfoOpen(false);
  }, [zoomZone, infoOpen]);

  const handleStepBack = useCallback(() => {
    if (vcrPhase === 'playing') {
      handleEjectVcr();
    } else if (infoOpen) {
      setInfoOpen(false);
    } else if (zoomZone) {
      setZoomZone(null);
    } else if (focusStep === 2) {
      setFocusStep(1);
    } else if (focusStep === 1) {
      setFocusStep(0);
    } else if (focusedId) {
      exitFocus();
    }
  }, [vcrPhase, handleEjectVcr, infoOpen, zoomZone, focusStep, focusedId, exitFocus]);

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

      if (focusedEntry) {
        if (e.key === 'Escape') handleStepBack();
        return;
      }

      if (e.key === 'ArrowLeft') {
        setActiveIndex((idx) => Math.max(0, idx - 1));
      } else if (e.key === 'ArrowRight') {
        setActiveIndex((idx) => Math.min(Math.max(0, filteredEntries.length - 1), idx + 1));
      } else if ((e.key === 'Enter' || e.key === ' ') && activeEntry) {
        e.preventDefault();
        enterFocus(activeEntry);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editorOpen,
    settingsOpen,
    libraryOpen,
    focusedEntry,
    filteredEntries.length,
    activeEntry,
    handleStepBack,
    enterFocus,
  ]);

  const handleSaveEntry = (entry: VhsEntry) => {
    invalidateEntryTextures(entry.id);
    const exists = db.entries.some((e) => e.id === entry.id);
    const entries = exists
      ? db.entries.map((e) => (e.id === entry.id ? entry : e))
      : [...db.entries, entry];
    void persistDb({ ...db, entries });
    setEditorOpen(false);
    setEditingEntry(null);
    notify(exists ? `Saved "${entry.title}"` : `Added "${entry.title}"`);
    if (!exists) {
      setActiveCategory('ALL');
      setActiveIndex(entries.length - 1);
    }
  };

  const handleDeleteEntry = (id: string) => {
    const target = db.entries.find((e) => e.id === id);
    if (!target) return;
    if (!window.confirm(`Remove "${target.title}" from your VHS archive?`)) return;
    invalidateEntryTextures(id);
    void persistDb({ ...db, entries: db.entries.filter((e) => e.id !== id) });
    if (focusedId === id) exitFocus();
    notify(`Removed "${target.title}"`);
  };

  const handleSaveSettings = (settings: ArchiveSettings) => {
    void persistDb({ ...db, settings });
    setSettingsOpen(false);
    notify('Archive settings updated');
  };

  const handleExport = async () => {
    const res = await exportLibrary(db);
    if (res.canceled) return;
    if (res.ok) notify(`Exported ${res.count ?? db.entries.length} tapes`);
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

  const handleImportZip = async (file: File) => {
    notify(`Importing ${file.name}…`);
    const res = await importZipPack(file, db);
    if (res.ok && res.database) {
      for (const e of res.database.entries) invalidateEntryTextures(e.id);
      await persistDb(res.database);
      setActiveCategory('ALL');
      if (res.addedCount > 0) {
        setActiveIndex(res.database.entries.length - 1);
      }
      setSettingsOpen(false);
      notify(`Zip imported: ${res.addedCount} added, ${res.updatedCount} updated`);
    } else {
      notify(res.error || 'Zip import failed', 'error');
    }
  };

  const handleLaunchFile = async () => {
    if (!focusedEntry?.localPath) return;
    const res = await openLocalPath(focusedEntry.localPath);
    if (!res.ok) notify(res.error || 'Could not open linked file', 'error');
  };

  const handleShowInFolder = async () => {
    if (!focusedEntry?.localPath) return;
    const res = await showInFolder(focusedEntry.localPath);
    if (!res.ok) notify(res.error || 'Could not reveal file', 'error');
  };

  return (
    <ErrorBoundary>
      <div className="oled-canvas relative h-screen w-screen overflow-hidden bg-[#000000] text-white">
        {hydrated && filteredEntries.length > 0 ? (
          <ArchiveStage
            entries={filteredEntries}
            activeIndex={clampedIndex}
            viewMode={viewMode}
            wearLevel={db.settings.wearLevel}
            enableParallax={db.settings.enableParallax}
            crtEnabled={crtEnabled}
            focusedId={focusedId}
            focusStep={focusStep}
            zoomZone={zoomZone}
            vcrPhase={vcrPhase}
            calloutAnchorRef={calloutAnchorRef}
            onActiveIndexChange={setActiveIndex}
            onEnterFocus={enterFocus}
            onCaseClick={handleDirectCaseClick}
            onCassetteClick={handleDirectCassetteClick}
            onTextZoneClick={handleTextZoneClick}
            onEmptyClick={handleEmptyClick}
            onRightClickStepBack={handleStepBack}
            onEjectVcr={handleEjectVcr}
          />
        ) : hydrated ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <p className="font-display text-2xl text-white/75">This category is empty.</p>
            <button
              type="button"
              onClick={() => {
                setEditingEntry(null);
                setEditorOpen(true);
              }}
              className="gallery-btn px-5 py-2"
            >
              + Add VHS
            </button>
          </div>
        ) : null}

        {!focusedEntry && (
          <>
            <Header
              settings={db.settings}
              viewMode={viewMode}
              onChangeViewMode={handleChangeViewMode}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenLibrary={() => setLibraryOpen(true)}
              onOpenAdd={() => {
                setEditingEntry(null);
                setEditorOpen(true);
              }}
            />

            <WaveCallout
              anchorRef={calloutAnchorRef}
              entry={activeEntry}
              visible={filteredEntries.length > 0}
            />

            <BrowseBottomHud
              entries={filteredEntries}
              activeIndex={clampedIndex}
              activeEntry={activeEntry}
              categories={db.settings.categories}
              activeCategory={activeCategory}
              onSelectCategory={handleSelectCategory}
              onSelectIndex={setActiveIndex}
              onPrev={() => setActiveIndex((i) => Math.max(0, i - 1))}
              onNext={() =>
                setActiveIndex((i) => Math.min(Math.max(0, filteredEntries.length - 1), i + 1))
              }
              onInspect={() => {
                if (activeEntry) enterFocus(activeEntry);
              }}
            />
          </>
        )}

        {focusedEntry && (
          <FocusOverlay
            entry={focusedEntry}
            focusStep={focusStep}
            zoomZone={zoomZone}
            vcrPhase={vcrPhase}
            infoOpen={infoOpen}
            onToggleInfo={() => setInfoOpen((o) => !o)}
            onPlayVcr={handlePlayInVcr}
            onEjectVcr={handleEjectVcr}
            onBack={exitFocus}
            onLaunchFile={() => void handleLaunchFile()}
            onShowInFolder={() => void handleShowInFolder()}
            onEdit={() => {
              setEditingEntry(focusedEntry);
              setEditorOpen(true);
            }}
            onDelete={() => handleDeleteEntry(focusedEntry.id)}
          />
        )}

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
          onImportZip={handleImportZip}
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
          onInspect={(entry) => {
            const idx = filteredEntries.findIndex((e) => e.id === entry.id);
            if (idx >= 0) setActiveIndex(idx);
            enterFocus(entry);
          }}
          onEdit={(entry) => {
            setLibraryOpen(false);
            setEditingEntry(entry);
            setEditorOpen(true);
          }}
          onDelete={handleDeleteEntry}
        />

        {toast && (
          <div
            className={[
              'fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 whitespace-pre-line border px-4 py-2 text-center text-[11px] tracking-[0.06em] shadow-xl backdrop-blur-md',
              toast.tone === 'error'
                ? 'border-[#c9382a]/80 bg-[#1a0706]/95 text-[#f7c1b9]'
                : 'border-white/25 bg-black/95 text-white',
            ].join(' ')}
          >
            {toast.message}
          </div>
        )}

        <CrtOverlay enabled={crtEnabled} onToggle={handleToggleCrt} />
      </div>
    </ErrorBoundary>
  );
};

export default ArchiveApp;
