import {
  AdminPasscodeRecord,
  EncryptedVideoPayload,
  PlaylistVideoItem,
} from '../types';
import { DRIVE_FILE_ID_REGEX } from './drive';

const PBKDF2_ITERATIONS = 120000;
const SALT_BYTES_V2 = 12;
const SALT_BYTES_ADMIN = 16;
const IV_BYTES = 12;
const TOKEN_V1 = 'v1';
const TOKEN_V2 = 'v2';
const TOKEN_V3 = 'v3';
export const MAX_PLAYLIST_ITEMS = 25;

interface TokenEnvelopeV1 {
  s: string; // base64url salt
  iv: string; // base64url iv
  c: string; // base64url ciphertext
  it?: number; // iterations
  p?: string; // optional public lock-screen label
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deriveAesKey(
  pin: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(pin.trim()),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

/**
 * Generates a cryptographically secure random numeric PIN code.
 */
export function generateSecurePin(length = 6): string {
  const safeLength = Math.min(Math.max(length, 4), 12);
  const digits = new Uint32Array(safeLength);
  globalThis.crypto.getRandomValues(digits);
  return Array.from(digits, (n) => String(n % 10)).join('');
}

/**
 * Generates a short random unique ID using Web Crypto.
 */
export function generateId(prefix = 'lnk'): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  return `${prefix}_${bytesToBase64Url(bytes)}`;
}

/**
 * Compact v2 binary-packed payload:
 * [fileId, title, expMinutesSinceEpochOr0?, watermark?, note?, publicLabel?]
 * Omits empty trailing fields for much shorter shareable links.
 */
function packCompactPayload(payload: EncryptedVideoPayload): string {
  const expMinutes =
    payload.expiresAt && !Number.isNaN(Date.parse(payload.expiresAt))
      ? Math.floor(Date.parse(payload.expiresAt) / 60000)
      : 0;

  const tuple: (string | number)[] = [
    payload.fileId,
    payload.title.slice(0, 140),
    expMinutes,
    payload.watermark ? payload.watermark.slice(0, 80) : '',
    payload.note ? payload.note.slice(0, 400) : '',
    payload.publicLabel ? payload.publicLabel.slice(0, 80) : '',
  ];

  while (
    tuple.length > 2 &&
    (tuple[tuple.length - 1] === '' || tuple[tuple.length - 1] === 0)
  ) {
    tuple.pop();
  }

  return JSON.stringify(tuple);
}

function unpackCompactPayload(rawText: string): EncryptedVideoPayload | null {
  const parsed = JSON.parse(rawText) as unknown;
  if (!Array.isArray(parsed) || parsed.length < 2) return null;

  const fileId = typeof parsed[0] === 'string' ? parsed[0] : '';
  const title = typeof parsed[1] === 'string' ? parsed[1] : '';
  if (!DRIVE_FILE_ID_REGEX.test(fileId) || !title) return null;

  const expMinutes = typeof parsed[2] === 'number' && parsed[2] > 0 ? parsed[2] : 0;
  const expiresAt = expMinutes > 0 ? new Date(expMinutes * 60000).toISOString() : null;
  const watermark =
    typeof parsed[3] === 'string' && parsed[3].trim().length > 0
      ? parsed[3].slice(0, 80)
      : undefined;
  const note =
    typeof parsed[4] === 'string' && parsed[4].trim().length > 0
      ? parsed[4].slice(0, 400)
      : undefined;
  const publicLabel =
    typeof parsed[5] === 'string' && parsed[5].trim().length > 0
      ? parsed[5].slice(0, 80)
      : undefined;

  return {
    fileId,
    title: title.slice(0, 140),
    expiresAt,
    watermark,
    note,
    publicLabel,
    createdAt: new Date().toISOString(),
  };
}

function packPlaylistPayload(payload: EncryptedVideoPayload): string {
  const expMinutes =
    payload.expiresAt && !Number.isNaN(Date.parse(payload.expiresAt))
      ? Math.floor(Date.parse(payload.expiresAt) / 60000)
      : 0;

  const items = (payload.playlist || [])
    .filter((item) => DRIVE_FILE_ID_REGEX.test(item.fileId))
    .slice(0, MAX_PLAYLIST_ITEMS)
    .map((item, idx) => [
      item.fileId,
      (item.title.trim() || `Video ${idx + 1}`).slice(0, 100),
    ]);

  const tuple: unknown[] = [
    payload.title.slice(0, 140),
    items,
    expMinutes,
    payload.watermark ? payload.watermark.slice(0, 80) : '',
    payload.note ? payload.note.slice(0, 400) : '',
    payload.publicLabel ? payload.publicLabel.slice(0, 80) : '',
  ];

  while (
    tuple.length > 2 &&
    (tuple[tuple.length - 1] === '' || tuple[tuple.length - 1] === 0)
  ) {
    tuple.pop();
  }

  return JSON.stringify(tuple);
}

function unpackPlaylistPayload(rawText: string): EncryptedVideoPayload | null {
  const parsed = JSON.parse(rawText) as unknown;
  if (!Array.isArray(parsed) || parsed.length < 2) return null;

  const title = typeof parsed[0] === 'string' ? parsed[0].trim() : '';
  const rawItems = parsed[1];
  if (!title || !Array.isArray(rawItems) || rawItems.length === 0) return null;

  const playlist: PlaylistVideoItem[] = [];
  for (let i = 0; i < Math.min(rawItems.length, MAX_PLAYLIST_ITEMS); i++) {
    const entry = rawItems[i];
    if (!Array.isArray(entry) || entry.length < 1) continue;
    const fileId = typeof entry[0] === 'string' ? entry[0] : '';
    if (!DRIVE_FILE_ID_REGEX.test(fileId)) continue;
    const itemTitle =
      typeof entry[1] === 'string' && entry[1].trim().length > 0
        ? entry[1].trim().slice(0, 100)
        : `Video ${playlist.length + 1}`;
    playlist.push({ fileId, title: itemTitle });
  }

  if (playlist.length === 0) return null;

  const expMinutes = typeof parsed[2] === 'number' && parsed[2] > 0 ? parsed[2] : 0;
  const expiresAt = expMinutes > 0 ? new Date(expMinutes * 60000).toISOString() : null;
  const watermark =
    typeof parsed[3] === 'string' && parsed[3].trim().length > 0
      ? parsed[3].slice(0, 80)
      : undefined;
  const note =
    typeof parsed[4] === 'string' && parsed[4].trim().length > 0
      ? parsed[4].slice(0, 400)
      : undefined;
  const publicLabel =
    typeof parsed[5] === 'string' && parsed[5].trim().length > 0
      ? parsed[5].slice(0, 80)
      : undefined;

  return {
    fileId: playlist[0].fileId,
    title: title.slice(0, 140),
    playlist,
    expiresAt,
    watermark,
    note,
    publicLabel,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Encrypts a single video (v2) or ordered playlist (v3) payload with the admin's PIN
 * using PBKDF2-SHA256 + AES-256-GCM.
 */
export async function encryptVideoPayload(
  payload: EncryptedVideoPayload,
  pin: string
): Promise<string> {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error(
      'This browser blocked secure encryption. Please open the published HTTPS URL in Chrome or Safari.'
    );
  }
  const cleanPin = pin.trim();
  if (cleanPin.length < 4 || cleanPin.length > 24) {
    throw new Error('PIN code must be between 4 and 24 characters.');
  }

  const isPlaylist = Array.isArray(payload.playlist) && payload.playlist.length >= 2;
  if (isPlaylist) {
    const validItems = payload.playlist!.filter((item) =>
      DRIVE_FILE_ID_REGEX.test(item.fileId)
    );
    if (validItems.length < 2) {
      throw new Error('Playlist needs at least 2 valid Google Drive video links.');
    }
    if (validItems.length > MAX_PLAYLIST_ITEMS) {
      throw new Error(`Playlist supports up to ${MAX_PLAYLIST_ITEMS} videos per link.`);
    }
  } else if (!DRIVE_FILE_ID_REGEX.test(payload.fileId)) {
    throw new Error('Invalid Google Drive file ID.');
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES_V2));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesKey(cleanPin, salt, PBKDF2_ITERATIONS, ['encrypt']);

  const encoder = new TextEncoder();
  const plaintext = encoder.encode(
    isPlaylist ? packPlaylistPayload(payload) : packCompactPayload(payload)
  );
  const encryptedBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    plaintext
  );
  const cipherBytes = new Uint8Array(encryptedBuffer);

