const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { runPowerShell } = require('./drives');

const SHARED_DIRS = new Set([
  'c:\\',
  'c:\\windows',
  'c:\\windows\\system32',
  'c:\\windows\\syswow64',
  'c:\\program files',
  'c:\\program files (x86)',
  'c:\\programdata',
  'c:\\users',
]);

function isSafeMeasurableInstallDir(dirPath) {
  if (!dirPath || typeof dirPath !== 'string') return false;
  const cleaned = dirPath.replace(/^"+|"+$/g, '').trim();
  if (!cleaned || cleaned.length < 6) return false;
  const norm = path.resolve(cleaned).replace(/\\+$/, '').toLowerCase();
  if (SHARED_DIRS.has(norm)) return false;
  // Must be at least 2 levels deep (e.g. C:\Program Files\AppName)
  const parts = norm.split('\\').filter(Boolean);
  if (parts.length < 3) return false;
  return true;
}

async function quickMeasureDir(dirPath, maxDepth = 4, depth = 0, budget = { count: 0 }) {
  if (budget.count > 2500) return 0; // Cap per-app scan so listing stays snappy
  let bytes = 0;
  let entries;
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return 0;
  }

  const filePaths = [];
  const subDirs = [];
  for (const e of entries) {
    if (e.isSymbolicLink()) continue;
    const full = path.join(dirPath, e.name);
    if (e.isFile()) filePaths.push(full);
    else if (e.isDirectory() && depth < maxDepth) subDirs.push(full);
  }

  const BATCH = 24;
  for (let i = 0; i < filePaths.length && budget.count <= 2500; i += BATCH) {
    const slice = filePaths.slice(i, i + BATCH);
    budget.count += slice.length;
    const stats = await Promise.all(slice.map((p) => fs.promises.lstat(p).catch(() => null)));
    for (const st of stats) {
      if (st) bytes += st.size || 0;
    }
  }

  for (const sub of subDirs) {
    if (budget.count > 2500) break;
    bytes += await quickMeasureDir(sub, maxDepth, depth + 1, budget);
  }
  return bytes;
}

function formatRegistryDate(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const clean = raw.trim();
  if (/^\d{8}$/.test(clean)) {
    const y = clean.slice(0, 4);
    const m = clean.slice(4, 6);
    const d = clean.slice(6, 8);
    return `${y}-${m}-${d}`;
  }
  return clean;
}

function inferInstallLocation(installLoc, displayIcon) {
  if (installLoc && installLoc.trim()) {
    const clean = installLoc.replace(/^"+|"+$/g, '').trim();
    if (fs.existsSync(clean)) return clean;
  }
  if (displayIcon && displayIcon.trim()) {
    // DisplayIcon often looks like `"C:\Program Files\App\app.exe",0`
    const withoutIndex = displayIcon.split(',')[0].replace(/^"+|"+$/g, '').trim();
    if (withoutIndex && fs.existsSync(withoutIndex)) {
      const dir = path.dirname(withoutIndex);
      if (isSafeMeasurableInstallDir(dir)) return dir;
    }
  }
  return '';
}

