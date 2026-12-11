const { execFile } = require('child_process');
const fs = require('fs');

function runPowerShell(script, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { timeout: timeoutMs, maxBuffer: 1024 * 1024 * 8, windowsHide: true },
      (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout.trim());
      }
    );
  });
}

function classifyHealth(percentUsed, freeBytes) {
  const freeGB = freeBytes / (1024 ** 3);
  if (percentUsed >= 90 || freeGB < 20) return 'critical';
  if (percentUsed >= 75 || freeGB < 75) return 'warning';
  return 'healthy';
}

async function getDrives() {
  try {
    const ps = `
      Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3 OR DriveType=2" |
      Select-Object DeviceID, VolumeName, FileSystem, DriveType, Size, FreeSpace |
      ConvertTo-Json -Compress
    `;
    const raw = await runPowerShell(ps);
    if (!raw) return fallbackDrives();

    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    return list
      .filter((d) => d && d.DeviceID && Number(d.Size) > 0)
      .map((d) => {
        const total = Number(d.Size) || 0;
        const free = Number(d.FreeSpace) || 0;
        const used = Math.max(0, total - free);
        const percentUsed = total > 0 ? Math.round((used / total) * 1000) / 10 : 0;
        const letter = d.DeviceID.replace(/\\+$/, '');
        return {
          id: letter,
          path: `${letter}\\`,
          label: d.VolumeName || (letter === 'C:' ? 'Windows (Local Disk)' : 'Local Disk'),
          fileSystem: d.FileSystem || 'NTFS',
          driveType: d.DriveType === 2 ? 'Removable' : 'Local Fixed',
          totalBytes: total,
          freeBytes: free,
          usedBytes: used,
          percentUsed,
          health: classifyHealth(percentUsed, free),
          isSystem: letter.toUpperCase() === (process.env.SystemDrive || 'C:').toUpperCase(),
        };
      })
      .sort((a, b) => (a.isSystem === b.isSystem ? a.id.localeCompare(b.id) : a.isSystem ? -1 : 1));
  } catch {
    return fallbackDrives();
  }
}

function fallbackDrives() {
  const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const drives = [];
  for (const l of letters) {
    const drivePath = `${l}:\\`;
    try {
      const stats = fs.statfsSync(drivePath);
      const total = Number(stats.bsize) * Number(stats.blocks);
      const free = Number(stats.bsize) * Number(stats.bfree);
      const used = Math.max(0, total - free);
      if (total > 0) {
        const percentUsed = Math.round((used / total) * 1000) / 10;
        drives.push({
          id: `${l}:`,
          path: drivePath,
          label: l === 'C' ? 'Windows (Local Disk)' : 'Local Disk',
          fileSystem: 'NTFS',
          driveType: 'Local Fixed',
          totalBytes: total,
          freeBytes: free,
          usedBytes: used,
          percentUsed,
          health: classifyHealth(percentUsed, free),
          isSystem: l === 'C',
        });
      }
    } catch {
      // Drive doesn't exist
    }
  }
  return drives;
}

module.exports = { getDrives, runPowerShell };