  // Raw binary pack: [salt (12B)] + [iv (12B)] + [ciphertext+GCM tag]
  const packed = new Uint8Array(salt.byteLength + iv.byteLength + cipherBytes.byteLength);
  packed.set(salt, 0);
  packed.set(iv, salt.byteLength);
  packed.set(cipherBytes, salt.byteLength + iv.byteLength);

  const body = bytesToBase64Url(packed);
  const prefix = isPlaylist ? TOKEN_V3 : TOKEN_V2;

  if (payload.publicLabel && payload.publicLabel.trim().length > 0) {
    const labelB64 = bytesToBase64Url(
      encoder.encode(payload.publicLabel.trim().slice(0, 80))
    );
    return `${prefix}.${body}.${labelB64}`;
  }

  return `${prefix}.${body}`;
}

/**
 * Reads only the unencrypted structural metadata (validity, optional public label, & kind)
 * without revealing the encrypted Drive file IDs or titles. Supports v3, v2, and legacy v1.
 */
export function inspectTokenEnvelope(token: string): {
  valid: boolean;
  publicLabel: string | null;
  isPlaylist: boolean;
} {
  try {
    const trimmed = token.trim();
    const parts = trimmed.split('.');

    if (
      (parts[0] === TOKEN_V2 || parts[0] === TOKEN_V3) &&
      (parts.length === 2 || parts.length === 3)
    ) {
      const packed = base64UrlToBytes(parts[1]);
      // Minimum length: salt(12) + iv(12) + GCM tag(16) + minimal plaintext(~16)
      if (packed.byteLength < SALT_BYTES_V2 + IV_BYTES + 24) {
        return { valid: false, publicLabel: null, isPlaylist: false };
      }
      let label: string | null = null;
      if (parts.length === 3 && parts[2].length > 0) {
        label = new TextDecoder().decode(base64UrlToBytes(parts[2])).trim().slice(0, 80) || null;
      }
      return { valid: true, publicLabel: label, isPlaylist: parts[0] === TOKEN_V3 };
    }

    if (parts[0] === TOKEN_V1 && parts.length === 2) {
      const decoded = new TextDecoder().decode(base64UrlToBytes(parts[1]));
      const env = JSON.parse(decoded) as Partial<TokenEnvelopeV1>;
      if (
        typeof env.s !== 'string' ||
        typeof env.iv !== 'string' ||
        typeof env.c !== 'string' ||
        env.s.length < 8 ||
        env.iv.length < 8 ||
        env.c.length < 16
      ) {
        return { valid: false, publicLabel: null, isPlaylist: false };
      }
      const label =
        typeof env.p === 'string' && env.p.trim().length > 0
          ? env.p.trim().slice(0, 80)
          : null;
      return { valid: true, publicLabel: label, isPlaylist: false };
    }

    return { valid: false, publicLabel: null, isPlaylist: false };
  } catch {
    return { valid: false, publicLabel: null, isPlaylist: false };
  }
}

