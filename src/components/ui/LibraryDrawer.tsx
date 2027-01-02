import React, { useMemo, useState } from 'react';
import { Eye, Link2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { CASE_STYLE_META, type ArchiveMediaType, type VhsEntry } from '../../types/vhs';

interface LibraryDrawerProps {
  open: boolean;
  activeSection: ArchiveMediaType;
  entries: VhsEntry[];
  onClose: () => void;
  onAdd: () => void;
  onInspect: (entry: VhsEntry) => void;
  onEdit: (entry: VhsEntry) => void;
  onDelete: (id: string) => void;
}

export const LibraryDrawer: React.FC<LibraryDrawerProps> = ({
  open,
  activeSection,
  entries,
  onClose,
  onAdd,
  onInspect,
  onEdit,
  onDelete,
}) => {
  const [query, setQuery] = useState('');

  const sectionEntries = useMemo(
    () => entries.filter((e) => (e.mediaType || 'vhs') === activeSection),
    [entries, activeSection]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sectionEntries;
    return sectionEntries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.subtitle.toLowerCase().includes(q) ||
        (e.artist || '').toLowerCase().includes(q) ||
        e.year.includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [sectionEntries, query]);

  if (!open) return null;

  const isCd = activeSection === 'cd';

  return (
    <div className="fixed inset-0 z-50 flex justify-start bg-black/65 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-md flex-col border-r border-[#f0ede6]/20 bg-[#151515] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#f0ede6]/15 px-5 py-4">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-[#c9382a]">
              {isCd ? 'DISC™ Archive Index' : 'VHS™ Archive Index'}
            </p>
            <h2 className="mt-0.5 font-display text-2xl font-medium">
              {isCd ? 'Discs' : 'Library'} ({sectionEntries.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close library drawer"
            className="p-1.5 text-[#9b968c] hover:text-[#f0ede6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-[#f0ede6]/12 px-5 py-3">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9b968c]" />
            <input
              className="gallery-input pl-8 py-1.5"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isCd
                  ? 'Search album, artist, year, genre...'
                  : 'Search title, year, tag...'
              }
            />
          </div>
          <button type="button" onClick={onAdd} className="gallery-btn flex items-center gap-1 py-1.5">
            <Plus className="h-3.5 w-3.5 text-[#c9382a]" />
            New
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#f0ede6]/10">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-xs uppercase tracking-[0.2em] text-[#9b968c]">
              No matching {isCd ? 'discs' : 'tapes'} found
            </p>
          ) : (
            filtered.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#f0ede6]/5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={[
                      'shrink-0 border border-white/15',
                      isCd ? 'h-9 w-9 rounded-full' : 'h-11 w-4',
                    ].join(' ')}
                    style={{ backgroundColor: entry.palette.primary }}
                    title={isCd ? 'CD Jewel Case' : CASE_STYLE_META[entry.caseStyle].label}
                  />
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        onInspect(entry);
                        onClose();
                      }}
                      className="block truncate text-left font-display text-lg leading-tight text-[#f0ede6] hover:text-[#c9382a]"
                    >
                      {entry.title}
                    </button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-[#9b968c]">
                      <span>{entry.year}</span>
                      <span>·</span>
                      <span>{isCd ? entry.artist || entry.category : entry.category}</span>
                      <span>·</span>
                      <span>{isCd ? 'CD JEWEL' : CASE_STYLE_META[entry.caseStyle].shortLabel}</span>
                      {entry.localPath && (
                        <Link2 className="h-2.5 w-2.5 text-[#c9382a]" aria-label="Linked file" />
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onInspect(entry);
                      onClose();
                    }}
                    className="p-1.5 text-[#9b968c] hover:text-[#f0ede6]"
                    title="Inspect 3D Case"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(entry)}
                    className="p-1.5 text-[#9b968c] hover:text-[#f0ede6]"
                    title="Edit Entry"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(entry.id)}
                    className="p-1.5 text-[#9b968c] hover:text-[#c9382a]"
                    title="Delete Entry"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      <div className="flex-1" onClick={onClose} />
    </div>
  );
};
