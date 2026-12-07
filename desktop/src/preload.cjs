const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktopApi', {
  isElectron: true,
  getDesktopSources: () => ipcRenderer.invoke('desktop:get-sources'),
  selectDisplaySource: (sourceId) =>
    ipcRenderer.invoke('desktop:select-source', sourceId),
  clearDisplaySource: () => ipcRenderer.invoke('desktop:clear-source'),
  minimizeWindow: () => ipcRenderer.invoke('desktop:window-minimize'),
  toggleMaximizeWindow: () =>
    ipcRenderer.invoke('desktop:window-toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('desktop:window-close'),
})
