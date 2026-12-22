import { Film, Lock, Share2, AlertCircle } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
}: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-navy-50 text-slate-800 flex flex-col">
      {/* Clean navy header */}
      <header className="border-b border-navy-900 bg-navy-800 text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            VaultReel
          </span>
          <div className="flex items-center gap-3">
            <PWAInstallButton variant="header" />
            <span className="hidden sm:inline text-xs text-navy-200 whitespace-nowrap shrink-0">
              Google Drive Video Sharing
            </span>
          </div>
        </div>
      </header>

      {/* Main split hero */}
      <main className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          {/* Left: value proposition & Google connect */}
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-xs font-medium text-navy-700 mb-3">
              Admin Studio
            </p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl text-balance leading-[1.1]">
              Share Google Drive videos behind a PIN code
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              Connect your Google Drive to pick any video file, check its sharing access, and generate a private viewer link locked with your own PIN. Viewers only see the single video you shared—even when your admin page is closed.
            </p>

            {notice && (
              <div
                role="alert"
                className="mt-6 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 max-w-xl"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            <div className="mt-8 flex flex-col items-start gap-3">
              <GoogleSignInButton
                onClick={onSignIn}
                isLoading={isSigningIn}
                label="Log in with Google"
              />
              <p className="text-xs text-slate-500 max-w-md leading-relaxed">
                Uses your Google account password directly—when you change your Google password, this admin login automatically requires your new password. Only the authorized admin account can enter.
              </p>
            </div>
          </div>

          {/* Right: structured workflow card */}
          <div className="lg:col-span-5 flex">
            <div className="w-full rounded-xl border border-navy-200 bg-white p-7 flex flex-col justify-between shadow-xs">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  How private sharing works
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Three steps from Google Drive to a locked screening link.
                </p>

                <ol className="mt-6 space-y-5">
                  <li className="flex items-start gap-3.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
                      <Film className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        01. Browse your Drive videos
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                        Select any video directly from Google Drive and verify it allows link viewing.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
                      <Lock className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        02. Encrypt with your PIN code
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                        Set a custom PIN, optional expiry date, and subtle watermark label.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        03. Send one isolated link
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                        Viewers open the link, enter the PIN, and watch that video anytime—no admin page needed.
                      </p>
                    </div>
                  </li>
                </ol>
              </div>

              <div className="mt-8 border-t border-navy-100 pt-4 text-xs text-slate-500">
                Viewers never need to sign in with Google to open a PIN link.
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
