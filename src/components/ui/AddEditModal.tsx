import React, { useEffect, useState } from 'react';
import { FolderOpen, FileUp, RotateCcw, Upload, X } from 'lucide-react';
import {
  CASE_STYLE_META,
  type ArchiveMediaType,
  type CaseStyle,
  type CdTrayTone,
  type TextureSlot,
  type VhsEntry,
  type VhsPalette,
} from '../../types/vhs';
import { pickImageAsset, pickLocalPath, saveImageFile } from '../../utils/storageBridge';
import { generatePreviewDataUrl } from '../../utils/textureCache';

interface AddEditModalProps {
  open: boolean;
  initialEntry: VhsEntry | null;
  activeSection: ArchiveMediaType;
  categories: string[];
  cdCategories: string[];
  defaultCaseStyle: CaseStyle;
  wearLevel: number;
  onClose: () => void;
  onSave: (entry: VhsEntry) => void;
  onRefetchTrailer?: (entryId: string, url: string) => void;
}

const PALETTE_PRESETS: { name: string; palette: VhsPalette }[] = [
  {
    name: 'Kurosawa Crimson',
    palette: { primary: '#b82e25', secondary: '#181412', accent: '#d96c2b', text: '#f5f0e6', paper: '#ded5c5' },
  },
  {
    name: 'Kid B Glacial',
    palette: { primary: '#233b3e', secondary: '#0d1517', accent: '#d98a4e', text: '#f2f1ed', paper: '#dcdbd4' },
  },
  {
    name: 'Cobalt Noir',
    palette: { primary: '#1f3668', secondary: '#0d1527', accent: '#d9483b', text: '#f2eee6', paper: '#e3ded2' },
  },
  {
    name: 'Obsidian Gold',
    palette: { primary: '#161618', secondary: '#090b10', accent: '#d6a456', text: '#f4efe6', paper: '#e3d8c5' },
  },
  {
    name: 'Velvet Burgundy',
    palette: { primary: '#4f171b', secondary: '#172520', accent: '#d6a456', text: '#f4ede1', paper: '#e3d8c5' },
  },
  {
    name: 'Archival Kraft',
    palette: { primary: '#6f5c48', secondary: '#1f1b17', accent: '#c9382a', text: '#f4eee2', paper: '#e7decb' },
  },
];

const VHS_TEXTURE_SLOTS: { slot: TextureSlot; label: string; hint: string; aspect: string }[] = [
  { slot: 'frontCover', label: 'Front Cover', hint: '1040 × 1880', aspect: 'aspect-[104/188]' },
  { slot: 'backCover', label: 'Back Cover', hint: '1040 × 1880', aspect: 'aspect-[104/188]' },
  { slot: 'spine', label: 'Spine', hint: '260 × 1880', aspect: 'aspect-[26/188]' },
  { slot: 'cassetteLabel', label: 'Cassette Face', hint: '1024 × 384', aspect: 'aspect-[1024/384]' },
  { slot: 'cassetteSpine', label: 'Cassette Edge', hint: '1024 × 160', aspect: 'aspect-[1024/160]' },
];

const CD_TEXTURE_SLOTS: { slot: TextureSlot; label: string; hint: string; aspect: string }[] = [
  { slot: 'frontCover', label: 'Front Booklet', hint: '1024 × 1024', aspect: 'aspect-square' },
  { slot: 'backCover', label: 'Rear Inlay Card', hint: '1180 × 1024', aspect: 'aspect-[118/102]' },
  { slot: 'spine', label: 'Jewel Spine', hint: '96 × 1024', aspect: 'aspect-[16/100]' },
  { slot: 'cassetteLabel', label: 'Disc Face Print', hint: '1024 × 1024', aspect: 'aspect-square' },
  { slot: 'cassetteSpine', label: 'Inner Plate', hint: '1024 × 256', aspect: 'aspect-[4/1]' },
];

