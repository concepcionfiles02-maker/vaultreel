import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock,
  Eye,
  EyeOff,
  ArrowLeft,
  AlertCircle,
  Clock,
  ShieldCheck,
  Loader2,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  ListVideo,
  Play,
} from 'lucide-react';
import { decryptVideoPayload, inspectTokenEnvelope } from '../lib/crypto';
import { buildSafeDriveEmbedUrl } from '../lib/drive';
import { formatDateTime } from '../lib/shareUrl';
import { EncryptedVideoPayload } from '../types';

interface ViewerGateProps {
  token: string;
  previewMode?: boolean;
  onExitPreview?: () => void;
}

const MAX_ATTEMPTS_BEFORE_COOLDOWN = 5;

const WATERMARK_POSITIONS = [
  'top-4 left-4',
  'top-16 right-6',
  'bottom-16 left-5',
  'bottom-16 right-6',
  'top-1/3 left-1/4',
  'top-1/2 right-1/4',
] as const;

function getAttemptStorageKey(token: string): string {
  return `vaultreel_att_${token.slice(-16)}`;
}

function readCooldownState(token: string): { attempts: number; lockedUntil: number } {
  try {
    const raw = sessionStorage.getItem(getAttemptStorageKey(token));
    if (!raw) return { attempts: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as { attempts?: number; lockedUntil?: number };
    return {
      attempts: typeof parsed.attempts === 'number' ? parsed.attempts : 0,
      lockedUntil: typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0,
    };
  } catch {
    return { attempts: 0, lockedUntil: 0 };
  }
}

function saveCooldownState(token: string, attempts: number, lockedUntil: number): void {
  try {
    sessionStorage.setItem(
      getAttemptStorageKey(token),
      JSON.stringify({ attempts, lockedUntil })
    );
  } catch {
    // Ignore storage issues
  }
}

export function ViewerGate({
  token,
  previewMode = false,
  onExitPreview,
}: ViewerGateProps) {
  const envelopeInfo = useMemo(() => inspectTokenEnvelope(token), [token]);

  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expiredAt, setExpiredAt] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<EncryptedVideoPayload | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [privacyShieldReason, setPrivacyShieldReason] = useState<string | null>(null);
  const [watermarkPosIdx, setWatermarkPosIdx] = useState(0);
  const [watermarkVisible, setWatermarkVisible] = useState(true);
  const [unlockedAtLabel, setUnlockedAtLabel] = useState('');
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const shortcutTimerRef = useRef<number | null>(null);

  const [attempts, setAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [activePlaylistIndex, setActivePlaylistIndex] = useState(0);

  useEffect(() => {
    const stored = readCooldownState(token);
    setAttempts(stored.attempts);
    setLockedUntil(stored.lockedUntil);
    setUnlocked(null);
    setActivePlaylistIndex(0);
    setErrorMsg(null);
    setExpiredAt(null);
    setPin('');
  }, [token]);

  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (now >= lockedUntil) {
        window.clearInterval(interval);
      }
    }, 500);
    return () => window.clearInterval(interval);
  }, [lockedUntil]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === playerContainerRef.current);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Rotate watermark smoothly across positions every 7 seconds while unlocked
  useEffect(() => {
    if (!unlocked) return;
    setUnlockedAtLabel(
      new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date())
    );
    const interval = window.setInterval(() => {
      setWatermarkVisible(false);
      window.setTimeout(() => {
        setWatermarkPosIdx((prev) => (prev + 1) % WATERMARK_POSITIONS.length);
        setWatermarkVisible(true);
      }, 350);
    }, 7000);
    return () => window.clearInterval(interval);
  }, [unlocked]);

  // Privacy blackout shield: blur/hide video when switching tabs/apps or pressing capture shortcuts
  useEffect(() => {
    if (!unlocked) {
      setPrivacyShieldReason(null);
      return;
    }

    const triggerTemporaryShield = (reason: string, durationMs = 3000) => {
      setPrivacyShieldReason(reason);
      if (shortcutTimerRef.current) {
        window.clearTimeout(shortcutTimerRef.current);
      }
      shortcutTimerRef.current = window.setTimeout(() => {
        setPrivacyShieldReason(null);
        shortcutTimerRef.current = null;
      }, durationMs);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setPrivacyShieldReason('Paused for privacy while you are away from this tab.');
      } else {
        setPrivacyShieldReason(null);
      }
    };

    const handleWindowBlur = () => {
      // Do NOT trigger shield when focus simply moved into the Google Drive video iframe
      if (document.activeElement === iframeRef.current) return;
      setPrivacyShieldReason('Video hidden while this window is inactive.');
    };

    const handleWindowFocus = () => {
      setPrivacyShieldReason(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if (key === 'printscreen') {
        triggerTemporaryShield('Screen capture is discouraged for private viewing.');
        try {
          void navigator.clipboard.writeText('');
        } catch {
          // Ignore clipboard permission errors
        }
        return;
      }

      if (mod && (key === 'p' || key === 's')) {
        e.preventDefault();
        triggerTemporaryShield('Saving and printing are disabled for this video.');
        return;
      }

      if ((mod && e.shiftKey && (key === 's' || key === 'i' || key === 'c' || key === 'j')) || key === 'f12') {
        e.preventDefault();
        triggerTemporaryShield('Private viewing mode active.');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyDown);
      if (shortcutTimerRef.current) {
        window.clearTimeout(shortcutTimerRef.current);
      }
    };
  }, [unlocked]);

  const remainingCooldownSec = Math.max(0, Math.ceil((lockedUntil - nowTick) / 1000));
  const isCoolingDown = remainingCooldownSec > 0;

  const playlist =
    unlocked?.playlist && unlocked.playlist.length >= 2 ? unlocked.playlist : null;
  const safePlaylistIndex = playlist
    ? Math.min(Math.max(activePlaylistIndex, 0), playlist.length - 1)
    : 0;
  const activeVideo = playlist ? playlist[safePlaylistIndex] : null;
  const activeFileId = activeVideo?.fileId ?? unlocked?.fileId ?? null;
  const embedUrl = activeFileId ? buildSafeDriveEmbedUrl(activeFileId) : null;

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!envelopeInfo.valid || isCoolingDown || isUnlocking) return;

    const trimmedPin = pin.trim();
    if (trimmedPin.length < 4) {
      setErrorMsg('Please enter the PIN code provided by the admin.');
      return;
    }

    setIsUnlocking(true);
    setErrorMsg(null);

    try {
      const result = await decryptVideoPayload(token, trimmedPin);
      if (result.ok) {
        setUnlocked(result.payload);
        setAttempts(0);
        setLockedUntil(0);
        saveCooldownState(token, 0, 0);
        setPin('');
        return;
      }

      if (result.reason === 'expired') {
        setExpiredAt(result.expiresAt || null);
        setErrorMsg('This viewer link has expired and can no longer be opened.');
        return;
      }

      if (result.reason === 'invalid_token') {
        setErrorMsg('This viewer link appears incomplete or invalid.');
        return;
      }

      const nextAttempts = attempts + 1;
      setAttempts(nextAttempts);
      if (nextAttempts >= MAX_ATTEMPTS_BEFORE_COOLDOWN) {
        const cooldownMs = nextAttempts >= 8 ? 60000 : 30000;
        const until = Date.now() + cooldownMs;
        setLockedUntil(until);
        setNowTick(Date.now());
        saveCooldownState(token, nextAttempts, until);
        setErrorMsg(
          `Too many incorrect attempts. Please wait ${cooldownMs / 1000} seconds before trying again.`
        );
      } else {
        saveCooldownState(token, nextAttempts, 0);
        const left = MAX_ATTEMPTS_BEFORE_COOLDOWN - nextAttempts;
        setErrorMsg(
          `Incorrect PIN code. ${left} ${left === 1 ? 'attempt' : 'attempts'} left before temporary pause.`
        );
      }
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleToggleFullscreen = async () => {
    const container = playerContainerRef.current as (HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    }) | null;
    if (!container) return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    try {
      if (doc.fullscreenElement === container || doc.webkitFullscreenElement === container) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        try {
          (screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.();
        } catch {
          // Ignore if unsupported
        }
      } else {
        if (container.requestFullscreen) {
          await container.requestFullscreen();
        } else if (container.webkitRequestFullscreen) {
          await container.webkitRequestFullscreen();
        }
        try {
          const orient = screen.orientation as ScreenOrientation & {
            lock?: (mode: string) => Promise<void>;
          };
          if (orient?.lock) {
            await orient.lock('landscape');
          }
        } catch {
          // Ignore if browser or device does not allow orientation lock
        }
      }
    } catch {
      // Ignore if browser blocks fullscreen API (e.g. older iOS Safari)
    }
  };

  return (
    <div className="min-h-screen bg-navy-50 text-slate-800 flex flex-col">
      {/* Preview-only bar shown strictly when admin tests the link inside the studio */}
      {previewMode && onExitPreview && (
        <div className="border-b border-navy-200 bg-navy-100/90 px-6 py-2.5">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <span className="text-xs font-medium text-navy-900">
              Admin Preview Mode — this is what viewers see when opening your link
            </span>
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex items-center gap-1.5 rounded-md border border-navy-300 bg-white px-3 py-1 text-xs font-medium text-navy-800 transition-colors hover:bg-navy-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Admin
            </button>
          </div>
        </div>
      )}

      {/* Clean navy screening header */}
      <header className="border-b border-navy-900 bg-navy-800 text-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-6">
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            VaultReel
          </span>
        </div>
      </header>

      {/* Main Screening Stage */}
      <main className="flex flex-1 items-center justify-center px-6 py-10">
        {!envelopeInfo.valid ? (
          <div className="w-full max-w-md rounded-xl border border-navy-200 bg-white p-8 text-center shadow-sm animate-vault-in">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="font-display text-xl font-semibold text-slate-800">
              Invalid viewer link
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              This link appears incomplete or damaged. Please ask the sender to copy and share the full viewer link again.
            </p>
          </div>
        ) : expiredAt ? (
          <div className="w-full max-w-md rounded-xl border border-navy-200 bg-white p-8 text-center shadow-sm animate-vault-in">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <Clock className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="font-display text-xl font-semibold text-slate-800">
              Link expired
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Access to this video ended on {formatDateTime(expiredAt)}. Contact the sender if you need a new viewer link.
            </p>
          </div>
        ) : !unlocked ? (
          <div className="w-full max-w-md rounded-xl border border-navy-200 bg-white p-8 shadow-sm animate-vault-in">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>

            <h1 className="mt-5 font-display text-2xl font-semibold tracking-tight text-slate-900 text-balance">
              {envelopeInfo.publicLabel || 'Private video screening'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Enter the PIN code provided by the admin to unlock and watch this video.
            </p>

            <form onSubmit={handleUnlock} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="viewer-pin-input"
                  className="block text-xs font-medium text-slate-700 mb-2"
                >
                  PIN Code
                </label>
                <div className="relative">
                  <input
                    id="viewer-pin-input"
                    type={showPin ? 'text' : 'password'}
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value);
                      if (errorMsg && !isCoolingDown) setErrorMsg(null);
                    }}
                    placeholder="Enter PIN code"
                    autoFocus
                    autoComplete="off"
                    disabled={isCoolingDown || isUnlocking}
                    className="h-12 w-full rounded-lg border border-navy-200 bg-navy-50/50 px-4 pr-11 font-mono text-base tracking-[0.2em] text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-navy-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-500/20 disabled:opacity-50 tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    aria-label={showPin ? 'Hide PIN code' : 'Show PIN code'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-2 text-slate-400 hover:text-navy-700 transition-colors cursor-pointer"
                  >
                    {showPin ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <span>
                    {isCoolingDown
                      ? `Too many incorrect attempts. Try again in ${remainingCooldownSec}s.`
                      : errorMsg}
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={isCoolingDown || isUnlocking || pin.trim().length < 4}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-navy-700 px-5 text-sm font-medium text-white transition-colors hover:bg-navy-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isUnlocking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Unlocking…
                  </>
                ) : isCoolingDown ? (
                  `Wait ${remainingCooldownSec}s`
                ) : (
                  'Unlock Video'
                )}
              </button>
            </form>

            <div className="mt-6 border-t border-navy-100 pt-4 flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-navy-700" aria-hidden="true" />
              <span>Encrypted link — only this single video is accessible.</span>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-5xl animate-vault-in">
            {/* Title & controls (Fullscreen only for single video; Prev/Next/Fullscreen for playlists) */}
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 truncate">
                  {activeVideo ? activeVideo.title : unlocked.title}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {playlist ? (
                    <span className="font-medium text-navy-700 tabular-nums">
                      {safePlaylistIndex + 1} of {playlist.length} · {unlocked.title}
                    </span>
                  ) : (
                    <span>Private viewing</span>
                  )}
                  {unlocked.expiresAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Expires {formatDateTime(unlocked.expiresAt)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                {playlist && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setActivePlaylistIndex((prev) => Math.max(0, prev - 1))
                      }
                      disabled={safePlaylistIndex === 0}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-navy-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-navy-50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      Prev
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActivePlaylistIndex((prev) =>
                          Math.min(playlist.length - 1, prev + 1)
                        )
                      }
                      disabled={safePlaylistIndex >= playlist.length - 1}
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-navy-800 px-3.5 text-xs font-medium text-white transition-colors hover:bg-navy-700 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-700 px-4 text-xs font-medium text-white transition-colors hover:bg-navy-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Exit Fullscreen
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Fullscreen
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Video Player Frame */}
            <div
              ref={playerContainerRef}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
              className="relative aspect-video w-full overflow-hidden rounded-xl border border-navy-200 bg-black shadow-md select-none"
            >
              {embedUrl ? (
                <iframe
                  key={activeFileId || 'player'}
                  ref={iframeRef}
                  src={embedUrl}
                  title={activeVideo ? activeVideo.title : unlocked.title}
                  className={`h-full w-full border-0 transition-opacity duration-150 ${
                    privacyShieldReason ? 'opacity-0 pointer-events-none' : 'opacity-100'
                  }`}
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                  allowFullScreen
                  sandbox="allow-scripts allow-same-origin allow-presentation allow-forms"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-sm text-slate-300">
                  Unable to load video player.
                </div>
              )}

              {/* Cover & block Google Drive's top-right pop-out button */}
              {embedUrl && !privacyShieldReason && (
                <div
                  title="Private viewing only"
                  onClick={(e) => e.stopPropagation()}
                  className="pointer-events-auto absolute top-0 right-0 flex h-14 w-16 items-start justify-end bg-gradient-to-bl from-neutral-950 via-neutral-950/95 to-transparent p-2.5"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-neutral-950 text-navy-200">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </div>
              )}

              {/* Dynamic moving viewer watermark (with timestamp for leak tracing) */}
              {unlocked.watermark && unlocked.watermark.trim().length > 0 && !privacyShieldReason && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none select-none absolute z-10 rounded bg-black/30 px-2.5 py-1 font-mono text-[11px] tracking-wider text-white/60 transition-opacity duration-300 ${
                    WATERMARK_POSITIONS[watermarkPosIdx]
                  } ${watermarkVisible ? 'opacity-100' : 'opacity-0'}`}
                >
                  <span>{unlocked.watermark}</span>
                  {unlockedAtLabel && (
                    <span className="ml-2 text-white/40">{unlockedAtLabel}</span>
                  )}
                </div>
              )}

              {/* Privacy Blackout Shield (tab switch, app switch, or capture shortcut) */}
              {privacyShieldReason && (
                <div
                  onClick={() => setPrivacyShieldReason(null)}
                  className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-navy-950 px-6 text-center text-white cursor-pointer"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-navy-800 text-navy-200">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-white">
                    {privacyShieldReason}
                  </p>
                  <p className="mt-1 text-xs text-navy-200">
                    Return to this window or click here to resume viewing.
                  </p>
                </div>
              )}
            </div>

            {/* Sequential Playlist Queue */}
            {playlist && (
              <section className="mt-5 overflow-hidden rounded-xl border border-navy-200 bg-white">
                <div className="flex items-center justify-between gap-3 border-b border-navy-100 bg-navy-50/70 px-5 py-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
                    <ListVideo className="h-4 w-4 text-navy-700" aria-hidden="true" />
                    <span>Playlist order ({playlist.length} videos)</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Tap Next or any video to play in order
                  </span>
                </div>
                <ol className="divide-y divide-navy-100">
                  {playlist.map((item, idx) => {
                    const isCurrent = idx === safePlaylistIndex;
                    return (
                      <li key={`${item.fileId}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => setActivePlaylistIndex(idx)}
                          className={`flex w-full items-center gap-3 px-5 py-3 text-left transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-navy-50 text-navy-900'
                              : 'bg-white text-slate-700 hover:bg-navy-50/50'
                          }`}
                        >
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-semibold tabular-nums ${
                              isCurrent
                                ? 'bg-navy-800 text-white'
                                : 'bg-navy-100 text-navy-700'
                            }`}
                          >
                            {isCurrent ? (
                              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                            ) : (
                              String(idx + 1).padStart(2, '0')
                            )}
                          </span>
                          <span
                            className={`min-w-0 flex-1 truncate text-sm ${
                              isCurrent ? 'font-semibold text-navy-900' : 'font-medium'
                            }`}
                          >
                            {item.title}
                          </span>
                          {isCurrent && (
                            <span className="text-[11px] font-medium text-navy-700 whitespace-nowrap shrink-0">
                              Playing
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}

            {/* Optional note from admin */}
            {unlocked.note && unlocked.note.trim().length > 0 && (
              <div className="mt-5 rounded-lg border border-navy-200 bg-white px-5 py-4">
                <p className="text-xs font-medium text-navy-700">Note from sender</p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                  {unlocked.note}
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
