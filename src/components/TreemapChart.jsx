import React, { useMemo, useState } from 'react';
import { Folder, FileText, Layers } from 'lucide-react';
import { formatBytes } from '../utils/format';

const TILE_PALETTE = [
  { bg: 'from-cyan-600/80 to-sky-700/80', border: 'border-cyan-400/40' },
  { bg: 'from-indigo-600/80 to-violet-700/80', border: 'border-indigo-400/40' },
  { bg: 'from-emerald-600/80 to-teal-700/80', border: 'border-emerald-400/40' },
  { bg: 'from-amber-600/80 to-orange-700/80', border: 'border-amber-400/40' },
  { bg: 'from-rose-600/80 to-pink-700/80', border: 'border-rose-400/40' },
  { bg: 'from-fuchsia-600/80 to-purple-700/80', border: 'border-fuchsia-400/40' },
  { bg: 'from-blue-600/80 to-indigo-700/80', border: 'border-blue-400/40' },
  { bg: 'from-teal-600/80 to-cyan-700/80', border: 'border-teal-400/40' },
];

/**
 * Clean binary-partition treemap layout in percentage space [0..100] x [0..100].
 * Gives well-proportioned, clickable visual blocks with zero external chart dependencies.
 */
function layoutTreemap(items, x = 0, y = 0, w = 100, h = 100, result = []) {
  if (!items.length || w <= 0 || h <= 0) return result;
  if (items.length === 1) {
    result.push({ ...items[0], x, y, w, h });
    return result;
  }

  const total = items.reduce((s, it) => s + it.size, 0);
  if (total <= 0) return result;

  // Find balanced split index close to 50% of total weight
  let acc = 0;
  let split = 1;
  for (let i = 0; i < items.length - 1; i++) {
    acc += items[i].size;
    split = i + 1;
    if (acc >= total * 0.45) break;
  }

  const leftItems = items.slice(0, split);
  const rightItems = items.slice(split);
  const leftRatio = leftItems.reduce((s, it) => s + it.size, 0) / total;

  if (w >= h) {
    const lw = w * leftRatio;
    layoutTreemap(leftItems, x, y, lw, h, result);
    layoutTreemap(rightItems, x + lw, y, w - lw, h, result);
  } else {
    const lh = h * leftRatio;
    layoutTreemap(leftItems, x, y, w, lh, result);
    layoutTreemap(rightItems, x, y + lh, w, h - lh, result);
  }
  return result;
}

export default function TreemapChart({ items = [], totalSize = 0, onSelectNode }) {
  const [hovered, setHovered] = useState(null);

  const tiles = useMemo(() => {
    const valid = items
      .filter((it) => it && it.size > 0)
      .sort((a, b) => b.size - a.size)
      .slice(0, 18);
    return layoutTreemap(valid);
  }, [items]);

  if (!tiles.length) {
    return (
      <div className="h-64 rounded-2xl bg-[#0e131f] border border-slate-800/80 flex items-center justify-center text-sm text-slate-500">
        No sized subfolders or files inside this location.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative h-64 w-full rounded-2xl bg-[#0a0e17] border border-slate-800/90 overflow-hidden p-1">
        {tiles.map((tile, idx) => {
          const palette =
            tile.type === 'other'
              ? { bg: 'from-slate-700/80 to-slate-800/80', border: 'border-slate-500/30' }
              : TILE_PALETTE[idx % TILE_PALETTE.length];
          const pct = totalSize > 0 ? ((tile.size / totalSize) * 100).toFixed(1) : '0';
          const canDrill = tile.type === 'dir' && tile.children && tile.children.length > 0;
          const showFull = tile.w > 14 && tile.h > 18;
          const showCompact = !showFull && tile.w > 8 && tile.h > 12;

          return (
            <button
              key={`${tile.path}-${idx}`}
              onClick={() => canDrill && onSelectNode && onSelectNode(tile)}
              onMouseEnter={() => setHovered({ ...tile, pct })}
              onMouseLeave={() => setHovered(null)}
              style={{
                left: `calc(${tile.x}% + 2px)`,
                top: `calc(${tile.y}% + 2px)`,
                width: `calc(${tile.w}% - 4px)`,
                height: `calc(${tile.h}% - 4px)`,
              }}
              className={`absolute rounded-lg bg-gradient-to-br ${palette.bg} border ${palette.border} p-2 text-left overflow-hidden transition-all duration-150 ${
                canDrill
                  ? 'cursor-pointer hover:brightness-125 hover:scale-[1.005] hover:z-10'
                  : 'cursor-default opacity-90'
              }`}
            >
              {showFull && (
                <div className="h-full flex flex-col justify-between">
                  <div className="flex items-center gap-1.5 text-white/95">
                    {tile.type === 'dir' ? (
                      <Folder className="w-3.5 h-3.5 shrink-0 opacity-90" />
                    ) : tile.type === 'other' ? (
                      <Layers className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 shrink-0 opacity-90" />
                    )}
                    <span className="text-xs font-semibold truncate">{tile.name}</span>
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white leading-tight">
                      {formatBytes(tile.size)}
                    </div>
                    <div className="text-[10px] text-white/75">{pct}%</div>
                  </div>
                </div>
              )}
              {showCompact && (
                <div className="text-[10px] font-semibold text-white truncate">
                  {tile.name}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Hover status strip */}
      <div className="h-6 px-2 flex items-center justify-between text-xs text-slate-400">
        {hovered ? (
          <>
            <span className="truncate font-mono text-slate-300">
              {hovered.name} — <span className="text-slate-500">{hovered.path}</span>
            </span>
            <span className="shrink-0 ml-3 font-semibold text-cyan-300">
              {formatBytes(hovered.size)} ({hovered.pct}%)
              {hovered.type === 'dir' && hovered.children?.length > 0 ? ' • Click to open' : ''}
            </span>
          </>
        ) : (
          <span className="text-slate-500">
            Hover any block to inspect • Click any folder tile to drill down
          </span>
        )}
      </div>
    </div>
  );
}
