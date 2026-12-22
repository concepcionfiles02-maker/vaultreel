import { ParsedDriveUrl } from '../types';

/** Strict Google Drive file ID pattern (alphanumeric, hyphen, underscore) */
export const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{8,140}$/;

const ALLOWED_DRIVE_HOSTS = new Set([
  'drive.google.com',
  'docs.google.com',
  'drive.usercontent.google.com',
]);

/**
 * Extracts and strictly validates a Google Drive file ID from common Drive link formats,
 * pasted mobile share text containing a Drive link, or a raw pasted file ID.
 */
export function parseDriveUrl(input: string): ParsedDriveUrl {
  const trimmed = input.trim();

  if (!trimmed) {
    return {
      ok: false,
      fileId: null,
      canonicalUrl: null,
      embedUrl: null,
      error: null,
    };
  }

  // Allow pasting a raw Drive file ID directly
  if (DRIVE_FILE_ID_REGEX.test(trimmed) && !trimmed.includes('/') && !trimmed.includes('.')) {
    return buildValidDriveResult(trimmed);
  }

  // Extract the first URL if user pasted share text (common on mobile Drive app)
  const embeddedUrlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  const candidateUrlStr = embeddedUrlMatch ? embeddedUrlMatch[0] : trimmed;

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(candidateUrlStr)
      ? candidateUrlStr
      : `https://${candidateUrlStr}`;
    parsed = new URL(withProtocol);
  } catch {
    return {
      ok: false,
      fileId: null,
      canonicalUrl: null,
      embedUrl: null,
      error: 'Enter a valid Google Drive share link or file ID.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      fileId: null,
      canonicalUrl: null,
      embedUrl: null,
      error: 'Only Google Drive HTTPS links are supported.',
    };
  }

  if (!ALLOWED_DRIVE_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      ok: false,
      fileId: null,
      canonicalUrl: null,
      embedUrl: null,
      error: 'This does not look like a Google Drive link (expected drive.google.com).',
    };
  }

  // Check if user accidentally pasted a folder URL
  if (parsed.pathname.includes('/drive/folders/') || parsed.pathname.includes('/folders/')) {
    return {
      ok: false,
      fileId: null,
      canonicalUrl: null,
      embedUrl: null,
      error: 'Folder links are not supported. Paste the link to a single video file.',
    };
  }

  let candidateId: string | null = null;

  // Format 1: /file/d/<FILE_ID>/view or /file/u/0/d/<FILE_ID>/view
  const fileMatch = parsed.pathname.match(/\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch && fileMatch[1]) {
    candidateId = fileMatch[1];
  }

  // Format 2: /d/<FILE_ID>
  if (!candidateId) {
    const shortMatch = parsed.pathname.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (shortMatch && shortMatch[1]) {
      candidateId = shortMatch[1];
    }
  }

  // Format 3: ?id=<FILE_ID> (open?id=, uc?id=, download?id=, thumbnail?id=)
  if (!candidateId) {
    const queryId = parsed.searchParams.get('id');
    if (queryId) {
      candidateId = queryId;
    }
  }

  if (!candidateId || !DRIVE_FILE_ID_REGEX.test(candidateId)) {
    return {
      ok: false,
      fileId: null,
      canonicalUrl: null,
      embedUrl: null,
      error: 'Could not find a valid video File ID in this Google Drive link.',
    };
  }

  return buildValidDriveResult(candidateId);
}

function buildValidDriveResult(fileId: string): ParsedDriveUrl {
  return {
    ok: true,
    fileId,
    canonicalUrl: `https://drive.google.com/file/d/${fileId}/view?usp=sharing`,
    embedUrl: `https://drive.google.com/file/d/${fileId}/preview?autoplay=1`,
    error: null,
  };
}

/**
 * Safely constructs the official Google Drive embed URL from a validated file ID.
 */
export function buildSafeDriveEmbedUrl(fileId: string): string | null {
  if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
    return null;
  }
  return `https://drive.google.com/file/d/${fileId}/preview?autoplay=1`;
}

/**
 * Safely constructs the Google Drive view URL for the admin to manage sharing permissions.
 */
export function buildSafeDriveViewUrl(fileId: string): string | null {
  if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
    return null;
  }
  return `https://drive.google.com/file/d/${fileId}/view`;
}
