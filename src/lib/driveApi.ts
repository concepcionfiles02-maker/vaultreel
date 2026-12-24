import { DriveFolder, DriveVideoFile } from '../types';
import { DRIVE_FILE_ID_REGEX } from './drive';

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session has expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export function isSharedAnyoneWithLink(file: DriveVideoFile): boolean {
  if (!Array.isArray(file.permissions)) return false;
  return file.permissions.some(
    (p) => p.type === 'anyone' && (p.role === 'reader' || p.role === 'commenter' || p.role === 'writer')
  );
}

/**
 * Fetches live video files from the signed-in user's Google Drive.
 */
export async function listDriveVideos(
  accessToken: string,
  searchQuery?: string
): Promise<DriveVideoFile[]> {
  const filters = ["mimeType contains 'video/'", 'trashed = false'];
  if (searchQuery && searchQuery.trim().length > 0) {
    const escaped = searchQuery.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    filters.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: filters.join(' and '),
    fields:
      'files(id,name,mimeType,size,modifiedTime,thumbnailLink,videoMediaMetadata,webViewLink,parents,shared,permissions(type,role))',
    pageSize: '100',
    orderBy: 'modifiedTime desc',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveAuthError();
  }

  if (!res.ok) {
    let detail = `Failed to load videos from Google Drive (${res.status}).`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message && typeof errBody.error.message === 'string') {
        detail = errBody.error.message;
      }
    } catch {
      // Ignore JSON parse errors
    }
    throw new Error(detail);
  }

  const data = (await res.json()) as { files?: unknown };
  if (!Array.isArray(data.files)) return [];

  return data.files.filter((raw): raw is DriveVideoFile => {
    if (!raw || typeof raw !== 'object') return false;
    const item = raw as Record<string, unknown>;
    return (
      typeof item.id === 'string' &&
      DRIVE_FILE_ID_REGEX.test(item.id) &&
      typeof item.name === 'string'
    );
  });
}

/**
 * Checks metadata and sharing permissions for a single Google Drive file ID.
 */
export async function fetchDriveVideoById(
  accessToken: string,
  fileId: string
): Promise<DriveVideoFile | null> {
  if (!DRIVE_FILE_ID_REGEX.test(fileId)) return null;

  const params = new URLSearchParams({
    fields:
      'id,name,mimeType,size,modifiedTime,thumbnailLink,videoMediaMetadata,webViewLink,parents,shared,permissions(type,role)',
    supportsAllDrives: 'true',
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    throw new DriveAuthError();
  }

  if (res.status === 404 || res.status === 403) {
    return null;
  }

  if (!res.ok) {
    return null;
  }

  const item = (await res.json()) as DriveVideoFile;
  if (!item || typeof item.id !== 'string' || !DRIVE_FILE_ID_REGEX.test(item.id)) {
    return null;
  }
  return item;
}

/**
 * Fetches folder names from the signed-in user's Google Drive so videos can be browsed by folder.
 */
export async function listDriveFolders(accessToken: string): Promise<DriveFolder[]> {
  const params = new URLSearchParams({
    q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    fields: 'files(id,name,parents)',
    pageSize: '200',
    orderBy: 'name',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveAuthError();
  }

  if (!res.ok) {
    return [];
  }

  const data = (await res.json()) as { files?: unknown };
  if (!Array.isArray(data.files)) return [];

  return data.files.filter((raw): raw is DriveFolder => {
    if (!raw || typeof raw !== 'object') return false;
    const item = raw as Record<string, unknown>;
    return (
      typeof item.id === 'string' &&
      DRIVE_FILE_ID_REGEX.test(item.id) &&
      typeof item.name === 'string'
    );
  });
}

export function formatFileSize(sizeBytes?: string): string {
  if (!sizeBytes) return '—';
  const bytes = Number(sizeBytes);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatDuration(durationMillis?: string): string | null {
  if (!durationMillis) return null;
  const ms = Number(durationMillis);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