function createEmptyEntry(
  mediaType: ArchiveMediaType,
  categories: string[],
  defaultStyle: CaseStyle
): VhsEntry {
  const now = new Date().toISOString();
  const isCd = mediaType === 'cd';
  return {
    id: `${isCd ? 'cd' : 'vhs'}-${Date.now()}`,
    mediaType,
    title: '',
    subtitle: '',
    year: String(new Date().getFullYear()),
    category: categories[0] || (isCd ? 'Electronic' : '1980s'),
    tags: [],
    director: '',
    artist: '',
    runtime: isCd ? '48:00' : '120 MIN',
    format: isCd ? 'CDDA / STEREO / 44.1KHZ' : 'SP / NTSC / HI-FI',
    studio: isCd ? 'DISC ARCHIVE' : 'ARCHIVE VIDEO',
    label: isCd ? 'DISC ARCHIVE' : undefined,
    catalogNumber: `${isCd ? 'ARC' : 'VHA'}-${Math.floor(100 + Math.random() * 899)}`,
    rating: isCd ? 'LP' : 'NR',
    description: '',
    caseStyle: isCd ? 'clamshell' : defaultStyle,
    cdTrayTone: isCd ? 'dark' : undefined,
    palette: { ...(isCd ? PALETTE_PRESETS[1].palette : PALETTE_PRESETS[0].palette) },
    textures: {},
    localPath: '',
    localPathType: isCd ? 'folder' : 'file',
    playAnimation: true,
    createdAt: now,
    updatedAt: now,
  };
}