async function getInstalledApps() {
  const ps = `
    $paths = @(
      @{ path = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'; scope = 'System (64-bit)' },
      @{ path = 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'; scope = 'System (32-bit)' },
      @{ path = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'; scope = 'Current User' }
    )
    $apps = @()
    foreach ($entry in $paths) {
      Get-ItemProperty -Path $entry.path -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.DisplayName -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName -and ($_.UninstallString -or $_.QuietUninstallString)) {
          $apps += [PSCustomObject]@{
            id = $_.PSChildName
            name = [string]$_.DisplayName
            publisher = [string]$_.Publisher
            version = [string]$_.DisplayVersion
            installDate = [string]$_.InstallDate
            installLocation = [string]$_.InstallLocation
            displayIcon = [string]$_.DisplayIcon
            estimatedSizeKB = if ($_.EstimatedSize) { [int64]$_.EstimatedSize } else { 0 }
            uninstallString = [string]$_.UninstallString
            quietUninstallString = [string]$_.QuietUninstallString
            scope = $entry.scope
            noRemove = ($_.NoRemove -eq 1)
          }
        }
      }
    }
    $apps | ConvertTo-Json -Compress
  `;

  let raw = '';
  try {
    raw = await runPowerShell(ps, 12000);
  } catch {
    return [];
  }
  if (!raw) return [];

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const list = Array.isArray(parsed) ? parsed : [parsed];

  // Deduplicate by normalized name + version
  const seen = new Map();
  for (const item of list) {
    const name = (item.name || '').trim();
    if (!name) continue;
    const key = `${name.toLowerCase()}::${(item.version || '').trim().toLowerCase()}`;
    const existing = seen.get(key);
    const sizeBytes = (Number(item.estimatedSizeKB) || 0) * 1024;
    if (!existing || sizeBytes > existing.sizeBytes) {
      const location = inferInstallLocation(item.installLocation, item.displayIcon);
      seen.set(key, {
        id: `${item.scope}::${item.id || name}`,
        name,
        publisher: (item.publisher || 'Unknown Publisher').trim(),
        version: (item.version || '').trim(),
        installDate: formatRegistryDate(item.installDate),
        installLocation: location,
        sizeBytes,
        sizeEstimated: sizeBytes > 0,
        uninstallString: (item.uninstallString || '').trim(),
        quietUninstallString: (item.quietUninstallString || '').trim(),
        scope: item.scope,
        noRemove: Boolean(item.noRemove),
      });
    }
  }

  const apps = Array.from(seen.values());

  // For apps with missing registry EstimatedSize but valid dedicated InstallLocation, estimate size quickly
  const needMeasure = apps.filter(
    (a) => a.sizeBytes === 0 && isSafeMeasurableInstallDir(a.installLocation)
  );
  let idx = 0;
  const workers = Array.from({ length: Math.min(6, needMeasure.length) }, async () => {
    while (idx < needMeasure.length) {
      const app = needMeasure[idx++];
      const bytes = await quickMeasureDir(app.installLocation, 4);
      if (bytes > 0) {
        app.sizeBytes = bytes;
        app.sizeEstimated = true;
      }
    }
  });
  await Promise.all(workers);

  apps.sort((a, b) => b.sizeBytes - a.sizeBytes || a.name.localeCompare(b.name));
  return apps;
}

/**
 * Safely launch the official Windows uninstaller for a selected installed app.
 */
async function uninstallApp(app) {
  if (!app || !app.uninstallString) {
    return { ok: false, error: 'No uninstaller command registered for this app.' };
  }

  let cmd = app.uninstallString.trim();

  // Fix common MSI registry quirk: UninstallString sometimes uses /I instead of /X (which opens Repair instead of Uninstall)
  if (/msiexec(\.exe)?/i.test(cmd)) {
    cmd = cmd.replace(/\s\/I\s?/i, ' /X ');
  }

  try {
    // Use Windows shell via cmd /c start so native GUI uninstallers & UAC elevation prompts work smoothly
    const child = spawn('cmd.exe', ['/c', 'start', '""', ...parseLaunchArgs(cmd)], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    return { ok: true };
  } catch (err) {
    // Fallback: pass raw command string directly to cmd.exe /c
    try {
      const fallback = spawn('cmd.exe', ['/c', cmd], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      fallback.unref();
      return { ok: true };
    } catch (err2) {
      return { ok: false, error: err2.message || err.message };
    }
  }
}

function parseLaunchArgs(commandLine) {
  // Handle quoted executable path + arguments cleanly
  const trimmed = commandLine.trim();
  if (trimmed.startsWith('"')) {
    const endQuote = trimmed.indexOf('"', 1);
    if (endQuote > 1) {
      const exe = trimmed.slice(0, endQuote + 1);
      const rest = trimmed.slice(endQuote + 1).trim();
      return rest ? [exe, ...rest.split(/\s+/)] : [exe];
    }
  }
  // Unquoted path that may contain spaces before .exe (e.g. C:\Program Files\Foo\unins000.exe /SILENT)
  const exeMatch = trimmed.match(/^(.+?\.exe)(\s+.*)?$/i);
  if (exeMatch) {
    const exe = `"${exeMatch[1].trim()}"`;
    const rest = (exeMatch[2] || '').trim();
    return rest ? [exe, ...rest.split(/\s+/)] : [exe];
  }
  return [trimmed];
}

module.exports = {
  getInstalledApps,
  uninstallApp,
};
