import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Shuffle,
  Lock,
  ExternalLink,
  ArrowLeft,
  Loader2,
  Copy,
  Check,
  Play,
  QrCode,
} from 'lucide-react';
import {
  AdminSettings,
  DriveVideoFile,
  ExpirationPreset,
  SharedVideoLink,
} from '../types';
import { buildSafeDriveViewUrl, parseDriveUrl } from '../lib/drive';
import { isSharedAnyoneWithLink } from '../lib/driveApi';
import {
  encryptVideoPayload,
  generateId,
  generateSecurePin,
} from '../lib/crypto';
import {
  buildViewerShareUrl,
  copyToClipboard,
  formatInviteMessage,
} from '../lib/shareUrl';

interface CreateLinkPanelProps {
  selectedDriveVideo: DriveVideoFile | null;
  settings: AdminSettings;
  onClearSelected: () => void;
  onLinkCreated: (link: SharedVideoLink) => void;
  onPreviewToken: (token: string) => void;
  onOpenShareModal: (link: SharedVideoLink) => void;
  onBackToDrive: () => void;
}

function computeExpiryIso(preset: ExpirationPreset, customValue: string): string | null {
  const now = Date.now();
  if (preset === 'never') return null;
  if (preset === '24h') return new Date(now + 1000 * 60 * 60 * 24).toISOString();
  if (preset === '3d') return new Date(now + 1000 * 60 * 60 * 24 * 3).toISOString();
  if (preset === '7d') return new Date(now + 1000 * 60 * 60 * 24 * 7).toISOString();
  if (preset === '30d') return new Date(now + 1000 * 60 * 60 * 24 * 30).toISOString();
  if (preset === 'custom' && customValue) {
    const parsed = new Date(customValue);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return null;
}

export function CreateLinkPanel({
  selectedDriveVideo,
  settings,
  onClearSelected,
  onLinkCreated,
  onPreviewToken,
  onOpenShareModal,
  onBackToDrive,
}: CreateLinkPanelProps) {
  const [driveUrl, setDriveUrl] = useState('');
  const [title, setTitle] = useState('');
  const [pin, setPin] = useState(() => generateSecurePin(6));
  const [publicLabel, setPublicLabel] = useState('');
  const [note, setNote] = useState('');
  const [watermark, setWatermark] = useState('');
  const [expiryPreset, setExpiryPreset] = useState<ExpirationPreset>('never');
  const [customExpiry, setCustomExpiry] = useState('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<SharedVideoLink | null>(null);
  const [copiedKey, setCopiedKey] = useState<'url' | 'msg' | null>(null);
  const [copyFailedMsg, setCopyFailedMsg] = useState<string | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const isDevPreviewOrigin =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  useEffect(() => {
    if (selectedDriveVideo) {
      setDriveUrl(
        selectedDriveVideo.webViewLink ||
          `https://drive.google.com/file/d/${selectedDriveVideo.id}/view?usp=sharing`
      );
      const strippedTitle = selectedDriveVideo.name.replace(/\.[^/.]+$/, '').trim();
      setTitle(strippedTitle || selectedDriveVideo.name);
      setCreatedLink(null);
      setFormError(null);
      setCopyFailedMsg(null);
    }
  }, [selectedDriveVideo]);

  const parsedDrive = useMemo(() => parseDriveUrl(driveUrl), [driveUrl]);

  const driveSharingWarning = useMemo(() => {
    if (!selectedDriveVideo) return false;
    if (!parsedDrive.ok || parsedDrive.fileId !== selectedDriveVideo.id) return false;
    return !isSharedAnyoneWithLink(selectedDriveVideo);
  }, [selectedDriveVideo, parsedDrive]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!parsedDrive.ok || !parsedDrive.fileId) {
      setFormError(parsedDrive.error || 'Please paste a valid Google Drive video link.');
      return;
    }

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Enter a video title for your viewer link.');
      return;
    }

    const cleanPin = pin.trim();
    if (cleanPin.length < 4 || cleanPin.length > 24) {
      setFormError('PIN code must be between 4 and 24 characters.');
      return;
    }

    if (expiryPreset === 'custom') {
      if (!customExpiry) {
        setFormError('Choose a custom expiration date and time.');
        return;
      }
      const parsedDate = new Date(customExpiry);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
        setFormError('Custom expiration date must be in the future.');
        return;
      }
    }

    setIsGenerating(true);
    try {
      const createdAt = new Date().toISOString();
      const expiresAt = computeExpiryIso(expiryPreset, customExpiry);

      const token = await encryptVideoPayload(
        {
          fileId: parsedDrive.fileId,
          title: cleanTitle.slice(0, 140),
          note: note.trim().slice(0, 400) || undefined,
          watermark: watermark.trim().slice(0, 80) || undefined,
          publicLabel: publicLabel.trim().slice(0, 80) || undefined,
          expiresAt,
          createdAt,
        },
        cleanPin
      );

      const newLink: SharedVideoLink = {
        id: generateId('lnk'),
        fileId: parsedDrive.fileId,
        title: cleanTitle.slice(0, 140),
        note: note.trim().slice(0, 400),
        watermark: watermark.trim().slice(0, 80),
        publicLabel: publicLabel.trim().slice(0, 80),
        token,
        pin: settings.rememberPins ? cleanPin : undefined,
        pinLength: cleanPin.length,
        createdAt,
        expiresAt,
        sourceUrl: parsedDrive.canonicalUrl || driveUrl.trim(),
      };

      onLinkCreated(newLink);
      setCreatedLink(newLink);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to encrypt viewer link. Try again.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async (key: 'url' | 'msg', text: string) => {
    setCopyFailedMsg(null);
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    } else {
      if (key === 'url' && urlInputRef.current) {
        urlInputRef.current.select();
      }
      setCopyFailedMsg('Automatic copy was blocked by your browser. Tap the link box and press Copy (or Ctrl+C).');
    }
  };

  const handleCreateAnother = () => {
    setCreatedLink(null);
    setDriveUrl('');
    setTitle('');
    setNote('');
    setWatermark('');
    setPublicLabel('');
    setPin(generateSecurePin(6));
    setExpiryPreset('never');
    setCustomExpiry('');
    onClearSelected();
  };

  const safeDriveViewUrl = parsedDrive.fileId
    ? buildSafeDriveViewUrl(parsedDrive.fileId)
    : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 animate-vault-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Create PIN-protected link
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            The Drive file ID stays encrypted inside the link until the viewer enters your PIN.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToDrive}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Browse Drive
        </button>
      </div>

      {/* Created Link Result */}
      {createdLink ? (
        <div className="rounded-xl border border-navy-200/80 bg-white p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Viewer link is ready
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                Send this link and the PIN code to your viewer. It works anytime even when this page is closed.
              </p>
            </div>
          </div>

          {isDevPreviewOrigin && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                You generated this link inside the private Preview URL (<code className="font-mono">ais-dev-</code>). Open your <strong>Published App URL</strong> first before creating links so viewers can open them on their phones.
              </span>
            </div>
          )}

          <div className="space-y-3 border-t border-navy-100 pt-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Viewer Link
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  ref={(el) => {
                    urlInputRef.current = el;
                  }}
                  value={buildViewerShareUrl(createdLink.token)}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-10 flex-1 rounded-lg border border-navy-200/80 bg-navy-50/70 px-3 font-mono text-xs text-slate-700"
                />
                <button
                  type="button"
                  onClick={() =>
                    handleCopy('url', buildViewerShareUrl(createdLink.token))
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-navy-700 px-4 text-xs font-medium text-white hover:bg-navy-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedKey === 'url' ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy Link
                    </>
                  )}
                </button>
              </div>
              {copyFailedMsg && (
                <p className="mt-1.5 text-xs text-amber-700">{copyFailedMsg}</p>
              )}
            </div>

            <div className="rounded-lg border border-navy-200/80 bg-navy-50/70 px-4 py-3 flex items-center justify-between">
              <span className="text-xs text-slate-600">PIN Code</span>
              <span className="font-mono text-base font-semibold tracking-[0.18em] text-slate-900 tabular-nums">
                {pin.trim()}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                handleCopy(
                  'msg',
                  formatInviteMessage(
                    { ...createdLink, pin: pin.trim() },
                    settings.messageLanguage,
                    true
                  )
                )
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {copiedKey === 'msg' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  Message Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy {settings.messageLanguage === 'taglish' ? 'Taglish' : 'English'} Invite
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onOpenShareModal({ ...createdLink, pin: pin.trim() })}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              QR Code
            </button>

            <button
              type="button"
              onClick={() => onPreviewToken(createdLink.token)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-600 px-3.5 text-xs font-medium text-white hover:bg-navy-700 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Test Viewer Gate
            </button>

            <a
              href={buildViewerShareUrl(createdLink.token)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Open Link
            </a>

            <button
              type="button"
              onClick={handleCreateAnother}
              className="ml-auto text-xs font-medium text-navy-700 hover:text-navy-700 cursor-pointer"
            >
              Create another link
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleGenerate}
          noValidate
          className="rounded-xl border border-navy-200/80 bg-white p-6 space-y-5"
        >
          {/* Google Drive Link */}
          <div>
            <label
              htmlFor="drive-url-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Google Drive video link or File ID
            </label>
            <input
              id="drive-url-input"
              type="text"
              value={driveUrl}
              onChange={(e) => setDriveUrl(e.target.value)}
              placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
              className="h-10 w-full rounded-lg border border-navy-200/80 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
            />

            {driveUrl.trim().length > 0 && (
              <div className="mt-2 flex items-center justify-between gap-3 text-xs">
                {parsedDrive.ok ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Valid video ID detected:{' '}
                    <code className="font-mono text-[11px]">{parsedDrive.fileId}</code>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-red-700">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {parsedDrive.error}
                  </span>
                )}

                {safeDriveViewUrl && (
                  <a
                    href={safeDriveViewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    Open in Drive
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}

            {driveSharingWarning && safeDriveViewUrl && (
              <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <span className="font-medium">Heads up: this Drive file is currently Restricted.</span>{' '}
                  Set its Google Drive sharing access to <span className="font-medium">Anyone with the link → Viewer</span> so viewers can play it without needing your approval or keeping your admin page open.{' '}
                  <a
                    href={safeDriveViewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium underline underline-offset-2 hover:text-amber-950"
                  >
                    Change sharing in Drive
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Title & PIN */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="video-title-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Video title (shown after unlock)
              </label>
              <input
                id="video-title-input"
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Client Draft — Final Cut"
                className="h-10 w-full rounded-lg border border-navy-200/80 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="admin-pin-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Viewer PIN code (4–24 characters)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="admin-pin-input"
                  type="text"
                  maxLength={24}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter custom PIN"
                  className="h-10 flex-1 rounded-lg border border-navy-200/80 bg-white px-3 font-mono text-sm tracking-[0.14em] text-slate-900 tabular-nums focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
                />
                <button
                  type="button"
                  onClick={() => setPin(generateSecurePin(6))}
                  title="Generate random 6-digit PIN"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-navy-50/70 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate
                </button>
              </div>
            </div>
          </div>

          {/* Expiration */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Link expiration (optional)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'never', label: 'No expiry' },
                  { id: '24h', label: '24 hours' },
                  { id: '3d', label: '3 days' },
                  { id: '7d', label: '7 days' },
                  { id: '30d', label: '30 days' },
                  { id: 'custom', label: 'Custom date' },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setExpiryPreset(option.id)}
                  className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    expiryPreset === option.id
                      ? 'border-navy-600 bg-navy-50 text-navy-800'
                      : 'border-navy-200/80 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {expiryPreset === 'custom' && (
              <input
                type="datetime-local"
                value={customExpiry}
                onChange={(e) => setCustomExpiry(e.target.value)}
                className="mt-2.5 h-10 w-full max-w-xs rounded-lg border border-navy-200/80 bg-white px-3 text-sm text-slate-900 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
              />
            )}
          </div>

          {/* Optional fields */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 border-t border-navy-100 pt-5">
            <div>
              <label
                htmlFor="public-label-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Lock screen heading (optional)
              </label>
              <input
                id="public-label-input"
                type="text"
                maxLength={80}
                value={publicLabel}
                onChange={(e) => setPublicLabel(e.target.value)}
                placeholder="Default: Private video screening"
                className="h-10 w-full rounded-lg border border-navy-200/80 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Visible before PIN entry. Leave blank to keep title private.
              </p>
            </div>

            <div>
              <label
                htmlFor="watermark-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Viewer watermark label (optional)
              </label>
              <input
                id="watermark-input"
                type="text"
                maxLength={80}
                value={watermark}
                onChange={(e) => setWatermark(e.target.value)}
                placeholder="e.g. For Juan Dela Cruz"
                className="h-10 w-full rounded-lg border border-navy-200/80 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Moves across the video with a date/time stamp for leak tracing.
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="viewer-note-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Note for viewer (optional)
            </label>
            <textarea
              id="viewer-note-input"
              rows={2}
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional instructions or message shown below the video."
              className="w-full rounded-lg border border-navy-200/80 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
            />
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-navy-100 pt-4">
            <button
              type="submit"
              disabled={isGenerating}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-700 px-5 text-sm font-medium text-white transition-colors hover:bg-navy-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Encrypting…
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Generate PIN Link
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
