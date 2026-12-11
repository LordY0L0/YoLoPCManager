import React, { useState } from 'react';
import { AlertTriangle, Trash2, ShieldAlert, X } from 'lucide-react';
import { formatBytes } from '../utils/format';

export default function ConfirmModal({
  open,
  title,
  description,
  items = [],
  totalBytes = 0,
  allowPermanentToggle = true,
  confirmLabel = 'Move to Recycle Bin',
  danger = false,
  onCancel,
  onConfirm,
}) {
  const [permanent, setPermanent] = useState(false);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#121826] border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between px-5 pt-5 pb-3 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                danger || permanent
                  ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                  : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
              }`}
            >
              {permanent || danger ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">{title}</h3>
              {totalBytes > 0 && (
                <p className="text-xs text-cyan-400 font-medium mt-0.5">
                  Reclaims up to {formatBytes(totalBytes)}
                </p>
              )}
            </div>
          </div>
          <button
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3">
          {description && <p className="text-sm text-slate-300 leading-relaxed">{description}</p>}

          {items.length > 0 && (
            <div className="max-h-40 overflow-y-auto rounded-xl bg-[#0b0f18] border border-slate-800 p-2.5 space-y-1.5">
              {items.slice(0, 25).map((item, idx) => (
                <div
                  key={idx}
                  className="text-xs text-slate-400 font-mono truncate flex items-center justify-between gap-3"
                >
                  <span className="truncate">{item.path || item}</span>
                  {item.size ? (
                    <span className="text-slate-500 shrink-0">{formatBytes(item.size)}</span>
                  ) : null}
                </div>
              ))}
              {items.length > 25 && (
                <div className="text-xs text-slate-500 italic pt-1">
                  ...and {items.length - 25} more items
                </div>
              )}
            </div>
          )}

          {allowPermanentToggle && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-900/80 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={permanent}
                onChange={(e) => setPermanent(e.target.checked)}
                className="mt-0.5 accent-rose-500 cursor-pointer"
              />
              <div className="text-xs">
                <span className="text-slate-200 font-medium">
                  Permanent delete (bypass Recycle Bin)
                </span>
                <p className="text-slate-500 mt-0.5">
                  Frees C:\ space immediately. Leave unchecked to safely move to Recycle Bin first.
                </p>
              </div>
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 bg-[#0e131f] border-t border-slate-800/80">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700/80 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              const mode = permanent;
              setPermanent(false);
              onConfirm({ permanent: mode });
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 transition-all cursor-pointer ${
              permanent || danger
                ? 'bg-rose-600 hover:bg-rose-500 shadow-lg shadow-rose-600/20'
                : 'bg-cyan-600 hover:bg-cyan-500 shadow-lg shadow-cyan-600/20'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {permanent ? 'Delete Permanently' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
