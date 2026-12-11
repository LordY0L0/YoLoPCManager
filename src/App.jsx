import React, { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import TitleBar from './components/TitleBar';
import Sidebar from './components/Sidebar';
import OverviewPage from './pages/OverviewPage';
import StoragePage from './pages/StoragePage';
import CleanerPage from './pages/CleanerPage';
import AppsPage from './pages/AppsPage';
import FilesPage from './pages/FilesPage';
import OptimizerPage from './pages/OptimizerPage';

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');

  // Shared Drives & Live Metrics
  const [drives, setDrives] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [cpuHistory, setCpuHistory] = useState([]);
  const [ramHistory, setRamHistory] = useState([]);

  // Storage Analyzer shared state
  const [storageScanning, setStorageScanning] = useState(false);
  const [storageProgress, setStorageProgress] = useState(null);
  const [storageResult, setStorageResult] = useState(null);

  // Junk Cleaner shared state
  const [junkBusy, setJunkBusy] = useState(false);
  const [junkProgress, setJunkProgress] = useState(null);
  const [junkResult, setJunkResult] = useState(null);
  const [lastCleaned, setLastCleaned] = useState(null);

  // Duplicate Finder shared state
  const [dupScanning, setDupScanning] = useState(false);
  const [dupProgress, setDupProgress] = useState(null);
  const [dupResult, setDupResult] = useState(null);

  // Installed Apps shared state
  const [appsList, setAppsList] = useState([]);
  const [appsLoading, setAppsLoading] = useState(false);

  // Toast notifications
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshDrives = useCallback(async () => {
    try {
      const list = await window.pcManager.getDrives();
      setDrives(list || []);
    } catch {
      // ignore
    }
  }, []);

  const loadInstalledApps = useCallback(async () => {
    setAppsLoading(true);
    try {
      const list = await window.pcManager.getInstalledApps();
      setAppsList(list || []);
    } catch {
      // ignore
    } finally {
      setAppsLoading(false);
    }
  }, []);

  const runJunkScan = useCallback(async () => {
    setJunkBusy(true);
    setJunkProgress({ phase: 'scan', current: 0, total: 16, label: 'Starting...' });
    try {
      const res = await window.pcManager.scanJunk();
      setJunkResult(res);
    } catch (err) {
      notify(`Junk scan failed: ${err.message}`, 'error');
    } finally {
      setJunkBusy(false);
      setJunkProgress(null);
    }
  }, [notify]);

  const runJunkClean = useCallback(
    async (selectedIds) => {
      if (!selectedIds || selectedIds.length === 0) return;
      setJunkBusy(true);
      setJunkProgress({ phase: 'clean', current: 0, total: selectedIds.length, label: 'Cleaning...' });
      try {
        const res = await window.pcManager.cleanJunk(selectedIds);
        setLastCleaned(res);
        notify(`Cleaned ${res.totalDeleted} junk items!`, 'success');
        await refreshDrives();
        const refreshed = await window.pcManager.scanJunk();
        setJunkResult(refreshed);
      } catch (err) {
        notify(`Cleanup failed: ${err.message}`, 'error');
      } finally {
        setJunkBusy(false);
        setJunkProgress(null);
      }
    },
    [notify, refreshDrives]
  );

  const startStorageScan = useCallback(
    async (rootPath) => {
      setStorageScanning(true);
      setStorageProgress(null);
      try {
        await window.pcManager.startStorageScan({ rootPath: rootPath || 'C:\\' });
      } catch (err) {
        setStorageScanning(false);
        notify(`Could not start scan: ${err.message}`, 'error');
      }
    },
    [notify]
  );

  const cancelStorageScan = useCallback(async () => {
    await window.pcManager.cancelStorageScan();
    setStorageScanning(false);
    setStorageProgress(null);
    notify('Storage scan stopped.', 'info');
  }, [notify]);

  const startDuplicateScan = useCallback(
    async (options) => {
      setDupScanning(true);
      setDupProgress(null);
      try {
        await window.pcManager.startDuplicateScan(options);
      } catch (err) {
        setDupScanning(false);
        notify(`Duplicate scan failed: ${err.message}`, 'error');
      }
    },
    [notify]
  );

  const cancelDuplicateScan = useCallback(async () => {
    await window.pcManager.cancelDuplicateScan();
    setDupScanning(false);
    setDupProgress(null);
    notify('Duplicate scan stopped.', 'info');
  }, [notify]);

  // Initial load & live subscriptions
  useEffect(() => {
    if (!window.pcManager) return;

    refreshDrives();
    runJunkScan();
    loadInstalledApps();

    const pollMetrics = async () => {
      try {
        const m = await window.pcManager.getLiveMetrics();
        setMetrics(m);
        setCpuHistory((prev) => [...prev.slice(-39), m.cpuPercent]);
        setRamHistory((prev) => [...prev.slice(-39), m.memPercent]);
      } catch {
        // ignore
      }
    };
    pollMetrics();
    const timer = setInterval(pollMetrics, 1400);

    const unsubStorageProg = window.pcManager.onStorageProgress((p) => setStorageProgress(p));
    const unsubStorageDone = window.pcManager.onStorageDone((res) => {
      setStorageScanning(false);
      setStorageProgress(null);
      setStorageResult(res);
      notify(`Storage scan complete for ${res.rootPath}`, 'success');
    });
    const unsubStorageErr = window.pcManager.onStorageError((err) => {
      setStorageScanning(false);
      setStorageProgress(null);
      if (!err?.cancelled) notify(err?.error || 'Storage scan error', 'error');
    });

    const unsubJunkProg = window.pcManager.onJunkProgress((p) => setJunkProgress(p));

    const unsubDupProg = window.pcManager.onDuplicateProgress((p) => setDupProgress(p));
    const unsubDupDone = window.pcManager.onDuplicateDone((res) => {
      setDupScanning(false);
      setDupProgress(null);
      setDupResult(res);
      notify(`Found ${res.totalGroups} duplicate file group(s).`, 'success');
    });
    const unsubDupErr = window.pcManager.onDuplicateError((err) => {
      setDupScanning(false);
      setDupProgress(null);
      if (!err?.cancelled) notify(err?.error || 'Duplicate scan error', 'error');
    });

    return () => {
      clearInterval(timer);
      unsubStorageProg();
      unsubStorageDone();
      unsubStorageErr();
      unsubJunkProg();
      unsubDupProg();
      unsubDupDone();
      unsubDupErr();
    };
  }, [refreshDrives, runJunkScan, loadInstalledApps, notify]);

  const systemDrive = drives.find((d) => d.isSystem) || drives[0];

  const handleAnalyzeDrive = (drivePath) => {
    setActiveTab('storage');
    startStorageScan(drivePath);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0b0e14] text-slate-100 overflow-hidden">
      <TitleBar hostname={metrics?.hostname} />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          systemDrive={systemDrive}
          metrics={metrics}
          junkBytes={junkResult?.totalBytes || 0}
          heavyAppsCount={appsList.filter((a) => (a.sizeBytes || 0) >= 500 * 1024 * 1024).length}
          onRefreshDrives={refreshDrives}
        />

        <main className="flex-1 overflow-y-auto bg-[#0b0e14]">
          {activeTab === 'overview' && (
            <OverviewPage
              drives={drives}
              metrics={metrics}
              junkResult={junkResult}
              junkBusy={junkBusy}
              appsList={appsList}
              storageResult={storageResult}
              storageScanning={storageScanning}
              onNavigate={setActiveTab}
              onRunJunkScan={runJunkScan}
              onAnalyzeDrive={handleAnalyzeDrive}
            />
          )}

          {activeTab === 'storage' && (
            <StoragePage
              drives={drives}
              scanning={storageScanning}
              progress={storageProgress}
              result={storageResult}
              onStartScan={startStorageScan}
              onCancelScan={cancelStorageScan}
              onAfterDelete={refreshDrives}
              notify={notify}
            />
          )}

          {activeTab === 'cleaner' && (
            <CleanerPage
              junkResult={junkResult}
              junkBusy={junkBusy}
              junkProgress={junkProgress}
              lastCleaned={lastCleaned}
              onScanJunk={runJunkScan}
              onCleanJunk={runJunkClean}
            />
          )}

          {activeTab === 'apps' && (
            <AppsPage
              apps={appsList}
              loading={appsLoading}
              onRefresh={() => {
                loadInstalledApps();
                refreshDrives();
              }}
              notify={notify}
            />
          )}

          {activeTab === 'files' && (
            <FilesPage
              storageResult={storageResult}
              storageScanning={storageScanning}
              onStartStorageScan={(p) => {
                startStorageScan(p);
                setActiveTab('storage');
              }}
              dupScanning={dupScanning}
              dupProgress={dupProgress}
              dupResult={dupResult}
              onStartDupScan={startDuplicateScan}
              onCancelDupScan={cancelDuplicateScan}
              onAfterDelete={refreshDrives}
              notify={notify}
            />
          )}

          {activeTab === 'optimizer' && (
            <OptimizerPage
              metrics={metrics}
              cpuHistory={cpuHistory}
              ramHistory={ramHistory}
              notify={notify}
            />
          )}
        </main>
      </div>

      {/* Toast Stack */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-3.5 py-2.5 rounded-xl border shadow-xl backdrop-blur-md flex items-center gap-2.5 text-xs font-medium ${
              t.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100'
                : t.type === 'error'
                ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
                : 'bg-slate-900/95 border-slate-700 text-slate-100'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : t.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-cyan-400 shrink-0" />
            )}
            <span className="flex-1">{t.message}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
