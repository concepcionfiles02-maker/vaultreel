export interface PlaylistVideoItem {
  /** Strictly validated Google Drive file ID */
  fileId: string;
  /** Video title shown in the playlist queue */
  title: string;
}

export interface EncryptedVideoPayload {
  /** Strictly validated Google Drive file ID (first video for playlists) */
  fileId: string;
  /** Video or playlist title shown after unlocking */
  title: string;
  /** Optional ordered list of videos for sequential playlist links */
  playlist?: PlaylistVideoItem[];
  /** Optional message/note from admin to viewer */
  note?: string;
  /** Optional subtle watermark text displayed inside the player frame */
  watermark?: string;
  /** Optional ISO timestamp when link expires */
  expiresAt?: string | null;
  /** ISO timestamp when link was created */
  createdAt: string;
  /** Optional admin-set label shown on the lock screen before unlock */
  publicLabel?: string;
}

export interface SharedVideoLink {
  id: string;
  fileId: string;
  title: string;
  note: string;
  watermark: string;
  publicLabel: string;
  /** Encrypted token embedded in the viewer link */
  token: string;
  /** Stored only when user enables PIN recall in vault settings */
  pin?: string;
  /** Length of the PIN so the UI can show masked bullets accurately */
  pinLength: number;
  createdAt: string;
  expiresAt: string | null;
  /** Original Drive URL supplied by admin for convenience */
  sourceUrl: string;
  /** Optional count & ordered items for saved playlist links */
  playlistCount?: number;
  playlist?: PlaylistVideoItem[];
  /** Optional local admin folder name for organizing saved links */
  folder?: string;
}

export interface DriveFolder {
  id: string;
  name: string;
  parents?: string[];
}

export interface DrivePermission {
  type?: string;
  role?: string;
}

export interface DriveVideoFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  parents?: string[];
  shared?: boolean;
  permissions?: DrivePermission[];
  videoMediaMetadata?: {
    width?: number;
    height?: number;
    durationMillis?: string;
  };
}

export interface AdminPasscodeRecord {
  salt: string;
  hash: string;
  iterations: number;
  updatedAt: string;
}

export interface AdminSettings {
  /** Whether to remember plaintext PINs inside the local admin browser vault */
  rememberPins: boolean;
  /** Default message template language for copied viewer invites */
  messageLanguage: 'taglish' | 'english';
}

export interface ParsedDriveUrl {
  ok: boolean;
  fileId: string | null;
  canonicalUrl: string | null;
  embedUrl: string | null;
  error: string | null;
}

export type AdminTab = 'drive' | 'library' | 'create' | 'guide' | 'security';

export type LinkStatus = 'active' | 'expiring' | 'expired';

export type ExpirationPreset = 'never' | '24h' | '3d' | '7d' | '30d' | 'custom';
