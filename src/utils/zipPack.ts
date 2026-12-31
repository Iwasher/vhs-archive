import JSZip from 'jszip';
import type {
  ArchiveDatabase,
  ArchiveSettings,
  CaseStyle,
  VhsAlbumItem,
  VhsEntry,
  VhsExtraLink,
  VhsPalette,
  VhsTextures,
} from '../types/vhs';
import { DEFAULT_SETTINGS } from '../data/sampleLibrary';
import { sortEntriesByYear } from './sortEntries';

export interface ZipManifestAssetMap {
  frontCover?: string;
  backCover?: string;
  spine?: string;
  cassetteLabel?: string;
  cassetteSpine?: string;
  logoDecal?: string;
  album?: Array<string | { file: string; caption?: string }>;
}

export interface ZipManifestEntry {
  id?: string;
  title: string;
  subtitle?: string;
  year?: string;
  category?: string;
  tags?: string[];
  director?: string;
  runtime?: string;
  format?: string;
  studio?: string;
  catalogNumber?: string;
  rating?: string;
  caseStyle?: CaseStyle;
  calloutNote?: string;
  description?: string;
  appDescription?: string;
  imdbScore?: string;
  palette?: Partial<VhsPalette>;
  links?: {
    trailerUrl?: string;
    localPath?: string;
    localPathType?: 'file' | 'folder';
    extraLinks?: VhsExtraLink[];
  };
  /** Also accept flat link fields for convenience when AI generates JSON */
  trailerUrl?: string;
  localPath?: string;
  localPathType?: 'file' | 'folder';
  extraLinks?: VhsExtraLink[];
  assets?: ZipManifestAssetMap;
  /** Optional TV series seasons & episodes array */
  seasons?: Array<{
    seasonNumber: number;
    episodes: Array<{
      episodeNumber: number;
      title: string;
      runtime?: string;
      localPath: string;
      thumbnail?: string;
    }>;
  }>;
  /** Optional relative folder prefix (rarely needed; auto-resolved relative to manifest.json) */
  playAnimation?: boolean;
}

export interface VhsZipManifest {
  schemaVersion: number;
  type?: 'vhs-pack' | 'vhs-archive';
  settings?: Partial<ArchiveSettings> & { brandLogoFile?: string };
  entries: ZipManifestEntry[];
}

export const AI_SCHEMA_TEMPLATE: VhsZipManifest = {
  schemaVersion: 1,
  type: 'vhs-pack',
  entries: [
    {
      title: 'Akira',
      subtitle: 'アキラ / NEO-TOKYO 2019',
      year: '1988',
      category: '1980s',
      tags: ['ANIME', 'CYBERPUNK', 'HI-FI'],
      director: 'Katsuhiro Otomo',
      runtime: '124 MIN',
      format: 'SP / NTSC / HI-FI STEREO',
      studio: 'STREAMLINE VIDEO',
      catalogNumber: 'STV-1988-001',
      rating: 'R',
      caseStyle: 'slipcase',
      calloutNote: 'neo-tokyo kinetic sci-fi',
      description:
        'Printed synopsis for the back of the physical VHS box. Describe the plot concisely in vintage home-video copy.',
      appDescription:
        'Editorial summary shown inside the clickable logo overlay in Focus Mode (separate from the physical box text).',
      imdbScore: '8.0',
      palette: {
        primary: '#8f1f1b',
        secondary: '#111014',
        accent: '#e04f3e',
        text: '#f4efe6',
        paper: '#dfd6c7',
      },
      links: {
        trailerUrl: 'https://www.youtube.com/watch?v=FtSLyL_e1P0',
        localPath: '',
        localPathType: 'file',
        extraLinks: [
          { label: 'IMDb', url: 'https://www.imdb.com/title/tt0094625/' },
          { label: 'Letterboxd', url: 'https://letterboxd.com/film/akira/' },
        ],
      },
      assets: {
        frontCover: 'assets/front.png',
        backCover: 'assets/back.png',
        spine: 'assets/spine.png',
        cassetteLabel: 'assets/cassette-label.png',
        cassetteSpine: 'assets/cassette-edge.png',
        logoDecal: 'assets/logo.png',
        album: [
          { file: 'album/still-01.jpg', caption: 'Highway chase opening sequence' },
          { file: 'album/still-02.jpg', caption: 'Neo-Tokyo skyline matte painting' },
        ],
      },
      seasons: [
        {
          seasonNumber: 1,
          episodes: [
            {
              episodeNumber: 1,
              title: 'eps1.0_hellofriend.mov',
              runtime: '62 MIN',
              localPath: 'B:\\TV\\Mr. Robot\\Season 1\\S01E01.mkv',
              thumbnail: 'album/s01e01-thumb.jpg',
            },
          ],
        },
      ],
    },
  ],
};

