import type { VhsEntry } from '../types/vhs';

/**
 * Chronologically sort VHS archive entries by year ascending (oldest → newest),
 * with alphabetical title as a deterministic tie-breaker.
 */
export function sortEntriesByYear(entries: VhsEntry[]): VhsEntry[] {
  return [...entries].sort((a, b) => {
    const ya = parseInt(a.year, 10) || 9999;
    const yb = parseInt(b.year, 10) || 9999;
    if (ya !== yb) return ya - yb;
    return a.title.localeCompare(b.title);
  });
}
