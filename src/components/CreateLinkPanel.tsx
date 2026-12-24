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
  ListVideo,
  Plus,
  ArrowUp,
  ArrowDown,
  X,
} from 'lucide-react';
import {
  AdminSettings,
  DriveVideoFile,
  ExpirationPreset,
  PlaylistVideoItem,
  SharedVideoLink,
} from '../types';
import { buildSafeDriveViewUrl, parseDriveUrl } from '../lib/drive';
import { isSharedAnyoneWithLink } from '../lib/driveApi';
import {
  MAX_PLAYLIST_ITEMS,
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
  playlistItems: PlaylistVideoItem[];
  playlistPreset?: {
    title: string;
    folder?: string;
    nonce: number;
  } | null;
  folders: string[];
  settings: AdminSettings;
  onChangePlaylistItems: (next: PlaylistVideoItem[]) => void;
  onClearSelected: () => void;
  onLinkCreated: (link: SharedVideoLink) => void;
  onPreviewToken: (token: string) => void;
  onOpenShareModal: (link: SharedVideoLink) => void;
  onBackToDrive: () => void;
}

type CreateMode = 'single' | 'playlist';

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

function cleanVideoTitle(name: string): string {
  const stripped = name.replace(/\.[^/.]+$/, '').trim();
  return (stripped || name.trim()).slice(0, 100);
}