export const AI_PROMPT_SNIPPET = `Create a VHS Archive import .zip pack containing a root "manifest.json" matching this exact schema (all image paths optional; missing covers get automatic weathered procedural artwork):

${JSON.stringify(AI_SCHEMA_TEMPLATE, null, 2)}

Asset dimensions (recommended):
- assets/front.png: 1040×1880 (portrait slipcase cover)
- assets/back.png: 1040×1880 (back cover synopsis + credits)
- assets/spine.png: 260×1880 (vertical spine)
- assets/cassette-label.png: 1024×384 (landscape cassette front sticker)
- assets/cassette-edge.png: 1024×160 (landscape cassette top/edge sticker)
- assets/logo.png: transparent PNG or SVG title logo decal
- album/*.jpg or *.png: widescreen 16:9 gallery stills (and optional episode thumbnails)

Rules:
- "caseStyle" must be "slipcase", "clamshell", or "rigid_box".
- Keep "description" (printed VHS back cover copy) distinct from "appDescription" (editorial summary inside the clickable logo overlay).
- "links.trailerUrl" supports YouTube (16:9), TikTok (9:16), Vimeo, direct MP4 URLs, or local video paths. YouTube/TikTok links are automatically cached to local 720p H.264 MP4s via yt-dlp.
- For single-file movies, OMIT "seasons" and set "links.localPath" + "links.localPathType": "file".
- For TV series, either:
  1) Provide the optional "seasons" array (each with "seasonNumber" and "episodes": [{ "episodeNumber", "title", "runtime", "localPath", "thumbnail" }]), OR
  2) Omit "seasons" and set "links.localPathType": "folder" pointing to the series root folder (e.g. "B:\\Mr. Robot") — the app will recursively scan Season folders & S##E## / 1x01 files automatically.
- You can include multiple objects inside "entries" to batch-import an entire collection in one zip.`;

function mimeFromName(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/png';
}

function normalizeZipPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function resolveAndSaveZipImage(
  zip: JSZip,
  rawPath: string | undefined,
  basePrefix: string
): Promise<string | undefined> {
  if (!rawPath) return undefined;
  if (/^(https?:|data:|vhs-asset:)/i.test(rawPath)) return rawPath;

  const normalized = normalizeZipPath(rawPath);
  const candidates = [
    basePrefix ? `${basePrefix}${normalized}` : normalized,
    normalized,
  ];

  let zipEntry: JSZip.JSZipObject | null = null;
  for (const cand of candidates) {
    const found = zip.file(cand);
    if (found) {
      zipEntry = found;
      break;
    }
  }

  // Case-insensitive basename fallback
  if (!zipEntry) {
    const targetLower = normalized.toLowerCase();
    const baseName = normalized.split('/').pop()?.toLowerCase() || '';
    zip.forEach((relPath, fileObj) => {
      if (zipEntry || fileObj.dir) return;
      const lower = relPath.toLowerCase();
      if (lower.endsWith(targetLower) || (baseName && lower.endsWith(`/${baseName}`))) {
        zipEntry = fileObj;
      }
    });
  }

  if (!zipEntry) return undefined;
  const buf = await (zipEntry as JSZip.JSZipObject).async('arraybuffer');
  const mime = mimeFromName((zipEntry as JSZip.JSZipObject).name);
  const dataUrl = `data:${mime};base64,${arrayBufferToBase64(buf)}`;
  const filename = (zipEntry as JSZip.JSZipObject).name.split('/').pop() || 'asset.png';

  if (window.vhsApi) {
    const saved = await window.vhsApi.saveAsset(dataUrl, filename);
    return saved.url;
  }
  return dataUrl;
}

export interface ImportZipResult {
  ok: boolean;
  error?: string;
  addedCount: number;
  updatedCount: number;
  database?: ArchiveDatabase;
}

