import JSZip from 'jszip';
import type {
  ArchiveDatabase,
  ArchiveMediaType,
  ArchiveSettings,
  CaseStyle,
  CdTrayTone,
  VhsAlbumItem,
  VhsEntry,
  VhsExtraLink,
  VhsPalette,
  VhsTextures,
  VhsTrack,
} from '../types/vhs';
import { DEFAULT_SETTINGS } from '../data/sampleLibrary';
import { sortEntriesByYear } from './sortEntries';

export interface ZipManifestAssetMap {
  frontCover?: string;
  backCover?: string;
  spine?: string;
  cassetteLabel?: string;
  cassetteSpine?: string;
  /** CD alias for disc face artwork (maps cleanly onto cassetteLabel slot) */
  discLabel?: string;
  /** CD alias for inner booklet accent (maps cleanly onto cassetteSpine slot) */
  bookletInside?: string;
  logoDecal?: string;
  album?: Array<string | { file: string; caption?: string }>;
}

export interface ZipManifestEntry {
  id?: string;
  mediaType?: ArchiveMediaType;
  title: string;
  subtitle?: string;
  year?: string;
  category?: string;
  tags?: string[];
  director?: string;
  artist?: string;
  runtime?: string;
  format?: string;
  studio?: string;
  label?: string;
  catalogNumber?: string;
  rating?: string;
  caseStyle?: CaseStyle;
  cdTrayTone?: CdTrayTone;
  calloutNote?: string;
  description?: string;
  appDescription?: string;
  imdbScore?: string;
  palette?: Partial<VhsPalette>;
  links?: {
    trailerUrl?: string;
    /** CD alias for music video URL in Focus Mode */
    musicVideoUrl?: string;
    localPath?: string;
    localPathType?: 'file' | 'folder';
    extraLinks?: VhsExtraLink[];
  };
  /** Also accept flat link fields for convenience when AI generates JSON */
  trailerUrl?: string;
  musicVideoUrl?: string;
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
  /** Optional CD album tracks array */
  tracks?: Array<{
    trackNumber: number;
    title: string;
    duration?: string;
    localPath?: string;
    thumbnail?: string;
    musicVideoUrl?: string;
  }>;
  /** Optional relative folder prefix (rarely needed; auto-resolved relative to manifest.json) */
  playAnimation?: boolean;
}

export interface VhsZipManifest {
  schemaVersion: number;
  type?: 'vhs-pack' | 'cd-pack' | 'vhs-archive';
  settings?: Partial<ArchiveSettings> & { brandLogoFile?: string };
  entries: ZipManifestEntry[];
}

