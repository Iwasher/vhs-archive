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
}

export interface AppInfo {
  version: string;
  platform: string;
  userDataPath: string;
  assetsPath: string;
  databasePath: string;
  isElectron: boolean;
}