/**
 * Imports a VHS Archive `.zip` pack containing `manifest.json` (or legacy `database.json`)
 * and merges entries cleanly into the existing archive without wiping untouched tapes.
 */
export async function importZipPack(
  file: File,
  currentDb: ArchiveDatabase
): Promise<ImportZipResult> {
  try {
    const zip = await JSZip.loadAsync(file);

    // Find manifest.json or database.json (root or single nested folder)
    let manifestFile: JSZip.JSZipObject | null =
      zip.file('manifest.json') || zip.file('database.json');
    let basePrefix = '';

    if (!manifestFile) {
      zip.forEach((relPath, fileObj) => {
        if (manifestFile || fileObj.dir) return;
        const lower = relPath.toLowerCase();
        if (lower.endsWith('/manifest.json') || lower.endsWith('/database.json')) {
          manifestFile = fileObj;
          basePrefix = relPath.slice(0, relPath.lastIndexOf('/') + 1);
        }
      });
    }

    if (!manifestFile) {
      return {
        ok: false,
        addedCount: 0,
        updatedCount: 0,
        error: 'Zip is missing a manifest.json (or database.json) file.',
      };
    }

    const rawText = await manifestFile.async('string');
    const parsed = JSON.parse(rawText) as VhsZipManifest;

    if (!parsed || !Array.isArray(parsed.entries)) {
      return {
        ok: false,
        addedCount: 0,
        updatedCount: 0,
        error: 'manifest.json must contain an "entries" array.',
      };
    }

    const nextEntries = [...currentDb.entries];
    const nextCategories = [...currentDb.settings.categories];
    let addedCount = 0;
    let updatedCount = 0;
    const now = new Date().toISOString();

    for (const raw of parsed.entries) {
      if (!raw || typeof raw.title !== 'string' || !raw.title.trim()) continue;

      const slugId =
        raw.id?.trim() ||
        `vhs-${raw.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')}-${raw.year || Date.now()}`;

      const caseStyle: CaseStyle =
        raw.caseStyle === 'clamshell' || raw.caseStyle === 'rigid_box'
          ? raw.caseStyle
          : 'slipcase';

      const textures: VhsTextures = {};
      if (raw.assets) {
        const front = await resolveAndSaveZipImage(zip, raw.assets.frontCover, basePrefix);
        const back = await resolveAndSaveZipImage(zip, raw.assets.backCover, basePrefix);
        const spine = await resolveAndSaveZipImage(zip, raw.assets.spine, basePrefix);
        const cLabel = await resolveAndSaveZipImage(zip, raw.assets.cassetteLabel, basePrefix);
        const cSpine = await resolveAndSaveZipImage(zip, raw.assets.cassetteSpine, basePrefix);
        if (front) textures.frontCover = front;
        if (back) textures.backCover = back;
        if (spine) textures.spine = spine;
        if (cLabel) textures.cassetteLabel = cLabel;
        if (cSpine) textures.cassetteSpine = cSpine;
      }

      const logoDecalUrl = await resolveAndSaveZipImage(zip, raw.assets?.logoDecal, basePrefix);

      const albumImages: VhsAlbumItem[] = [];
      if (Array.isArray(raw.assets?.album)) {
        for (const item of raw.assets.album) {
          const itemPath = typeof item === 'string' ? item : item?.file;
          const caption = typeof item === 'string' ? undefined : item?.caption;
          const url = await resolveAndSaveZipImage(zip, itemPath, basePrefix);
          if (url) albumImages.push({ url, caption });
        }
      }

      const category = raw.category?.trim() || nextCategories[0] || 'Archive';
      if (!nextCategories.includes(category)) {
        nextCategories.push(category);
      }

      const palette: VhsPalette = {
        primary: raw.palette?.primary || '#5d5938',
        secondary: raw.palette?.secondary || '#141312',
        accent: raw.palette?.accent || '#d96c2b',
        text: raw.palette?.text || '#f5f0e6',
        paper: raw.palette?.paper || '#ded5c5',
      };

      const parsedSeasons: Array<{
        seasonNumber: number;
        episodes: Array<{
          episodeNumber: number;
          title: string;
          runtime?: string;
          localPath: string;
          thumbnail?: string;
        }>;
      }> = [];
      if (Array.isArray(raw.seasons)) {
        for (const s of raw.seasons) {
          if (!s || typeof s.seasonNumber !== 'number' || !Array.isArray(s.episodes)) continue;
          const episodes = [];
          for (const ep of s.episodes) {
            if (!ep || typeof ep.episodeNumber !== 'number' || !ep.title) continue;
            let thumbUrl = ep.thumbnail;
            if (thumbUrl && !/^(https?:|data:|vhs-asset:|vhs-media:|file:)/i.test(thumbUrl)) {
              const savedThumb = await resolveAndSaveZipImage(zip, thumbUrl, basePrefix);
              if (savedThumb) thumbUrl = savedThumb;
            }
            episodes.push({
              episodeNumber: ep.episodeNumber,
              title: String(ep.title),
              runtime: ep.runtime ? String(ep.runtime) : undefined,
              localPath: ep.localPath ? String(ep.localPath) : '',
              thumbnail: thumbUrl,
            });
          }
          if (episodes.length > 0) {
            episodes.sort((a, b) => a.episodeNumber - b.episodeNumber);
            parsedSeasons.push({ seasonNumber: s.seasonNumber, episodes });
          }
        }
        parsedSeasons.sort((a, b) => a.seasonNumber - b.seasonNumber);
      }

      const entry: VhsEntry = {
        id: slugId,
        title: raw.title.trim(),
        subtitle: raw.subtitle?.trim() || `${raw.year || ''} ARCHIVE`.trim(),
        year: String(raw.year || new Date().getFullYear()),
        category,
        tags: Array.isArray(raw.tags) ? raw.tags.map((t) => String(t).toUpperCase()) : [],
        director: raw.director,
        runtime: raw.runtime,
        format: raw.format || 'SP / NTSC / HI-FI',
        studio: raw.studio || 'ARCHIVE VIDEO',
        catalogNumber: raw.catalogNumber || `VHA-${Math.floor(100 + Math.random() * 899)}`,
        rating: raw.rating || 'NR',
        description: raw.description || '',
        appDescription: raw.appDescription || raw.description || '',
        imdbScore: raw.imdbScore,
        calloutNote: raw.calloutNote,
        trailerUrl: raw.links?.trailerUrl ?? raw.trailerUrl ?? '',
        logoDecalUrl,
        albumImages: albumImages.length > 0 ? albumImages : undefined,
        extraLinks: raw.links?.extraLinks ?? raw.extraLinks ?? [],
        seasons: parsedSeasons.length > 0 ? parsedSeasons : undefined,
        caseStyle,
        palette,
        textures,
        localPath: raw.links?.localPath ?? raw.localPath ?? '',
        localPathType: raw.links?.localPathType ?? raw.localPathType ?? 'file',
        playAnimation: raw.playAnimation ?? true,
        createdAt: now,
        updatedAt: now,
      };

      const existingIdx = nextEntries.findIndex((e) => e.id === slugId);
      if (existingIdx >= 0) {
        nextEntries[existingIdx] = { ...nextEntries[existingIdx], ...entry };
        updatedCount++;
      } else {
        nextEntries.push(entry);
        addedCount++;
      }
    }

    const nextSettings: ArchiveSettings = {
      ...DEFAULT_SETTINGS,
      ...currentDb.settings,
      ...(parsed.settings || {}),
      categories: nextCategories,
    };

    if (parsed.settings?.brandLogoFile) {
      const brandLogo = await resolveAndSaveZipImage(
        zip,
        parsed.settings.brandLogoFile,
        basePrefix
      );
      if (brandLogo) nextSettings.brandLogoUrl = brandLogo;
    }

    return {
      ok: true,
      addedCount,
      updatedCount,
      database: {
        version: currentDb.version || 2,
        settings: nextSettings,
        entries: sortEntriesByYear(nextEntries),
      },
    };
  } catch (err) {
    return {
      ok: false,
      addedCount: 0,
      updatedCount: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Downloads a starter template `.zip` containing `manifest.json`, `AI_README.txt`,
 * and empty `assets/` + `album/` folders so AI or users can drop designs right in.
 */
export async function downloadTemplateZipPack(): Promise<void> {
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify(AI_SCHEMA_TEMPLATE, null, 2));
  zip.file('AI_FORMAT_PROMPT.txt', AI_PROMPT_SNIPPET);
  zip.folder('assets');
  zip.folder('album');
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vhs-archive-pack-template.zip';
  a.click();
  URL.revokeObjectURL(url);
}
