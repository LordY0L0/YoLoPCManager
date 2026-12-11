const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('pcManager', {
  // Window controls
  windowControl: (action) => ipcRenderer.invoke('window:control', action),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onWindowState: (cb) => subscribe('window:state', cb),

  // Drives & Paths
  getDrives: () => ipcRenderer.invoke('drives:list'),
  getUserFolders: () => ipcRenderer.invoke('paths:userFolders'),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  openInExplorer: (targetPath) => ipcRenderer.invoke('shell:openInExplorer', targetPath),

  // Storage Analyzer
  startStorageScan: (options) => ipcRenderer.invoke('storage:startScan', options),
  cancelStorageScan: () => ipcRenderer.invoke('storage:cancelScan'),
  onStorageProgress: (cb) => subscribe('storage:progress', cb),
  onStorageDone: (cb) => subscribe('storage:done', cb),
  onStorageError: (cb) => subscribe('storage:error', cb),

  // Safety & Deletion
  checkSafety: (targetPath) => ipcRenderer.invoke('safety:check', targetPath),
  deletePaths: (paths, options) => ipcRenderer.invoke('files:delete', { paths, options }),

  // Smart Junk Cleaner
  scanJunk: () => ipcRenderer.invoke('junk:scan'),
  cleanJunk: (selectedIds) => ipcRenderer.invoke('junk:clean', selectedIds),
  onJunkProgress: (cb) => subscribe('junk:progress', cb),

  // Duplicate Finder
  startDuplicateScan: (options) => ipcRenderer.invoke('duplicates:startScan', options),
  cancelDuplicateScan: () => ipcRenderer.invoke('duplicates:cancelScan'),
  onDuplicateProgress: (cb) => subscribe('duplicates:progress', cb),
  onDuplicateDone: (cb) => subscribe('duplicates:done', cb),
  onDuplicateError: (cb) => subscribe('duplicates:error', cb),

  // System Optimizer
  getLiveMetrics: () => ipcRenderer.invoke('system:metrics'),
  getTopProcesses: () => ipcRenderer.invoke('system:processes'),
  killProcess: (pid, name) => ipcRenderer.invoke('system:killProcess', { pid, name }),
  getStartupApps: () => ipcRenderer.invoke('system:startupApps'),
  toggleStartupApp: (app, enable) => ipcRenderer.invoke('system:toggleStartup', { app, enable }),

  // Installed Apps & Uninstaller
  getInstalledApps: () => ipcRenderer.invoke('apps:list'),
  uninstallApp: (appInfo) => ipcRenderer.invoke('apps:uninstall', appInfo),
  openWindowsAppsSettings: () => ipcRenderer.invoke('apps:openWindowsSettings'),
});