export const AddEditModal: React.FC<AddEditModalProps> = ({
  open,
  initialEntry,
  activeSection,
  categories,
  cdCategories,
  defaultCaseStyle,
  wearLevel,
  onClose,
  onSave,
  onRefetchTrailer,
}) => {
  const initCats = activeSection === 'cd' ? cdCategories : categories;
  const [draft, setDraft] = useState<VhsEntry>(() =>
    initialEntry
      ? { ...initialEntry, mediaType: initialEntry.mediaType || 'vhs' }
      : createEmptyEntry(activeSection, initCats, defaultCaseStyle)
  );
  const [tagsInput, setTagsInput] = useState('');
  const [previews, setPreviews] = useState<Partial<Record<TextureSlot, string>>>({});
  const [activeTab, setActiveTab] = useState<'details' | 'artwork' | 'focus'>('details');
  const [error, setError] = useState('');
  const [dragSlot, setDragSlot] = useState<TextureSlot | null>(null);

  const isCd = draft.mediaType === 'cd';
  const slotList = isCd ? CD_TEXTURE_SLOTS : VHS_TEXTURE_SLOTS;
  const activeCategoryChoices = isCd ? cdCategories : categories;

  useEffect(() => {
    if (!open) return;
    const baseType: ArchiveMediaType = initialEntry?.mediaType || activeSection;
    const baseCats = baseType === 'cd' ? cdCategories : categories;
    const base = initialEntry
      ? {
          ...initialEntry,
          mediaType: baseType,
          tags: [...initialEntry.tags],
          palette: { ...initialEntry.palette },
          textures: { ...initialEntry.textures },
        }
      : createEmptyEntry(activeSection, baseCats, defaultCaseStyle);
    setDraft(base);
    setTagsInput(base.tags.join(', '));
    setError('');
    setActiveTab('details');
  }, [open, initialEntry, activeSection, categories, cdCategories, defaultCaseStyle]);

  useEffect(() => {
    if (!open) return;
    const next: Partial<Record<TextureSlot, string>> = {};
    const previewDraft = {
      ...draft,
      title: draft.title || (draft.mediaType === 'cd' ? 'UNTITLED DISC' : 'UNTITLED TAPE'),
      subtitle: draft.subtitle || 'ORIGINAL ARCHIVE EDITION',
    };
    const slots = draft.mediaType === 'cd' ? CD_TEXTURE_SLOTS : VHS_TEXTURE_SLOTS;
    for (const item of slots) {
      next[item.slot] = generatePreviewDataUrl(previewDraft, item.slot, wearLevel);
    }
    setPreviews(next);
  }, [
    open,
    draft.mediaType,
    draft.textures,
    draft.title,
    draft.subtitle,
    draft.artist,
    draft.label,
    draft.year,
    draft.director,
    draft.studio,
    draft.catalogNumber,
    draft.rating,
    draft.palette,
    draft.caseStyle,
    wearLevel,
  ]);

  if (!open) return null;

  const updateTexture = (slot: TextureSlot, url?: string) => {
    setDraft((prev) => {
      const textures = { ...prev.textures };
      if (url) textures[slot] = url;
      else delete textures[slot];
      return { ...prev, textures };
    });
  };

  const handlePickSlotImage = async (slot: TextureSlot) => {
    const res = await pickImageAsset();
    if (res) updateTexture(slot, res.url);
  };

  const handlePickLogoDecal = async () => {
    const res = await pickImageAsset();
    if (res) setDraft((prev) => ({ ...prev, logoDecalUrl: res.url }));
  };

  const handlePickTrailerFile = async () => {
    const chosen = await pickLocalPath('file');
    if (chosen) setDraft((prev) => ({ ...prev, trailerUrl: chosen }));
  };

  const handleDropSlotImage = async (slot: TextureSlot, e: React.DragEvent) => {
    e.preventDefault();
    setDragSlot(null);
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const res = await saveImageFile(file);
    updateTexture(slot, res.url);
  };

  const handlePickPath = async (mode: 'file' | 'folder') => {
    const chosen = await pickLocalPath(mode);
    if (chosen) {
      setDraft((prev) => ({ ...prev, localPath: chosen, localPathType: mode }));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      setError(`Please enter a title for this ${isCd ? 'CD release' : 'VHS entry'}.`);
      setActiveTab('details');
      return;
    }
    const tags = tagsInput
      .split(',')
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean);
    onSave({
      ...draft,
      mediaType: isCd ? 'cd' : 'vhs',
      title: draft.title.trim(),
      subtitle: draft.subtitle.trim() || `${draft.year} ARCHIVE`,
      artist: isCd ? draft.artist?.trim() || draft.director?.trim() : draft.artist,
      director: isCd ? draft.artist?.trim() || draft.director?.trim() : draft.director,
      label: isCd ? draft.label?.trim() || draft.studio?.trim() : draft.label,
      studio: isCd ? draft.label?.trim() || draft.studio?.trim() : draft.studio,
      tags,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col border border-white/20 bg-[#050505] text-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/12 px-6 py-4">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-white/45">
              Upload & Customization Studio
            </p>
            <h2 className="mt-0.5 font-display text-2xl font-medium">
              {initialEntry
                ? `Edit — ${initialEntry.title}`
                : isCd
                  ? 'Add New CD Release'
                  : 'Add New VHS Release'}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {!initialEntry && (
              <div className="flex border border-white/20 bg-black p-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      mediaType: 'vhs',
                      category: categories[0] || '1980s',
                      localPathType: 'file',
                      cdTrayTone: undefined,
                    }))
                  }
                  className={[
                    'px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em]',
                    !isCd ? 'bg-white font-semibold text-black' : 'text-white/50 hover:text-white',
                  ].join(' ')}
                >
                  VHS Tape
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      mediaType: 'cd',
                      category: cdCategories[0] || 'Electronic',
                      localPathType: 'folder',
                      cdTrayTone: prev.cdTrayTone || 'dark',
                    }))
                  }
                  className={[
                    'px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em]',
                    isCd ? 'bg-white font-semibold text-black' : 'text-white/50 hover:text-white',
                  ].join(' ')}
                >
                  Compact Disc
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 text-white/45 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="flex border-b border-white/12 px-6">
          {[
            { id: 'details', label: isCd ? '1. Album, Tray & Files' : '1. Physical Box & File' },
            { id: 'artwork', label: isCd ? '2. Booklet & Disc Print' : '2. Cover & Cassette Wear' },
            { id: 'focus', label: isCd ? '3. Logo, Liner Notes & Music Video' : '3. Focus Decal, IMDb & Trailer' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as 'details' | 'artwork' | 'focus')}
              className={[
                'border-b-2 px-4 py-2.5 text-[10px] font-medium uppercase tracking-[0.18em] transition-colors',
                activeTab === tab.id
                  ? 'border-white text-white'
                  : 'border-transparent text-white/45 hover:text-white/80',
              ].join(' ')}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {error && (
              <div className="mb-4 border border-[#c9382a]/60 bg-[#c9382a]/15 px-3 py-2 text-xs text-[#f5b4ac]">
                {error}
              </div>
            )}

            {activeTab === 'focus' ? (
              <div className="space-y-5">
                <p className="text-xs text-white/55">
                  {isCd
                    ? 'Configure the album logo decal, liner notes, score badge, and background Music Video URL cached via yt-dlp when opening this CD.'
                    : 'Configure the asymmetric Focus Mode logo decal and the separate overlay details shown when clicking the logo (independent from text printed on the VHS box).'}
                </p>

                {/* Transparent Logo Decal Upload */}
                <div className="flex flex-col gap-3 border border-white/15 bg-black p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex h-20 w-52 shrink-0 items-center justify-center border border-white/12 bg-[#050505] px-3">
                    {draft.logoDecalUrl ? (
                      <img
                        src={draft.logoDecalUrl}
                        alt="Logo decal"
                        className="max-h-16 max-w-full object-contain"
                      />
                    ) : (
                      <span className="font-display text-lg text-white/40">
                        {draft.title || 'Text Decal'}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePickLogoDecal()}
                      className="gallery-btn flex items-center gap-1.5"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload Transparent PNG / SVG Decal
                    </button>
                    {draft.logoDecalUrl && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, logoDecalUrl: '' })}
                        className="gallery-btn flex items-center gap-1.5 text-[#d9483b]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-white/50">
                      {isCd ? 'Score / Review Rating (e.g. 9.6)' : 'IMDb Score (e.g. 8.4)'}
                    </label>
                    <input
                      className="gallery-input font-mono"
                      value={draft.imdbScore || ''}
                      onChange={(e) => setDraft({ ...draft, imdbScore: e.target.value })}
                      placeholder={isCd ? '9.6' : '8.1'}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-white/50">
                      Shelf Callout Tagline
                    </label>
                    <input
                      className="gallery-input"
                      value={draft.calloutNote || ''}
                      onChange={(e) => setDraft({ ...draft, calloutNote: e.target.value })}
                      placeholder={
                        isCd ? 'e.g. monolith glacial electronics' : 'e.g. mist-choked feudal macbeth'
                      }
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-white/50">
                    {isCd
                      ? 'Liner Notes / Album Background (Focus Drawer)'
                      : 'App Description / Editorial Notes (Separate from Box Synopsis)'}
                  </label>
                  <textarea
                    rows={4}
                    className="gallery-input resize-none"
                    value={draft.appDescription || ''}
                    onChange={(e) => setDraft({ ...draft, appDescription: e.target.value })}
                    placeholder={
                      isCd
                        ? 'Session chronology, gear notes, and album liner story shown inside Liner Notes...'
                        : 'Editorial notes, restoration context, or trivia shown inside the logo-triggered overlay...'
                    }
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-white/50">
                    {isCd
                      ? 'Background Music Video URL (YouTube / TikTok / MP4 cached via yt-dlp)'
                      : 'Trailer Slot (YouTube / Vimeo URL, Direct MP4, or Local File)'}
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      className="gallery-input flex-1 font-mono text-[11px]"
                      value={draft.trailerUrl || ''}
                      onChange={(e) => setDraft({ ...draft, trailerUrl: e.target.value })}
                      placeholder="https://www.youtube.com/watch?v=... or TikTok URL / local file"
                    />
                    {/^https?:\/\//i.test((draft.trailerUrl || '').trim()) && draft.id && (
                      <button
                        type="button"
                        onClick={() => onRefetchTrailer?.(draft.id, draft.trailerUrl!.trim())}
                        className="gallery-btn flex shrink-0 items-center justify-center gap-1.5"
                        title="Re-fetch and re-cache video via yt-dlp"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Re-fetch
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handlePickTrailerFile()}
                      className="gallery-btn flex shrink-0 items-center justify-center gap-1.5"
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      Pick Video
                    </button>
                  </div>
                </div>
              </div>
            ) : activeTab === 'details' ? (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div>
                  <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                    {isCd ? 'Album Title *' : 'Title *'}
                  </label>
                  <input
                    className="gallery-input"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    placeholder={isCd ? 'e.g. Kid B' : 'e.g. Seven Samurai'}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                    {isCd ? 'Subtitle / Pressing Edition' : 'Subtitle / Original Title'}
                  </label>
                  <input
                    className="gallery-input"
                    value={draft.subtitle}
                    onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                    placeholder={isCd ? 'e.g. DIALSILT / ARC-001' : 'e.g. SHICHININ NO SAMURAI / 七人の侍'}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                      Year
                    </label>
                    <input
                      className="gallery-input"
                      value={draft.year}
                      onChange={(e) => setDraft({ ...draft, year: e.target.value })}
                      placeholder="2000"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                      Category Tab
                    </label>
                    <select
                      className="gallery-input"
                      value={draft.category}
                      onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                    >
                      {activeCategoryChoices.map((cat) => (
                        <option key={cat} value={cat} className="bg-[#161616]">
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                    Tags (comma separated)
                  </label>
                  <input
                    className="gallery-input"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder={isCd ? 'ELECTRONIC, AMBIENT, DDD' : 'NOIR, HI-FI, STEREO'}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                      {isCd ? 'Artist / Band' : 'Director / Creator'}
                    </label>
                    <input
                      className="gallery-input"
                      value={isCd ? draft.artist ?? draft.director ?? '' : draft.director || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          ...(isCd
                            ? { artist: e.target.value, director: e.target.value }
                            : { director: e.target.value }),
                        }))
                      }
                      placeholder={isCd ? 'Dialsilt' : 'Akira Kurosawa'}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                      {isCd ? 'Record Label' : 'Studio / Distributor'}
                    </label>
                    <input
                      className="gallery-input"
                      value={isCd ? draft.label ?? draft.studio ?? '' : draft.studio || ''}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          ...(isCd
                            ? { label: e.target.value, studio: e.target.value }
                            : { studio: e.target.value }),
                        }))
                      }
                      placeholder={isCd ? 'DISC ARCHIVE' : 'CRITERION TAPE'}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                      {isCd ? 'Length' : 'Runtime'}
                    </label>
                    <input
                      className="gallery-input"
                      value={draft.runtime || ''}
                      onChange={(e) => setDraft({ ...draft, runtime: e.target.value })}
                      placeholder={isCd ? '49:56' : '120 MIN'}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                      Catalog #
                    </label>
                    <input
                      className="gallery-input"
                      value={draft.catalogNumber || ''}
                      onChange={(e) => setDraft({ ...draft, catalogNumber: e.target.value })}
                      placeholder={isCd ? 'ARC-2000-001' : 'VHA-007'}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                      {isCd ? 'Format Code' : 'Rating'}
                    </label>
                    <input
                      className="gallery-input"
                      value={draft.rating || ''}
                      onChange={(e) => setDraft({ ...draft, rating: e.target.value })}
                      placeholder={isCd ? 'LP' : 'PG'}
                    />
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                    {isCd
                      ? 'Back Tray Inlay Summary'
                      : 'Full Description / Back Cover Synopsis'}
                  </label>
                  <textarea
                    rows={3}
                    className="gallery-input resize-none"
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    placeholder="Write the archival copy displayed on the back cover / inlay..."
                  />
                </div>

                {/* Case Style or Jewel Case Tray Tint Selector */}
                {isCd ? (
                  <div className="md:col-span-2">
                    <label className="mb-2 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                      CD Jewel Case Tray Tint
                    </label>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {(
                        [
                          { id: 'dark', label: 'Smoked Obsidian', desc: 'Translucent charcoal inner tray (Kid B reference look)' },
                          { id: 'clear', label: 'Crystal Polycarbonate', desc: 'See-through frosted acrylic tray showing rear inlay card' },
                          { id: 'white', label: 'Archival Bone White', desc: 'Matte bone interior tray catching crisp edge reflections' },
                        ] as { id: CdTrayTone; label: string; desc: string }[]
                      ).map((opt) => {
                        const active = (draft.cdTrayTone || 'dark') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDraft({ ...draft, cdTrayTone: opt.id })}
                            className={[
                              'border p-3 text-left transition-all',
                              active
                                ? 'border-[#f0ede6] bg-[#f0ede6]/10'
                                : 'border-[#f0ede6]/18 hover:border-[#f0ede6]/45',
                            ].join(' ')}
                          >
                            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f0ede6]">
                              {opt.label}
                            </span>
                            <span className="mt-1 block text-[10px] leading-snug text-[#9b968c]">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="md:col-span-2">
                    <label className="mb-2 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                      3D Case Style & Opening Mechanism
                    </label>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {(['slipcase', 'clamshell', 'rigid_box'] as CaseStyle[]).map((style) => {
                        const meta = CASE_STYLE_META[style];
                        const active = draft.caseStyle === style;
                        return (
                          <button
                            key={style}
                            type="button"
                            onClick={() => setDraft({ ...draft, caseStyle: style })}
                            className={[
                              'border p-3 text-left transition-all',
                              active
                                ? 'border-[#f0ede6] bg-[#f0ede6]/10'
                                : 'border-[#f0ede6]/18 hover:border-[#f0ede6]/45',
                            ].join(' ')}
                          >
                            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f0ede6]">
                              {meta.label}
                            </span>
                            <span className="mt-1 block text-[10px] leading-snug text-[#9b968c]">
                              {meta.description}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Linked Local File / Folder */}
                <div className="md:col-span-2">
                  <label className="mb-1.5 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                    {isCd
                      ? 'Linked Album Folder or Audio File (Auto-scans FLAC/MP3/WAV tracks)'
                      : 'Linked Local File or Folder (Desktop Launcher)'}
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      className="gallery-input flex-1 font-mono text-[11px]"
                      value={draft.localPath}
                      onChange={(e) => setDraft({ ...draft, localPath: e.target.value })}
                      placeholder={
                        isCd ? 'B:\\Music\\Dialsilt\\Kid B' : 'C:\\Movies\\film.mkv or C:\\Games\\Launcher.exe'
                      }
                    />
                    <button
                      type="button"
                      onClick={() => void handlePickPath('file')}
                      className="gallery-btn flex shrink-0 items-center justify-center gap-1.5"
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      Pick File
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePickPath('folder')}
                      className="gallery-btn flex shrink-0 items-center justify-center gap-1.5"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Pick Folder
                    </button>
                  </div>
                  {!isCd && (
                    <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-[11px] text-[#9b968c]">
                      <input
                        type="checkbox"
                        checked={draft.playAnimation}
                        onChange={(e) => setDraft({ ...draft, playAnimation: e.target.checked })}
                        className="accent-[#c9382a]"
                      />
                      Play cassette eject animation before launching file
                    </label>
                  )}
                </div>

                {/* Palette Presets for Procedural Fallback Art */}
                <div className="md:col-span-2">
                  <label className="mb-2 block font-mono text-[9px] uppercase tracking-[0.18em] text-[#9b968c]">
                    Fallback Artwork Palette
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {PALETTE_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => setDraft({ ...draft, palette: { ...preset.palette } })}
                        className="flex items-center gap-2 border border-[#f0ede6]/20 px-2.5 py-1.5 text-[10px] text-[#f0ede6]/80 hover:border-[#f0ede6]/60"
                      >
                        <span
                          className="h-3 w-3 border border-white/25"
                          style={{ backgroundColor: preset.palette.primary }}
                        />
                        <span
                          className="h-3 w-3 border border-white/25"
                          style={{ backgroundColor: preset.palette.accent }}
                        />
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <p className="mb-4 text-xs text-[#9b968c]">
                  Drag and drop custom scans or click to upload. Any skipped side automatically uses
                  crisp procedural gallery typography in the selected palette.
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {slotList.slice(0, 3).map(({ slot, label, hint, aspect }) => {
                    const hasCustom = Boolean(draft.textures[slot]);
                    return (
                      <div
                        key={slot}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragSlot(slot);
                        }}
                        onDragLeave={() => setDragSlot(null)}
                        onDrop={(e) => void handleDropSlotImage(slot, e)}
                        className={[
                          'flex flex-col border p-3 transition-colors',
                          dragSlot === slot
                            ? 'border-[#c9382a] bg-[#c9382a]/10'
                            : 'border-[#f0ede6]/20 bg-[#121212]',
                        ].join(' ')}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.16em]">
                            {label}
                          </span>
                          <span className="font-mono text-[9px] text-[#9b968c]">{hint}</span>
                        </div>
                        <div
                          onClick={() => void handlePickSlotImage(slot)}
                          className={`relative mx-auto w-full max-w-[160px] cursor-pointer overflow-hidden border border-[#f0ede6]/15 bg-[#0c0c0c] ${aspect}`}
                        >
                          {previews[slot] && (
                            <img
                              src={previews[slot]}
                              alt={label}
                              className="h-full w-full object-cover"
                            />
                          )}
                          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 opacity-0 transition-opacity hover:opacity-100">
                            <Upload className="h-4 w-4 text-[#f0ede6]" />
                            <span className="mt-1 text-[9px] uppercase tracking-[0.16em]">
                              Drop / Upload
                            </span>
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between">
                          <span className="text-[9px] uppercase tracking-[0.16em] text-[#9b968c]">
                            {hasCustom ? 'Custom Image' : 'Procedural'}
                          </span>
                          {hasCustom && (
                            <button
                              type="button"
                              onClick={() => updateTexture(slot, undefined)}
                              className="flex items-center gap-1 text-[9px] uppercase tracking-[0.14em] text-[#c9382a] hover:underline"
                            >
                              <RotateCcw className="h-2.5 w-2.5" />
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Disc / Cassette Label Slots */}
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {slotList.slice(3).map(({ slot, label, hint }) => {
                    const hasCustom = Boolean(draft.textures[slot]);
                    return (
                      <div
                        key={slot}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragSlot(slot);
                        }}
                        onDragLeave={() => setDragSlot(null)}
                        onDrop={(e) => void handleDropSlotImage(slot, e)}
                        className={[
                          'flex flex-col border p-3 transition-colors',
                          dragSlot === slot
                            ? 'border-[#c9382a] bg-[#c9382a]/10'
                            : 'border-[#f0ede6]/20 bg-[#121212]',
                        ].join(' ')}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.16em]">
                            {label}
                          </span>
                          <span className="font-mono text-[9px] text-[#9b968c]">{hint}</span>
                        </div>
                        <div
                          onClick={() => void handlePickSlotImage(slot)}
                          className="relative h-24 w-full cursor-pointer overflow-hidden border border-[#f0ede6]/15 bg-[#0c0c0c]"
                        >
                          {previews[slot] && (
                            <img
                              src={previews[slot]}
                              alt={label}
                              className="h-full w-full object-contain"
                            />
                          )}
                          <div className="absolute inset-0 flex items-center justify-center gap-1.5 bg-black/55 opacity-0 transition-opacity hover:opacity-100">
                            <Upload className="h-3.5 w-3.5 text-[#f0ede6]" />
                            <span className="text-[9px] uppercase tracking-[0.16em]">
                              Drop / Upload
                            </span>
                          </div>
                        </div>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-[9px] uppercase tracking-[0.16em] text-[#9b968c]">
                            {hasCustom ? 'Custom Image' : 'Procedural'}
                          </span>
                          {hasCustom && (
                            <button
                              type="button"
                              onClick={() => updateTexture(slot, undefined)}
                              className="flex items-center gap-1 text-[9px] uppercase tracking-[0.14em] text-[#c9382a] hover:underline"
                            >
                              <RotateCcw className="h-2.5 w-2.5" />
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-3 border-t border-[#f0ede6]/15 px-6 py-4">
            <button type="button" onClick={onClose} className="gallery-btn px-5 py-2">
              Cancel
            </button>
            <button
              id="btn-save-vhs"
              type="submit"
              className="border border-[#c9382a] bg-[#c9382a] px-6 py-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5f0e6] transition-colors hover:bg-[#df4535]"
            >
              {initialEntry ? 'Save Changes' : 'Add to Archive'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
