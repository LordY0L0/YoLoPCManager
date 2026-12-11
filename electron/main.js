const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { Worker } = require('worker_threads');

const { getDrives } = require('./core/drives');
const { getSafetyInfo, safeDelete } = require('./core/safety');
const { scanJunk, cleanJunk } = require('./core/junkCleaner');
const {
  getLiveMetrics,
  getTopProcesses,
  killProcess,
  getStartupApps,
  toggleStartupApp,
} = require('./core/systemOptimizer');
const { getInstalledApps, uninstallApp } = require('./core/installedApps');

const isDev = process.argv.includes('--dev');
let mainWindow = null;
let storageWorker = null;
let duplicateWorker = null;

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    frame: false,
    backgroundColor: '#0b0e14',
    title: 'YoLoPC Manager',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:state', { maximized: true });
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:state', { maximized: false });
  });

  mainWindow.on('closed', () => {
    stopWorkers();
    mainWindow = null;
  });
}

function stopWorkers() {
  if (storageWorker) {
    try {
      storageWorker.postMessage({ type: 'cancel' });
      storageWorker.terminate();
    } catch {}
    storageWorker = null;
  }
  if (duplicateWorker) {
    try {
      duplicateWorker.postMessage({ type: 'cancel' });
      duplicateWorker.terminate();
    } catch {}
    duplicateWorker = null;
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopWorkers();
  if (process.platform !== 'darwin') app.quit();
});

// ================= WINDOW CONTROLS =================
ipcMain.handle('window:control', (_e, action) => {
  if (!mainWindow) return;
  if (action === 'minimize') mainWindow.minimize();
  else if (action === 'maximize') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  } else if (action === 'close') mainWindow.close();
});

ipcMain.handle('window:isMaximized', () => {
  return mainWindow ? mainWindow.isMaximized() : false;
});

// ================= DRIVES & PATHS =================
ipcMain.handle('drives:list', async () => {
  return await getDrives();
});

ipcMain.handle('paths:userFolders', () => {
  const home = os.homedir();
  const candidates = [
    { id: 'downloads', label: 'Downloads', path: path.join(home, 'Downloads') },
    { id: 'desktop', label: 'Desktop', path: path.join(home, 'Desktop') },
    { id: 'documents', label: 'Documents', path: path.join(home, 'Documents') },
    { id: 'pictures', label: 'Pictures', path: path.join(home, 'Pictures') },
    { id: 'videos', label: 'Videos', path: path.join(home, 'Videos') },
    { id: 'music', label: 'Music', path: path.join(home, 'Music') },
  ];
  return candidates.filter((c) => fs.existsSync(c.path));
});

ipcMain.handle('dialog:pickFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Select Folder to Scan',
  });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
});

ipcMain.handle('shell:openInExplorer', async (_e, targetPath) => {
  if (!targetPath) return false;
  try {
    const stat = await fs.promises.stat(targetPath);
    if (stat.isDirectory()) {
      await shell.openPath(targetPath);
    } else {
      shell.showItemInFolder(targetPath);
    }
    return true;
  } catch {
    shell.showItemInFolder(targetPath);
    return false;
  }
});

// ================= STORAGE ANALYZER =================
ipcMain.handle('storage:startScan', async (_e, options = {}) => {
  if (storageWorker) {
    try {
      storageWorker.postMessage({ type: 'cancel' });
      await storageWorker.terminate();
    } catch {}
    storageWorker = null;
  }

  const rootPath = options.rootPath || 'C:\\';
  const workerPath = path.join(__dirname, 'core', 'storageWorker.js');

  storageWorker = new Worker(workerPath, {
    workerData: {
      rootPath,
      minLargeFileBytes: options.minLargeFileBytes || 50 * 1024 * 1024,
      maxDepth: options.maxDepth || 5,
    },
  });

  storageWorker.on('message', (msg) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (msg.type === 'progress') {
      mainWindow.webContents.send('storage:progress', msg);
    } else if (msg.type === 'done') {
      mainWindow.webContents.send('storage:done', msg.result);
      storageWorker = null;
    } else if (msg.type === 'cancelled') {
      mainWindow.webContents.send('storage:error', { cancelled: true, error: 'Scan cancelled' });
      storageWorker = null;
    } else if (msg.type === 'error') {
      mainWindow.webContents.send('storage:error', { error: msg.error });
      storageWorker = null;
    }
  });

  storageWorker.on('error', (err) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('storage:error', { error: err.message });
    }
    storageWorker = null;
  });

  return { started: true, rootPath };
});

