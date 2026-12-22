import { LinkStatus, SharedVideoLink } from '../types';

function cleanExtractedToken(raw: string): string {
  return raw.trim().replace(/[,;)\]]+$/, '');
}

/**
 * Extracts a viewer token from the current URL query (?v=...) or hash (#v=...).
 */
export function getViewerTokenFromLocation(): string | null {
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const fromQuery = searchParams.get('v');
    if (fromQuery && fromQuery.trim().length > 0) {
      return cleanExtractedToken(fromQuery);
    }

    const hash = window.location.hash.replace(/^#/, '');
    if (hash) {
      const hashParams = new URLSearchParams(hash);
      const fromHash = hashParams.get('v');
      if (fromHash && fromHash.trim().length > 0) {
        return cleanExtractedToken(fromHash);
      }
      if (hash.startsWith('v1.') || hash.startsWith('v2.') || hash.startsWith('v3.')) {
        return cleanExtractedToken(hash);
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Builds the shareable viewer link using the current origin & pathname.
 */
export function buildViewerShareUrl(token: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const url = new URL(base);
  url.searchParams.set('v', token);
  return url.toString();
}

export function getLinkStatus(expiresAt: string | null): LinkStatus {
  if (!expiresAt) return 'active';
  const expiry = Date.parse(expiresAt);
  if (Number.isNaN(expiry)) return 'active';
  const remaining = expiry - Date.now();
  if (remaining <= 0) return 'expired';
  if (remaining <= 1000 * 60 * 60 * 24 * 2) return 'expiring';
  return 'active';
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'No expiry';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'No expiry';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  }).format(date);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'No expiry';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'No expiry';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatInviteMessage(
  link: SharedVideoLink,
  language: 'taglish' | 'english',
  includePin = true
): string {
  const url = buildViewerShareUrl(link.token);
  const expiryLine = link.expiresAt
    ? language === 'taglish'
      ? `\nValid hanggang: ${formatDateTime(link.expiresAt)}`
      : `\nExpires: ${formatDateTime(link.expiresAt)}`
    : '';
  const pinLine =
    includePin && link.pin
      ? `\nPIN Code: ${link.pin}`
      : includePin
      ? language === 'taglish'
        ? '\nPIN Code: [Ilagay ang PIN na ibinigay]'
        : '\nPIN Code: [Enter the PIN shared separately]'
      : '';

  if (language === 'taglish') {
    return `Heto yung private video link para sa "${link.title}":\n${url}${pinLine}${expiryLine}\n\nBuksan ang link at ilagay ang PIN code para mapanood ang video.`;
  }

  return `Here is your private video link for "${link.title}":\n${url}${pinLine}${expiryLine}\n\nOpen the link and enter the PIN code to watch.`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}
