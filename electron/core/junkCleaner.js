const fs = require('fs');
const path = require('path');
const os = require('os');
const { runPowerShell } = require('./drives');
const { safeDelete } = require('./safety');

const HOME = os.homedir();
const LOCAL = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');
const ROAMING = process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming');
const SYSTEM_DRIVE = process.env.SystemDrive || 'C:';

/**
 * Fast parallelized directory measurement (non-following symlinks).
 */
async function measureDir(dirPath, maxDepth = 8, depth = 0) {
  let bytes = 0;
  let files = 0;
  let accessible = true;

  let entries;
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return { bytes: 0, files: 0, exists: false, accessible: true };
    return { bytes: 0, files: 0, exists: true, accessible: false };
  }

  const subDirs = [];
  const filePaths = [];

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (depth < maxDepth) subDirs.push(full);
    } else if (entry.isFile()) {
      filePaths.push(full);
    }
  }

  // Batch stat files in parallel (32 at a time) for big speedup on NTFS
  const BATCH = 32;
  for (let i = 0; i < filePaths.length; i += BATCH) {
    const slice = filePaths.slice(i, i + BATCH);
    const stats = await Promise.all(
      slice.map((p) => fs.promises.lstat(p).catch(() => null))
    );
    for (const st of stats) {
      if (st) {
        bytes += st.size || 0;
        files++;
      }
    }
  }

  // Traverse subdirectories with bounded concurrency
  const DIR_CONCURRENCY = depth === 0 ? 6 : 3;
  let idx = 0;
  const runners = Array.from(
    { length: Math.min(DIR_CONCURRENCY, subDirs.length) },
    async () => {
      while (idx < subDirs.length) {
        const sub = await measureDir(subDirs[idx++], maxDepth, depth + 1);
        bytes += sub.bytes;
        files += sub.files;
      }
    }
  );
  await Promise.all(runners);

  return { bytes, files, exists: true, accessible };
}

/**
 * Resolve existing paths and deduplicate aliases (e.g. 8.3 short paths like LAPTOP~1 vs long names).
 */
async function resolveExistingPaths(paths) {
  const existing = [];
  const seen = new Set();
  for (const p of paths) {
    if (!p) continue;
    try {
      const real = fs.realpathSync.native(p);
      const key = real.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        existing.push(real);
      }
    } catch {
      // Ignore missing paths
    }
  }
  return existing;
}

async function getFirefoxCachePaths() {
  const profilesDir = path.join(LOCAL, 'Mozilla', 'Firefox', 'Profiles');
  try {
    const entries = await fs.promises.readdir(profilesDir, { withFileTypes: true });
    const result = [];
    for (const e of entries) {
      if (e.isDirectory()) {
        const cache2 = path.join(profilesDir, e.name, 'cache2');
        try {
          await fs.promises.access(cache2);
          result.push(cache2);
        } catch {
          // no cache2
        }
      }
    }
    return result;
  } catch {
    return [];
  }
}

async function getRecycleBinStats() {
  try {
    const ps = `
      $shell = New-Object -ComObject Shell.Application
      $rb = $shell.Namespace(10)
      $items = $rb.Items()
      $count = $items.Count
      $size = 0
      foreach ($it in $items) {
        try { $size += [int64]$it.Size } catch {}
      }
      @{ count = $count; bytes = $size } | ConvertTo-Json -Compress
    `;
    const raw = await runPowerShell(ps, 10000);
    if (!raw) return { bytes: 0, files: 0 };
    const parsed = JSON.parse(raw);
    return { bytes: Number(parsed.bytes) || 0, files: Number(parsed.count) || 0 };
  } catch {
    return { bytes: 0, files: 0 };
  }
}

/**
 * Build the catalog of safe cleanable targets.
 */