export type DecryptResult =
  | { ok: true; payload: EncryptedVideoPayload }
  | { ok: false; reason: 'invalid_token' | 'wrong_pin' | 'expired'; expiresAt?: string };

/**
 * Decrypts a viewer token (v2 compact or legacy v1) using the entered PIN.
 */
export async function decryptVideoPayload(
  token: string,
  pin: string
): Promise<DecryptResult> {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    return { ok: false, reason: 'invalid_token' };
  }

  const trimmed = token.trim();
  const parts = trimmed.split('.');

  // Compact v2 (single video) and v3 (ordered playlist) formats
  if (
    (parts[0] === TOKEN_V2 || parts[0] === TOKEN_V3) &&
    (parts.length === 2 || parts.length === 3)
  ) {
    let packed: Uint8Array;
    try {
      packed = base64UrlToBytes(parts[1]);
      if (packed.byteLength < SALT_BYTES_V2 + IV_BYTES + 24) {
        return { ok: false, reason: 'invalid_token' };
      }
    } catch {
      return { ok: false, reason: 'invalid_token' };
    }

    try {
      const salt = packed.slice(0, SALT_BYTES_V2);
      const iv = packed.slice(SALT_BYTES_V2, SALT_BYTES_V2 + IV_BYTES);
      const ciphertext = packed.slice(SALT_BYTES_V2 + IV_BYTES);
      const key = await deriveAesKey(pin.trim(), salt, PBKDF2_ITERATIONS, ['decrypt']);

      const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: toArrayBuffer(iv) },
        key,
        toArrayBuffer(ciphertext)
      );

      const decodedText = new TextDecoder().decode(decryptedBuffer);
      const unpacked =
        parts[0] === TOKEN_V3
          ? unpackPlaylistPayload(decodedText)
          : unpackCompactPayload(decodedText);
      if (!unpacked) {
        return { ok: false, reason: 'invalid_token' };
      }

      if (unpacked.expiresAt) {
        const expiryTime = Date.parse(unpacked.expiresAt);
        if (!Number.isNaN(expiryTime) && Date.now() > expiryTime) {
          return { ok: false, reason: 'expired', expiresAt: unpacked.expiresAt };
        }
      }

      return { ok: true, payload: unpacked };
    } catch {
      return { ok: false, reason: 'wrong_pin' };
    }
  }

  // Legacy v1 format
  if (parts[0] === TOKEN_V1 && parts.length === 2) {
    let env: TokenEnvelopeV1;
    try {
      const decoded = new TextDecoder().decode(base64UrlToBytes(parts[1]));
      env = JSON.parse(decoded) as TokenEnvelopeV1;
      if (
        typeof env.s !== 'string' ||
        typeof env.iv !== 'string' ||
        typeof env.c !== 'string'
      ) {
        return { ok: false, reason: 'invalid_token' };
      }
    } catch {
      return { ok: false, reason: 'invalid_token' };
    }

    const iterations =
      typeof env.it === 'number' && env.it >= 50000 && env.it <= 500000
        ? env.it
        : PBKDF2_ITERATIONS;

    try {
      const salt = base64UrlToBytes(env.s);
      const iv = base64UrlToBytes(env.iv);
      const ciphertext = base64UrlToBytes(env.c);
      const key = await deriveAesKey(pin.trim(), salt, iterations, ['decrypt']);

      const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: toArrayBuffer(iv) },
        key,
        toArrayBuffer(ciphertext)
      );

      const parsed = JSON.parse(
        new TextDecoder().decode(decryptedBuffer)
      ) as Partial<EncryptedVideoPayload>;
      if (
        !parsed ||
        typeof parsed.fileId !== 'string' ||
        !DRIVE_FILE_ID_REGEX.test(parsed.fileId) ||
        typeof parsed.title !== 'string'
      ) {
        return { ok: false, reason: 'invalid_token' };
      }

      if (parsed.expiresAt && typeof parsed.expiresAt === 'string') {
        const expiryTime = Date.parse(parsed.expiresAt);
        if (!Number.isNaN(expiryTime) && Date.now() > expiryTime) {
          return { ok: false, reason: 'expired', expiresAt: parsed.expiresAt };
        }
      }

      return {
        ok: true,
        payload: {
          fileId: parsed.fileId,
          title: parsed.title.slice(0, 140),
          note: typeof parsed.note === 'string' ? parsed.note.slice(0, 400) : undefined,
          watermark: typeof parsed.watermark === 'string' ? parsed.watermark.slice(0, 80) : undefined,
          expiresAt: typeof parsed.expiresAt === 'string' ? parsed.expiresAt : null,
          createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
          publicLabel: typeof parsed.publicLabel === 'string' ? parsed.publicLabel.slice(0, 80) : undefined,
        },
      };
    } catch {
      return { ok: false, reason: 'wrong_pin' };
    }
  }

  return { ok: false, reason: 'invalid_token' };
}

