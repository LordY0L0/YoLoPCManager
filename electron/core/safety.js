const path = require('path');
const fs = require('fs');
const os = require('os');

const USER_HOME = path.resolve(os.homedir()).toLowerCase();
const SYSTEM_DRIVE = (process.env.SystemDrive || 'C:').toLowerCase();

// Exact paths that must NEVER be deleted
const PROTECTED_EXACT = new Set([
  `${SYSTEM_DRIVE}\\`,
  `${SYSTEM_DRIVE}\\windows`,
  `${SYSTEM_DRIVE}\\windows\\system32`,
  `${SYSTEM_DRIVE}\\windows\\syswow64`,
  `${SYSTEM_DRIVE}\\windows\\winsxs`,
  `${SYSTEM_DRIVE}\\windows\\boot`,
  `${SYSTEM_DRIVE}\\windows\\fonts`,
  `${SYSTEM_DRIVE}\\program files`,
  `${SYSTEM_DRIVE}\\program files (x86)`,
  `${SYSTEM_DRIVE}\\programdata`,
  `${SYSTEM_DRIVE}\\users`,
  `${SYSTEM_DRIVE}\\recovery`,
  `${SYSTEM_DRIVE}\\perflogs`,
  `${SYSTEM_DRIVE}\\$recycle.bin`,
  `${SYSTEM_DRIVE}\\system volume information`,
  `${SYSTEM_DRIVE}\\pagefile.sys`,
  `${SYSTEM_DRIVE}\\hiberfil.sys`,
  `${SYSTEM_DRIVE}\\swapfile.sys`,
  `${SYSTEM_DRIVE}\\bootmgr`,
  USER_HOME,
  path.join(USER_HOME, 'desktop'),
  path.join(USER_HOME, 'documents'),
  path.join(USER_HOME, 'downloads'),
  path.join(USER_HOME, 'pictures'),
  path.join(USER_HOME, 'videos'),
  path.join(USER_HOME, 'music'),
  path.join(USER_HOME, 'appdata'),
  path.join(USER_HOME, 'appdata', 'local'),
  path.join(USER_HOME, 'appdata', 'roaming'),
  path.join(USER_HOME, 'appdata', 'locallow'),
]);

// Prefixes where user-triggered arbitrary deletion is blocked
const PROTECTED_PREFIXES = [
  `${SYSTEM_DRIVE}\\windows\\system32\\`,
  `${SYSTEM_DRIVE}\\windows\\syswow64\\`,
  `${SYSTEM_DRIVE}\\windows\\winsxs\\`,
  `${SYSTEM_DRIVE}\\windows\\servicing\\`,
  `${SYSTEM_DRIVE}\\windows\\boot\\`,
  `${SYSTEM_DRIVE}\\system volume information\\`,
  `${SYSTEM_DRIVE}\\recovery\\`,
];

// Explicit cache directories inside Windows that are safe for the Junk Cleaner to purge contents of
const SAFE_SYSTEM_CACHE_PREFIXES = [
  `${SYSTEM_DRIVE}\\windows\\temp\\`,
  `${SYSTEM_DRIVE}\\windows\\softwaredistribution\\download\\`,
  `${SYSTEM_DRIVE}\\windows\\prefetch\\`,
  `${SYSTEM_DRIVE}\\windows\\minidump\\`,
  `${SYSTEM_DRIVE}\\programdata\\microsoft\\windows\\wer\\`,
];

// Caution prefixes (allowed with extra warning badge, not blocked)
const CAUTION_PREFIXES = [
  `${SYSTEM_DRIVE}\\program files\\`,
  `${SYSTEM_DRIVE}\\program files (x86)\\`,
  `${SYSTEM_DRIVE}\\programdata\\`,
  `${SYSTEM_DRIVE}\\windows\\`,
];

function normalizePath(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') return '';
  return path.resolve(targetPath).toLowerCase();
}

function isDriveRoot(normPath) {
  return /^[a-z]:\\?$/.test(normPath);
}

/**
 * Evaluate safety level of a target path.
 * @param {string} targetPath
 * @param {{ allowSystemCache?: boolean }} options
 */
function getSafetyInfo(targetPath, options = {}) {
  const norm = normalizePath(targetPath);
  if (!norm) {
    return { safe: false, level: 'protected', reason: 'Invalid path' };
  }

  if (isDriveRoot(norm)) {
    return { safe: false, level: 'protected', reason: 'Drive root cannot be deleted' };
  }

  if (PROTECTED_EXACT.has(norm)) {
    return { safe: false, level: 'protected', reason: 'Critical system or user profile folder' };
  }

  // Allow explicitly whitelisted Windows cache sub-items when invoked by Junk Cleaner
  if (options.allowSystemCache) {
    for (const prefix of SAFE_SYSTEM_CACHE_PREFIXES) {
      if (norm.startsWith(prefix) && norm.length > prefix.length) {
        return { safe: true, level: 'safe' };
      }
    }
  }

  for (const prefix of PROTECTED_PREFIXES) {
    if (norm.startsWith(prefix)) {
      return { safe: false, level: 'protected', reason: 'Protected Windows OS directory' };
    }
  }

  // Never allow deleting top-level files directly inside C:\Windows\
  if (path.dirname(norm) === `${SYSTEM_DRIVE}\\windows`) {
    return { safe: false, level: 'protected', reason: 'Protected Windows OS file/folder' };
  }

  for (const prefix of CAUTION_PREFIXES) {
    if (norm.startsWith(prefix)) {
      return {
        safe: true,
        level: 'caution',
        reason: 'Application or system folder — make sure it is not needed',
      };
    }
  }

  return { safe: true, level: 'safe' };
}

/**
 * Safely delete a file or folder (moves to Recycle Bin by default via Electron shell.trashItem).
 * @param {string} targetPath
 * @param {{ permanent?: boolean, allowSystemCache?: boolean, shell?: any }} options
 */
async function safeDelete(targetPath, options = {}) {
  const { permanent = false, allowSystemCache = false, shell } = options;
  const check = getSafetyInfo(targetPath, { allowSystemCache });
  if (!check.safe) {
    return {
      ok: false,
      path: targetPath,
      error: `Blocked by Safety Guard: ${check.reason}`,
      freedBytes: 0,
    };
  }

  let sizeBefore = 0;
  try {
    const stat = await fs.promises.lstat(targetPath);
    if (stat.isFile()) {
      sizeBefore = stat.size;
    }
  } catch (err) {
    if (err.code === 'ENOENT') {
      return { ok: true, path: targetPath, freedBytes: 0, skipped: true };
    }
    return { ok: false, path: targetPath, error: err.message, freedBytes: 0 };
  }

  try {
    if (!permanent && shell && typeof shell.trashItem === 'function') {
      await shell.trashItem(path.resolve(targetPath));
    } else {
      await fs.promises.rm(path.resolve(targetPath), {
        recursive: true,
        force: true,
        maxRetries: 2,
        retryDelay: 80,
      });
    }
    return { ok: true, path: targetPath, freedBytes: sizeBefore };
  } catch (err) {
    return {
      ok: false,
      path: targetPath,
      error: err.code === 'EBUSY' || err.code === 'EPERM'
        ? 'File is currently in use or requires Administrator privileges'
        : err.message,
      freedBytes: 0,
    };
  }
}

module.exports = {
  getSafetyInfo,
  safeDelete,
  normalizePath,
};
