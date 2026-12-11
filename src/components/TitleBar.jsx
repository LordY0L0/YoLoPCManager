import React, { useEffect, useState } from 'react';
import { Minus, Square, Copy, X, ShieldCheck } from 'lucide-react';

export default function TitleBar({ hostname }) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    window.pcManager?.isMaximized().then(setMaximized).catch(() => {});
    const unsub = window.pcManager?.onWindowState((s) => setMaximized(Boolean(s.maximized)));
    return () => unsub && unsub();
  }, []);

  const handleControl = (action) => {
    window.pcManager?.windowControl(action);
  };

  return (
    <header className="h-10 bg-[#0d111a] border-b border-slate-800/80 flex items-center justify-between pl-4 pr-0 select-none drag-region shrink-0">
      <div className="flex items-center gap-2.5">
        <img
          src="./icon.png"
          alt="YoLoPC"
          className="w-6 h-6 rounded-md shadow-md shadow-cyan-500/20"
        />
        <span className="text-sm font-semibold tracking-tight text-slate-100">
          YoLoPC <span className="text-cyan-400 font-medium">Manager</span>
        </span>
        {hostname && (
          <span className="hidden sm:inline-flex items-center gap-1.5 ml-2 px-2 py-0.5 rounded-full text-[11px] bg-slate-800/80 text-slate-400 border border-slate-700/60">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {hostname}
          </span>
        )}
      </div>

      <div className="flex items-center h-full">
        <div className="hidden md:flex items-center gap-1.5 mr-4 text-[11px] text-emerald-400/90 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-full">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Safety Guard Active</span>
        </div>

        <div className="flex items-center h-full no-drag">
          <button
            onClick={() => handleControl('minimize')}
            title="Minimize"
            className="h-full px-3.5 text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleControl('maximize')}
            title={maximized ? 'Restore' : 'Maximize'}
            className="h-full px-3.5 text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            {maximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
          </button>
          <button
            onClick={() => handleControl('close')}
            title="Close"
            className="h-full px-4 text-slate-400 hover:text-white hover:bg-rose-600 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