ipcMain.handle('storage:cancelScan', async () => {
  if (storageWorker) {
    try {
      storageWorker.postMessage({ type: 'cancel' });
      setTimeout(() => {
        if (storageWorker) {
          storageWorker.terminate().catch(() => {});
          storageWorker = null;
        }
      }, 400);
    } catch {}
  }
  return { cancelled: true };
});

// ================= SAFETY & DELETION =================
ipcMain.handle('safety:check', (_e, targetPath) => {
  return getSafetyInfo(targetPath);
});

ipcMain.handle('files:delete', async (_e, { paths = [], options = {} }) => {
  const permanent = Boolean(options.permanent);
  const results = [];
  let totalFreed = 0;
  let succeeded = 0;
  let failed = 0;

  for (const p of paths) {
    const res = await safeDelete(p, {
      permanent,
      allowSystemCache: false,
      shell,
    });
    results.push(res);
    if (res.ok) {
      succeeded++;
      totalFreed += res.freedBytes || 0;
    } else {
      failed++;
    }
  }

  return { results, totalFreed, succeeded, failed };
});

// ================= SMART JUNK CLEANER =================
ipcMain.handle('junk:scan', async () => {
  return await scanJunk((progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('junk:progress', { phase: 'scan', ...progress });
    }
  });
});

ipcMain.handle('junk:clean', async (_e, selectedIds = []) => {
  return await cleanJunk(selectedIds, (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('junk:progress', { phase: 'clean', ...progress });
    }
  });
});

// ================= DUPLICATE FINDER =================
ipcMain.handle('duplicates:startScan', async (_e, options = {}) => {
  if (duplicateWorker) {
    try {
      duplicateWorker.postMessage({ type: 'cancel' });
      await duplicateWorker.terminate();
    } catch {}
    duplicateWorker = null;
  }

  const home = os.homedir();
  const defaultRoots = [
    path.join(home, 'Downloads'),
    path.join(home, 'Desktop'),
    path.join(home, 'Documents'),
    path.join(home, 'Pictures'),
    path.join(home, 'Videos'),
  ].filter((p) => fs.existsSync(p));

  const roots = Array.isArray(options.roots) && options.roots.length > 0 ? options.roots : defaultRoots;
  const workerPath = path.join(__dirname, 'core', 'duplicateWorker.js');

  duplicateWorker = new Worker(workerPath, {
    workerData: {
      roots,
      minSizeBytes: options.minSizeBytes || 1024 * 1024,
    },
  });

  duplicateWorker.on('message', (msg) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (msg.type === 'progress') {
      mainWindow.webContents.send('duplicates:progress', msg);
    } else if (msg.type === 'done') {
      mainWindow.webContents.send('duplicates:done', msg.result);
      duplicateWorker = null;
    } else if (msg.type === 'cancelled') {
      mainWindow.webContents.send('duplicates:error', { cancelled: true, error: 'Cancelled' });
      duplicateWorker = null;
    } else if (msg.type === 'error') {
      mainWindow.webContents.send('duplicates:error', { error: msg.error });
      duplicateWorker = null;
    }
  });

  duplicateWorker.on('error', (err) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('duplicates:error', { error: err.message });
    }
    duplicateWorker = null;
  });

  return { started: true, roots };
});

ipcMain.handle('duplicates:cancelScan', async () => {
  if (duplicateWorker) {
    try {
      duplicateWorker.postMessage({ type: 'cancel' });
      setTimeout(() => {
        if (duplicateWorker) {
          duplicateWorker.terminate().catch(() => {});
          duplicateWorker = null;
        }
      }, 400);
    } catch {}
  }
  return { cancelled: true };
});

// ================= SYSTEM OPTIMIZER =================
ipcMain.handle('system:metrics', () => getLiveMetrics());
ipcMain.handle('system:processes', () => getTopProcesses());
ipcMain.handle('system:killProcess', (_e, { pid, name }) => killProcess(pid, name));
ipcMain.handle('system:startupApps', () => getStartupApps());
ipcMain.handle('system:toggleStartup', (_e, { app: startupApp, enable }) =>
  toggleStartupApp(startupApp, enable)
);

// ================= INSTALLED APPS & UNINSTALLER =================
ipcMain.handle('apps:list', () => getInstalledApps());
ipcMain.handle('apps:uninstall', (_e, appInfo) => uninstallApp(appInfo));
ipcMain.handle('apps:openWindowsSettings', () => shell.openExternal('ms-settings:appsfeatures'));
