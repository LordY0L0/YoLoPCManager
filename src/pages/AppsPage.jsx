import React, { useMemo, useState } from 'react';
import {
  Package,
  Search,
  RefreshCw,
  Trash2,
  ExternalLink,
  HardDrive,
  SlidersHorizontal,
  Flame,
  Calendar,
  Building2,
} from 'lucide-react';
import ConfirmModal from '../components/ConfirmModal';
import { formatBytes } from '../utils/format';

const FILTERS = [
  { id: 'all', label: 'All Apps' },
  { id: 'heavy', label: 'Heavy (> 500 MB)' },
  { id: 'medium', label: 'Medium (> 100 MB)' },
  { id: 'user', label: 'Current User' },
];

export default function AppsPage({ apps, loading, onRefresh, notify }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('size'); // 'size' | 'name' | 'date'
  const [uninstallTarget, setUninstallTarget] = useState(null);

  const stats = useMemo(() => {
    const totalBytes = apps.reduce((s, a) => s + (a.sizeBytes || 0), 0);
    const heavyCount = apps.filter((a) => (a.sizeBytes || 0) >= 500 * 1024 * 1024).length;
    const heaviest = apps[0] || null;
    return { totalBytes, heavyCount, heaviest };
  }, [apps]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = apps.filter((a) => {
      if (filter === 'heavy' && (a.sizeBytes || 0) < 500 * 1024 * 1024) return false;
      if (filter === 'medium' && (a.sizeBytes || 0) < 100 * 1024 * 1024) return false;
      if (filter === 'user' && a.scope !== 'Current User') return false;
      if (
        q &&
        !a.name.toLowerCase().includes(q) &&
        !(a.publisher || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (sortBy === 'date') {
      return [...list].sort((a, b) => (b.installDate || '').localeCompare(a.installDate || ''));
    }
    return [...list].sort((a, b) => (b.sizeBytes || 0) - (a.sizeBytes || 0));
  }, [apps, search, filter, sortBy]);

  const maxAppSize = useMemo(
    () => Math.max(1, ...apps.map((a) => a.sizeBytes || 0)),
    [apps]
  );

  const handleConfirmUninstall = async () => {
    if (!uninstallTarget) return;
    const target = uninstallTarget;
    setUninstallTarget(null);

    const res = await window.pcManager.uninstallApp(target);
    if (res.ok) {
      notify(
        `Launched Windows uninstaller for "${target.name}". Click Refresh once uninstall completes.`,
        'success'
      );
    } else {
      notify(res.error || 'Could not start uninstaller.', 'error');
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">
            Installed Software &amp; Uninstaller
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Spot heavy installed software eating gigabytes on C:\ and uninstall safely using
            Windows&apos; official uninstallers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => window.pcManager.openWindowsAppsSettings()}
            className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            title="Open Windows Settings for Microsoft Store / UWP apps"
          >
            <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
            Windows Store Apps
          </button>

          <button
            onClick={onRefresh}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 text-white text-xs font-semibold shadow-lg shadow-cyan-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Scanning Apps...' : 'Refresh List'}
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/25 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Installed Desktop Apps</div>
            <div className="text-lg font-bold text-white tabular-nums">{apps.length}</div>
            <div className="text-[11px] text-slate-400">Detected from Windows Registry</div>
          </div>
        </div>

        <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/25 flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-slate-500">Heavy Software (&gt; 500 MB)</div>
            <div className="text-lg font-bold text-rose-300 tabular-nums">{stats.heavyCount}</div>
            <div className="text-[11px] text-slate-400 truncate">
              {stats.heaviest
                ? `Top: ${stats.heaviest.name} (${formatBytes(stats.heaviest.sizeBytes)})`
                : 'Scanning sizes...'}
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/25 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Tracked Software Footprint</div>
            <div className="text-lg font-bold text-amber-300 tabular-nums">
              {formatBytes(stats.totalBytes)}
            </div>
            <div className="text-[11px] text-slate-400">Combined app install sizes</div>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search app or publisher..."
              className="pl-8 pr-3 py-1.5 rounded-xl bg-[#0b0f18] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-60"
            />
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  filter === f.id
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    : 'bg-slate-800/70 text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-[#0b0f18] border border-slate-800 text-slate-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-cyan-500"
          >
            <option value="size">Sort: Heaviest First</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="date">Sort: Recently Installed</option>
          </select>
        </div>
      </div>

      {/* Software List */}
      <div className="rounded-2xl bg-[#111724] border border-slate-800/90 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <span>Showing {filtered.length} installed app(s)</span>
          <span className="text-[11px] text-slate-500">
            Click Uninstall to launch the app&apos;s official Windows uninstaller
          </span>
        </div>

        {loading && apps.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400 space-y-2">
            <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin mx-auto" />
            <div>Scanning installed software &amp; estimating app sizes...</div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No installed software matches your current filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/60">
            {filtered.map((app) => {
              const isHeavy = (app.sizeBytes || 0) >= 500 * 1024 * 1024;
              const isMedium = !isHeavy && (app.sizeBytes || 0) >= 100 * 1024 * 1024;
              const barPct = app.sizeBytes > 0 ? Math.max(2, (app.sizeBytes / maxAppSize) * 100) : 0;

              return (
                <div
                  key={app.id}
                  className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-800/35 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                        isHeavy
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          : isMedium
                          ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                          : 'bg-slate-800/90 text-slate-400 border-slate-700/70'
                      }`}
                    >
                      <Package className="w-4 h-4" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-100 truncate">
                          {app.name}
                        </span>
                        {app.version && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                            v{app.version}
                          </span>
                        )}
                        {isHeavy && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/25">
                            Heavy
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 flex-wrap text-[11px] text-slate-500 mt-1">
                        <span className="inline-flex items-center gap-1 truncate max-w-xs">
                          <Building2 className="w-3 h-3" />
                          {app.publisher || 'Unknown'}
                        </span>
                        <span>{app.scope}</span>
                        {app.installDate && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {app.installDate}
                          </span>
                        )}
                      </div>

                      {barPct > 0 && (
                        <div className="w-44 h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5">
                          <div
                            className={`h-full rounded-full ${
                              isHeavy
                                ? 'bg-gradient-to-r from-rose-500 to-orange-400'
                                : isMedium
                                ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                                : 'bg-gradient-to-r from-cyan-400 to-sky-400'
                            }`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right mr-2">
                      <div
                        className={`text-sm font-bold tabular-nums ${
                          isHeavy
                            ? 'text-rose-300'
                            : isMedium
                            ? 'text-amber-300'
                            : app.sizeBytes > 0
                            ? 'text-slate-200'
                            : 'text-slate-500'
                        }`}
                      >
                        {app.sizeBytes > 0 ? formatBytes(app.sizeBytes) : 'Unknown'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {app.sizeBytes > 0 ? 'Est. size' : 'Not reported'}
                      </div>
                    </div>

                    {app.installLocation && (
                      <button
                        onClick={() => window.pcManager.openInExplorer(app.installLocation)}
                        title={`Open install folder: ${app.installLocation}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      onClick={() => setUninstallTarget(app)}
                      disabled={app.noRemove}
                      title={
                        app.noRemove
                          ? 'Protected component (uninstall disabled by installer)'
                          : `Uninstall ${app.name}`
                      }
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 disabled:opacity-25 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Uninstall
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(uninstallTarget)}
        title={`Uninstall "${uninstallTarget?.name || ''}"?`}
        description="YoLoPC Manager will launch this application's official Windows uninstaller wizard so it removes cleanly. Follow the on-screen prompts, then click Refresh List."
        totalBytes={uninstallTarget?.sizeBytes || 0}
        allowPermanentToggle={false}
        confirmLabel="Launch Uninstaller"
        danger
        onCancel={() => setUninstallTarget(null)}
        onConfirm={handleConfirmUninstall}
      />
    </div>
  );
}
