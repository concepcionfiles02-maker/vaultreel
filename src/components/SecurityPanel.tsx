import { ChangeEvent, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Download,
  Upload,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Smartphone,
} from 'lucide-react';
import { AdminSettings, SharedVideoLink } from '../types';
import { parseBackupJson } from '../lib/storage';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PWAInstallButton } from './PWAInstallButton';

interface SecurityPanelProps {
  user: User | null;
  settings: AdminSettings;
  links: SharedVideoLink[];
  onUpdateSettings: (next: AdminSettings) => void;
  onImportLinks: (imported: SharedVideoLink[]) => void;
  onSignOut: () => void;
}

export function SecurityPanel({
  user,
  settings,
  links,
  onUpdateSettings,
  onImportLinks,
  onSignOut,
}: SecurityPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  const handleExport = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'VaultReel',
        links,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vaultreel-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setNotice({ type: 'ok', text: `Exported ${links.length} saved link(s).` });
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseBackupJson(text);
      if (!result.ok) {
        setNotice({ type: 'error', text: result.error || 'Import failed.' });
        return;
      }
      onImportLinks(result.links);
      setNotice({
        type: 'ok',
        text: `Imported ${result.links.length} link(s) into your vault.`,
      });
    } catch {
      setNotice({ type: 'error', text: 'Unable to read the selected backup file.' });
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 animate-vault-in">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Security & account
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your connected Google Drive account, PIN preferences, and backups.
        </p>
      </div>

      {/* Google Account */}
      <section className="rounded-xl border border-navy-200/80 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              Connected Google account
            </p>
            <p className="mt-1 font-medium text-slate-900 truncate">
              {user?.displayName || 'Google Account'}
            </p>
            <p className="text-sm text-slate-600 truncate">
              {user?.email || 'Connected with Google Drive read-only access'}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>
        <p className="mt-4 border-t border-navy-100 pt-3 text-xs text-slate-500">
          Your Google Drive access token is held in memory only for this session and is cleared immediately when you sign out or refresh. Existing viewer links continue to work for your recipients anytime.
        </p>
      </section>

      {/* Vault Preferences */}
      <section className="rounded-xl border border-navy-200/80 bg-white p-6 space-y-5">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Preferences
        </h2>

        <div className="flex items-start justify-between gap-4 border-b border-navy-100 pb-5">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Remember PIN codes in saved list
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500 max-w-md">
              When enabled, newly generated PINs are stored locally in this browser so you can reveal and copy them later. Existing links are unaffected when toggled.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.rememberPins}
            onClick={() =>
              onUpdateSettings({
                ...settings,
                rememberPins: !settings.rememberPins,
              })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              settings.rememberPins ? 'bg-navy-700' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                settings.rememberPins ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-slate-900">
              Default invite message language
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Used when copying ready-to-send viewer invites.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ ...settings, messageLanguage: 'taglish' })
              }
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                settings.messageLanguage === 'taglish'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              Taglish
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ ...settings, messageLanguage: 'english' })
              }
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                settings.messageLanguage === 'english'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              English
            </button>
          </div>
        </div>
      </section>

      {/* Backup Export / Import */}
      <section className="rounded-xl border border-navy-200/80 bg-white p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Local backup
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Export your saved viewer links to move them to another browser or keep a backup copy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={links.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export JSON ({links.length})
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-200/80 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import JSON
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        {notice && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
              notice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {notice.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            )}
            <span>{notice.text}</span>
          </div>
        )}
      </section>
      {/* Install App (PWA) */}
      <section className="rounded-xl border border-navy-200/80 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-100 text-navy-700">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Install VaultReel app
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 max-w-md">
                {isInstalled
                  ? 'VaultReel is already installed on this device and running in standalone app mode.'
                  : isInstallable || isIOS
                  ? 'Install VaultReel on your phone or laptop home screen for faster app-style access without the browser bar.'
                  : 'Open your browser menu (Chrome, Edge, or Safari Share) and choose "Install app" or "Add to Home Screen" when hosted on your live domain.'}
              </p>
            </div>
          </div>
          {!isInstalled && (isInstallable || isIOS) && (
            <div className="shrink-0 self-start sm:self-auto">
              <PWAInstallButton variant="light" />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