export function CreateLinkPanel({
  selectedDriveVideo,
  playlistItems,
  playlistPreset,
  folders,
  settings,
  onChangePlaylistItems,
  onClearSelected,
  onLinkCreated,
  onPreviewToken,
  onOpenShareModal,
  onBackToDrive,
}: CreateLinkPanelProps) {
  const [mode, setMode] = useState<CreateMode>(
    !selectedDriveVideo && playlistItems.length > 0 ? 'playlist' : 'single'
  );

  // Single video state
  const [driveUrl, setDriveUrl] = useState('');
  const [title, setTitle] = useState('');

  // Playlist input state
  const [bulkInput, setBulkInput] = useState('');
  const [playlistTitle, setPlaylistTitle] = useState('');
  const [bulkFeedback, setBulkFeedback] = useState<{
    type: 'ok' | 'warn';
    text: string;
  } | null>(null);

  // Shared lock options
  const [pin, setPin] = useState(() => generateSecurePin(6));
  const [publicLabel, setPublicLabel] = useState('');
  const [note, setNote] = useState('');
  const [watermark, setWatermark] = useState('');
  const [folder, setFolder] = useState('');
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
      setMode('single');
      setDriveUrl(
        selectedDriveVideo.webViewLink ||
          `https://drive.google.com/file/d/${selectedDriveVideo.id}/view?usp=sharing`
      );
      setTitle(cleanVideoTitle(selectedDriveVideo.name));
      setCreatedLink(null);
      setFormError(null);
      setCopyFailedMsg(null);
    }
  }, [selectedDriveVideo]);

  useEffect(() => {
    if (!playlistPreset) return;
    setMode('playlist');
    setPlaylistTitle(playlistPreset.title);
    if (playlistPreset.folder) {
      setFolder(playlistPreset.folder);
    }
    setCreatedLink(null);
    setFormError(null);
    setCopyFailedMsg(null);
  }, [playlistPreset]);

  const parsedDrive = useMemo(() => parseDriveUrl(driveUrl), [driveUrl]);

  const driveSharingWarning = useMemo(() => {
    if (mode !== 'single' || !selectedDriveVideo) return false;
    if (!parsedDrive.ok || parsedDrive.fileId !== selectedDriveVideo.id) return false;
    return !isSharedAnyoneWithLink(selectedDriveVideo);
  }, [mode, selectedDriveVideo, parsedDrive]);

  const parseAndAppendLines = (
    rawText: string,
    currentItems: PlaylistVideoItem[]
  ): {
    nextItems: PlaylistVideoItem[];
    addedCount: number;
    skippedInvalid: number;
    skippedDuplicate: number;
    skippedLimit: number;
    remainingLines: string[];
  } => {
    const lines = rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const existingIds = new Set(currentItems.map((item) => item.fileId));
    const nextItems = [...currentItems];
    const remainingLines: string[] = [];
    let addedCount = 0;
    let skippedInvalid = 0;
    let skippedDuplicate = 0;
    let skippedLimit = 0;

    for (const line of lines) {
      let candidateTitle = '';
      let candidateUrl = line;

      const pipeIndex = line.indexOf('|');
      if (pipeIndex > 0) {
        const left = line.slice(0, pipeIndex).trim();
        const right = line.slice(pipeIndex + 1).trim();
        const parsedRight = parseDriveUrl(right);
        if (parsedRight.ok && parsedRight.fileId) {
          candidateTitle = left.slice(0, 100);
          candidateUrl = right;
        }
      }

      const parsed = parseDriveUrl(candidateUrl);
      if (!parsed.ok || !parsed.fileId) {
        skippedInvalid++;
        remainingLines.push(line);
        continue;
      }

      if (existingIds.has(parsed.fileId)) {
        skippedDuplicate++;
        continue;
      }

      if (nextItems.length >= MAX_PLAYLIST_ITEMS) {
        skippedLimit++;
        continue;
      }

      existingIds.add(parsed.fileId);
      nextItems.push({
        fileId: parsed.fileId,
        title: candidateTitle || `Video ${nextItems.length + 1}`,
      });
      addedCount++;
    }

    return {
      nextItems,
      addedCount,
      skippedInvalid,
      skippedDuplicate,
      skippedLimit,
      remainingLines,
    };
  };

  const formatBulkSummary = (result: {
    addedCount: number;
    skippedInvalid: number;
    skippedDuplicate: number;
    skippedLimit: number;
  }) => {
    const parts: string[] = [];
    if (result.addedCount > 0) {
      parts.push(`Added ${result.addedCount} video${result.addedCount === 1 ? '' : 's'}`);
    }
    if (result.skippedDuplicate > 0) {
      parts.push(`${result.skippedDuplicate} duplicate skipped`);
    }
    if (result.skippedInvalid > 0) {
      parts.push(`${result.skippedInvalid} invalid line${result.skippedInvalid === 1 ? '' : 's'} left to fix`);
    }
    if (result.skippedLimit > 0) {
      parts.push(`${result.skippedLimit} over ${MAX_PLAYLIST_ITEMS}-video limit`);
    }
    return {
      type:
        result.addedCount > 0 && result.skippedInvalid === 0 && result.skippedLimit === 0
          ? ('ok' as const)
          : ('warn' as const),
      text: parts.join(' · ') || 'No valid Google Drive links found.',
    };
  };

  const handleAddBulkLinks = () => {
    setFormError(null);
    setBulkFeedback(null);

    if (!bulkInput.trim()) {
      setBulkFeedback({
        type: 'warn',
        text: 'Paste one or more Google Drive video links first (one per line).',
      });
      return;
    }

    const result = parseAndAppendLines(bulkInput, playlistItems);
    if (result.addedCount > 0) {
      onChangePlaylistItems(result.nextItems);
    }
    setBulkInput(result.remainingLines.join('\n'));
    setBulkFeedback(formatBulkSummary(result));
  };

  const handleMovePlaylistItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= playlistItems.length) return;
    const next = [...playlistItems];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChangePlaylistItems(next);
  };

  const handleUpdateItemTitle = (index: number, nextTitle: string) => {
    onChangePlaylistItems(
      playlistItems.map((item, idx) =>
        idx === index ? { ...item, title: nextTitle.slice(0, 100) } : item
      )
    );
  };

  const handleRemovePlaylistItem = (index: number) => {
    onChangePlaylistItems(playlistItems.filter((_, idx) => idx !== index));
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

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

    if (mode === 'single') {
      if (!parsedDrive.ok || !parsedDrive.fileId) {
        setFormError(parsedDrive.error || 'Please paste a valid Google Drive video link.');
        return;
      }

      const cleanTitle = title.trim();
      if (!cleanTitle) {
        setFormError('Enter a video title for your viewer link.');
        return;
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

        const cleanFolder = folder.trim().slice(0, 40) || undefined;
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
          folder: cleanFolder,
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
      return;
    }

    // Playlist mode: auto-parse any links still sitting in the textarea
    let workingItems = playlistItems;
    if (bulkInput.trim()) {
      const flushed = parseAndAppendLines(bulkInput, playlistItems);
      if (flushed.addedCount > 0 || flushed.skippedDuplicate > 0) {
        workingItems = flushed.nextItems;
        onChangePlaylistItems(flushed.nextItems);
        setBulkInput(flushed.remainingLines.join('\n'));
        setBulkFeedback(formatBulkSummary(flushed));
      }
    }

    if (workingItems.length < 2) {
      setFormError('Add at least 2 Google Drive videos to create a sequential playlist link.');
      return;
    }

    const cleanPlaylistTitle = playlistTitle.trim() || 'Video Playlist';
    const normalizedItems: PlaylistVideoItem[] = workingItems.map((item, idx) => ({
      fileId: item.fileId,
      title: (item.title.trim() || `Video ${idx + 1}`).slice(0, 100),
    }));

    setIsGenerating(true);
    try {
      const createdAt = new Date().toISOString();
      const expiresAt = computeExpiryIso(expiryPreset, customExpiry);

      const token = await encryptVideoPayload(
        {
          fileId: normalizedItems[0].fileId,
          title: cleanPlaylistTitle.slice(0, 140),
          playlist: normalizedItems,
          note: note.trim().slice(0, 400) || undefined,
          watermark: watermark.trim().slice(0, 80) || undefined,
          publicLabel: publicLabel.trim().slice(0, 80) || undefined,
          expiresAt,
          createdAt,
        },
        cleanPin
      );

      const cleanFolder = folder.trim().slice(0, 40) || undefined;
      const newLink: SharedVideoLink = {
        id: generateId('pl'),
        fileId: normalizedItems[0].fileId,
        title: cleanPlaylistTitle.slice(0, 140),
        note: note.trim().slice(0, 400),
        watermark: watermark.trim().slice(0, 80),
        publicLabel: publicLabel.trim().slice(0, 80),
        token,
        pin: settings.rememberPins ? cleanPin : undefined,
        pinLength: cleanPin.length,
        createdAt,
        expiresAt,
        sourceUrl: buildSafeDriveViewUrl(normalizedItems[0].fileId) || '',
        playlistCount: normalizedItems.length,
        playlist: normalizedItems,
        folder: cleanFolder,
      };

      onLinkCreated(newLink);
      setCreatedLink(newLink);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to encrypt playlist link. Try again.'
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
      setCopyFailedMsg(
        'Automatic copy was blocked by your browser. Tap the link box and press Copy (or Ctrl+C).'
      );
    }
  };

  const handleCreateAnother = () => {
    setCreatedLink(null);
    setDriveUrl('');
    setTitle('');
    setBulkInput('');
    setPlaylistTitle('');
    onChangePlaylistItems([]);
    setBulkFeedback(null);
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
            Share a single video or an ordered playlist behind one PIN code.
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
                {createdLink.playlistCount
                  ? `Playlist link ready (${createdLink.playlistCount} videos in order)`
                  : 'Viewer link is ready'}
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
              className="ml-auto text-xs font-medium text-navy-700 hover:text-navy-900 cursor-pointer"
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
          {/* Mode Toggle: Single Video vs Video List (Playlist) */}
          <div className="inline-flex items-center gap-1 rounded-lg bg-navy-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('single');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'single'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Single Video
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('playlist');
                setFormError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'playlist'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListVideo className="h-3.5 w-3.5" aria-hidden="true" />
              Video List ({playlistItems.length})
            </button>
          </div>

          {mode === 'single' ? (
            <>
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
            </>
          ) : (
            <div className="space-y-5">
              {/* Bulk list input */}
              <div>
                <label
                  htmlFor="playlist-bulk-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Paste Google Drive links (one per line, up to {MAX_PLAYLIST_ITEMS} videos)
                </label>
                <textarea
                  id="playlist-bulk-input"
                  rows={4}
                  value={bulkInput}
                  onChange={(e) => setBulkInput(e.target.value)}
                  onPaste={(e) => {
                    const text = e.clipboardData.getData('text');
                    if (text && text.trim()) {
                      const combined = bulkInput.trim()
                        ? `${bulkInput}\n${text}`
                        : text;
                      const result = parseAndAppendLines(combined, playlistItems);
                      if (result.addedCount > 0 || result.skippedDuplicate > 0) {
                        e.preventDefault();
                        onChangePlaylistItems(result.nextItems);
                        setBulkInput(result.remainingLines.join('\n'));
                        setFormError(null);
                        setBulkFeedback(formatBulkSummary(result));
                      }
                    }
                  }}
                  placeholder={`Part 1 Intro | https://drive.google.com/file/d/.../view\nPart 2 Lesson | https://drive.google.com/file/d/.../view\nhttps://drive.google.com/file/d/.../view`}
                  className="w-full rounded-lg border border-navy-200/80 bg-white px-3 py-2.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-500">
                    Links auto-add to the list on paste! Optional format: <code className="font-mono">Title | link</code>. Make sure each video in Drive is <strong>Anyone with the link</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={handleAddBulkLinks}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-navy-700 px-3.5 text-xs font-medium text-white hover:bg-navy-800 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add to List
                  </button>
                </div>

                {bulkFeedback && (
                  <div
                    role="status"
                    className={`mt-2.5 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                      bulkFeedback.type === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    {bulkFeedback.type === 'ok' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                    )}
                    <span>{bulkFeedback.text}</span>
                  </div>
                )}
              </div>

              {/* Ordered Playlist Queue */}
              <div className="rounded-lg border border-navy-200/80 bg-navy-50/40 overflow-hidden">
                <div className="flex items-center justify-between border-b border-navy-200/70 bg-navy-50 px-4 py-2.5">
                  <span className="text-xs font-semibold text-navy-900">
                    Playback order ({playlistItems.length}/{MAX_PLAYLIST_ITEMS})
                  </span>
                  {playlistItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onChangePlaylistItems([])}
                      className="text-xs font-medium text-slate-500 hover:text-red-700 cursor-pointer"
                    >
                      Clear list
                    </button>
                  )}
                </div>

                {playlistItems.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500">
                    No videos in the list yet. Paste links above or pick videos from <strong>Browse Drive</strong> using the <strong>+ List</strong> button.
                  </div>
                ) : (
                  <ol className="divide-y divide-navy-100">
                    {playlistItems.map((item, idx) => (
                      <li
                        key={item.fileId}
                        className="flex items-center gap-2.5 bg-white px-3 py-2.5"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-navy-100 font-mono text-[11px] font-semibold text-navy-800 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <input
                            type="text"
                            maxLength={100}
                            value={item.title}
                            onChange={(e) => handleUpdateItemTitle(idx, e.target.value)}
                            aria-label={`Title for video ${idx + 1}`}
                            placeholder={`Video ${idx + 1}`}
                            className="h-8 w-full rounded-md border border-transparent bg-transparent px-2 text-sm font-medium text-slate-900 hover:border-navy-200 focus:border-navy-600 focus:bg-white focus:outline-none"
                          />
                          <p className="truncate px-2 font-mono text-[10px] text-slate-400">
                            {item.fileId}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMovePlaylistItem(idx, -1)}
                            disabled={idx === 0}
                            title="Move up"
                            aria-label={`Move video ${idx + 1} up`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-navy-200/80 bg-white text-slate-600 hover:bg-navy-50 disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMovePlaylistItem(idx, 1)}
                            disabled={idx === playlistItems.length - 1}
                            title="Move down"
                            aria-label={`Move video ${idx + 1} down`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-navy-200/80 bg-white text-slate-600 hover:bg-navy-50 disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemovePlaylistItem(idx)}
                            title="Remove from list"
                            aria-label={`Remove video ${idx + 1}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-navy-200/80 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              {/* Playlist Title & PIN */}
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="playlist-title-input"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Playlist title (shown after unlock)
                  </label>
                  <input
                    id="playlist-title-input"
                    type="text"
                    maxLength={140}
                    value={playlistTitle}
                    onChange={(e) => setPlaylistTitle(e.target.value)}
                    placeholder="e.g. Training Series — Parts 1 to 4"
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
            </div>
          )}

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

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="link-folder-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Save to folder (optional)
              </label>
              <input
                id="link-folder-input"
                type="text"
                list="vaultreel-folder-options"
                maxLength={40}
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="Pick existing or type new folder name"
                className="h-10 w-full rounded-lg border border-navy-200/80 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
              />
              {folders.length > 0 && (
                <datalist id="vaultreel-folder-options">
                  {folders.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              )}
              <p className="mt-1 text-[11px] text-slate-500">
                Organizes this link inside your Saved Links tab.
              </p>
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
                  {mode === 'playlist' ? (
                    <ListVideo className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  )}
                  {mode === 'playlist'
                    ? `Generate Playlist Link (${playlistItems.length})`
                    : 'Generate PIN Link'}
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
