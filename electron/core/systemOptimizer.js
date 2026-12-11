const os = require('os');
const { execFile } = require('child_process');
const { runPowerShell } = require('./drives');

// Track previous CPU ticks for accurate delta CPU percentage
let prevCpuSnapshot = snapshotCpus();

function snapshotCpus() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user +
      cpu.times.nice +
      cpu.times.sys +
      cpu.times.idle +
      cpu.times.irq;
  }
  return { idle, total };
}

function getLiveMetrics() {
  const current = snapshotCpus();
  const idleDiff = current.idle - prevCpuSnapshot.idle;
  const totalDiff = current.total - prevCpuSnapshot.total;
  prevCpuSnapshot = current;

  const cpuPercent =
    totalDiff > 0 ? Math.min(100, Math.max(0, Math.round((1 - idleDiff / totalDiff) * 1000) / 10)) : 0;

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const memPercent = totalMem > 0 ? Math.round((usedMem / totalMem) * 1000) / 10 : 0;

  const cpus = os.cpus();
  return {
    cpuPercent,
    cpuModel: cpus[0]?.model?.trim() || 'Unknown CPU',
    cpuCores: cpus.length,
    totalMem,
    usedMem,
    freeMem,
    memPercent,
    uptimeSec: Math.floor(os.uptime()),
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    timestamp: Date.now(),
  };
}

const PROTECTED_PROCESSES = new Set([
  'system',
  'idle',
  'registry',
  'memory compression',
  'smss',
  'csrss',
  'wininit',
  'winlogon',
  'services',
  'lsass',
  'svchost',
  'dwm',
  'explorer',
  'fontdrvhost',
  'sihost',
  'taskhostw',
  'ctfmon',
  'msmpeng',
  'nissrv',
  'securityhealthservice',
  'audiodg',
  'conhost',
  'runtimebroker',
  'shellexperiencehost',
  'startmenuexperiencehost',
  'searchhost',
  'ntoskrnl',
]);

async function getTopProcesses() {
  try {
    const ps = `
      Get-Process |
      Sort-Object WorkingSet64 -Descending |
      Select-Object -First 45 Id, ProcessName, WorkingSet64, CPU, MainWindowTitle, @{N='Path';E={try{$_.Path}catch{''}}} |
      ConvertTo-Json -Compress
    `;
    const raw = await runPowerShell(ps, 10000);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    return list.map((p) => {
      const name = p.ProcessName || 'Unknown';
      const lower = name.toLowerCase();
      const isSelf = Number(p.Id) === process.pid;
      const protectedProc = isSelf || PROTECTED_PROCESSES.has(lower);
      return {
        pid: Number(p.Id),
        name,
        memoryBytes: Number(p.WorkingSet64) || 0,
        cpuSec: Math.round((Number(p.CPU) || 0) * 10) / 10,
        title: p.MainWindowTitle || '',
        path: p.Path || '',
        protected: protectedProc,
        isSelf,
      };
    });
  } catch {
    return [];
  }
}

async function killProcess(pid, processName = '') {
  const numPid = Number(pid);
  if (!Number.isInteger(numPid) || numPid <= 4 || numPid === process.pid) {
    return { ok: false, error: 'Protected system or application process cannot be ended.' };
  }
  if (PROTECTED_PROCESSES.has(String(processName).toLowerCase())) {
    return { ok: false, error: `${processName} is a protected Windows process.` };
  }

  return new Promise((resolve) => {
    execFile(
      'taskkill.exe',
      ['/PID', String(numPid), '/F'],
      { windowsHide: true, timeout: 6000 },
      (err, stdout, stderr) => {
        if (err) {
          resolve({
            ok: false,
            error: (stderr || stdout || err.message || 'Failed to terminate process').trim(),
          });
        } else {
          resolve({ ok: true, pid: numPid });
        }
      }
    );
  });
}

async function getStartupApps() {
  try {
    const ps = `
      $items = @()

      function Get-ApprovedState($approvedPath, $name) {
        try {
          if (Test-Path $approvedPath) {
            $val = (Get-ItemProperty -Path $approvedPath -Name $name -ErrorAction SilentlyContinue).$name
            if ($val -and $val.Length -ge 1) {
              # Even first byte (0x02, 0x06) = Enabled; Odd (0x03, 0x07) = Disabled
              return (($val[0] -band 1) -eq 0)
            }
          }
        } catch {}
        return $true
      }

      $sources = @(
        @{ scope = 'User'; reg = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; approved = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run' },
        @{ scope = 'Machine'; reg = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; approved = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run' }
      )

      foreach ($src in $sources) {
        if (Test-Path $src.reg) {
          $props = Get-ItemProperty -Path $src.reg
          foreach ($p in $props.PSObject.Properties) {
            if ($p.Name -notlike 'PS*') {
              $enabled = Get-ApprovedState $src.approved $p.Name
              $items += [PSCustomObject]@{
                id = "$($src.scope)::$($p.Name)"
                name = $p.Name
                command = [string]$p.Value
                scope = $src.scope
                source = 'Registry'
                enabled = [bool]$enabled
                canToggle = ($src.scope -eq 'User')
              }
            }
          }
        }
      }

      $userStartupDir = [Environment]::GetFolderPath('Startup')
      if (Test-Path $userStartupDir) {
        Get-ChildItem -Path $userStartupDir -File -ErrorAction SilentlyContinue | ForEach-Object {
          if ($_.Name -ne 'desktop.ini') {
            $approvedDir = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder'
            $enabled = Get-ApprovedState $approvedDir $_.Name
            $items += [PSCustomObject]@{
              id = "StartupFolder::$($_.Name)"
              name = $_.BaseName
              fileName = $_.Name
              command = $_.FullName
              scope = 'User'
              source = 'StartupFolder'
              enabled = [bool]$enabled
              canToggle = $true
            }
          }
        }
      }

      $items | ConvertTo-Json -Compress
    `;
    const raw = await runPowerShell(ps, 10000);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

async function toggleStartupApp(app, enable) {
  if (!app || !app.name) {
    return { ok: false, error: 'Invalid startup entry' };
  }

  const targetName = app.source === 'StartupFolder' ? app.fileName || app.name : app.name;
  const escapedName = targetName.replace(/'/g, "''");
  const regPath =
    app.source === 'StartupFolder'
      ? 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\StartupFolder'
      : app.scope === 'Machine'
      ? 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run'
      : 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';

  const firstByte = enable ? '0x02' : '0x03';
  const ps = `
    $path = '${regPath}'
    if (-not (Test-Path $path)) {
      New-Item -Path $path -Force | Out-Null
    }
    $bytes = [byte[]](${firstByte}, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)
    Set-ItemProperty -Path $path -Name '${escapedName}' -Value $bytes -Type Binary -Force
    'OK'
  `;

  try {
    await runPowerShell(ps, 8000);
    return { ok: true, enabled: Boolean(enable) };
  } catch (err) {
    return {
      ok: false,
      error:
        app.scope === 'Machine'
          ? 'System-wide (HKLM) startup entries require running YoLoPC Manager as Administrator.'
          : err.message,
    };
  }
}

module.exports = {
  getLiveMetrics,
  getTopProcesses,
  killProcess,
  getStartupApps,
  toggleStartupApp,
};
