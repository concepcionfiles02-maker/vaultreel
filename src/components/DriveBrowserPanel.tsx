import { useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  Film,
  Lock,
  Globe,
  ExternalLink,
  AlertCircle,
  Link2,
  FolderOpen,
  ListPlus,
  Check,
  ListVideo,
} from 'lucide-react';
import { DriveVideoFile, SharedVideoLink } from '../types';
import {
  formatDuration,
  formatFileSize,
  isSharedAnyoneWithLink,
} from '../lib/driveApi';
import { buildSafeDriveViewUrl } from '../lib/drive';
import { formatShortDate } from '../lib/shareUrl';

interface DriveBrowserPanelProps {
  videos: DriveVideoFile[];
  isLoading: boolean;
  error: string | null;
  authExpired: boolean;
  savedLinks: SharedVideoLink[];
  onRefresh: () => void;
  onReauth: () => void;
  onSelectForLink: (video: DriveVideoFile) => void;
  onCreatePlaylist: (videos: DriveVideoFile[]) => void;
  onGoToPasteLink: () => void;
}

type ShareFilter = 'all' | 'shared' | 'restricted';

export function DriveBrowserPanel({
  videos,
  isLoading,
  error,
  authExpired,
  savedLinks,
  onRefresh,
  onReauth,
  onSelectForLink,
  onCreatePlaylist,
  onGoToPasteLink,
}: DriveBrowserPanelProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ShareFilter>('all');
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [playlistQueue, setPlaylistQueue] = useState<DriveVideoFile[]>([]);

  const playlistOrderById = useMemo(() => {
    const map = new Map<string, number>();
    playlistQueue.forEach((v, idx) => map.set(v.id, idx + 1));
    return map;
  }, [playlistQueue]);

  const togglePlaylistVideo = (video: DriveVideoFile) => {
    setPlaylistQueue((prev) => {
      const exists = prev.some((item) => item.id === video.id);
      if (exists) return prev.filter((item) => item.id !== video.id);
      if (prev.length >= 25) return prev;
      return [...prev, video];
    });
  };

  const linkCountByFileId = useMemo(() => {
    const map = new Map<string, number>();
    for (const link of savedLinks) {
      map.set(link.fileId, (map.get(link.fileId) || 0) + 1);
    }
    return map;
  }, [savedLinks]);

  const stats = useMemo(() => {
    let sharedCount = 0;
    let restrictedCount = 0;
    for (const v of videos) {
      if (isSharedAnyoneWithLink(v)) sharedCount++;
      else restrictedCount++;
    }
    return {
      total: videos.length,
      shared: sharedCount,
      restricted: restrictedCount,
      linksCreated: savedLinks.length,
    };
  }, [videos, savedLinks.length]);

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return videos.filter((video) => {
      const anyone = isSharedAnyoneWithLink(video);
      if (filter === 'shared' && !anyone) return false;
      if (filter === 'restricted' && anyone) return false;
      if (q && !video.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [videos, search, filter]);

  return (
    <div className="space-y-6 animate-vault-in">
      {/* Summary Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Google Drive videos
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pick a video from your Google Drive to generate a PIN-protected viewer link.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onGoToPasteLink}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:border-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            Paste URL
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {/* 4-column flat summary strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-navy-100 sm:grid-cols-4">
        <div className="bg-white px-5 py-4">
          <p className="text-xs text-slate-500">Drive videos</p>
          <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {isLoading && videos.length === 0 ? '—' : stats.total}
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs text-slate-500">Anyone with link</p>
          <p className="mt-1 font-display text-2xl font-semibold text-emerald-700 tabular-nums">
            {isLoading && videos.length === 0 ? '—' : stats.shared}
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs text-slate-500">Restricted</p>
          <p className="mt-1 font-display text-2xl font-semibold text-amber-700 tabular-nums">
            {isLoading && videos.length === 0 ? '—' : stats.restricted}
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs text-slate-500">PIN links saved</p>
          <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.linksCreated}
          </p>
        </div>
      </div>

      {/* Auth / API Error Banner */}
      {(error || authExpired) && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>
              {authExpired
                ? 'Your Google Drive session expired. Please reconnect to reload your videos.'
                : error}
            </span>
          </div>
          <button
            type="button"
            onClick={authExpired ? onReauth : onRefresh}
            className="inline-flex h-9 items-center justify-center rounded-lg bg-red-700 px-4 text-xs font-medium text-white hover:bg-red-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            {authExpired ? 'Reconnect Google' : 'Try again'}
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search videos in Google Drive…"
            className="h-10 w-full rounded-lg border border-navy-200/80 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
          />
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-navy-100 p-1 self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'shared', label: 'Link View' },
              { id: 'restricted', label: 'Restricted' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Playlist Queue Bar */}
      {playlistQueue.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-navy-300 bg-navy-800 px-5 py-3.5 text-white sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-sm">
            <ListVideo className="h-4 w-4 shrink-0 text-navy-200" aria-hidden="true" />
            <span>
              <strong>{playlistQueue.length}</strong>{' '}
              {playlistQueue.length === 1 ? 'video' : 'videos'} added in order
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPlaylistQueue([])}
              className="inline-flex h-8 items-center rounded-lg border border-navy-600 px-3 text-xs font-medium text-white hover:bg-navy-700 cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => {
                onCreatePlaylist(playlistQueue);
                setPlaylistQueue([]);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-navy-900 hover:bg-navy-50 cursor-pointer"
            >
              <ListVideo className="h-3.5 w-3.5" aria-hidden="true" />
              Create Playlist Link
            </button>
          </div>
        </div>
      )}

      {/* Loading Skeletons */}
      {isLoading && videos.length === 0 ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-xl border border-navy-200/80 bg-white"
            >
              <div className="aspect-video w-full animate-pulse bg-slate-100" />
              <div className="space-y-2.5 p-4">
                <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                <div className="pt-2 flex gap-2">
                  <div className="h-8 flex-1 animate-pulse rounded-lg bg-slate-100" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className="rounded-xl border border-navy-200/80 bg-white px-6 py-14 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
            <FolderOpen className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-base font-semibold text-slate-900">
            {videos.length === 0
              ? 'No videos found in your Google Drive'
              : 'No videos match your filter'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
            {videos.length === 0
              ? 'Upload a video file (MP4, MOV, WebM) to Google Drive and click Refresh, or paste a Drive video link directly.'
              : 'Try clearing your search term or switching back to All videos.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            {videos.length > 0 && (search || filter !== 'all') ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilter('all');
                }}
                className="inline-flex h-9 items-center rounded-lg border border-navy-200/80 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToPasteLink}
                className="inline-flex h-9 items-center rounded-lg bg-navy-700 px-4 text-xs font-medium text-white hover:bg-navy-800 cursor-pointer"
              >
                Paste Drive Link
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredVideos.map((video) => {
            const isShared = isSharedAnyoneWithLink(video);
            const duration = formatDuration(video.videoMediaMetadata?.durationMillis);
            const existingLinks = linkCountByFileId.get(video.id) || 0;
            const safeViewUrl = buildSafeDriveViewUrl(video.id);
            const hasThumb = Boolean(video.thumbnailLink) && !brokenThumbs[video.id];

            return (
              <article
                key={video.id}
                className="flex flex-col overflow-hidden rounded-xl border border-navy-200/80 bg-white transition-colors hover:border-navy-300"
              >
                {/* Thumbnail with graceful CSS/SVG fallback */}
                <div className="relative aspect-video w-full overflow-hidden bg-navy-100">
                  {hasThumb ? (
                    <img
                      src={video.thumbnailLink}
                      alt={video.name}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={() =>
                        setBrokenThumbs((prev) => ({ ...prev, [video.id]: true }))
                      }
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-navy-100 via-navy-200 to-navy-200 text-navy-700">
                      <Film className="h-7 w-7 opacity-80" aria-hidden="true" />
                    </div>
                  )}

                  {duration && (
                    <span className="absolute bottom-2.5 right-2.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white tabular-nums">
                      {duration}
                    </span>
                  )}
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col p-4">
                  <h2
                    title={video.name}
                    className="truncate text-sm font-semibold text-slate-900"
                  >
                    {video.name}
                  </h2>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span className="tabular-nums">{formatFileSize(video.size)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatShortDate(video.modifiedTime)}</span>
                    {existingLinks > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-navy-700 tabular-nums">
                          {existingLinks} {existingLinks === 1 ? 'link' : 'links'}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Sharing state (text + icon, never color alone, no pill) */}
                  <div className="mt-3 flex items-center gap-1.5 text-xs">
                    {isShared ? (
                      <>
                        <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                        <span className="font-medium text-emerald-800">
                          Anyone with link can view
                        </span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                        <span className="font-medium text-amber-800">
                          Restricted in Drive
                        </span>
                      </>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="mt-4 flex items-center gap-2 pt-3 border-t border-navy-100">
                    <button
                      type="button"
                      onClick={() => onSelectForLink(video)}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-navy-700 px-3 text-xs font-medium text-white transition-colors hover:bg-navy-800 whitespace-nowrap cursor-pointer"
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Create PIN Link
                    </button>

                    <button
                      type="button"
                      onClick={() => togglePlaylistVideo(video)}
                      title={
                        playlistOrderById.has(video.id)
                          ? `In playlist (#${playlistOrderById.get(video.id)}) — click to remove`
                          : 'Add to playlist queue'
                      }
                      aria-label={
                        playlistOrderById.has(video.id)
                          ? `Remove ${video.name} from playlist queue`
                          : `Add ${video.name} to playlist queue`
                      }
                      className={`inline-flex h-9 items-center justify-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        playlistOrderById.has(video.id)
                          ? 'border-navy-700 bg-navy-50 text-navy-900'
                          : 'border-navy-200/80 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      {playlistOrderById.has(video.id) ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-navy-700" aria-hidden="true" />
                          <span className="tabular-nums">#{playlistOrderById.get(video.id)}</span>
                        </>
                      ) : (
                        <>
                          <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>List</span>
                        </>
                      )}
                    </button>

                    {safeViewUrl && (
                      <a
                        href={safeViewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open in Google Drive to change sharing"
                        aria-label={`Open ${video.name} in Google Drive`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-navy-200/80 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 shrink-0"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
