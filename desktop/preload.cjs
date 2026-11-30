// Exposes a small, fixed API to the game page for the in-game updater.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agesDesktop', {
  updateInfo: () => ipcRenderer.invoke('ages:update-info'),
  chooseRepo: () => ipcRenderer.invoke('ages:choose-repo'),
  update: (opts) => ipcRenderer.invoke('ages:update', opts ?? {}),
  reload: () => ipcRenderer.invoke('ages:reload'),
  useBundled: () => ipcRenderer.invoke('ages:use-bundled'),
  fetchMusic: () => ipcRenderer.invoke('ages:fetch-music'),
  setFullScreen: (on) => ipcRenderer.invoke('ages:set-fullscreen', !!on),
  isFullScreen: () => ipcRenderer.invoke('ages:is-fullscreen'),
  onFullScreen: (cb) => {
    const fn = (_e, on) => cb(!!on);
    ipcRenderer.on('ages:fullscreen', fn);
    return () => ipcRenderer.removeListener('ages:fullscreen', fn);
  },
  onUpdateLog: (cb) => {
    const fn = (_e, line) => cb(String(line));
    ipcRenderer.on('ages:update-log', fn);
    return () => ipcRenderer.removeListener('ages:update-log', fn);
  },
});
