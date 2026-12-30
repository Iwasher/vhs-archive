export type CaseStyle = 'slipcase' | 'clamshell' | 'rigid_box';

export type ShelfViewMode = 'wave' | 'shelf';

export type TextureSlot =
  | 'frontCover'
  | 'backCover'
  | 'spine'
  | 'cassetteLabel'
  | 'cassetteSpine';

export type TextZoomZone =
  | 'frontTitle'
  | 'frontCredits'
  | 'backSynopsis'
  | 'backCredits'
  | 'spineText'
  | 'cassetteLabel'
  | 'cassetteEdge';

export interface VhsTextures {
  frontCover?: string;
  backCover?: string;
  spine?: string;
  cassetteLabel?: string;
  cassetteSpine?: string;
}

export interface VhsPalette {
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  paper: string;
}

export interface VhsAlbumItem {
  url: string;
  caption?: string;
}

export interface VhsExtraLink {
  label: string;
  url: string;
}

export interface VhsEntry {
  id: string;
  title: string;
  subtitle: string;
  year: string;
  category: string;
  tags: string[];
  director?: string;
  runtime?: string;
  format?: string;
  studio?: string;
  catalogNumber?: string;
  rating?: string;
  /** Printed physical synopsis rendered on the back of the VHS sleeve */
  description: string;
  /** Separate editorial description displayed inside the Focus Mode logo overlay */
  appDescription?: string;
  /** IMDb rating badge shown inside the Focus Mode logo overlay */
  imdbScore?: string;
  /** Optional trailer video URL (YouTube/Vimeo/direct mp4) or local file path — lazy-loaded on play */
  trailerUrl?: string;
  /** Optional transparent PNG/SVG title logo decal shown in Focus Mode */
  logoDecalUrl?: string;
  /** Short technical callout tagline shown in the floating Wave label */
  calloutNote?: string;
  /** Gallery/album images displayed inside the clickable logo summary overlay */
  albumImages?: VhsAlbumItem[];
  /** Optional external links (IMDb, Letterboxd, soundtrack, wiki, etc.) */
  extraLinks?: VhsExtraLink[];
  caseStyle: CaseStyle;
  palette: VhsPalette;
  textures: VhsTextures;
  localPath: string;
  localPathType: 'file' | 'folder';
  playAnimation: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ArchiveSettings {
  brandTitle: string;
  brandAccent: string;
  brandSubtitle: string;
  brandLogoUrl: string;
  headerRightText: string;
  footerLeftText: string;
  footerRightText: string;
  categories: string[];
  defaultCaseStyle: CaseStyle;
  shelfViewMode?: ShelfViewMode;
  enableParallax: boolean;
  enablePlayAnimation: boolean;
  wearLevel: number;
}

export interface ArchiveDatabase {
  version: number;
  settings: ArchiveSettings;
  entries: VhsEntry[];
}

export interface SaveAssetResult {
  filename: string;
  url: string;
}

export interface ExportImportResult {
  ok: boolean;
  canceled?: boolean;
  path?: string;
  count?: number;
  error?: string;
  database?: ArchiveDatabase;
}

export interface AppInfo {
  version: string;
  platform: string;
  userDataPath: string;
  assetsPath: string;
  databasePath: string;
  isElectron: boolean;
}

export interface VhsElectronApi {
  isElectron: boolean;
  getAppInfo: () => Promise<AppInfo>;
  loadDatabase: () => Promise<ArchiveDatabase | null>;
  saveDatabase: (db: ArchiveDatabase) => Promise<boolean>;
  saveAsset: (dataUrl: string, originalName?: string) => Promise<SaveAssetResult>;
  deleteAsset: (url: string) => Promise<boolean>;
  pickImageAsset: () => Promise<SaveAssetResult | null>;
  pickLocalPath: (mode: 'file' | 'folder') => Promise<string | null>;
  openLocalPath: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
  showInFolder: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
  exportLibrary: () => Promise<ExportImportResult>;
  importLibrary: () => Promise<ExportImportResult>;
  openUserDataFolder: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  quitApp: () => Promise<void>;
}

declare global {
  interface Window {
    vhsApi?: VhsElectronApi;
  }
}

export const CASE_STYLE_META: Record<
  CaseStyle,
  { label: string; shortLabel: string; description: string; animationLabel: string }
> = {
  slipcase: {
    label: 'Cardboard Slipcase',
    shortLabel: 'SLIPCASE',
    description: 'Hollow 5-sided matte sleeve with hinged top tuck-flap; cassette slides out the top.',
    animationLabel: 'Open Top Flap',
  },
  clamshell: {
    label: 'Plastic Clamshell',
    shortLabel: 'CLAMSHELL',
    description: 'Hinged two-piece glossy library case; front cover swings open 180°.',
    animationLabel: 'Open Cover',
  },
  rigid_box: {
    label: "Collector's Rigid Box",
    shortLabel: 'RIGID BOX',
    description: 'Two-part telescoping archival box; outer lid lifts straight off.',
    animationLabel: 'Lift Lid',
  },
};
