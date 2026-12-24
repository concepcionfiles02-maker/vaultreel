import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  Film,
  Lock,
  Globe,
  ExternalLink,
  AlertCircle,
  Link2,
  Folder,
  FolderOpen,
  ListPlus,
  Check,
  ListVideo,
  ChevronRight,
  ArrowLeft,
} from 'lucide-react';
import { DriveFolder, DriveVideoFile, PlaylistVideoItem, SharedVideoLink } from '../types';
import {
  formatDuration,
  formatFileSize,
  isSharedAnyoneWithLink,
} from '../lib/driveApi';
import { buildSafeDriveViewUrl } from '../lib/drive';
import { formatShortDate } from '../lib/shareUrl';

interface DriveBrowserPanelProps {
  videos: DriveVideoFile[];
  folders: DriveFolder[];
  isLoading: boolean;
  error: string | null;
  authExpired: boolean;
  savedLinks: SharedVideoLink[];
  onRefresh: () => void;
  onReauth: () => void;
  onSelectForLink: (video: DriveVideoFile) => void;
  playlistItems: PlaylistVideoItem[];
  onTogglePlaylistVideo: (video: DriveVideoFile) => void;
  onAddFolderToPlaylist: (videos: DriveVideoFile[]) => void;
  onAutoListFolder: (folderName: string, videos: DriveVideoFile[]) => void;
  onClearPlaylist: () => void;
  onOpenPlaylistBuilder: () => void;
  onGoToPasteLink: () => void;
}

type ShareFilter = 'all' | 'shared' | 'restricted';

