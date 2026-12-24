import { AdminPasscodeRecord, AdminSettings, SharedVideoLink } from '../types';
import { DRIVE_FILE_ID_REGEX } from './drive';

const LINKS_KEY = 'vaultreel_links_v1';
const SETTINGS_KEY = 'vaultreel_settings_v1';
const ADMIN_LOCK_KEY = 'vaultreel_admin_lock_v1';
const FOLDERS_KEY = 'vaultreel_folders_v1';

export const DEFAULT_SETTINGS: AdminSettings = {
  rememberPins: true,
  messageLanguage: 'taglish',
};

function sanitizeLink(raw: unknown): SharedVideoLink | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  if (
    typeof item.id !== 'string' ||
    typeof item.fileId !== 'string' ||
    !DRIVE_FILE_ID_REGEX.test(item.fileId) ||
    typeof item.title !== 'string' ||
    typeof item.token !== 'string' ||
    (!item.token.startsWith('v1.') &&
      !item.token.startsWith('v2.') &&
      !item.token.startsWith('v3.'))
  ) {
    return null;
  }

  let playlist: { fileId: string; title: string }[] | undefined;
  if (Array.isArray(item.playlist)) {
    const cleaned = item.playlist
      .map((entry, idx) => {
        if (!entry || typeof entry !== 'object') return null;
        const rec = entry as Record<string, unknown>;
        if (typeof rec.fileId !== 'string' || !DRIVE_FILE_ID_REGEX.test(rec.fileId)) {
          return null;
        }
        return {
          fileId: rec.fileId,
          title:
            typeof rec.title === 'string' && rec.title.trim().length > 0
              ? rec.title.trim().slice(0, 100)
              : `Video ${idx + 1}`,
        };
      })
      .filter((x): x is { fileId: string; title: string } => x !== null)
      .slice(0, 25);
    if (cleaned.length >= 2) {
      playlist = cleaned;
    }
  }

  const playlistCount =
    playlist?.length ??
    (typeof item.playlistCount === 'number' && item.playlistCount >= 2
      ? Math.min(item.playlistCount, 25)
      : undefined);

  return {
    id: item.id.slice(0, 64),
    fileId: item.fileId,
    title: item.title.slice(0, 140),
    note: typeof item.note === 'string' ? item.note.slice(0, 400) : '',
    watermark: typeof item.watermark === 'string' ? item.watermark.slice(0, 80) : '',
    publicLabel: typeof item.publicLabel === 'string' ? item.publicLabel.slice(0, 80) : '',
    token: item.token.slice(0, 8192),
    pin: typeof item.pin === 'string' ? item.pin.slice(0, 24) : undefined,
    pinLength:
      typeof item.pinLength === 'number' && item.pinLength >= 4 && item.pinLength <= 24
        ? item.pinLength
        : 6,
    createdAt:
      typeof item.createdAt === 'string' && !Number.isNaN(Date.parse(item.createdAt))
        ? item.createdAt
        : new Date().toISOString(),
    expiresAt:
      typeof item.expiresAt === 'string' && !Number.isNaN(Date.parse(item.expiresAt))
        ? item.expiresAt
        : null,
    sourceUrl: `https://drive.google.com/file/d/${item.fileId}/view?usp=sharing`,
    playlistCount,
    playlist,
    folder:
      typeof item.folder === 'string' && item.folder.trim().length > 0
        ? item.folder.trim().slice(0, 40)
        : undefined,
  };
}

export function loadLinks(): SharedVideoLink[] {
  try {
    const raw = localStorage.getItem(LINKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeLink)
      .filter((item): item is SharedVideoLink => item !== null)
      .slice(0, 200);
  } catch {
    return [];
  }
}

export function saveLinks(links: SharedVideoLink[]): void {
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify(links.slice(0, 200)));
  } catch {
    // Ignore storage quota failures gracefully
  }
}

export function loadFolders(): string[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const clean = item.trim().slice(0, 40);
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) continue;
      seen.add(key);
      result.push(clean);
    }
    return result.slice(0, 50);
  } catch {
    return [];
  }
}

export function saveFolders(folders: string[]): void {
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders.slice(0, 50)));
  } catch {
    // Ignore storage failures
  }
}

export function loadSettings(): AdminSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AdminSettings>;
    return {
      rememberPins: typeof parsed.rememberPins === 'boolean' ? parsed.rememberPins : true,
      messageLanguage: parsed.messageLanguage === 'english' ? 'english' : 'taglish',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AdminSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage failures
  }
}

export function loadAdminPasscode(): AdminPasscodeRecord | null {
  try {
    const raw = localStorage.getItem(ADMIN_LOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AdminPasscodeRecord>;
    if (
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string' &&
      typeof parsed.iterations === 'number'
    ) {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        iterations: parsed.iterations,
        updatedAt:
          typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveAdminPasscode(record: AdminPasscodeRecord | null): void {
  try {
    if (!record) {
      localStorage.removeItem(ADMIN_LOCK_KEY);
    } else {
      localStorage.setItem(ADMIN_LOCK_KEY, JSON.stringify(record));
    }
  } catch {
    // Ignore storage failures
  }
}

export function parseBackupJson(jsonText: string): {
  ok: boolean;
  links: SharedVideoLink[];
  error: string | null;
} {
  try {
    const parsed = JSON.parse(jsonText);
    const items: unknown[] | null = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray(parsed.links)
      ? parsed.links
      : null;

    if (!items) {
      return { ok: false, links: [], error: 'Invalid backup format. Expected a VaultReel JSON export.' };
    }

    const sanitized = items
      .map((item: unknown) => sanitizeLink(item))
      .filter((item): item is SharedVideoLink => item !== null)
      .slice(0, 200);

    if (sanitized.length === 0 && items.length > 0) {
      return { ok: false, links: [], error: 'No valid video links found in this backup file.' };
    }

    return { ok: true, links: sanitized, error: null };
  } catch {
    return { ok: false, links: [], error: 'Could not read JSON file. Please check the file and try again.' };
  }
}