/**
 * Hashes the optional local Admin Studio passcode using PBKDF2-SHA256.
 */
export async function hashAdminPasscode(passcode: string): Promise<AdminPasscodeRecord> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES_ADMIN));
  const encoder = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(passcode.trim()),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );

  return {
    salt: bytesToBase64Url(salt),
    hash: bytesToBase64Url(new Uint8Array(bits)),
    iterations: PBKDF2_ITERATIONS,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Verifies an entered Admin Studio passcode against the stored PBKDF2-SHA256 hash.
 */
export async function verifyAdminPasscode(
  passcode: string,
  record: AdminPasscodeRecord
): Promise<boolean> {
  try {
    const salt = base64UrlToBytes(record.salt);
    const expected = base64UrlToBytes(record.hash);
    const encoder = new TextEncoder();
    const baseKey = await globalThis.crypto.subtle.importKey(
      'raw',
      encoder.encode(passcode.trim()),
      'PBKDF2',
      false,
      ['deriveBits']
    );

    const bits = await globalThis.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: toArrayBuffer(salt),
        iterations: record.iterations || PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      baseKey,
      256
    );

    const actual = new Uint8Array(bits);
    if (actual.length !== expected.length) return false;

    let diff = 0;
    for (let i = 0; i < actual.length; i++) {
      diff |= actual[i] ^ expected[i];
    }
    return diff === 0;
  } catch {
    return false;
  }
}
