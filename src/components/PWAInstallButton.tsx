import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'light';
}

export function PWAInstallButton({
  variant = 'header',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const buttonClass =
    variant === 'header'
      ? 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-600 bg-navy-700/60 px-3 text-xs font-medium text-white transition-colors hover:bg-navy-700 whitespace-nowrap shrink-0 cursor-pointer'
      : 'inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-800 px-4 text-xs font-semibold text-white transition-colors hover:bg-navy-700 whitespace-nowrap shrink-0 cursor-pointer';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={buttonClass}
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={buttonClass}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Install App</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-[1px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-xl border border-navy-200 bg-white p-6 text-slate-800 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <h3
                  id="ios-install-title"
                  className="font-display text-lg font-bold text-slate-900"
                >
                  Install VaultReel
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Add VaultReel to your iPhone or iPad Home Screen for quick app-style access:
              </p>
              <ol className="mt-4 space-y-3 rounded-lg border border-navy-100 bg-navy-50 p-4 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-navy-800 text-xs font-semibold text-white">
                    1
                  </span>
                  <span>
                    Tap the{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-navy-900">
                      <Share className="inline h-3.5 w-3.5" aria-hidden="true" />
                      Share
                    </span>{' '}
                    button in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-navy-800 text-xs font-semibold text-white">
                    2
                  </span>
                  <span>
                    Scroll down and tap{' '}
                    <strong className="font-semibold text-navy-900">
                      Add to Home Screen
                    </strong>
                    .
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 h-10 w-full rounded-lg bg-navy-800 text-sm font-semibold text-white transition-colors hover:bg-navy-700 cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
