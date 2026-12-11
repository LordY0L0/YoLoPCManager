const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');

let cancelled = false;
parentPort.on('message', (msg) => {
  if (msg && msg.type === 'cancel') {
    cancelled = true;
  }
});

// Known Windows junction/reparse/virtual folders that cause double-counting or loops
const SKIP_DIR_NAMES = new Set([
  '$recycle.bin',
  'system volume information',
  'documents and settings',
  'application data',
  'local settings',
  'my documents',
  'nethood',
  'printhood',
  'recent',
  'sendto',
  'start menu',
  'templates',
  'cookies',
]);

// Track top N largest files without keeping every file in memory
const MAX_LARGE_FILES = 250;
const MIN_LARGE_FILE_BYTES = workerData.minLargeFileBytes || 50 * 1024 * 1024; // 50 MB default
const largeFiles = [];
let minTrackedLargeSize = MIN_LARGE_FILE_BYTES;

// Extension categories for storage breakdown summary
const EXT_CATEGORIES = {
  videos: new Set(['.mp4', '.mkv', '.avi', '.mov', '.wmv', '.flv', '.webm', '.m4v', '.ts']),
  images: new Set(['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.svg', '.raw', '.cr2', '.psd', '.heic', '.tiff']),
  audio: new Set(['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a', '.wma']),
  archives: new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.iso', '.img', '.cab', '.bz2', '.xz']),
  installers: new Set(['.exe', '.msi', '.msix', '.appx', '.dmg', '.apk', '.deb']),
  documents: new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv', '.md']),
  dev: new Set(['.js', '.ts', '.jsx', '.tsx', '.py', '.java', '.cpp', '.c', '.h', '.cs', '.go', '.rs', '.json', '.lock', '.map', '.wasm', '.pyc', '.jar', '.dll', '.lib', '.pdb', '.whl']),
};

const categoryStats = {
  videos: { label: 'Videos', bytes: 0, count: 0, color: '#f43f5e' },
  archives: { label: 'Archives & ISOs', bytes: 0, count: 0, color: '#f59e0b' },
  installers: { label: 'Apps & Installers', bytes: 0, count: 0, color: '#8b5cf6' },
  dev: { label: 'Code, Packages & Libraries', bytes: 0, count: 0, color: '#06b6d4' },
  images: { label: 'Images & Design', bytes: 0, count: 0, color: '#ec4899' },
  documents: { label: 'Documents', bytes: 0, count: 0, color: '#10b981' },
  audio: { label: 'Audio', bytes: 0, count: 0, color: '#3b82f6' },
  other: { label: 'System & Other Data', bytes: 0, count: 0, color: '#64748b' },
};

function categorizeFile(name, size) {
  const ext = path.extname(name).toLowerCase();
  for (const [key, set] of Object.entries(EXT_CATEGORIES)) {
    if (set.has(ext)) {
      categoryStats[key].bytes += size;
      categoryStats[key].count += 1;
      return;
    }
  }
  categoryStats.other.bytes += size;
  categoryStats.other.count += 1;
}

function recordLargeFile(filePath, name, size, mtimeMs) {
  if (size < minTrackedLargeSize) return;
  largeFiles.push({
    path: filePath,
    name,
    ext: path.extname(name).toLowerCase() || '(no ext)',
    size,
    mtimeMs,
    dir: path.dirname(filePath),
  });
  if (largeFiles.length > MAX_LARGE_FILES * 2) {
    largeFiles.sort((a, b) => b.size - a.size);
    largeFiles.length = MAX_LARGE_FILES;
    minTrackedLargeSize = Math.max(
      MIN_LARGE_FILE_BYTES,
      largeFiles[largeFiles.length - 1].size
    );
  }
}

let scannedFiles = 0;
let scannedDirs = 0;
let totalBytes = 0;
let accessErrors = 0;
let currentPath = workerData.rootPath;
const startTime = Date.now();
let lastProgressAt = 0;

function maybeEmitProgress(force = false) {
  const now = Date.now();
  if (force || now - lastProgressAt >= 180) {
    lastProgressAt = now;
    parentPort.postMessage({
      type: 'progress',
      scannedFiles,
      scannedDirs,
      totalBytes,
      accessErrors,
      currentPath,
      elapsedMs: now - startTime,
    });
  }
}

// Keep tree lightweight for IPC while preserving deep navigation into big folders
const MAX_TREE_DEPTH = workerData.maxDepth || 5;
const MAX_CHILDREN_PER_NODE = 60;

