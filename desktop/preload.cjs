// Exposes a small, fixed API to the game page for the in-game updater.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agesDesktop', {
  updateInfo: () => ipcRenderer.invoke('ages:update-info'),
  chooseRepo: () => ipcRenderer.invoke('ages:choose-repo'),
  update: (opts) => ipcRenderer.invoke('ages:update', opts ?? {}),
  reload: () => ipcRenderer.invoke('ages:reload'),
  useBundled: () => ipcRenderer.invoke('ages:use-bundled'),
  onUpdateLog: (cb) => {
    const fn = (_e, line) => cb(String(line));
    ipcRenderer.on('ages:update-log', fn);
    return () => ipcRenderer.removeListener('ages:update-log', fn);
  },
});