export function DriveBrowserPanel({
  videos,
  folders,
  isLoading,
  error,
  authExpired,
  savedLinks,
  onRefresh,
  onReauth,
  onSelectForLink,
  playlistItems,
  onTogglePlaylistVideo,
  onAddFolderToPlaylist,
  onAutoListFolder,
  onClearPlaylist,
  onOpenPlaylistBuilder,
  onGoToPasteLink,
}: DriveBrowserPanelProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ShareFilter>('all');
  const [viewMode, setViewMode] = useState<'folders' | 'all'>('folders');
  const [activeFolderId, setActiveFolderId] = useState<string>('all');
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  const folderById = useMemo(() => {
    const map = new Map<string, DriveFolder>();
    for (const folder of folders) {
      map.set(folder.id, folder);
    }
    return map;
  }, [folders]);

  const { populatedFolders, unfiledVideos, videosByFolderId } = useMemo(() => {
    const grouped = new Map<string, DriveVideoFile[]>();
    const unfiled: DriveVideoFile[] = [];

    for (const video of videos) {
      const matchedParent = video.parents?.find((pid) => folderById.has(pid));
      if (matchedParent) {
        const list = grouped.get(matchedParent) || [];
        list.push(video);
        grouped.set(matchedParent, list);
      } else {
        unfiled.push(video);
      }
    }

    const naturalSort = (a: DriveVideoFile, b: DriveVideoFile) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

    for (const [id, list] of grouped.entries()) {
      grouped.set(id, list.sort(naturalSort));
    }
    unfiled.sort(naturalSort);

    const list = folders
      .filter((f) => (grouped.get(f.id)?.length || 0) > 0)
      .map((f) => {
        const items = grouped.get(f.id) || [];
        const sharedCount = items.filter((v) => isSharedAnyoneWithLink(v)).length;
        return {
          ...f,
          videoCount: items.length,
          sharedCount,
          restrictedCount: items.length - sharedCount,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    return { populatedFolders: list, unfiledVideos: unfiled, videosByFolderId: grouped };
  }, [videos, folders, folderById]);

  // Reset invalid folder selection after Drive refresh
  useEffect(() => {
    if (activeFolderId === 'all') return;
    if (activeFolderId === 'unfiled') {
      if (unfiledVideos.length === 0) setActiveFolderId('all');
      return;
    }
    if (!populatedFolders.some((f) => f.id === activeFolderId)) {
      setActiveFolderId('all');
    }
  }, [activeFolderId, populatedFolders, unfiledVideos.length]);

  const activeFolderMeta = useMemo(() => {
    if (activeFolderId === 'all') return null;
    if (activeFolderId === 'unfiled') {
      const sharedCount = unfiledVideos.filter((v) => isSharedAnyoneWithLink(v)).length;
      return {
        id: 'unfiled',
        name: 'Root / Unfiled',
        videoCount: unfiledVideos.length,
        sharedCount,
        restrictedCount: unfiledVideos.length - sharedCount,
      };
    }
    return populatedFolders.find((f) => f.id === activeFolderId) || null;
  }, [activeFolderId, populatedFolders, unfiledVideos]);

  const folderScopedVideos = useMemo(() => {
    if (activeFolderId === 'all') return videos;
    if (activeFolderId === 'unfiled') return unfiledVideos;
    return videosByFolderId.get(activeFolderId) || [];
  }, [videos, unfiledVideos, videosByFolderId, activeFolderId]);

  const showFolderDirectoryOnly =
    viewMode === 'folders' &&
    activeFolderId === 'all' &&
    populatedFolders.length > 0 &&
    search.trim().length === 0 &&
    filter === 'all';

  const playlistOrderById = useMemo(() => {
    const map = new Map<string, number>();
    playlistItems.forEach((v, idx) => map.set(v.fileId, idx + 1));
    return map;
  }, [playlistItems]);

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
      folders: populatedFolders.length,
      shared: sharedCount,
      restricted: restrictedCount,
      linksCreated: savedLinks.length,
    };
  }, [videos, populatedFolders.length, savedLinks.length]);

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return folderScopedVideos.filter((video) => {
      const anyone = isSharedAnyoneWithLink(video);
      if (filter === 'shared' && !anyone) return false;
      if (filter === 'restricted' && anyone) return false;
      if (q && !video.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [folderScopedVideos, search, filter]);

  const getVideoFolderName = (video: DriveVideoFile): string | null => {
    const pid = video.parents?.find((id) => folderById.has(id));
    return pid ? folderById.get(pid)?.name || null : null;
  };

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
          <p className="text-xs text-slate-500">Folders</p>
          <p className="mt-1 font-display text-2xl font-semibold text-navy-800 tabular-nums">
            {isLoading && videos.length === 0 ? '—' : stats.folders}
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

      {/* Active Folder Breadcrumb & Actions */}
      {!isLoading && activeFolderMeta && (
        <div className="flex flex-col gap-3 rounded-xl border border-navy-200/80 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setActiveFolderId('all')}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-navy-200/80 bg-navy-50/70 px-2.5 text-xs font-medium text-navy-800 hover:bg-navy-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              All folders
            </button>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <div className="flex items-center gap-2 min-w-0">
              <FolderOpen className="h-4 w-4 shrink-0 text-navy-700" aria-hidden="true" />
              <span className="truncate font-display text-sm font-semibold text-slate-900">
                {activeFolderMeta.name}
              </span>
              <span className="text-xs text-slate-500 whitespace-nowrap tabular-nums">
                {activeFolderMeta.videoCount}{' '}
                {activeFolderMeta.videoCount === 1 ? 'video' : 'videos'}
              </span>
            </div>
          </div>

          {folderScopedVideos.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => onAddFolderToPlaylist(folderScopedVideos)}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-navy-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Add to List
              </button>
              {folderScopedVideos.length >= 2 && (
                <button
                  type="button"
                  onClick={() => onAutoListFolder(activeFolderMeta.name, folderScopedVideos)}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-navy-700 px-3 text-xs font-medium text-white hover:bg-navy-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ListVideo className="h-3.5 w-3.5" aria-hidden="true" />
                  Auto-List Playlist
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Search, View Mode & Filter Toolbar */}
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
            placeholder={
              activeFolderMeta
                ? `Search videos in ${activeFolderMeta.name}…`
                : 'Search videos in Google Drive…'
            }
            className="h-10 w-full rounded-lg border border-navy-200/80 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {populatedFolders.length > 0 && activeFolderId === 'all' && (
            <div className="inline-flex items-center gap-1 rounded-lg bg-navy-100 p-1">
              <button
                type="button"
                onClick={() => setViewMode('folders')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'folders'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Folder
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Videos
              </button>
            </div>
          )}

          <div className="inline-flex items-center gap-1 rounded-lg bg-navy-100 p-1">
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
      </div>

      {/* Selected Playlist Queue Bar */}
      {playlistItems.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-navy-300 bg-navy-800 px-5 py-3.5 text-white sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-sm">
            <ListVideo className="h-4 w-4 shrink-0 text-navy-200" aria-hidden="true" />
            <span>
              <strong>{playlistItems.length}</strong>{' '}
              {playlistItems.length === 1 ? 'video' : 'videos'} added to Video List
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClearPlaylist}
              className="inline-flex h-8 items-center rounded-lg border border-navy-600 px-3 text-xs font-medium text-white hover:bg-navy-700 cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={onOpenPlaylistBuilder}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3.5 text-xs font-semibold text-navy-900 hover:bg-navy-50 cursor-pointer"
            >
              <ListVideo className="h-3.5 w-3.5" aria-hidden="true" />
              Open Video List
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
      ) : showFolderDirectoryOnly ? (
        <section aria-label="Google Drive folders" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Folders in Google Drive
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {populatedFolders.length} {populatedFolders.length === 1 ? 'folder' : 'folders'}
              {unfiledVideos.length > 0 ? ' + Unfiled' : ''}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {populatedFolders.map((folder) => {
              const items = videosByFolderId.get(folder.id) || [];
              const previewTitles = items.slice(0, 3).map((v) => v.name.replace(/\.[^/.]+$/, ''));
              const remaining = Math.max(0, items.length - previewTitles.length);

              return (
                <article
                  key={folder.id}
                  className="flex flex-col rounded-xl border border-navy-200/80 bg-white p-4 transition-colors hover:border-navy-300"
                >
                  <button
                    type="button"
                    onClick={() => setActiveFolderId(folder.id)}
                    className="flex items-start gap-3 text-left cursor-pointer group"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-100 text-navy-700 transition-colors group-hover:bg-navy-700 group-hover:text-white">
                      <Folder className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-display text-base font-semibold text-slate-900 group-hover:text-navy-800">
                        {folder.name}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-medium text-slate-700 tabular-nums">
                          {folder.videoCount} {folder.videoCount === 1 ? 'video' : 'videos'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 tabular-nums">
                          {folder.sharedCount} link view
                        </span>
                        {folder.restrictedCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 tabular-nums">
                              {folder.restrictedCount} restricted
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-300 group-hover:text-navy-700" aria-hidden="true" />
                  </button>

                  {previewTitles.length > 0 && (
                    <ol className="mt-3 space-y-1 border-t border-navy-100 pt-2.5 text-xs text-slate-600">
                      {previewTitles.map((title, idx) => (
                        <li key={items[idx].id} className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[10px] font-semibold text-navy-700 tabular-nums shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="truncate">{title}</span>
                        </li>
                      ))}
                      {remaining > 0 && (
                        <li className="text-[11px] text-slate-400 pl-5 tabular-nums">
                          + {remaining} more {remaining === 1 ? 'video' : 'videos'} inside
                        </li>
                      )}
                    </ol>
                  )}

                  <div className="mt-4 flex items-center gap-2 pt-3 border-t border-navy-100">
                    <button
                      type="button"
                      onClick={() => setActiveFolderId(folder.id)}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-navy-50 whitespace-nowrap cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      Open Folder
                    </button>
                    {items.length >= 2 ? (
                      <button
                        type="button"
                        onClick={() => onAutoListFolder(folder.name, items)}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-navy-700 px-3 text-xs font-medium text-white hover:bg-navy-800 whitespace-nowrap cursor-pointer"
                      >
                        <ListVideo className="h-3.5 w-3.5" aria-hidden="true" />
                        Auto-List ({Math.min(items.length, 25)})
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectForLink(items[0])}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-navy-700 px-3 text-xs font-medium text-white hover:bg-navy-800 whitespace-nowrap cursor-pointer"
                      >
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        Create PIN Link
                      </button>
                    )}
                  </div>
                </article>
              );
            })}

            {unfiledVideos.length > 0 && (
              <article className="flex flex-col rounded-xl border border-navy-200/80 bg-white p-4 transition-colors hover:border-navy-300">
                <button
                  type="button"
                  onClick={() => setActiveFolderId('unfiled')}
                  className="flex items-start gap-3 text-left cursor-pointer group"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors group-hover:bg-slate-700 group-hover:text-white">
                    <Film className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-display text-base font-semibold text-slate-900">
                      Root / Unfiled
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      {unfiledVideos.length} {unfiledVideos.length === 1 ? 'video' : 'videos'} not in a folder
                    </p>
                  </div>
                  <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-300 group-hover:text-slate-700" aria-hidden="true" />
                </button>

                <ol className="mt-3 space-y-1 border-t border-navy-100 pt-2.5 text-xs text-slate-600">
                  {unfiledVideos.slice(0, 3).map((v, idx) => (
                    <li key={v.id} className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] font-semibold text-slate-500 tabular-nums shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate">{v.name.replace(/\.[^/.]+$/, '')}</span>
                    </li>
                  ))}
                  {unfiledVideos.length > 3 && (
                    <li className="text-[11px] text-slate-400 pl-5 tabular-nums">
                      + {unfiledVideos.length - 3} more inside
                    </li>
                  )}
                </ol>

                <div className="mt-4 flex items-center gap-2 pt-3 border-t border-navy-100">
                  <button
                    type="button"
                    onClick={() => setActiveFolderId('unfiled')}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-navy-50 whitespace-nowrap cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    Open Videos
                  </button>
                  {unfiledVideos.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => onAutoListFolder('Root / Unfiled', unfiledVideos)}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-navy-700 px-3 text-xs font-medium text-white hover:bg-navy-800 whitespace-nowrap cursor-pointer"
                    >
                      <ListVideo className="h-3.5 w-3.5" aria-hidden="true" />
                      Auto-List ({Math.min(unfiledVideos.length, 25)})
                    </button>
                  )}
                </div>
              </article>
            )}
          </div>
        </section>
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

                  {activeFolderId === 'all' && getVideoFolderName(video) && (
                    <button
                      type="button"
                      onClick={() => {
                        const pid = video.parents?.find((id) => folderById.has(id));
                        if (pid) setActiveFolderId(pid);
                      }}
                      className="mt-2 inline-flex w-fit max-w-full items-center gap-1 text-xs text-navy-700 hover:text-navy-900 cursor-pointer"
                    >
                      <Folder className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{getVideoFolderName(video)}</span>
                    </button>
                  )}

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
                      onClick={() => onTogglePlaylistVideo(video)}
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