async function buildJunkTargets() {
  const firefoxCaches = await getFirefoxCachePaths();

  return [
    // --- SYSTEM JUNK ---
    {
      id: 'user-temp',
      category: 'system',
      name: 'User Temporary Files',
      description: 'App temp files & leftover installer extracts in %LOCALAPPDATA%\\Temp',
      risk: 'safe',
      defaultSelected: true,
      paths: Array.from(new Set([process.env.TEMP, path.join(LOCAL, 'Temp')].filter(Boolean))),
      allowSystemCache: false,
    },
    {
      id: 'windows-temp',
      category: 'system',
      name: 'Windows Temporary Files',
      description: 'OS temporary files in C:\\Windows\\Temp (active system files are auto-skipped)',
      risk: 'safe',
      defaultSelected: true,
      paths: [path.join(SYSTEM_DRIVE + '\\', 'Windows', 'Temp')],
      allowSystemCache: true,
    },
    {
      id: 'recycle-bin',
      category: 'system',
      name: 'Windows Recycle Bin',
      description: 'Deleted files still occupying space in your Recycle Bin',
      risk: 'safe',
      defaultSelected: true,
      isRecycleBin: true,
      paths: [],
    },
    {
      id: 'crash-dumps',
      category: 'system',
      name: 'Crash Dumps & Error Reports',
      description: 'Windows Error Reporting queues and app crash memory dumps',
      risk: 'safe',
      defaultSelected: true,
      paths: [
        path.join(LOCAL, 'CrashDumps'),
        path.join(SYSTEM_DRIVE + '\\', 'ProgramData', 'Microsoft', 'Windows', 'WER', 'ReportArchive'),
        path.join(SYSTEM_DRIVE + '\\', 'ProgramData', 'Microsoft', 'Windows', 'WER', 'ReportQueue'),
      ],
      allowSystemCache: true,
    },
    {
      id: 'shader-cache',
      category: 'system',
      name: 'DirectX & GPU Shader Cache',
      description: 'Compiled graphics shaders (safely regenerated automatically by apps & games)',
      risk: 'safe',
      defaultSelected: true,
      paths: [
        path.join(LOCAL, 'D3DSCache'),
        path.join(LOCAL, 'NVIDIA', 'DXCache'),
        path.join(LOCAL, 'AMD', 'DxCache'),
      ],
      allowSystemCache: false,
    },
    {
      id: 'windows-update-cache',
      category: 'system',
      name: 'Windows Update Download Cache',
      description: 'Old downloaded Windows Update packages (may require Administrator rights)',
      risk: 'caution',
      defaultSelected: false,
      paths: [path.join(SYSTEM_DRIVE + '\\', 'Windows', 'SoftwareDistribution', 'Download')],
      allowSystemCache: true,
    },

    // --- BROWSER CACHES (NEVER cookies/passwords/history) ---
    {
      id: 'chrome-cache',
      category: 'browsers',
      name: 'Google Chrome Cache',
      description: 'Cached web images & scripts only (keeps bookmarks, logins & history intact)',
      risk: 'safe',
      defaultSelected: true,
      paths: [
        path.join(LOCAL, 'Google', 'Chrome', 'User Data', 'Default', 'Cache'),
        path.join(LOCAL, 'Google', 'Chrome', 'User Data', 'Default', 'Code Cache'),
        path.join(LOCAL, 'Google', 'Chrome', 'User Data', 'Default', 'GPUCache'),
      ],
    },
    {
      id: 'edge-cache',
      category: 'browsers',
      name: 'Microsoft Edge Cache',
      description: 'Cached web assets & shader cache only (keeps logins & tabs intact)',
      risk: 'safe',
      defaultSelected: true,
      paths: [
        path.join(LOCAL, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache'),
        path.join(LOCAL, 'Microsoft', 'Edge', 'User Data', 'Default', 'Code Cache'),
        path.join(LOCAL, 'Microsoft', 'Edge', 'User Data', 'Default', 'GPUCache'),
      ],
    },
    {
      id: 'brave-cache',
      category: 'browsers',
      name: 'Brave Browser Cache',
      description: 'Cached web assets only (keeps logins, history & settings intact)',
      risk: 'safe',
      defaultSelected: true,
      paths: [
        path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Cache'),
        path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Code Cache'),
        path.join(LOCAL, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'GPUCache'),
      ],
    },
    {
      id: 'firefox-cache',
      category: 'browsers',
      name: 'Mozilla Firefox Cache',
      description: 'Browser disk cache2 only (keeps bookmarks & logins intact)',
      risk: 'safe',
      defaultSelected: true,
      paths: firefoxCaches,
    },

    // --- DEVELOPER & APP CACHES ---
    {
      id: 'npm-cache',
      category: 'dev',
      name: 'npm Package Cache',
      description: 'Cached Node.js tarballs downloaded by npm (re-downloaded automatically if needed)',
      risk: 'safe',
      defaultSelected: true,
      paths: [path.join(LOCAL, 'npm-cache'), path.join(ROAMING, 'npm-cache')],
    },
    {
      id: 'pip-cache',
      category: 'dev',
      name: 'Python pip Cache',
      description: 'Cached Python wheels & packages downloaded by pip',
      risk: 'safe',
      defaultSelected: true,
      paths: [path.join(LOCAL, 'pip', 'cache')],
    },
    {
      id: 'yarn-pnpm-cache',
      category: 'dev',
      name: 'Yarn & pnpm Cache',
      description: 'Cached JS/TS packages from Yarn and pnpm',
      risk: 'safe',
      defaultSelected: true,
      paths: [
        path.join(LOCAL, 'Yarn', 'Cache'),
        path.join(LOCAL, 'pnpm-cache'),
      ],
    },
    {
      id: 'gradle-nuget-cache',
      category: 'dev',
      name: 'Gradle & NuGet Caches',
      description: 'Build caches for Android/Java Gradle and .NET NuGet',
      risk: 'caution',
      defaultSelected: false,
      paths: [
        path.join(HOME, '.gradle', 'caches'),
        path.join(LOCAL, 'NuGet', 'v3-cache'),
      ],
    },
    {
      id: 'vscode-cache',
      category: 'apps',
      name: 'VS Code & Editor Caches',
      description: 'Cached editor assets, GPU cache & extension logs',
      risk: 'safe',
      defaultSelected: true,
      paths: [
        path.join(ROAMING, 'Code', 'Cache'),
        path.join(ROAMING, 'Code', 'CachedData'),
        path.join(ROAMING, 'Code', 'GPUCache'),
      ],
    },
    {
      id: 'app-media-cache',
      category: 'apps',
      name: 'Discord & Spotify Media Cache',
      description: 'Cached images, audio chunks & temporary app data',
      risk: 'safe',
      defaultSelected: true,
      paths: [
        path.join(ROAMING, 'discord', 'Cache'),
        path.join(ROAMING, 'discord', 'Code Cache'),
        path.join(LOCAL, 'Spotify', 'Storage'),
      ],
    },
  ];
}

/**
 * Scan all junk & cache categories and return sizes + counts.
 */
async function scanJunk(onProgress) {
  const targets = await buildJunkTargets();
  const results = [];
  let totalBytes = 0;
  let totalFiles = 0;

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (onProgress) {
      onProgress({
        current: i + 1,
        total: targets.length,
        label: target.name,
      });
    }

    if (target.isRecycleBin) {
      const rb = await getRecycleBinStats();
      totalBytes += rb.bytes;
      totalFiles += rb.files;
      results.push({
        ...target,
        bytes: rb.bytes,
        files: rb.files,
        existingPaths: ['Recycle Bin'],
        accessible: true,
      });
      continue;
    }

    const existingPaths = await resolveExistingPaths(target.paths);
    let bytes = 0;
    let files = 0;
    let accessible = true;

    for (const p of existingPaths) {
      const stats = await measureDir(p);
      bytes += stats.bytes;
      files += stats.files;
      if (!stats.accessible) accessible = false;
    }

    totalBytes += bytes;
    totalFiles += files;

    results.push({
      ...target,
      bytes,
      files,
      existingPaths,
      accessible,
    });
  }

  return {
    items: results,
    totalBytes,
    totalFiles,
    scannedAt: Date.now(),
  };
}

