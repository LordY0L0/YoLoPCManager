import React, { useMemo, useState, useEffect } from 'react';
import {
  HardDrive,
  FolderOpen,
  Folder,
  FileText,
  ChevronRight,
  ArrowUp,
  ScanSearch,
  Square,
  Trash2,
  ExternalLink,
  Shield,
  AlertTriangle,
  Layers,
  ZoomIn,
} from 'lucide-react';
import TreemapChart from '../components/TreemapChart';
import ConfirmModal from '../components/ConfirmModal';
import {
  formatBytes,
  formatDuration,
  formatNumber,
  truncateMiddle,
} from '../utils/format';

export default function StoragePage({
  drives,
  scanning,
  progress,
  result,
  onStartScan,
  onCancelScan,
  onAfterDelete,
  notify,
}) {
  const [selectedTarget, setSelectedTarget] = useState(drives[0]?.path || 'C:\\');
  const [pathStack, setPathStack] = useState([]);
  const [safetyMap, setSafetyMap] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    if (result?.tree) {
      setPathStack([result.tree]);
    }
  }, [result]);

  const currentNode = pathStack[pathStack.length - 1] || null;
  const children = useMemo(() => currentNode?.children || [], [currentNode]);

  // Check safety level for currently displayed rows
  useEffect(() => {
    let alive = true;
    async function loadSafety() {
      const next = {};
      for (const child of children) {
        if (child.type === 'other') continue;
        try {
          const info = await window.pcManager.checkSafety(child.path);
          next[child.path] = info;
        } catch {
          next[child.path] = { safe: true, level: 'safe' };
        }
      }
      if (alive) setSafetyMap(next);
    }
    if (children.length > 0) loadSafety();
    return () => {
      alive = false;
    };
  }, [children]);

  const handlePickFolder = async () => {
    const picked = await window.pcManager.pickFolder();
    if (picked) {
      setSelectedTarget(picked);
      onStartScan(picked);
    }
  };

  const drillInto = (node) => {
    if (node.type === 'dir' && node.children && node.children.length > 0) {
      setPathStack((prev) => [...prev, node]);
    } else if (node.type === 'dir') {
      // Deep folder pruned by maxDepth — re-scan directly inside this folder!
      setSelectedTarget(node.path);
      onStartScan(node.path);
    }
  };

  const goUp = () => {
    if (pathStack.length > 1) {
      setPathStack((prev) => prev.slice(0, -1));
    }
  };

  const jumpToBreadcrumb = (index) => {
    setPathStack((prev) => prev.slice(0, index + 1));
  };

  const handleConfirmDelete = async ({ permanent }) => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);

    const res = await window.pcManager.deletePaths([target.path], { permanent });
    if (res.succeeded > 0) {
      notify(
        `Removed "${target.name}" (${
          permanent ? 'permanently deleted' : 'moved to Recycle Bin'
        }).`,
        'success'
      );
      // Remove item locally from current view immediately & refresh drives
      setPathStack((prev) =>
        prev.map((node) => ({
          ...node,
          children: node.children
            ? node.children.filter((c) => c.path !== target.path)
            : node.children,
        }))
      );
      onAfterDelete?.();
    } else {
      notify(res.results?.[0]?.error || 'Could not delete item.', 'error');
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Visual Storage Analyzer</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            See every gigabyte visually — click any block or folder to drill straight down to the
            culprit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedTarget}
            onChange={(e) => setSelectedTarget(e.target.value)}
            disabled={scanning}
            className="bg-[#111724] border border-slate-700/90 text-slate-100 text-xs font-medium rounded-xl px-3 py-2 focus:outline-none focus:border-cyan-500"
          >
            {drives.map((d) => (
              <option key={d.id} value={d.path}>
                {d.id} {d.label} ({formatBytes(d.freeBytes)} free)
              </option>
            ))}
            {!drives.some((d) => d.path === selectedTarget) && (
              <option value={selectedTarget}>{truncateMiddle(selectedTarget, 34)}</option>
            )}
          </select>

          <button
            onClick={handlePickFolder}
            disabled={scanning}
            className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
            Pick Folder
          </button>

          {scanning ? (
            <button
              onClick={onCancelScan}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop Scan
            </button>
          ) : (
            <button
              onClick={() => onStartScan(selectedTarget)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 text-white text-xs font-semibold shadow-lg shadow-cyan-500/20 flex items-center gap-1.5 cursor-pointer"
            >
              <ScanSearch className="w-3.5 h-3.5" />
              Scan Now
            </button>
          )}
        </div>
      </div>

      {/* Live Scanning Progress */}
      {scanning && (
        <div className="rounded-2xl bg-[#111724] border border-cyan-500/30 p-5 space-y-3 shadow-lg shadow-cyan-500/5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-3 h-3 rounded-full bg-cyan-400 animate-ping" />
              <span className="text-sm font-semibold text-white">
                Analyzing {selectedTarget}...
              </span>
            </div>
            <span className="text-xs text-cyan-300 font-mono">
              {progress ? formatDuration(progress.elapsedMs) : 'Starting...'}
            </span>
          </div>

          <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full w-1/3 bg-gradient-to-r from-cyan-400 via-sky-500 to-indigo-500 rounded-full animate-pulse" />
          </div>

          {progress && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <div className="flex items-center gap-4">
                <span>
                  Mapped: <strong className="text-white">{formatBytes(progress.totalBytes)}</strong>
                </span>
                <span>
                  Files: <strong className="text-white">{formatNumber(progress.scannedFiles)}</strong>
                </span>
                <span>
                  Folders: <strong className="text-white">{formatNumber(progress.scannedDirs)}</strong>
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 truncate max-w-md">
                {truncateMiddle(progress.currentPath, 58)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Empty State */}
      {!scanning && !result && (
        <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-12 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <HardDrive className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">Ready to map your drive</h2>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Click <strong>Scan Now</strong> to analyze{' '}
              <span className="font-mono text-cyan-300">{selectedTarget}</span>. Our multi-threaded
              engine maps all folders &amp; top large files safely without freezing the app.
            </p>
          </div>
          <button
            onClick={() => onStartScan(selectedTarget)}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 text-white text-sm font-semibold shadow-lg shadow-cyan-500/20 cursor-pointer"
          >
            Start Analyzing {selectedTarget}
          </button>
        </div>
      )}

      {/* Results Workspace */}
      {!scanning && result && currentNode && (
        <div className="space-y-5">
          {/* Category Breakdown Bar */}
          {result.categories?.length > 0 && (
            <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  Storage by File Type ({formatBytes(result.stats.totalBytes)} across{' '}
                  {formatNumber(result.stats.scannedFiles)} files)
                </span>
                <span className="text-slate-500">
                  Scanned in {formatDuration(result.stats.elapsedMs)}
                </span>
              </div>

              <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-800 gap-0.5">
                {result.categories.map((cat) => {
                  const pct = (cat.bytes / (result.stats.totalBytes || 1)) * 100;
                  if (pct < 0.8) return null;
                  return (
                    <div
                      key={cat.id}
                      style={{ width: `${pct}%`, backgroundColor: cat.color }}
                      title={`${cat.label}: ${formatBytes(cat.bytes)} (${pct.toFixed(1)}%)`}
                      className="h-full transition-all"
                    />
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {result.categories.map((cat) => (
                  <div key={cat.id} className="flex items-center gap-1.5 text-xs">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="text-slate-300">{cat.label}</span>
                    <span className="text-slate-500 font-medium">{formatBytes(cat.bytes)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Breadcrumb + Treemap */}
          <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1 flex-wrap text-xs">
                <button
                  onClick={goUp}
                  disabled={pathStack.length <= 1}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 cursor-pointer mr-1"
                  title="Go up one level"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                {pathStack.map((node, idx) => (
                  <React.Fragment key={`${node.path}-${idx}`}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-600" />}
                    <button
                      onClick={() => jumpToBreadcrumb(idx)}
                      className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                        idx === pathStack.length - 1
                          ? 'bg-cyan-500/15 text-cyan-300 font-semibold'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      {node.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
              <div className="text-xs font-semibold text-white">
                Current Folder: <span className="text-cyan-400">{formatBytes(currentNode.size)}</span>
              </div>
            </div>

            <TreemapChart
              items={children}
              totalSize={currentNode.size}
              onSelectNode={drillInto}
            />
          </div>

          {/* Ranked Folder / File Breakdown Table */}
          <div className="rounded-2xl bg-[#111724] border border-slate-800/90 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Largest Items Inside {currentNode.name}
              </span>
              <span className="text-xs text-slate-500">{children.length} items shown</span>
            </div>

            <div className="divide-y divide-slate-800/60">
              {children.map((item, idx) => {
                const pct =
                  currentNode.size > 0 ? Math.min(100, (item.size / currentNode.size) * 100) : 0;
                const safety = safetyMap[item.path] || { safe: true, level: 'safe' };
                const isDir = item.type === 'dir';
                const isOther = item.type === 'other';
                const hasTreeChildren = isDir && item.children && item.children.length > 0;

                return (
                  <div
                    key={`${item.path}-${idx}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-slate-800/35 transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isDir
                            ? 'bg-cyan-500/15 text-cyan-400'
                            : isOther
                            ? 'bg-slate-800 text-slate-400'
                            : 'bg-indigo-500/15 text-indigo-400'
                        }`}
                      >
                        {isDir ? (
                          <Folder className="w-4 h-4" />
                        ) : isOther ? (
                          <Layers className="w-4 h-4" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => isDir && drillInto(item)}
                            disabled={!isDir}
                            className={`text-sm font-medium truncate text-left ${
                              isDir
                                ? 'text-slate-100 hover:text-cyan-300 cursor-pointer'
                                : 'text-slate-200 cursor-default'
                            }`}
                          >
                            {item.name}
                          </button>
                          {safety.level === 'protected' && (
                            <span
                              title={safety.reason}
                              className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 shrink-0"
                            >
                              <Shield className="w-2.5 h-2.5 text-emerald-400" />
                              Protected
                            </span>
                          )}
                          {safety.level === 'caution' && (
                            <span
                              title={safety.reason}
                              className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/25 shrink-0"
                            >
                              <AlertTriangle className="w-2.5 h-2.5" />
                              App/OS
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="w-36 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-400"
                              style={{ width: `${Math.max(2, pct)}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {pct.toFixed(1)}%
                            {isDir && item.fileCount ? ` • ${formatNumber(item.fileCount)} files` : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-bold text-white tabular-nums mr-2">
                        {formatBytes(item.size)}
                      </span>

                      {!isOther && (
                        <>
                          {isDir && !hasTreeChildren && (
                            <button
                              onClick={() => drillInto(item)}
                              title="Deep scan this folder"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <ZoomIn className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => window.pcManager.openInExplorer(item.path)}
                            title="Open in File Explorer"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => safety.safe && setDeleteTarget(item)}
                            disabled={!safety.safe}
                            title={
                              safety.safe
                                ? 'Move to Recycle Bin'
                                : `Protected: ${safety.reason}`
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Remove "${deleteTarget?.name || ''}"?`}
        description="Double-check before removing folders or files. By default, items go safely to your Windows Recycle Bin."
        items={deleteTarget ? [{ path: deleteTarget.path, size: deleteTarget.size }] : []}
        totalBytes={deleteTarget?.size || 0}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