async function scanDirectory(dirPath, depth) {
  if (cancelled) return null;

  scannedDirs++;
  currentPath = dirPath;
  maybeEmitProgress();

  let entries;
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    accessErrors++;
    return {
      name: path.basename(dirPath) || dirPath,
      path: dirPath,
      type: 'dir',
      size: 0,
      fileCount: 0,
      dirCount: 0,
      children: [],
      accessDenied: true,
    };
  }

  let dirSize = 0;
  let dirFileCount = 0;
  let dirSubdirCount = 0;
  const subDirs = [];
  const fileEntries = [];
  const fileNodes = [];

  for (let i = 0; i < entries.length; i++) {
    if (cancelled) return null;
    const entry = entries[i];
    const name = entry.name;
    const lowerName = name.toLowerCase();

    if (entry.isSymbolicLink()) continue;

    const fullPath = path.join(dirPath, name);

    if (entry.isDirectory()) {
      // Skip known Windows junctions/virtual directories at root or user profile levels
      if (SKIP_DIR_NAMES.has(lowerName) && depth <= 3) {
        continue;
      }
      subDirs.push(fullPath);
    } else if (entry.isFile()) {
      fileEntries.push({ name, fullPath });
    }
  }

  // Batch lstat files in parallel (24 at a time) for much faster NTFS scanning
  const FILE_BATCH = 24;
  for (let i = 0; i < fileEntries.length; i += FILE_BATCH) {
    if (cancelled) return null;
    const slice = fileEntries.slice(i, i + FILE_BATCH);
    const stats = await Promise.all(
      slice.map((f) => fs.promises.lstat(f.fullPath).catch(() => null))
    );
    for (let j = 0; j < slice.length; j++) {
      const st = stats[j];
      if (!st) {
        accessErrors++;
        continue;
      }
      if (st.isSymbolicLink()) continue;
      const { name, fullPath } = slice[j];
      const size = st.size || 0;
      dirSize += size;
      dirFileCount++;
      scannedFiles++;
      totalBytes += size;
      categorizeFile(name, size);
      recordLargeFile(fullPath, name, size, st.mtimeMs);

      if (depth < MAX_TREE_DEPTH && size >= 5 * 1024 * 1024) {
        fileNodes.push({
          name,
          path: fullPath,
          type: 'file',
          size,
          mtimeMs: st.mtimeMs,
        });
      }
    }
  }

  // Concurrency-bounded recursion: higher parallelism near root, sequential deeper to stay fast & light
  const childNodes = [];
  const concurrency = depth === 0 ? 8 : depth === 1 ? 4 : 1;

  if (concurrency > 1 && subDirs.length > 1) {
    let idx = 0;
    const workers = Array.from({ length: Math.min(concurrency, subDirs.length) }, async () => {
      while (idx < subDirs.length && !cancelled) {
        const subPath = subDirs[idx++];
        const child = await scanDirectory(subPath, depth + 1);
        if (child) {
          dirSize += child.size;
          dirFileCount += child.fileCount;
          dirSubdirCount += 1 + child.dirCount;
          if (depth < MAX_TREE_DEPTH && child.size > 0) {
            childNodes.push(child);
          }
        }
      }
    });
    await Promise.all(workers);
  } else {
    for (let i = 0; i < subDirs.length; i++) {
      if (cancelled) return null;
      const child = await scanDirectory(subDirs[i], depth + 1);
      if (child) {
        dirSize += child.size;
        dirFileCount += child.fileCount;
        dirSubdirCount += 1 + child.dirCount;
        if (depth < MAX_TREE_DEPTH && child.size > 0) {
          childNodes.push(child);
        }
      }
    }
  }

  let keptChildren = [];
  if (depth < MAX_TREE_DEPTH) {
    const combined = childNodes.concat(fileNodes);
    combined.sort((a, b) => b.size - a.size);
    if (combined.length > MAX_CHILDREN_PER_NODE) {
      const head = combined.slice(0, MAX_CHILDREN_PER_NODE);
      const tail = combined.slice(MAX_CHILDREN_PER_NODE);
      const otherBytes = tail.reduce((acc, n) => acc + n.size, 0);
      if (otherBytes > 0) {
        head.push({
          name: `Other (${tail.length} smaller items)`,
          path: dirPath,
          type: 'other',
          size: otherBytes,
          count: tail.length,
        });
      }
      keptChildren = head;
    } else {
      keptChildren = combined;
    }
  }

  return {
    name: path.basename(dirPath) || dirPath,
    path: dirPath,
    type: 'dir',
    size: dirSize,
    fileCount: dirFileCount,
    dirCount: dirSubdirCount,
    children: keptChildren,
  };
}

(async () => {
  try {
    const rootPath = path.resolve(workerData.rootPath);
    const tree = await scanDirectory(rootPath, 0);
    if (cancelled) {
      parentPort.postMessage({ type: 'cancelled' });
      return;
    }

    largeFiles.sort((a, b) => b.size - a.size);
    if (largeFiles.length > MAX_LARGE_FILES) {
      largeFiles.length = MAX_LARGE_FILES;
    }

    const categories = Object.entries(categoryStats)
      .map(([id, data]) => ({ id, ...data }))
      .filter((c) => c.bytes > 0)
      .sort((a, b) => b.bytes - a.bytes);

    maybeEmitProgress(true);
    parentPort.postMessage({
      type: 'done',
      result: {
        rootPath,
        tree,
        largeFiles,
        categories,
        stats: {
          scannedFiles,
          scannedDirs,
          totalBytes,
          accessErrors,
          elapsedMs: Date.now() - startTime,
          completedAt: Date.now(),
        },
      },
    });
  } catch (err) {
    parentPort.postMessage({ type: 'error', error: err.message });
  }
})();