export const AI_SCHEMA_TEMPLATE: VhsZipManifest = {
  schemaVersion: 1,
  type: 'vhs-pack',
  entries: [
    {
      mediaType: 'vhs',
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

export const CD_AI_SCHEMA_TEMPLATE: VhsZipManifest = {
  schemaVersion: 1,
  type: 'cd-pack',
  entries: [
    {
      mediaType: 'cd',
      title: 'Kid B',
      subtitle: 'DIALSILT / ARC-001',
      year: '2000',
      category: 'Electronic',
      tags: ['ELECTRONIC', 'EXPERIMENTAL', 'DDD'],
      artist: 'Dialsilt',
      runtime: '49:56',
      format: 'CDDA / DIGITAL MASTER / 10 TRACKS',
      label: 'DISC ARCHIVE',
      catalogNumber: 'ARC-2000-001',
      rating: 'LP',
      cdTrayTone: 'dark',
      calloutNote: 'monolith glacial electronics & tape',
      description:
        'Back tray inlay notes shown on the rear insert card of the 3D jewel case.',
      appDescription:
        'Liner notes and studio background shown inside the Focus Mode Liner Notes drawer.',
      imdbScore: '9.6',
      palette: {
        primary: '#233b3e',
        secondary: '#0d1517',
        accent: '#d98a4e',
        text: '#f2f1ed',
        paper: '#dcdbd4',
      },
      links: {
        musicVideoUrl: 'https://www.youtube.com/watch?v=...',
        localPath: 'B:\\Music\\Dialsilt\\Kid B',
        localPathType: 'folder',
        extraLinks: [
          { label: 'Discogs', url: 'https://www.discogs.com/' },
          { label: 'Bandcamp', url: 'https://bandcamp.com/' },
        ],
      },
      assets: {
        frontCover: 'assets/front.png',
        backCover: 'assets/back.png',
        spine: 'assets/spine.png',
        discLabel: 'assets/disc.png',
        logoDecal: 'assets/logo.png',
        album: [
          { file: 'album/plate-01.jpg', caption: 'Studio sessions, late 1999' },
        ],
      },
      tracks: [
        {
          trackNumber: 1,
          title: 'Everything Settled',
          duration: '4:11',
          localPath: 'B:\\Music\\Dialsilt\\Kid B\\01 - Everything Settled.flac',
        },
        {
          trackNumber: 2,
          title: 'Kid B',
          duration: '4:44',
          localPath: 'B:\\Music\\Dialsilt\\Kid B\\02 - Kid B.flac',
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

export const CD_AI_PROMPT_SNIPPET = `Create a DISC / CD Archive import .zip pack containing a root "manifest.json" matching this exact schema (all image paths optional; missing booklet/disc art gets automatic procedural CD artwork):

${JSON.stringify(CD_AI_SCHEMA_TEMPLATE, null, 2)}

Asset dimensions (recommended):
- assets/front.png: 1024×1024 (square front jewel case booklet)
- assets/back.png: 1180×1024 (rear tray inlay card + tracklist)
- assets/spine.png: 96×1024 (jewel case vertical spine insert)
- assets/disc.png: 1024×1024 (circular printed CD face artwork with transparent center hub cutout)
- assets/logo.png: transparent PNG or SVG album logo decal
- album/*.jpg or *.png: widescreen 16:9 liner plates / press photos

Rules:
- Set "type": "cd-pack" at root (or "mediaType": "cd" on each entry).
- "links.musicVideoUrl" (or "links.trailerUrl") supports YouTube, TikTok, Vimeo, direct MP4 URLs, or local video paths — automatically cached via yt-dlp and played full-bleed in the background of CD Focus Mode with the 3D CD spinning in the corner.
- Provide "tracks": [{ "trackNumber", "title", "duration", "localPath", "musicVideoUrl" }] OR point "links.localPath" + "links.localPathType": "folder" to an album directory (.flac, .mp3, .wav, .m4a, .mp4, etc.) to scan tracks automatically.`;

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
  currentDb: ArchiveDatabase,
  defaultMediaType: ArchiveMediaType = 'vhs'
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
    const nextCdCategories = [
      ...(currentDb.settings.cdCategories || DEFAULT_SETTINGS.cdCategories || ['1990s', '2000s', 'Electronic', 'Alternative']),
    ];
    let addedCount = 0;
    let updatedCount = 0;
    const now = new Date().toISOString();
    const packMediaType: ArchiveMediaType =
      parsed.type === 'cd-pack' ? 'cd' : defaultMediaType;

    for (const raw of parsed.entries) {
      if (!raw || typeof raw.title !== 'string' || !raw.title.trim()) continue;

      const mediaType: ArchiveMediaType =
        raw.mediaType === 'cd' || raw.mediaType === 'vhs' ? raw.mediaType : packMediaType;

      const idPrefix = mediaType === 'cd' ? 'cd' : 'vhs';
      const slugId =
        raw.id?.trim() ||
        `${idPrefix}-${raw.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')}-${raw.year || Date.now()}`;

      const caseStyle: CaseStyle =
        mediaType === 'cd'
          ? 'clamshell'
          : raw.caseStyle === 'clamshell' || raw.caseStyle === 'rigid_box'
            ? raw.caseStyle
            : 'slipcase';

      const cdTrayTone: CdTrayTone | undefined =
        mediaType === 'cd'
          ? raw.cdTrayTone === 'clear' || raw.cdTrayTone === 'white'
            ? raw.cdTrayTone
            : 'dark'
          : undefined;

      const textures: VhsTextures = {};
      if (raw.assets) {
        const front = await resolveAndSaveZipImage(zip, raw.assets.frontCover, basePrefix);
        const back = await resolveAndSaveZipImage(zip, raw.assets.backCover, basePrefix);
        const spine = await resolveAndSaveZipImage(zip, raw.assets.spine, basePrefix);
        const cLabel = await resolveAndSaveZipImage(
          zip,
          raw.assets.cassetteLabel || raw.assets.discLabel,
          basePrefix
        );
        const cSpine = await resolveAndSaveZipImage(
          zip,
          raw.assets.cassetteSpine || raw.assets.bookletInside,
          basePrefix
        );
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

      const targetCategoryList = mediaType === 'cd' ? nextCdCategories : nextCategories;
      const category = raw.category?.trim() || targetCategoryList[0] || 'Archive';
      if (!targetCategoryList.includes(category)) {
        targetCategoryList.push(category);
      }

      const palette: VhsPalette = {
        primary: raw.palette?.primary || (mediaType === 'cd' ? '#233b3e' : '#5d5938'),
        secondary: raw.palette?.secondary || '#141312',
        accent: raw.palette?.accent || (mediaType === 'cd' ? '#d98a4e' : '#d96c2b'),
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

      const parsedTracks: VhsTrack[] = [];
      if (Array.isArray(raw.tracks)) {
        for (const tr of raw.tracks) {
          if (!tr || typeof tr.trackNumber !== 'number' || !tr.title) continue;
          let thumbUrl = tr.thumbnail;
          if (thumbUrl && !/^(https?:|data:|vhs-asset:|vhs-media:|file:)/i.test(thumbUrl)) {
            const savedThumb = await resolveAndSaveZipImage(zip, thumbUrl, basePrefix);
            if (savedThumb) thumbUrl = savedThumb;
          }
          parsedTracks.push({
            trackNumber: tr.trackNumber,
            title: String(tr.title),
            duration: tr.duration ? String(tr.duration) : undefined,
            localPath: tr.localPath ? String(tr.localPath) : '',
            thumbnail: thumbUrl,
            musicVideoUrl: tr.musicVideoUrl ? String(tr.musicVideoUrl) : undefined,
          });
        }
        parsedTracks.sort((a, b) => a.trackNumber - b.trackNumber);
      }

      const resolvedTrailerUrl =
        raw.links?.musicVideoUrl ??
        raw.links?.trailerUrl ??
        raw.musicVideoUrl ??
        raw.trailerUrl ??
        '';

      const entry: VhsEntry = {
        id: slugId,
        mediaType,
        title: raw.title.trim(),
        subtitle: raw.subtitle?.trim() || `${raw.year || ''} ARCHIVE`.trim(),
        year: String(raw.year || new Date().getFullYear()),
        category,
        tags: Array.isArray(raw.tags) ? raw.tags.map((t) => String(t).toUpperCase()) : [],
        director: raw.director || raw.artist,
        artist: raw.artist || raw.director,
        runtime: raw.runtime,
        format:
          raw.format ||
          (mediaType === 'cd' ? 'CDDA / STEREO / 44.1KHZ' : 'SP / NTSC / HI-FI'),
        studio: raw.studio || raw.label || (mediaType === 'cd' ? 'DISC ARCHIVE' : 'ARCHIVE VIDEO'),
        label: raw.label || raw.studio || (mediaType === 'cd' ? 'DISC ARCHIVE' : undefined),
        catalogNumber:
          raw.catalogNumber ||
          `${mediaType === 'cd' ? 'ARC' : 'VHA'}-${Math.floor(100 + Math.random() * 899)}`,
        rating: raw.rating || (mediaType === 'cd' ? 'LP' : 'NR'),
        description: raw.description || '',
        appDescription: raw.appDescription || raw.description || '',
        imdbScore: raw.imdbScore,
        calloutNote: raw.calloutNote,
        trailerUrl: resolvedTrailerUrl,
        logoDecalUrl,
        albumImages: albumImages.length > 0 ? albumImages : undefined,
        extraLinks: raw.links?.extraLinks ?? raw.extraLinks ?? [],
        seasons: parsedSeasons.length > 0 ? parsedSeasons : undefined,
        tracks: parsedTracks.length > 0 ? parsedTracks : undefined,
        caseStyle,
        cdTrayTone,
        palette,
        textures,
        localPath: raw.links?.localPath ?? raw.localPath ?? '',
        localPathType:
          raw.links?.localPathType ??
          raw.localPathType ??
          (mediaType === 'cd' && parsedTracks.length > 0 ? 'folder' : 'file'),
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
      cdCategories: nextCdCategories,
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
        version: currentDb.version || 3,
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
 * Downloads a starter template `.zip` containing `manifest.json`, `AI_FORMAT_PROMPT.txt`,
 * and empty `assets/` + `album/` folders so AI or users can drop designs right in.
 */
export async function downloadTemplateZipPack(
  section: ArchiveMediaType = 'vhs'
): Promise<void> {
  const zip = new JSZip();
  const isCd = section === 'cd';
  zip.file(
    'manifest.json',
    JSON.stringify(isCd ? CD_AI_SCHEMA_TEMPLATE : AI_SCHEMA_TEMPLATE, null, 2)
  );
  zip.file('AI_FORMAT_PROMPT.txt', isCd ? CD_AI_PROMPT_SNIPPET : AI_PROMPT_SNIPPET);
  zip.folder('assets');
  zip.folder('album');
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = isCd ? 'disc-archive-pack-template.zip' : 'vhs-archive-pack-template.zip';
  a.click();
  URL.revokeObjectURL(url);
}
