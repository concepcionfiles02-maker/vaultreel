import { Globe, Lock, Play, ShieldAlert } from 'lucide-react';

export function GuidePanel() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 animate-vault-in">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          How VaultReel works
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          Why your viewers can open and play their assigned video even when your admin page is completely closed.
        </p>
      </div>

      {/* 3 Steps */}
      <div className="divide-y divide-navy-100 overflow-hidden rounded-xl border border-navy-200/80 bg-white">
        <div className="flex items-start gap-4 p-6">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
            <Globe className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              01. Set the video to “Anyone with the link → Viewer” in Google Drive
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              When a video in Drive allows link viewing, Google Drive hosts and streams the video directly—so your computer or browser does not need to stay open for viewers to watch.
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Tip: Keep the folder private and only enable link viewing on the specific video file you want to share.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-4 p-6">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
            <Lock className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              02. Generate a PIN-locked link inside VaultReel
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              VaultReel encrypts that single video’s Drive File ID with your PIN using AES-256-GCM directly in the browser. Nobody can see the Google Drive URL, video title, or your other files just by looking at the link.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-4 p-6">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
            <Play className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              03. Share the link and PIN code with your viewer
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              When the viewer opens the link on their phone or computer, they go straight to the dark PIN screening screen—no Google login required. After entering the right PIN, only that single video plays.
            </p>
          </div>
        </div>
      </div>

      {/* Honest security notes */}
      <div className="rounded-xl border border-navy-200/80 bg-white p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 text-slate-700 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            Important access & revocation notes
          </h2>
        </div>

        <div className="space-y-3 text-sm leading-relaxed text-slate-600">
          <p>
            <span className="font-medium text-slate-900">Instant kill switch:</span>{' '}
            Because videos stream directly from Google Drive, changing the file’s sharing back to <span className="font-medium text-slate-800">Restricted</span> in Google Drive stops playback immediately—even if someone already has both the link and the PIN.
          </p>
          <p>
            <span className="font-medium text-slate-900">Separate link & PIN:</span>{' '}
            For stronger privacy, send the viewer link over email or Messenger and send the PIN code in a separate message.
          </p>
          <p>
            <span className="font-medium text-slate-900">Pop-out & download protection:</span>{' '}
            The viewer frame covers and disables Google Drive’s top-right pop-out button so viewers cannot jump out to Drive with a click. For extra control, open the file’s Share settings (gear icon) in Google Drive and uncheck <span className="font-medium text-slate-800">Viewers and commenters can see the option to download, print, and copy</span>.
          </p>
          <p>
            <span className="font-medium text-slate-900">Browser playback caveat:</span>{' '}
            The screening room hides the raw Drive URL and blocks casual navigation, and the optional watermark deters sharing. However, no web browser can prevent determined users from inspecting network requests or screen recording.
          </p>
        </div>
      </div>
    </div>
  );
}
