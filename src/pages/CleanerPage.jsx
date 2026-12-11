import React, { useMemo, useState, useEffect } from 'react';
import {
  Sparkles,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Monitor,
  Globe,
  Code2,
  AppWindow,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { formatBytes, formatNumber } from '../utils/format';

const CATEGORY_META = {
  system: { label: 'Windows & System Junk', icon: Monitor, color: 'text-cyan-400 bg-cyan-500/15' },
  browsers: { label: 'Browser Caches (Logins Stay Safe)', icon: Globe, color: 'text-sky-400 bg-sky-500/15' },
  dev: { label: 'Developer & Package Caches', icon: Code2, color: 'text-violet-400 bg-violet-500/15' },
  apps: { label: 'Desktop App Caches', icon: AppWindow, color: 'text-emerald-400 bg-emerald-500/15' },
};

export default function CleanerPage({
  junkResult,
  junkBusy,
  junkProgress,
  lastCleaned,
  onScanJunk,
  onCleanJunk,
}) {
  const [selectedIds, setSelectedIds] = useState(new Set());

  // Initialize default selection whenever a fresh scan arrives
  useEffect(() => {
    if (junkResult?.items) {
      const defaults = new Set(
        junkResult.items
          .filter((it) => it.defaultSelected && it.bytes > 0)
          .map((it) => it.id)
      );
      setSelectedIds(defaults);
    }
  }, [junkResult]);

  const grouped = useMemo(() => {
    if (!junkResult?.items) return {};
    const map = {};
    for (const item of junkResult.items) {
      if (!map[item.category]) map[item.category] = [];
      map[item.category].push(item);
    }
    return map;
  }, [junkResult]);

  const selectedSummary = useMemo(() => {
    if (!junkResult?.items) return { bytes: 0, files: 0, count: 0 };
    let bytes = 0;
    let files = 0;
    let count = 0;
    for (const item of junkResult.items) {
      if (selectedIds.has(item.id) && item.bytes > 0) {
        bytes += item.bytes;
        files += item.files;
        count++;
      }
    }
    return { bytes, files, count };
  }, [junkResult, selectedIds]);

  const toggleItem = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllSafe = () => {
    if (!junkResult?.items) return;
    setSelectedIds(
      new Set(junkResult.items.filter((it) => it.risk === 'safe' && it.bytes > 0).map((it) => it.id))
    );
  };

  const clearSelection = () => setSelectedIds(new Set());

  return (
    <div className="p-6 space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Smart Junk &amp; Cache Cleaner</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Safely clear OS temp files, Recycle Bin, browser caches &amp; dev caches (npm, pip,
            Gradle). Passwords &amp; personal files are never touched.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onScanJunk}
            disabled={junkBusy}
            className="px-3.5 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${junkBusy ? 'animate-spin' : ''}`} />
            {junkBusy ? 'Working...' : 'Rescan'}
          </button>

          <button
            onClick={() => onCleanJunk(Array.from(selectedIds))}
            disabled={junkBusy || selectedSummary.bytes <= 0}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-xs font-semibold shadow-lg shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clean Selected ({formatBytes(selectedSummary.bytes)})
          </button>
        </div>
      </div>

      {/* Cleaned Celebration Banner */}
      {lastCleaned && !junkBusy && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="text-xs">
              <span className="text-emerald-300 font-semibold text-sm">
                Freed {formatBytes(lastCleaned.totalFreedBytes)}!
              </span>
              <span className="text-slate-300 ml-2">
                Removed {formatNumber(lastCleaned.totalDeleted)} junk items
                {lastCleaned.totalSkipped > 0
                  ? ` (${formatNumber(lastCleaned.totalSkipped)} active/in-use files safely skipped)`
                  : ''}
                .
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Progress Bar */}
      {junkBusy && (
        <div className="rounded-2xl bg-[#111724] border border-amber-500/30 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">
              {junkProgress?.phase === 'clean' ? 'Cleaning' : 'Scanning'}{' '}
              <span className="text-amber-300">{junkProgress?.label || 'caches...'}</span>
            </span>
            {junkProgress?.total ? (
              <span className="text-slate-400 tabular-nums">
                {junkProgress.current} / {junkProgress.total}
              </span>
            ) : null}
          </div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-200"
              style={{
                width: junkProgress?.total
                  ? `${Math.round((junkProgress.current / junkProgress.total) * 100)}%`
                  : '35%',
              }}
            />
          </div>
        </div>
      )}

      {/* Initial Empty State */}
      {!junkResult && !junkBusy && (
        <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-12 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Sparkles className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Find hidden temp &amp; cache files</h2>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              Scan Windows Temp, Recycle Bin, Chrome/Edge/Brave/Firefox caches, plus npm, pip,
              Gradle &amp; VS Code caches in seconds.
            </p>
          </div>
          <button
            onClick={onScanJunk}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-sm font-semibold shadow-lg shadow-amber-500/20 cursor-pointer"
          >
            Start Junk Scan
          </button>
        </div>
      )}

      {/* Summary Bar + Categories */}
      {junkResult && (
        <>
          <div className="rounded-2xl bg-[#111724] border border-slate-800/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 text-xs">
              <div>
                <span className="text-slate-400">Total Detected: </span>
                <strong className="text-white text-sm">{formatBytes(junkResult.totalBytes)}</strong>
              </div>
              <div className="h-4 w-px bg-slate-800" />
              <div>
                <span className="text-slate-400">Selected: </span>
                <strong className="text-amber-400 text-sm">
                  {formatBytes(selectedSummary.bytes)}
                </strong>
                <span className="text-slate-500 ml-1">
                  ({formatNumber(selectedSummary.files)} items)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <button
                onClick={selectAllSafe}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 cursor-pointer"
              >
                Select All Safe
              </button>
              <button
                onClick={clearSelection}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {Object.entries(CATEGORY_META).map(([catKey, meta]) => {
              const items = grouped[catKey] || [];
              if (!items.length) return null;
              const Icon = meta.icon;
              const catTotal = items.reduce((s, it) => s + it.bytes, 0);

              return (
                <div
                  key={catKey}
                  className="rounded-2xl bg-[#111724] border border-slate-800/90 overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${meta.color}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-semibold text-white">{meta.label}</span>
                    </div>
                    <span className="text-xs font-semibold text-slate-300 tabular-nums">
                      {formatBytes(catTotal)}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-800/60">
                    {items.map((item) => {
                      const checked = selectedIds.has(item.id);
                      const empty = item.bytes <= 0;
                      return (
                        <label
                          key={item.id}
                          className={`px-4 py-3 flex items-center justify-between gap-4 transition-colors ${
                            empty
                              ? 'opacity-50 cursor-default'
                              : 'hover:bg-slate-800/35 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked && !empty}
                              disabled={empty || junkBusy}
                              onChange={() => toggleItem(item.id)}
                              className="mt-1 accent-amber-500 w-4 h-4 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-medium text-slate-100">
                                  {item.name}
                                </span>
                                {item.risk === 'safe' ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                    <ShieldCheck className="w-2.5 h-2.5" />
                                    Safe
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                    Optional
                                  </span>
                                )}
                                {!item.accessible && (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                                    <Lock className="w-2.5 h-2.5" />
                                    Partial Access
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-400 mt-0.5">{item.description}</p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className={`text-sm font-bold tabular-nums ${
                                item.bytes >= 100 * 1024 * 1024
                                  ? 'text-amber-400'
                                  : item.bytes > 0
                                  ? 'text-slate-100'
                                  : 'text-slate-500'
                              }`}
                            >
                              {formatBytes(item.bytes)}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {empty ? 'Already clean' : `${formatNumber(item.files)} files`}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
