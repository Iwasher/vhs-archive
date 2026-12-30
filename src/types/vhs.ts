export type CaseStyle = 'slipcase' | 'clamshell' | 'rigid_box';

export type TextureSlot =
  | 'frontCover'
  | 'backCover'
  | 'spine'
  | 'cassetteLabel'
  | 'cassetteSpine';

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
  description: string;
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
    description: 'Hollow 5-sided matte sleeve with open side; cassette slides out cleanly.',
    animationLabel: 'Slide Sleeve Open',
  },
  clamshell: {
    label: 'Plastic Clamshell',
    shortLabel: 'CLAMSHELL',
    description: 'Hinged two-piece glossy library case; front cover swings open 180°.',
    animationLabel: 'Swing Cover 180°',
  },
  rigid_box: {
    label: "Collector's Rigid Box",
    shortLabel: 'RIGID BOX',
    description: 'Two-part telescoping archival box; outer lid lifts straight off.',
    animationLabel: 'Lift Telescoping Lid',
  },
};
