/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { Loader2, Plus, LogOut } from 'lucide-react';
import {
  AdminSettings,
  AdminTab,
  DriveVideoFile,
  PlaylistVideoItem,
  SharedVideoLink,
} from './types';
import { getViewerTokenFromLocation } from './lib/shareUrl';
import {
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import { DriveAuthError, listDriveVideos } from './lib/driveApi';
import {
  loadLinks,
  loadSettings,
  saveLinks,
  saveSettings,
} from './lib/storage';
import { ViewerGate } from './components/ViewerGate';
import { SignedOutLanding } from './components/SignedOutLanding';
import { DriveBrowserPanel } from './components/DriveBrowserPanel';
import { CreateLinkPanel } from './components/CreateLinkPanel';
import { LibraryPanel } from './components/LibraryPanel';
import { GuidePanel } from './components/GuidePanel';
import { SecurityPanel } from './components/SecurityPanel';
import { ShareModal } from './components/ShareModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

export default function App() {
  // Check immediately on mount whether the visitor opened a private viewer link (?v=... or #v=...)
  const viewerTokenFromUrl = useMemo(() => getViewerTokenFromLocation(), []);

  // Auth state for Admin Studio
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Admin navigation & data state
  const [activeTab, setActiveTab] = useState<AdminTab>('drive');
  const [driveVideos, setDriveVideos] = useState<DriveVideoFile[]>([]);
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveAuthExpired, setDriveAuthExpired] = useState(false);

  const [savedLinks, setSavedLinks] = useState<SharedVideoLink[]>(() => loadLinks());
  const [settings, setSettings] = useState<AdminSettings>(() => loadSettings());

  const [selectedDriveVideo, setSelectedDriveVideo] = useState<DriveVideoFile | null>(null);
  const [playlistItems, setPlaylistItems] = useState<PlaylistVideoItem[]>([]);
  const [shareModalLink, setShareModalLink] = useState<SharedVideoLink | null>(null);
  const [previewToken, setPreviewToken] = useState<string | null>(null);

  const fetchDrive = useCallback(async (tokenToUse: string) => {
    setIsLoadingDrive(true);
    setDriveError(null);
    setDriveAuthExpired(false);
    try {
      const files = await listDriveVideos(tokenToUse);
      setDriveVideos(files);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setDriveAuthExpired(true);
        setDriveError(err.message);
      } else {
        setDriveError(
          err instanceof Error
            ? err.message
            : 'Unable to load videos from Google Drive.'
        );
      }
    } finally {
      setIsLoadingDrive(false);
    }
  }, []);

  // Only initialize admin auth when not viewing a PIN-protected link
  useEffect(() => {
    if (viewerTokenFromUrl) {
      setIsCheckingAuth(false);
      return;
    }

    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        void fetchDrive(token);
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );

    return unsubscribe;
  }, [viewerTokenFromUrl, fetchDrive]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      setDriveAuthExpired(false);
      void fetchDrive(result.accessToken);
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message.includes('popup')
          ? 'Sign-in pop-up was blocked or closed. Please allow pop-ups and try again.'
          : err instanceof Error
          ? err.message
          : 'Sign-in was cancelled. Please try again to connect Google Drive.';
      setAuthNotice(message);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setDriveVideos([]);
    setDriveError(null);
    setDriveAuthExpired(false);
    setSelectedDriveVideo(null);
    setPlaylistItems([]);
    setShareModalLink(null);
    setPreviewToken(null);
    setNeedsAuth(true);
    setActiveTab('drive');
    setAuthNotice(null);
  };

  const handleLinkCreated = (link: SharedVideoLink) => {
    setSavedLinks((prev) => {
      const next = [link, ...prev].slice(0, 200);
      saveLinks(next);
      return next;
    });
  };

  const handleDeleteLink = (id: string) => {
    setSavedLinks((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveLinks(next);
      return next;
    });
  };

  const handleUpdateSettings = (next: AdminSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleTogglePlaylistVideo = useCallback((video: DriveVideoFile) => {
    setPlaylistItems((prev) => {
      if (prev.some((item) => item.fileId === video.id)) {
        return prev.filter((item) => item.fileId !== video.id);
      }
      if (prev.length >= 25) return prev;
      const stripped = video.name.replace(/\.[^/.]+$/, '').trim();
      const title = (stripped || video.name.trim() || `Video ${prev.length + 1}`).slice(0, 100);
      return [...prev, { fileId: video.id, title }];
    });
  }, []);

  const handleImportLinks = (imported: SharedVideoLink[]) => {
    setSavedLinks((prev) => {
      const seen = new Set(prev.map((l) => l.token));
      const merged = [...prev];
      for (const item of imported) {
        if (!seen.has(item.token)) {
          seen.add(item.token);
          merged.push(item);
        }
      }
      const bounded = merged.slice(0, 200);
      saveLinks(bounded);
      return bounded;
    });
  };

  // 1. Public Viewer Mode — NEVER asks for Google Sign-In, NEVER flashes admin UI
  if (viewerTokenFromUrl) {
    return (
      <>
        <ViewerGate token={viewerTokenFromUrl} />
        <OfflineIndicator />
      </>
    );
  }

  // 2. Admin Preview Mode — simulates exactly what a viewer sees
  if (previewToken) {
    return (
      <>
        <ViewerGate
          token={previewToken}
          previewMode
          onExitPreview={() => setPreviewToken(null)}
        />
        <OfflineIndicator />
      </>
    );
  }

  // 3. Checking Auth state
  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-50 text-slate-600">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="h-4 w-4 animate-spin text-navy-700" aria-hidden="true" />
          <span>Checking session…</span>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  // 4. Signed-out Admin Connect Screen (zero mock/seed data)
  if (needsAuth) {
    return (
      <>
        <SignedOutLanding
          onSignIn={handleLogin}
          isSigningIn={isLoggingIn}
          notice={authNotice}
        />
        <OfflineIndicator />
      </>
    );
  }

  const navItems: { id: AdminTab; label: string }[] = [
    { id: 'drive', label: 'Drive Videos' },
    { id: 'library', label: 'Saved Links' },
    {
      id: 'create',
      label: playlistItems.length > 0 ? `Create Link (${playlistItems.length})` : 'Create Link',
    },
    { id: 'guide', label: 'Guide' },
    { id: 'security', label: 'Security' },
  ];

  // 5. Authenticated Admin Studio
  return (
    <div className="min-h-screen bg-navy-50 text-slate-800 flex flex-col">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-navy-900 bg-navy-800 text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('drive')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            VaultReel
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-navy-200 hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-white"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary action, Install, & Log out */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton variant="header" />
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedDriveVideo(null);
                setActiveTab('create');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-navy-800 transition-colors hover:bg-navy-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Link
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-600 bg-transparent px-3 text-xs font-medium text-white transition-colors hover:bg-navy-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Log out
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="flex md:hidden items-center gap-4 overflow-x-auto border-t border-navy-700 px-6 py-2.5 text-xs font-medium"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 pb-0.5 cursor-pointer ${
                activeTab === item.id
                  ? 'text-white border-b-2 border-white'
                  : 'text-navy-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        {activeTab === 'drive' && (
          <DriveBrowserPanel
            videos={driveVideos}
            isLoading={isLoadingDrive}
            error={driveError}
            authExpired={driveAuthExpired}
            savedLinks={savedLinks}
            onRefresh={() => {
              if (accessToken) {
                void fetchDrive(accessToken);
              } else {
                void handleLogin();
              }
            }}
            onReauth={() => void handleLogin()}
            onSelectForLink={(video) => {
              setSelectedDriveVideo(video);
              setActiveTab('create');
            }}
            playlistItems={playlistItems}
            onTogglePlaylistVideo={handleTogglePlaylistVideo}
            onClearPlaylist={() => setPlaylistItems([])}
            onOpenPlaylistBuilder={() => {
              setSelectedDriveVideo(null);
              setActiveTab('create');
            }}
            onGoToPasteLink={() => {
              setSelectedDriveVideo(null);
              setActiveTab('create');
            }}
          />
        )}

        {activeTab === 'library' && (
          <LibraryPanel
            links={savedLinks}
            onDelete={handleDeleteLink}
            onShare={(link) => setShareModalLink(link)}
            onPreview={(token) => setPreviewToken(token)}
            onCreateNew={() => {
              setSelectedDriveVideo(null);
              setActiveTab('create');
            }}
          />
        )}

        {activeTab === 'create' && (
          <CreateLinkPanel
            selectedDriveVideo={selectedDriveVideo}
            playlistItems={playlistItems}
            settings={settings}
            onChangePlaylistItems={setPlaylistItems}
            onClearSelected={() => setSelectedDriveVideo(null)}
            onLinkCreated={handleLinkCreated}
            onPreviewToken={(token) => setPreviewToken(token)}
            onOpenShareModal={(link) => setShareModalLink(link)}
            onBackToDrive={() => setActiveTab('drive')}
          />
        )}

        {activeTab === 'guide' && <GuidePanel />}

        {activeTab === 'security' && (
          <SecurityPanel
            user={user}
            settings={settings}
            links={savedLinks}
            onUpdateSettings={handleUpdateSettings}
            onImportLinks={handleImportLinks}
            onSignOut={() => void handleSignOut()}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-navy-200/80 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs text-slate-500">
          <span>VaultReel — Private Google Drive Video Links</span>
          <span>Encrypted links remain accessible even when this page is closed.</span>
        </div>
      </footer>

      {/* Share & QR Modal */}
      {shareModalLink && (
        <ShareModal
          link={shareModalLink}
          defaultLanguage={settings.messageLanguage}
          onClose={() => setShareModalLink(null)}
          onPreview={(token) => setPreviewToken(token)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