/**
 * Clean contents inside a cache directory without deleting the parent folder itself.
 */
async function cleanDirectoryContents(dirPath, allowSystemCache) {
  let freedBytes = 0;
  let deletedCount = 0;
  let skippedCount = 0;

  let entries;
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return { freedBytes: 0, deletedCount: 0, skippedCount: 1 };
  }

  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    let itemSize = 0;
    try {
      if (entry.isDirectory()) {
        const stats = await measureDir(full, 6);
        itemSize = stats.bytes;
      } else {
        const st = await fs.promises.lstat(full);
        itemSize = st.size || 0;
      }
    } catch {
      itemSize = 0;
    }

    const res = await safeDelete(full, {
      permanent: true, // Junk/temp/cache shouldn't bloat the Recycle Bin
      allowSystemCache,
    });

    if (res.ok) {
      freedBytes += itemSize;
      deletedCount++;
    } else {
      skippedCount++;
    }
  }

  return { freedBytes, deletedCount, skippedCount };
}

/**
 * Clean selected junk target IDs.
 */
async function cleanJunk(selectedIds, onProgress) {
  const targets = await buildJunkTargets();
  const idSet = new Set(selectedIds);
  const chosen = targets.filter((t) => idSet.has(t.id));

  let totalFreedBytes = 0;
  let totalDeleted = 0;
  let totalSkipped = 0;
  const details = [];

  for (let i = 0; i < chosen.length; i++) {
    const target = chosen[i];
    if (onProgress) {
      onProgress({
        current: i + 1,
        total: chosen.length,
        label: target.name,
      });
    }

    if (target.isRecycleBin) {
      const before = await getRecycleBinStats();
      try {
        await runPowerShell('Clear-RecycleBin -Force -ErrorAction SilentlyContinue', 15000);
        totalFreedBytes += before.bytes;
        totalDeleted += before.files;
        details.push({
          id: target.id,
          name: target.name,
          freedBytes: before.bytes,
          deletedCount: before.files,
          skippedCount: 0,
          ok: true,
        });
      } catch (err) {
        details.push({
          id: target.id,
          name: target.name,
          freedBytes: 0,
          deletedCount: 0,
          skippedCount: before.files,
          ok: false,
          error: err.message,
        });
      }
      continue;
    }

    const existingPaths = await resolveExistingPaths(target.paths);
    let freedBytes = 0;
    let deletedCount = 0;
    let skippedCount = 0;

    for (const p of existingPaths) {
      const r = await cleanDirectoryContents(p, Boolean(target.allowSystemCache));
      freedBytes += r.freedBytes;
      deletedCount += r.deletedCount;
      skippedCount += r.skippedCount;
    }

    totalFreedBytes += freedBytes;
    totalDeleted += deletedCount;
    totalSkipped += skippedCount;

    details.push({
      id: target.id,
      name: target.name,
      freedBytes,
      deletedCount,
      skippedCount,
      ok: true,
    });
  }

  return {
    totalFreedBytes,
    totalDeleted,
    totalSkipped,
    details,
    completedAt: Date.now(),
  };
}

module.exports = {
  scanJunk,
  cleanJunk,
};
