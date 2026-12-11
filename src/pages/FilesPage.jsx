import React, { useMemo, useState, useEffect } from 'react';
import {
  FileBox,
  Copy,
  Search,
  Trash2,
  ExternalLink,
  ScanSearch,
  Square,
  FolderPlus,
  Wand2,
  CheckCircle2,
} from 'lucide-react';
import ConfirmModal from '../components/ConfirmModal';
import {
  formatBytes,
  formatDate,
  formatDuration,
  formatNumber,
  truncateMiddle,
} from '../utils/format';

const SIZE_FILTERS = [
  { label: '> 50 MB', bytes: 50 * 1024 * 1024 },
  { label: '> 100 MB', bytes: 100 * 1024 * 1024 },
  { label: '> 500 MB', bytes: 500 * 1024 * 1024 },
  { label: '> 1 GB', bytes: 1024 * 1024 * 1024 },
];

const DUP_MIN_SIZES = [
  { label: '> 1 MB', bytes: 1024 * 1024 },
  { label: '> 10 MB', bytes: 10 * 1024 * 1024 },
  { label: '> 50 MB', bytes: 50 * 1024 * 1024 },
];

export default function FilesPage({
  storageResult,
  storageScanning,
  onStartStorageScan,
  dupScanning,
  dupProgress,
  dupResult,
  onStartDupScan,
  onCancelDupScan,
  onAfterDelete,
  notify,
}) {
  const [subTab, setSubTab] = useState('large'); // 'large' | 'duplicates'

  // Large files state
  const [minLargeBytes, setMinLargeBytes] = useState(100 * 1024 * 1024);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLarge, setSelectedLarge] = useState(new Set());
  const [removedPaths, setRemovedPaths] = useState(new Set());

  // Duplicates state
  const [userFolders, setUserFolders] = useState([]);
  const [selectedRoots, setSelectedRoots] = useState(new Set());
  const [dupMinSize, setDupMinSize] = useState(1024 * 1024);
  const [selectedDupPaths, setSelectedDupPaths] = useState(new Set());

  // Confirm modal state
  const [confirmState, setConfirmState] = useState(null);

  useEffect(() => {
    window.pcManager?.getUserFolders().then((folders) => {
      setUserFolders(folders || []);
      setSelectedRoots(new Set((folders || []).map((f) => f.path)));
    });
  }, []);

  const filteredLargeFiles = useMemo(() => {
    const list = storageResult?.largeFiles || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((f) => {
      if (removedPaths.has(f.path)) return false;
      if (f.size < minLargeBytes) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [storageResult, minLargeBytes, searchQuery, removedPaths]);

  const selectedLargeList = useMemo(
    () => filteredLargeFiles.filter((f) => selectedLarge.has(f.path)),
    [filteredLargeFiles, selectedLarge]
  );

  const visibleDupGroups = useMemo(() => {
    if (!dupResult?.groups) return [];
    return dupResult.groups
      .map((g) => ({
        ...g,
        files: g.files.filter((f) => !removedPaths.has(f.path)),
      }))
      .filter((g) => g.files.length >= 2);
  }, [dupResult, removedPaths]);

  const selectedDupFiles = useMemo(() => {
    const out = [];
    for (const g of visibleDupGroups) {
      for (const f of g.files) {
        if (selectedDupPaths.has(f.path)) out.push(f);
      }
    }
    return out;
  }, [visibleDupGroups, selectedDupPaths]);

  const toggleLarge = (p) => {
    setSelectedLarge((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const toggleDupFile = (p) => {
    setSelectedDupPaths((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const autoSelectDuplicates = () => {
    const next = new Set();
    for (const g of visibleDupGroups) {
      // Keep index 0 (oldest original), select every copy
      for (let i = 1; i < g.files.length; i++) {
        next.add(g.files[i].path);
      }
    }
    setSelectedDupPaths(next);
  };

  const handleAddCustomFolder = async () => {
    const picked = await window.pcManager.pickFolder();
    if (!picked) return;
    if (!userFolders.some((f) => f.path.toLowerCase() === picked.toLowerCase())) {
      setUserFolders((prev) => [...prev, { id: picked, label: picked.split('\\').pop() || picked, path: picked }]);
    }
    setSelectedRoots((prev) => new Set([...prev, picked]));
  };

  const handleConfirmDelete = async ({ permanent }) => {
    if (!confirmState) return;
    const items = confirmState.items;
    const mode = confirmState.mode;
    setConfirmState(null);

    const res = await window.pcManager.deletePaths(
      items.map((it) => it.path),
      { permanent }
    );

    if (res.succeeded > 0) {
      const okPaths = res.results.filter((r) => r.ok).map((r) => r.path);
      setRemovedPaths((prev) => new Set([...prev, ...okPaths]));
      if (mode === 'large') setSelectedLarge(new Set());
      if (mode === 'dup') setSelectedDupPaths(new Set());
      notify(
        `Removed ${res.succeeded} file(s) and freed ${formatBytes(res.totalFreed)}.`,
        'success'
      );
      onAfterDelete?.();
    }
    if (res.failed > 0) {
      notify(`${res.failed} file(s) could not be removed (protected or in use).`, 'error');
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      {/* Header & Sub-tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">Large &amp; Duplicate Files</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Quickly spot single files hogging gigabytes or identical duplicate copies wasting space.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#111724] border border-slate-800">
          <button
            onClick={() => setSubTab('large')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'large'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <FileBox className="w-3.5 h-3.5" />
            Large Files
            {filteredLargeFiles.length > 0 && (
              <span className="ml-1 px-1.5 py-0.2 rounded bg-slate-800 text-[10px]">
                {filteredLargeFiles.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setSubTab('duplicates')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'duplicates'
                ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
            Duplicates
            {visibleDupGroups.length > 0 && (
              <span className="ml-1 px-1.5 py-0.2 rounded bg-slate-800 text-[10px]">
                {visibleDupGroups.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ================= TAB 1: LARGE FILES ================= */}
      {subTab === 'large' && (
        <div className="space-y-4">
          {!storageResult ? (
            <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-12 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <FileBox className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Find your biggest files on C:\</h2>
                <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                  Run a storage scan to list the top 250 largest files (&gt;50 MB) across your
                  drive — great for catching old ISOs, video recordings &amp; installers.
                </p>
              </div>
              <button
                onClick={() => onStartStorageScan('C:\\')}
                disabled={storageScanning}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 text-white text-sm font-semibold shadow-lg shadow-cyan-500/20 cursor-pointer disabled:opacity-50"
              >
                {storageScanning ? 'Scanning Drive C:\\...' : 'Scan C:\\ for Large Files'}
              </button>
            </div>
          ) : (
            <>
              {/* Filter toolbar */}
              <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by name or path..."
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-[#0b0f18] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-56"
                    />
                  </div>

                  <div className="flex items-center gap-1">
                    {SIZE_FILTERS.map((sf) => (
                      <button
                        key={sf.label}
                        onClick={() => setMinLargeBytes(sf.bytes)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                          minLargeBytes === sf.bytes
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                            : 'bg-slate-800/70 text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        {sf.label}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedLargeList.length > 0 && (
                  <button
                    onClick={() =>
                      setConfirmState({
                        mode: 'large',
                        title: `Remove ${selectedLargeList.length} large file(s)?`,
                        description:
                          'Selected files will be moved to your Windows Recycle Bin unless you check Permanent Delete.',
                        items: selectedLargeList,
                        totalBytes: selectedLargeList.reduce((s, f) => s + f.size, 0),
                      })
                    }
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove {selectedLargeList.length} (
                    {formatBytes(selectedLargeList.reduce((s, f) => s + f.size, 0))})
                  </button>
                )}
              </div>

              {/* Large files list */}
              <div className="rounded-2xl bg-[#111724] border border-slate-800/90 overflow-hidden">
                {filteredLargeFiles.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No files match this size threshold or filter. Try lowering the size filter to
                    &gt; 50 MB.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/60">
                    {filteredLargeFiles.map((file) => {
                      const checked = selectedLarge.has(file.path);
                      return (
                        <div
                          key={file.path}
                          className="px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-slate-800/35 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLarge(file.path)}
                              className="accent-cyan-500 w-4 h-4 cursor-pointer shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-slate-100 truncate">
                                  {file.name}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-mono shrink-0">
                                  {file.ext}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                                {truncateMiddle(file.dir, 78)} • Modified {formatDate(file.mtimeMs)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-bold text-amber-300 tabular-nums mr-2">
                              {formatBytes(file.size)}
                            </span>
                            <button
                              onClick={() => window.pcManager.openInExplorer(file.path)}
                              title="Reveal in Explorer"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() =>
                                setConfirmState({
                                  mode: 'large',
                                  title: `Remove "${file.name}"?`,
                                  description:
                                    'This file will be moved safely to your Windows Recycle Bin by default.',
                                  items: [file],
                                  totalBytes: file.size,
                                })
                              }
                              title="Move to Recycle Bin"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ================= TAB 2: DUPLICATE FINDER ================= */}
      {subTab === 'duplicates' && (
        <div className="space-y-4">
          {/* Folder & size picker */}
          <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Folders to Scan for Exact Duplicates (SHA-256 Verified)
              </span>
              <div className="flex items-center gap-2">
                {DUP_MIN_SIZES.map((s) => (
                  <button
                    key={s.label}
                    onClick={() => setDupMinSize(s.bytes)}
                    disabled={dupScanning}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      dupMinSize === s.bytes
                        ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30'
                        : 'bg-slate-800 text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {userFolders.map((f) => {
                const active = selectedRoots.has(f.path);
                return (
                  <button
                    key={f.path}
                    disabled={dupScanning}
                    onClick={() =>
                      setSelectedRoots((prev) => {
                        const next = new Set(prev);
                        if (next.has(f.path)) next.delete(f.path);
                        else next.add(f.path);
                        return next;
                      })
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-violet-500/15 text-violet-200 border-violet-500/40'
                        : 'bg-slate-900 text-slate-500 border-slate-800 hover:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}

              <button
                onClick={handleAddCustomFolder}
                disabled={dupScanning}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-cyan-400" />
                Add Folder
              </button>

              <div className="flex-1" />

              {dupScanning ? (
                <button
                  onClick={onCancelDupScan}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  disabled={selectedRoots.size === 0}
                  onClick={() => {
                    setSelectedDupPaths(new Set());
                    onStartDupScan({
                      roots: Array.from(selectedRoots),
                      minSizeBytes: dupMinSize,
                    });
                  }}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-600 hover:from-violet-400 hover:to-indigo-500 text-white text-xs font-semibold shadow-lg shadow-violet-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                  Find Duplicates
                </button>
              )}
            </div>
          </div>

          {/* Duplicate Scan Progress */}
          {dupScanning && (
            <div className="rounded-2xl bg-[#111724] border border-violet-500/30 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">
                  {dupProgress?.stage === 'hashing-full'
                    ? 'Verifying exact SHA-256 matches...'
                    : dupProgress?.stage === 'hashing-partial'
                    ? 'Checking fast partial fingerprints...'
                    : 'Indexing files by size...'}
                </span>
                <span className="text-violet-300 font-mono">
                  {dupProgress ? formatDuration(dupProgress.elapsedMs) : 'Starting...'}
                </span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full w-1/2 bg-gradient-to-r from-violet-400 to-cyan-400 rounded-full animate-pulse" />
              </div>
              {dupProgress && (
                <div className="text-[11px] text-slate-400 flex items-center justify-between">
                  <span>Scanned {formatNumber(dupProgress.scannedFiles)} files</span>
                  {dupProgress.candidateGroups != null && (
                    <span>{formatNumber(dupProgress.candidateGroups)} candidate groups</span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Duplicate Results */}
          {!dupScanning && dupResult && (
            <>
              <div className="rounded-2xl bg-[#111724] border border-slate-800/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-xs">
                  <span>
                    Duplicate Groups:{' '}
                    <strong className="text-white">{visibleDupGroups.length}</strong>
                  </span>
                  <span>
                    Wasted Space:{' '}
                    <strong className="text-violet-300">
                      {formatBytes(
                        visibleDupGroups.reduce((s, g) => s + g.size * (g.files.length - 1), 0)
                      )}
                    </strong>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {visibleDupGroups.length > 0 && (
                    <button
                      onClick={autoSelectDuplicates}
                      className="px-3 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border border-violet-500/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Auto-Select Copies (Keep Oldest)
                    </button>
                  )}

                  {selectedDupFiles.length > 0 && (
                    <button
                      onClick={() =>
                        setConfirmState({
                          mode: 'dup',
                          title: `Remove ${selectedDupFiles.length} duplicate file(s)?`,
                          description:
                            'Only the copies you selected will be removed. Make sure at least 1 copy per group stays unchecked.',
                          items: selectedDupFiles,
                          totalBytes: selectedDupFiles.reduce((s, f) => s + f.size, 0),
                        })
                      }
                      className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Trash Selected ({formatBytes(selectedDupFiles.reduce((s, f) => s + f.size, 0))})
                    </button>
                  )}
                </div>
              </div>

              {visibleDupGroups.length === 0 ? (
                <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-10 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                  <div className="text-sm font-semibold text-white">No duplicate files found!</div>
                  <div className="text-xs text-slate-400">
                    Scanned {formatNumber(dupResult.scannedFiles)} files across your selected
                    folders.
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleDupGroups.map((group) => (
                    <div
                      key={group.hash}
                      className="rounded-2xl bg-[#111724] border border-slate-800/90 overflow-hidden"
                    >
                      <div className="px-4 py-2.5 bg-[#141b2b] border-b border-slate-800/80 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Copy className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                          <span className="font-semibold text-white truncate">{group.name}</span>
                          <span className="text-slate-500 shrink-0">
                            ({group.files.length} identical copies × {formatBytes(group.size)})
                          </span>
                        </div>
                        <span className="text-violet-300 font-semibold shrink-0 ml-2">
                          Wasting {formatBytes(group.size * (group.files.length - 1))}
                        </span>
                      </div>

                      <div className="divide-y divide-slate-800/50">
                        {group.files.map((file, idx) => {
                          const checked = selectedDupPaths.has(file.path);
                          return (
                            <div
                              key={file.path}
                              className="px-4 py-2 flex items-center justify-between gap-3 hover:bg-slate-800/30"
                            >
                              <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleDupFile(file.path)}
                                  className="accent-violet-500 w-4 h-4 cursor-pointer shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-mono text-slate-200 truncate">
                                      {file.path}
                                    </span>
                                    {idx === 0 && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 shrink-0">
                                        Original (Oldest)
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Modified {formatDate(file.mtimeMs)}
                                  </div>
                                </div>
                              </label>
                              <button
                                onClick={() => window.pcManager.openInExplorer(file.path)}
                                title="Reveal in Explorer"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        items={confirmState?.items || []}
        totalBytes={confirmState?.totalBytes || 0}
        onCancel={() => setConfirmState(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
