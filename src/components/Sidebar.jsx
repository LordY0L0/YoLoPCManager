import React from 'react';
import {
  LayoutDashboard,
  HardDrive,
  Sparkles,
  Package,
  Files,
  Gauge,
  RefreshCw,
} from 'lucide-react';
import { formatBytes, getHealthStyles } from '../utils/format';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', subtitle: 'Device health', icon: LayoutDashboard },
  { id: 'storage', label: 'Storage Analyzer', subtitle: 'Visual C:\\ map', icon: HardDrive },
  { id: 'cleaner', label: 'Junk Cleaner', subtitle: 'Temp & dev cache', icon: Sparkles },
  { id: 'apps', label: 'Installed Apps', subtitle: 'Heavy software', icon: Package },
  { id: 'files', label: 'Large & Duplicates', subtitle: 'Heavy & copies', icon: Files },
  { id: 'optimizer', label: 'System Optimizer', subtitle: 'CPU, RAM & Startup', icon: Gauge },
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  systemDrive,
  metrics,
  junkBytes,
  heavyAppsCount,
  onRefreshDrives,
}) {
  const health = getHealthStyles(systemDrive?.health || 'healthy');

  return (
    <aside className="w-60 bg-[#0e121b] border-r border-slate-800/80 flex flex-col justify-between p-3 shrink-0">
      <div className="space-y-1.5">
        <div className="px-2.5 pt-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Toolkit
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer group ${
                active
                  ? 'bg-gradient-to-r from-cyan-500/15 to-sky-500/10 text-white border border-cyan-500/30 shadow-sm shadow-cyan-500/10'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'bg-slate-800/70 text-slate-400 group-hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[13px] font-medium truncate">{item.label}</span>
                  {item.id === 'cleaner' && junkBytes > 10 * 1024 * 1024 && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      {formatBytes(junkBytes, 0)}
                    </span>
                  )}
                  {item.id === 'apps' && heavyAppsCount > 0 && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/30">
                      {heavyAppsCount}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{item.subtitle}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom Live Status Cards */}
      <div className="space-y-2.5 pt-3 border-t border-slate-800/70">
        {systemDrive && (
          <div className="rounded-xl bg-[#131926] border border-slate-800/90 p-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
                Drive {systemDrive.id}
              </span>
              <button
                onClick={onRefreshDrives}
                title="Refresh drive space"
                className="text-slate-500 hover:text-cyan-400 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
            <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden mb-2">
              <div
                className={`h-full rounded-full transition-all duration-500 ${health.bar}`}
                style={{ width: `${Math.min(100, systemDrive.percentUsed)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className={`${health.text} font-semibold`}>
                {formatBytes(systemDrive.freeBytes)} free
              </span>
              <span className="text-slate-500">{systemDrive.percentUsed}% used</span>
            </div>
          </div>
        )}

        {metrics && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-[#131926] border border-slate-800/90 px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">CPU</div>
              <div className="text-sm font-bold text-cyan-300 tabular-nums">
                {metrics.cpuPercent.toFixed(0)}%
              </div>
            </div>
            <div className="rounded-xl bg-[#131926] border border-slate-800/90 px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">RAM</div>
              <div className="text-sm font-bold text-violet-300 tabular-nums">
                {metrics.memPercent.toFixed(0)}%
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
