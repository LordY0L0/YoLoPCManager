import React, { useEffect, useState, useMemo } from 'react';
import {
  Cpu,
  MemoryStick,
  Activity,
  Power,
  RefreshCw,
  Search,
  Shield,
  XCircle,
  Rocket,
} from 'lucide-react';
import ConfirmModal from '../components/ConfirmModal';
import { formatBytes, formatUptime } from '../utils/format';

function Sparkline({ data = [], stroke = '#22d3ee', fill = 'rgba(34,211,238,0.16)' }) {
  const width = 260;
  const height = 64;
  if (data.length < 2) {
    return <div className="h-16 w-full rounded-lg bg-slate-900/50" />;
  }
  const points = data.map((val, idx) => {
    const x = (idx / (data.length - 1)) * width;
    const y = height - (Math.min(100, Math.max(0, val)) / 100) * (height - 8) - 4;
    return [x, y];
  });
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-16 overflow-visible">
      <path d={areaPath} fill={fill} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default function OptimizerPage({ metrics, cpuHistory, ramHistory, notify }) {
  const [subTab, setSubTab] = useState('processes'); // 'processes' | 'startup'
  const [processes, setProcesses] = useState([]);
  const [loadingProcs, setLoadingProcs] = useState(false);
  const [procSearch, setProcSearch] = useState('');
  const [killTarget, setKillTarget] = useState(null);

  const [startupApps, setStartupApps] = useState([]);
  const [loadingStartup, setLoadingStartup] = useState(false);
  const [togglingId, setTogglingId] = useState(null);

  const loadProcesses = async () => {
    setLoadingProcs(true);
    try {
      const list = await window.pcManager.getTopProcesses();
      setProcesses(list || []);
    } finally {
      setLoadingProcs(false);
    }
  };

  const loadStartup = async () => {
    setLoadingStartup(true);
    try {
      const list = await window.pcManager.getStartupApps();
      setStartupApps(list || []);
    } finally {
      setLoadingStartup(false);
    }
  };

  useEffect(() => {
    loadProcesses();
    loadStartup();
  }, []);

  const filteredProcs = useMemo(() => {
    const q = procSearch.trim().toLowerCase();
    if (!q) return processes;
    return processes.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.title && p.title.toLowerCase().includes(q)) ||
        String(p.pid).includes(q)
    );
  }, [processes, procSearch]);

  const maxProcMem = useMemo(
    () => Math.max(1, ...processes.map((p) => p.memoryBytes || 0)),
    [processes]
  );

  const handleConfirmKill = async () => {
    if (!killTarget) return;
    const target = killTarget;
    setKillTarget(null);
    const res = await window.pcManager.killProcess(target.pid, target.name);
    if (res.ok) {
      notify(`Ended process "${target.name}" (PID ${target.pid}).`, 'success');
      setProcesses((prev) => prev.filter((p) => p.pid !== target.pid));
    } else {
      notify(res.error || 'Could not terminate process.', 'error');
    }
  };

  const handleToggleStartup = async (app) => {
    setTogglingId(app.id);
    const nextEnabled = !app.enabled;
    const res = await window.pcManager.toggleStartupApp(app, nextEnabled);
    setTogglingId(null);

    if (res.ok) {
      setStartupApps((prev) =>
        prev.map((it) => (it.id === app.id ? { ...it, enabled: nextEnabled } : it))
      );
      notify(
        `${app.name} will ${nextEnabled ? 'now run' : 'no longer run'} at Windows startup.`,
        'success'
      );
    } else {
      notify(res.error || 'Could not update startup setting.', 'error');
    }
  };

  const enabledStartupCount = startupApps.filter((a) => a.enabled).length;

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">System Optimizer</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Live hardware telemetry, memory-hungry process viewer, and Windows Startup Apps
            manager.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#111724] border border-slate-800">
          <button
            onClick={() => setSubTab('processes')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'processes'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Heavy Processes
          </button>
          <button
            onClick={() => setSubTab('startup')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'startup'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <Rocket className="w-3.5 h-3.5" />
            Startup Apps ({enabledStartupCount} active)
          </button>
        </div>
      </div>

      {/* Live Telemetry Sparklines */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/15 text-cyan-400 flex items-center justify-center">
                <Cpu className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">CPU Utilization</div>
                <div className="text-[11px] text-slate-500 truncate max-w-xs">
                  {metrics?.cpuModel || 'Detecting...'}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xl font-bold text-cyan-300 tabular-nums">
                {metrics ? `${metrics.cpuPercent.toFixed(1)}%` : '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                {metrics?.cpuCores || 0} logical cores • Up {formatUptime(metrics?.uptimeSec)}
              </div>
            </div>
          </div>
          <Sparkline data={cpuHistory} stroke="#22d3ee" fill="rgba(34,211,238,0.14)" />
        </div>

        <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-violet-500/15 text-violet-400 flex items-center justify-center">
                <MemoryStick className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">Memory (RAM) Usage</div>
                <div className="text-[11px] text-slate-500">
                  {metrics
                    ? `${formatBytes(metrics.usedMem)} used • ${formatBytes(metrics.freeMem)} free`
                    : 'Reading RAM...'}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xl font-bold text-violet-300 tabular-nums">
                {metrics ? `${metrics.memPercent.toFixed(1)}%` : '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                Total {metrics ? formatBytes(metrics.totalMem) : '—'}
              </div>
            </div>
          </div>
          <Sparkline data={ramHistory} stroke="#a78bfa" fill="rgba(167,139,250,0.14)" />
        </div>
      </div>

      {/* ================= HEAVY PROCESSES ================= */}
      {subTab === 'processes' && (
        <div className="rounded-2xl bg-[#111724] border border-slate-800/90 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={procSearch}
                onChange={(e) => setProcSearch(e.target.value)}
                placeholder="Search process name or PID..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-[#0b0f18] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-64"
              />
            </div>

            <button
              onClick={loadProcesses}
              disabled={loadingProcs}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingProcs ? 'animate-spin' : ''}`} />
              Refresh List
            </button>
          </div>

          <div className="divide-y divide-slate-800/60">
            {filteredProcs.map((proc) => {
              const barPct = Math.max(2, (proc.memoryBytes / maxProcMem) * 100);
              return (
                <div
                  key={proc.pid}
                  className="px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-slate-800/35"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100 truncate">
                        {proc.name}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">PID {proc.pid}</span>
                      {proc.protected && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                          <Shield className="w-2.5 h-2.5 text-emerald-400" />
                          {proc.isSelf ? 'YoLoPC' : 'System'}
                        </span>
                      )}
                    </div>
                    {proc.title && (
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">{proc.title}</div>
                    )}
                    <div className="w-40 h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-400"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="text-sm font-bold text-white tabular-nums">
                        {formatBytes(proc.memoryBytes)}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        CPU {proc.cpuSec}s
                      </div>
                    </div>

                    <button
                      onClick={() => !proc.protected && setKillTarget(proc)}
                      disabled={proc.protected}
                      title={
                        proc.protected
                          ? 'Protected Windows system process'
                          : `End ${proc.name}`
                      }
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 disabled:opacity-25 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      End
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= STARTUP APPS ================= */}
      {subTab === 'startup' && (
        <div className="rounded-2xl bg-[#111724] border border-slate-800/90 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between">
            <div className="text-xs text-slate-400">
              Disable unnecessary apps from auto-launching when Windows boots (safe &amp;
              reversible via Windows StartupApproved).
            </div>
            <button
              onClick={loadStartup}
              disabled={loadingStartup}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer shrink-0 ml-3"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingStartup ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {startupApps.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              {loadingStartup ? 'Loading startup apps...' : 'No startup entries found.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-800/60">
              {startupApps.map((app) => (
                <div
                  key={app.id}
                  className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-800/35"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-100">{app.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                        {app.scope} • {app.source}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                          app.enabled
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        {app.enabled ? 'Enabled at Boot' : 'Disabled'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate mt-1">
                      {app.command}
                    </div>
                  </div>

                  <button
                    onClick={() => handleToggleStartup(app)}
                    disabled={togglingId === app.id}
                    className={`w-12 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center ${
                      app.enabled ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
                    }`}
                    title={app.enabled ? 'Disable at startup' : 'Enable at startup'}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-sm flex items-center justify-center">
                      <Power className="w-2.5 h-2.5 text-slate-800" />
                    </span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(killTarget)}
        title={`End process "${killTarget?.name || ''}"?`}
        description="Unsaved work inside this app may be lost. Windows system processes are protected."
        allowPermanentToggle={false}
        confirmLabel="End Process"
        danger
        onCancel={() => setKillTarget(null)}
        onConfirm={handleConfirmKill}
      />
    </div>
  );
}
