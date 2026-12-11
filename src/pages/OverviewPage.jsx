import React from 'react';
import {
  HardDrive,
  Sparkles,
  Package,
  Files,
  Gauge,
  ScanSearch,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Cpu,
  MemoryStick,
  Clock,
  FolderSearch,
} from 'lucide-react';
import { formatBytes, formatUptime, getHealthStyles } from '../utils/format';

export default function OverviewPage({
  drives,
  metrics,
  junkResult,
  junkBusy,
  appsList,
  storageResult,
  storageScanning,
  onNavigate,
  onRunJunkScan,
  onAnalyzeDrive,
}) {
  const systemDrive = drives.find((d) => d.isSystem) || drives[0];
  const health = getHealthStyles(systemDrive?.health || 'healthy');

  const ringRadius = 54;
  const ringCirc = 2 * Math.PI * ringRadius;
  const usedPct = systemDrive ? Math.min(100, Math.max(0, systemDrive.percentUsed)) : 0;
  const ringOffset = ringCirc - (usedPct / 100) * ringCirc;

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      {/* Hero Health Card */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#121a2b] via-[#101625] to-[#0d1320] border border-slate-800/90 p-6 shadow-xl">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="flex items-center gap-6">
            {/* Circular Storage Gauge */}
            <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
              <svg className="w-32 h-32 -rotate-90" viewBox="0 0 128 128">
                <circle
                  cx="64"
                  cy="64"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(30, 41, 59, 0.9)"
                  strokeWidth="10"
                />
                <circle
                  cx="64"
                  cy="64"
                  r={ringRadius}
                  fill="none"
                  stroke={health.stroke}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-bold text-white tabular-nums">
                  {usedPct.toFixed(0)}%
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                  {systemDrive?.id || 'C:'} Used
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${health.bg} ${health.text} ${health.border}`}
                >
                  {systemDrive?.health === 'healthy' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  {health.label}
                </span>
                <span className="text-xs text-slate-400">
                  {systemDrive
                    ? `${formatBytes(systemDrive.freeBytes)} available of ${formatBytes(
                        systemDrive.totalBytes
                      )}`
                    : 'Reading drives...'}
                </span>
              </div>

              <h1 className="text-2xl font-bold text-white tracking-tight">
                {systemDrive && systemDrive.health !== 'healthy'
                  ? `Drive ${systemDrive.id} is running low on free space`
                  : 'Your PC storage & performance hub'}
              </h1>
              <p className="text-sm text-slate-400 max-w-xl">
                Scan what&apos;s eating up your storage visually, safely clear temporary &amp;
                developer caches, remove duplicate files, and manage heavy startup apps — all
                protected by Safety Guard.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
            <button
              onClick={() => onAnalyzeDrive(systemDrive?.path || 'C:\\')}
              disabled={storageScanning}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 text-white text-sm font-semibold shadow-lg shadow-cyan-500/25 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              <ScanSearch className="w-4 h-4" />
              {storageScanning ? 'Scanning C:\\...' : `Analyze ${systemDrive?.id || 'C:'}`}
            </button>
            <button
              onClick={() => {
                onNavigate('cleaner');
                onRunJunkScan();
              }}
              disabled={junkBusy}
              className="px-4 py-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 text-slate-100 text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 text-amber-400" />
              {junkBusy ? 'Scanning Junk...' : 'Scan Junk'}
            </button>
          </div>
        </div>
      </section>

      {/* Drives Overview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
            Storage Drives ({drives.length})
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {drives.map((drive) => {
            const ds = getHealthStyles(drive.health);
            return (
              <div
                key={drive.id}
                className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 hover:border-slate-700 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center border ${ds.bg} ${ds.text} ${ds.border}`}
                    >
                      <HardDrive className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{drive.id}</span>
                        <span className="text-xs text-slate-400">{drive.label}</span>
                        {drive.isSystem && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-medium">
                            OS
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {drive.fileSystem} • {drive.driveType}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => onAnalyzeDrive(drive.path)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-cyan-500/20 hover:text-cyan-300 text-slate-300 border border-slate-700/80 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderSearch className="w-3.5 h-3.5" />
                    Analyze
                  </button>
                </div>

                <div>
                  <div className="h-2.5 w-full bg-slate-800/90 rounded-full overflow-hidden mb-2">
                    <div
                      className={`h-full rounded-full ${ds.bar} transition-all duration-500`}
                      style={{ width: `${Math.min(100, drive.percentUsed)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">
                      <strong className={ds.text}>{formatBytes(drive.freeBytes)}</strong> free
                    </span>
                    <span className="text-slate-500">
                      {formatBytes(drive.usedBytes)} / {formatBytes(drive.totalBytes)} (
                      {drive.percentUsed}%)
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Quick Tools Grid */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Optimization Tools
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          <QuickCard
            icon={HardDrive}
            accent="cyan"
            title="Storage Analyzer"
            metric={
              storageResult
                ? `${formatBytes(storageResult.stats.totalBytes)} mapped`
                : 'Visual Treemap'
            }
            description="Pinpoint exact folders eating gigabytes in C:\\."
            onClick={() => onNavigate('storage')}
          />
          <QuickCard
            icon={Sparkles}
            accent="amber"
            title="Junk & Dev Cleaner"
            metric={
              junkResult ? `${formatBytes(junkResult.totalBytes)} cleanable` : 'Temp, npm, pip...'
            }
            description="Clear safe OS temps, browser & dev caches."
            onClick={() => onNavigate('cleaner')}
          />
          <QuickCard
            icon={Package}
            accent="rose"
            title="Installed Apps"
            metric={
              appsList?.length
                ? `${appsList.filter((a) => a.sizeBytes >= 500 * 1024 * 1024).length} heavy apps`
                : 'Check & uninstall'
            }
            description="Find bulky software & uninstall cleanly."
            onClick={() => onNavigate('apps')}
          />
          <QuickCard
            icon={Files}
            accent="violet"
            title="Large & Duplicates"
            metric={
              storageResult
                ? `${storageResult.largeFiles.length} large files`
                : 'Find >100MB & copies'
            }
            description="Catch forgotten ISOs, videos & duplicates."
            onClick={() => onNavigate('files')}
          />
          <QuickCard
            icon={Gauge}
            accent="emerald"
            title="System Optimizer"
            metric={
              metrics ? `RAM ${metrics.memPercent.toFixed(0)}% • CPU ${metrics.cpuPercent.toFixed(0)}%` : 'Live monitor'
            }
            description="Monitor heavy processes & startup apps."
            onClick={() => onNavigate('optimizer')}
          />
        </div>
      </section>

      {/* Live System Strip */}
      {metrics && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/25 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">Processor ({metrics.cpuCores} threads)</div>
              <div className="text-sm font-bold text-white tabular-nums">
                {metrics.cpuPercent.toFixed(1)}% load
              </div>
              <div className="text-[11px] text-slate-400 truncate">{metrics.cpuModel}</div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-400 border border-violet-500/25 flex items-center justify-center shrink-0">
              <MemoryStick className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">Memory (RAM)</div>
              <div className="text-sm font-bold text-white tabular-nums">
                {formatBytes(metrics.usedMem)} / {formatBytes(metrics.totalMem)}
              </div>
              <div className="text-[11px] text-slate-400">
                {formatBytes(metrics.freeMem)} free ({metrics.memPercent.toFixed(1)}% used)
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#111724] border border-slate-800/90 p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-slate-500">System Uptime</div>
              <div className="text-sm font-bold text-white">{formatUptime(metrics.uptimeSec)}</div>
              <div className="text-[11px] text-slate-400 truncate">{metrics.platform}</div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function QuickCard({ icon: Icon, accent, title, metric, description, onClick }) {
  const styles = {
    cyan: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/25',
    amber: 'bg-amber-500/15 text-amber-400 border-amber-500/25',
    rose: 'bg-rose-500/15 text-rose-400 border-rose-500/25',
    violet: 'bg-violet-500/15 text-violet-400 border-violet-500/25',
    emerald: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  }[accent];

  return (
    <button
      onClick={onClick}
      className="group text-left rounded-2xl bg-[#111724] hover:bg-[#151d2e] border border-slate-800/90 hover:border-slate-700 p-4 transition-all flex flex-col justify-between gap-3 cursor-pointer"
    >
      <div className="flex items-center justify-between">
        <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${styles}`}>
          <Icon className="w-4 h-4" />
        </div>
        <ArrowRight className="w-4 h-4 text-slate-600 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-all" />
      </div>
      <div>
        <div className="text-sm font-semibold text-white">{title}</div>
        <div className="text-xs font-medium text-cyan-400 mt-0.5">{metric}</div>
        <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{description}</p>
      </div>
    </button>
  );
}
