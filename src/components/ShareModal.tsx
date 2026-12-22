import { useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  X,
  Copy,
  Check,
  Download,
  Play,
  Eye,
  EyeOff,
  ExternalLink,
} from 'lucide-react';
import { SharedVideoLink } from '../types';
import {
  buildViewerShareUrl,
  copyToClipboard,
  formatDateTime,
  formatInviteMessage,
} from '../lib/shareUrl';
import { buildSafeDriveViewUrl } from '../lib/drive';

interface ShareModalProps {
  link: SharedVideoLink;
  defaultLanguage: 'taglish' | 'english';
  onClose: () => void;
  onPreview: (token: string) => void;
}

export function ShareModal({
  link,
  defaultLanguage,
  onClose,
  onPreview,
}: ShareModalProps) {
  const shareUrl = buildViewerShareUrl(link.token);
  const safeDriveUrl = buildSafeDriveViewUrl(link.fileId);
  const qrWrapperRef = useRef<HTMLDivElement>(null);

  const [language, setLanguage] = useState<'taglish' | 'english'>(defaultLanguage);
  const [showPin, setShowPin] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'url' | 'msg' | 'pin' | null>(null);

  const inviteText = formatInviteMessage(link, language, true);

  const handleCopy = async (key: 'url' | 'msg' | 'pin', text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1800);
    }
  };

  const handleDownloadQr = () => {
    const canvas = qrWrapperRef.current?.querySelector('canvas');
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    const safeName = link.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'video';
    a.download = `vaultreel-qr-${safeName}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/30 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-navy-200/80 bg-white shadow-xl animate-vault-in">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-navy-100 px-6 py-4">
          <div className="min-w-0">
            <h2
              id="share-modal-title"
              className="font-display text-lg font-semibold text-slate-900 truncate"
            >
              {link.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {link.expiresAt
                ? `Expires ${formatDateTime(link.expiresAt)}`
                : 'No expiration date'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-12">
          {/* Left: Link + PIN + Message */}
          <div className="space-y-5 md:col-span-7">
            {/* Viewer URL */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Viewer Link
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-10 flex-1 rounded-lg border border-navy-200/80 bg-navy-50/70 px-3 font-mono text-xs text-slate-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleCopy('url', shareUrl)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-navy-700 px-3.5 text-xs font-medium text-white hover:bg-navy-800 whitespace-nowrap shrink-0 cursor-pointer"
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
            </div>

            {/* PIN */}
            <div className="flex items-center justify-between gap-3 rounded-lg border border-navy-200/80 bg-navy-50/70 px-4 py-3">
              <div>
                <p className="text-xs text-slate-500">Viewer PIN Code</p>
                <p className="mt-0.5 font-mono text-base font-semibold tracking-[0.18em] text-slate-900 tabular-nums">
                  {link.pin
                    ? showPin
                      ? link.pin
                      : '•'.repeat(link.pin.length)
                    : 'Not saved in vault'}
                </p>
              </div>
              {link.pin && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowPin((p) => !p)}
                    aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-navy-200/80 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    {showPin ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy('pin', link.pin!)}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-navy-200/80 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    {copiedKey === 'pin' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>

            {/* Invite Message */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Ready-to-send message
                </span>
                <div className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setLanguage('taglish')}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                      language === 'taglish'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Taglish
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('english')}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                      language === 'english'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>
              <textarea
                readOnly
                rows={4}
                value={inviteText}
                className="w-full resize-none rounded-lg border border-navy-200/80 bg-navy-50/70 px-3 py-2 text-xs leading-relaxed text-slate-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleCopy('msg', inviteText)}
                className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedKey === 'msg' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    Message copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Invite Message
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right: QR Code */}
          <div className="flex flex-col items-center justify-between rounded-xl border border-navy-200/80 bg-navy-50/70 p-5 md:col-span-5">
            <div className="text-center">
              <p className="text-xs font-medium text-slate-700">Scan to open link</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Viewer will still need the PIN
              </p>
            </div>

            <div
              ref={qrWrapperRef}
              className="my-4 rounded-lg border border-navy-200/80 bg-white p-3"
            >
              <QRCodeCanvas
                value={shareUrl}
                size={156}
                level="M"
                bgColor="#FFFFFF"
                fgColor="#0F172A"
              />
            </div>

            <button
              type="button"
              onClick={handleDownloadQr}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download QR PNG
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-navy-100 bg-navy-50/70 px-6 py-3.5">
          {safeDriveUrl ? (
            <a
              href={safeDriveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Manage access in Drive
            </a>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onPreview(link.token);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-600 px-4 text-xs font-medium text-white hover:bg-navy-700 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Test Viewer Gate
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
