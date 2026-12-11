const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let cancelled = false;
parentPort.on('message', (msg) => {
  if (msg && msg.type === 'cancel') cancelled = true;
});

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.venv',
  'venv',
  '__pycache__',
  'appdata',
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
  '$recycle.bin',
  'system volume information',
]);

const minSizeBytes = workerData.minSizeBytes || 1024 * 1024; // Default 1 MB
const rootPaths = workerData.roots || [];

let scannedFiles = 0;
let lastEmit = 0;
const startTime = Date.now();

function emitProgress(stage, extra = {}, force = false) {
  const now = Date.now();
  if (force || now - lastEmit >= 180) {
    lastEmit = now;
    parentPort.postMessage({
      type: 'progress',
      stage,
      scannedFiles,
      elapsedMs: now - startTime,
      ...extra,
    });
  }
}

async function collectFiles(dirPath, sizeMap, depth = 0) {
  if (cancelled || depth > 14) return;
  let entries;
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (cancelled) return;
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
      await collectFiles(full, sizeMap, depth + 1);
    } else if (entry.isFile()) {
      try {
        const st = await fs.promises.lstat(full);
        if (st.isSymbolicLink()) continue;
        scannedFiles++;
        emitProgress('indexing', { currentPath: dirPath });
        if (st.size >= minSizeBytes) {
          let bucket = sizeMap.get(st.size);
          if (!bucket) {
            bucket = [];
            sizeMap.set(st.size, bucket);
          }
          bucket.push({
            path: full,
            name: entry.name,
            dir: dirPath,
            size: st.size,
            mtimeMs: st.mtimeMs,
          });
        }
      } catch {
        // skip unreadable file
      }
    }
  }
}

async function computePartialHash(filePath, size) {
  const CHUNK = 8192;
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const hash = crypto.createHash('sha256');
    const headBuf = Buffer.alloc(Math.min(CHUNK, size));
    await fh.read(headBuf, 0, headBuf.length, 0);
    hash.update(headBuf);

    if (size > CHUNK) {
      const tailLen = Math.min(CHUNK, size - CHUNK);
      const tailBuf = Buffer.alloc(tailLen);
      await fh.read(tailBuf, 0, tailLen, size - tailLen);
      hash.update(tailBuf);
    }
    return hash.digest('hex');
  } finally {
    await fh.close();
  }
}

function computeFullHash(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath, { highWaterMark: 256 * 1024 });
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

(async () => {
  try {
    const sizeMap = new Map();
    const seenRoots = new Set();

    for (const r of rootPaths) {
      if (cancelled) break;
      const resolved = path.resolve(r);
      const key = resolved.toLowerCase();
      if (seenRoots.has(key)) continue;
      seenRoots.add(key);
      await collectFiles(resolved, sizeMap, 0);
    }

    if (cancelled) {
      parentPort.postMessage({ type: 'cancelled' });
      return;
    }

    // Filter to sizes that appear more than once
    const candidateGroups = [];
    for (const [size, files] of sizeMap.entries()) {
      if (files.length >= 2) {
        candidateGroups.push({ size, files });
      }
    }

    emitProgress('hashing-partial', { candidateGroups: candidateGroups.length }, true);

    // Stage 2: Partial Hash
    const partialGroups = [];
    let processedCandidates = 0;
    for (const group of candidateGroups) {
      if (cancelled) {
        parentPort.postMessage({ type: 'cancelled' });
        return;
      }
      const byPartial = new Map();
      for (const file of group.files) {
        try {
          const ph = await computePartialHash(file.path, file.size);
          let arr = byPartial.get(ph);
          if (!arr) {
            arr = [];
            byPartial.set(ph, arr);
          }
          arr.push(file);
        } catch {
          // ignore unreadable
        }
      }
      for (const arr of byPartial.values()) {
        if (arr.length >= 2) {
          partialGroups.push({ size: group.size, files: arr });
        }
      }
      processedCandidates++;
      emitProgress('hashing-partial', {
        candidateGroups: candidateGroups.length,
        processedCandidates,
      });
    }

    // Stage 3: Full SHA-256 verification
    emitProgress('hashing-full', { verifyGroups: partialGroups.length }, true);
    const duplicates = [];
    let verified = 0;
    let totalWastedBytes = 0;

    for (const group of partialGroups) {
      if (cancelled) {
        parentPort.postMessage({ type: 'cancelled' });
        return;
      }
      const byFull = new Map();
      for (const file of group.files) {
        try {
          const fh = await computeFullHash(file.path);
          let arr = byFull.get(fh);
          if (!arr) {
            arr = [];
            byFull.set(fh, arr);
          }
          arr.push(file);
        } catch {
          // skip
        }
      }
      for (const [hash, files] of byFull.entries()) {
        if (files.length >= 2) {
          // Sort oldest first (likely the original copy to keep)
          files.sort((a, b) => a.mtimeMs - b.mtimeMs);
          const wastedBytes = group.size * (files.length - 1);
          totalWastedBytes += wastedBytes;
          duplicates.push({
            hash: hash.slice(0, 12),
            size: group.size,
            wastedBytes,
            count: files.length,
            name: files[0].name,
            files,
          });
        }
      }
      verified++;
      emitProgress('hashing-full', {
        verifyGroups: partialGroups.length,
        verified,
        duplicateGroups: duplicates.length,
      });
    }

    duplicates.sort((a, b) => b.wastedBytes - a.wastedBytes);

    parentPort.postMessage({
      type: 'done',
      result: {
        groups: duplicates.slice(0, 200),
        totalGroups: duplicates.length,
        totalWastedBytes,
        scannedFiles,
        elapsedMs: Date.now() - startTime,
        completedAt: Date.now(),
      },
    });
  } catch (err) {
    parentPort.postMessage({ type: 'error', error: err.message });
  }
})();
