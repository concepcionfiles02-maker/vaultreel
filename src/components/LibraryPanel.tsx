import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Search,
  Copy,
  Check,
  QrCode,
  Play,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  Clock,
  AlertCircle,
  Plus,
  Link2,
  ListVideo,
  Folder,
  FolderPlus,
  FolderOpen,
  Pencil,
  X,
} from 'lucide-react';
import { SharedVideoLink } from '../types';
import {
  buildViewerShareUrl,
  copyToClipboard,
  formatShortDate,
  getLinkStatus,
} from '../lib/shareUrl';

interface LibraryPanelProps {
  links: SharedVideoLink[];
  folders: string[];
  onCreateFolder: (name: string) => string | null;
  onRenameFolder: (oldName: string, newName: string) => boolean;
  onDeleteFolder: (name: string) => void;
  onMoveLinkToFolder: (linkId: string, folderName?: string) => void;
  onDelete: (id: string) => void;
  onShare: (link: SharedVideoLink) => void;
  onPreview: (token: string) => void;
  onCreateNew: () => void;
}

type StatusFilter = 'all' | 'active' | 'expired';

export function LibraryPanel({
  links,
  folders,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveLinkToFolder,
  onDelete,
  onShare,
  onPreview,
  onCreateNew,
}: LibraryPanelProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [activeFolder, setActiveFolder] = useState<string>('__all__');
  const [showNewFolderForm, setShowNewFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [folderError, setFolderError] = useState<string | null>(null);
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<string | null>(null);
  const [revealedPins, setRevealedPins] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SharedVideoLink | null>(null);

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let unfiled = 0;
    for (const link of links) {
      if (link.folder && folders.includes(link.folder)) {
        counts.set(link.folder, (counts.get(link.folder) || 0) + 1);
      } else {
        unfiled++;
      }
    }
    return { counts, unfiled };
  }, [links, folders]);

  useEffect(() => {
    if (
      activeFolder !== '__all__' &&
      activeFolder !== '__unfiled__' &&
      !folders.includes(activeFolder)
    ) {
      setActiveFolder('__all__');
    }
  }, [activeFolder, folders]);

  const summary = useMemo(() => {
    let active = 0;
    let expiring = 0;
    let expired = 0;
    for (const link of links) {
      const s = getLinkStatus(link.expiresAt);
      if (s === 'expired') expired++;
      else if (s === 'expiring') {
        active++;
        expiring++;
      } else active++;
    }
    return { total: links.length, active, expiring, expired };
  }, [links]);

  const filteredLinks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return links.filter((link) => {
      if (activeFolder === '__unfiled__') {
        if (link.folder && folders.includes(link.folder)) return false;
      } else if (activeFolder !== '__all__') {
        if (link.folder !== activeFolder) return false;
      }
      const s = getLinkStatus(link.expiresAt);
      if (statusFilter === 'active' && s === 'expired') return false;
      if (statusFilter === 'expired' && s !== 'expired') return false;
      if (
        q &&
        !link.title.toLowerCase().includes(q) &&
        !link.fileId.toLowerCase().includes(q) &&
        !link.watermark.toLowerCase().includes(q) &&
        !(link.folder || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [links, folders, activeFolder, search, statusFilter]);

  const handleSubmitNewFolder = (e: FormEvent) => {
    e.preventDefault();
    setFolderError(null);
    const clean = newFolderName.trim();
    if (!clean) {
      setFolderError('Enter a folder name.');
      return;
    }
    const created = onCreateFolder(clean);
    if (created) {
      setNewFolderName('');
      setShowNewFolderForm(false);
      setActiveFolder(created);
    }
  };

  const handleSubmitRenameFolder = (e: FormEvent) => {
    e.preventDefault();
    if (!renamingFolder) return;
    setFolderError(null);
    const clean = renameDraft.trim();
    if (!clean) {
      setFolderError('Folder name cannot be empty.');
      return;
    }
    const ok = onRenameFolder(renamingFolder, clean);
    if (!ok) {
      setFolderError('Another folder already uses that name.');
      return;
    }
    if (activeFolder === renamingFolder) {
      setActiveFolder(clean);
    }
    setRenamingFolder(null);
    setRenameDraft('');
  };

  const handleCopyUrl = async (link: SharedVideoLink) => {
    const ok = await copyToClipboard(buildViewerShareUrl(link.token));
    if (ok) {
      setCopiedId(link.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === link.id ? null : current));
      }, 1800);
    }
  };

  const toggleRevealPin = (id: string) => {
    setRevealedPins((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6 animate-vault-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Saved viewer links
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Links saved in this browser for quick copying, QR sharing, and PIN lookup.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-700 px-4 text-xs font-medium text-white transition-colors hover:bg-navy-800 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New Video Link
        </button>
      </div>

      {/* 4-column summary strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-navy-100 sm:grid-cols-4">
        <div className="bg-white px-5 py-4">
          <p className="text-xs text-slate-500">Total links</p>
          <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {summary.total}
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs text-slate-500">Folders</p>
          <p className="mt-1 font-display text-2xl font-semibold text-navy-800 tabular-nums">
            {folders.length}
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs text-slate-500">Active</p>
          <p className="mt-1 font-display text-2xl font-semibold text-emerald-700 tabular-nums">
            {summary.active}
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs text-slate-500">Expired</p>
          <p className="mt-1 font-display text-2xl font-semibold text-slate-600 tabular-nums">
            {summary.expired}
          </p>
        </div>
      </div>

      {/* Custom Folders Bar */}
      <section
        aria-label="Saved link folders"
        className="rounded-xl border border-navy-200/80 bg-white p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-navy-700" aria-hidden="true" />
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Folders
            </h2>
          </div>

          {!showNewFolderForm && (
            <button
              type="button"
              onClick={() => {
                setFolderError(null);
                setShowNewFolderForm(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-navy-50/70 px-3 text-xs font-medium text-navy-800 hover:bg-navy-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              New Folder
            </button>
          )}
        </div>

        {showNewFolderForm && (
          <form onSubmit={handleSubmitNewFolder} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              maxLength={40}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="e.g. Client Videos, Module 1, Family"
              autoFocus
              className="h-9 flex-1 min-w-[200px] rounded-lg border border-navy-200/80 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
            />
            <button
              type="submit"
              className="inline-flex h-9 items-center rounded-lg bg-navy-700 px-3.5 text-xs font-medium text-white hover:bg-navy-800 cursor-pointer"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewFolderForm(false);
                setNewFolderName('');
                setFolderError(null);
              }}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-navy-200/80 text-slate-500 hover:bg-slate-50 cursor-pointer"
              aria-label="Cancel new folder"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveFolder('__all__')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeFolder === '__all__'
                ? 'border-navy-700 bg-navy-700 text-white'
                : 'border-navy-200/80 bg-white text-slate-700 hover:bg-navy-50'
            }`}
          >
            All links
            <span className={`tabular-nums ${activeFolder === '__all__' ? 'text-navy-200' : 'text-slate-400'}`}>
              {links.length}
            </span>
          </button>

          {folders.map((folder) => {
            const count = folderCounts.counts.get(folder) || 0;
            const active = activeFolder === folder;
            return (
              <div
                key={folder}
                className={`inline-flex items-center rounded-lg border text-xs transition-colors ${
                  active
                    ? 'border-navy-700 bg-navy-700 text-white'
                    : 'border-navy-200/80 bg-white text-slate-700 hover:bg-navy-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveFolder(folder)}
                  className="inline-flex h-8 items-center gap-1.5 px-3 font-medium whitespace-nowrap cursor-pointer"
                >
                  <Folder className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{folder}</span>
                  <span className={`tabular-nums ${active ? 'text-navy-200' : 'text-slate-400'}`}>
                    {count}
                  </span>
                </button>
                {active && (
                  <div className="flex items-center border-l border-navy-500 pr-1.5 pl-1 gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFolderError(null);
                        setRenamingFolder(folder);
                        setRenameDraft(folder);
                      }}
                      aria-label={`Rename folder ${folder}`}
                      title="Rename folder"
                      className="rounded p-1 text-navy-200 hover:bg-navy-600 hover:text-white cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteFolder(folder)}
                      aria-label={`Delete folder ${folder}`}
                      title="Delete folder"
                      className="rounded p-1 text-navy-200 hover:bg-red-600 hover:text-white cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {folders.length > 0 && folderCounts.unfiled > 0 && (
            <button
              type="button"
              onClick={() => setActiveFolder('__unfiled__')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeFolder === '__unfiled__'
                  ? 'border-navy-700 bg-navy-700 text-white'
                  : 'border-navy-200/80 bg-white text-slate-600 hover:bg-navy-50'
              }`}
            >
              Unfiled
              <span className={`tabular-nums ${activeFolder === '__unfiled__' ? 'text-navy-200' : 'text-slate-400'}`}>
                {folderCounts.unfiled}
              </span>
            </button>
          )}
        </div>

        {renamingFolder && (
          <form onSubmit={handleSubmitRenameFolder} className="flex flex-wrap items-center gap-2 border-t border-navy-100 pt-3">
            <span className="text-xs text-slate-600">Rename "{renamingFolder}" to:</span>
            <input
              type="text"
              maxLength={40}
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              autoFocus
              className="h-8 flex-1 min-w-[160px] rounded-lg border border-navy-200/80 bg-white px-2.5 text-xs text-slate-900 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
            />
            <button
              type="submit"
              className="inline-flex h-8 items-center rounded-lg bg-navy-700 px-3 text-xs font-medium text-white hover:bg-navy-800 cursor-pointer"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setRenamingFolder(null);
                setRenameDraft('');
                setFolderError(null);
              }}
              className="inline-flex h-8 items-center rounded-lg border border-navy-200/80 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
          </form>
        )}

        {folderError && (
          <p className="text-xs text-red-700">{folderError}</p>
        )}
      </section>

      {/* Search & Filter */}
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
            placeholder="Search saved links or watermarks…"
            className="h-10 w-full rounded-lg border border-navy-200/80 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20"
          />
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-navy-100 p-1 self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Active' },
              { id: 'expired', label: 'Expired' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStatusFilter(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table / Empty state */}
      {filteredLinks.length === 0 ? (
        <div className="rounded-xl border border-navy-200/80 bg-white px-6 py-14 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
            <Link2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-base font-semibold text-slate-900">
            {links.length === 0
              ? 'No viewer links created yet'
              : 'No saved links match your filter'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
            {links.length === 0
              ? 'Pick a video from your Google Drive or paste a Drive link to generate your first PIN-protected screening link.'
              : 'Try clearing your search or switching status filters.'}
          </p>
          {links.length === 0 && (
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-700 px-4 text-xs font-medium text-white hover:bg-navy-800 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create first link
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-navy-200/80 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-b border-navy-200/80 bg-navy-50/70 text-xs font-medium text-slate-600">
                  <th className="px-5 py-3">Video</th>
                  <th className="px-4 py-3">Folder</th>
                  <th className="px-4 py-3">PIN</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-100 text-sm">
                {filteredLinks.map((link) => {
                  const status = getLinkStatus(link.expiresAt);
                  const isRevealed = Boolean(revealedPins[link.id]);

                  return (
                    <tr
                      key={link.id}
                      className="transition-colors hover:bg-navy-50/50"
                    >
                      <td className="px-5 py-3.5 max-w-[280px]">
                        <p className="truncate font-medium text-slate-900">
                          {link.title}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                          {link.playlistCount && link.playlistCount >= 2 ? (
                            <span className="inline-flex items-center gap-1 font-medium text-navy-700 whitespace-nowrap">
                              <ListVideo className="h-3 w-3 shrink-0" aria-hidden="true" />
                              Playlist · {link.playlistCount} videos
                            </span>
                          ) : (
                            <span className="font-mono text-[11px] truncate max-w-[140px]">
                              {link.fileId}
                            </span>
                          )}
                          {link.watermark && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[110px]">
                                {link.watermark}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <select
                          aria-label={`Folder for ${link.title}`}
                          value={link.folder && folders.includes(link.folder) ? link.folder : ''}
                          onChange={(e) =>
                            onMoveLinkToFolder(link.id, e.target.value || undefined)
                          }
                          className="h-8 max-w-[140px] rounded-md border border-navy-200/80 bg-white px-2 text-xs text-slate-700 focus:border-navy-600 focus:outline-none focus:ring-2 focus:ring-navy-500/20 cursor-pointer"
                        >
                          <option value="">Unfiled</option>
                          {folders.map((folder) => (
                            <option key={folder} value={folder}>
                              {folder}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {link.pin ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-xs font-medium tracking-[0.14em] text-slate-800 tabular-nums">
                              {isRevealed
                                ? link.pin
                                : '•'.repeat(link.pin.length)}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleRevealPin(link.id)}
                              aria-label={isRevealed ? 'Hide PIN' : 'Show PIN'}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                            >
                              {isRevealed ? (
                                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Hidden</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {status === 'active' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                            Active
                          </span>
                        )}
                        {status === 'expiring' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
                            <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                            Expiring soon
                          </span>
                        )}
                        {status === 'expired' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                            <AlertCircle className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                            Expired
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {formatShortDate(link.expiresAt)}
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(link)}
                            title="Copy viewer link"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-navy-200/80 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            {copiedId === link.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                Copy
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onShare(link)}
                            title="QR Code & Invite Message"
                            aria-label={`Share details for ${link.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-navy-200/80 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                          >
                            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onPreview(link.token)}
                            title="Test Viewer Gate"
                            aria-label={`Test viewer gate for ${link.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-navy-200/80 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setPendingDelete(link)}
                            title="Remove from local vault"
                            aria-label={`Remove ${link.title} from saved links`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-navy-200/80 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Custom Delete Confirmation Modal (never window.confirm) */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/30 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
        >
          <div className="w-full max-w-md rounded-xl border border-navy-200/80 bg-white p-6 shadow-xl animate-vault-in">
            <h2
              id="delete-dialog-title"
              className="font-display text-lg font-semibold text-slate-900"
            >
              Remove link from saved list?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              This removes <span className="font-medium text-slate-900">{pendingDelete.title}</span> from your local VaultReel list. Your Google Drive video itself will not be deleted.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              To completely revoke access for someone who already has the link and PIN, change the file’s sharing in Google Drive back to Restricted.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="inline-flex h-9 items-center rounded-lg border border-navy-200/80 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete(pendingDelete.id);
                  setPendingDelete(null);
                }}
                className="inline-flex h-9 items-center rounded-lg bg-red-700 px-4 text-xs font-medium text-white hover:bg-red-800 cursor-pointer"
              >
                Remove Link
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Custom Delete Folder Confirmation Modal */}
      {pendingDeleteFolder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/30 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-folder-title"
        >
          <div className="w-full max-w-md rounded-xl border border-navy-200/80 bg-white p-6 shadow-xl animate-vault-in">
            <h2
              id="delete-folder-title"
              className="font-display text-lg font-semibold text-slate-900"
            >
              Remove folder "{pendingDeleteFolder}"?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              All saved links inside this folder will stay safe and simply move to <strong>Unfiled</strong>. Nothing will be deleted from your links or Google Drive.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteFolder(null)}
                className="inline-flex h-9 items-center rounded-lg border border-navy-200/80 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteFolder(pendingDeleteFolder);
                  if (activeFolder === pendingDeleteFolder) setActiveFolder('__all__');
                  setPendingDeleteFolder(null);
                }}
                className="inline-flex h-9 items-center rounded-lg bg-red-700 px-4 text-xs font-medium text-white hover:bg-red-800 cursor-pointer"
              >
                Remove Folder
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
