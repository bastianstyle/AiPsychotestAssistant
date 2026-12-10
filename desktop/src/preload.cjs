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

contextBridge.exposeInMainWorld('clearCueAPI', {
  setAppMode: (mode) => ipcRenderer.invoke('clearcue:set-app-mode', mode),

  prepareSystemAudioCapture: () =>
    ipcRenderer.invoke('clearcue:prepare-system-audio'),

  toggleClickThrough: (locked) =>
    ipcRenderer.invoke('clearcue:toggle-click-through', locked),

  setUnlockHover: (hovering) =>
    ipcRenderer.invoke('clearcue:unlock-hover', hovering),

  toggleContentProtection: (enabled) =>
    ipcRenderer.invoke('clearcue:toggle-content-protection', enabled),

  setWindowOpacity: (value) =>
    ipcRenderer.invoke('clearcue:set-opacity', value),

  getSettings: () => ipcRenderer.invoke('clearcue:get-settings'),

  saveSettings: (settings) =>
    ipcRenderer.invoke('clearcue:save-settings', settings),

  resetWindowPosition: () => ipcRenderer.invoke('clearcue:reset-position'),

  getAiStatus: () => ipcRenderer.invoke('clearcue:ai-status'),

  saveApiKeys: (keys) => ipcRenderer.invoke('clearcue:save-api-keys', keys),

  processQuestionAudio: (audioBuffer, mimeType, mode) =>
    ipcRenderer.invoke(
      'clearcue:process-question-audio',
      audioBuffer,
      mimeType,
      mode,
    ),

  processTranscriptText: (transcriptText, mode) =>
    ipcRenderer.invoke('clearcue:process-transcript-text', transcriptText, mode),

  cancelAiStream: () => ipcRenderer.invoke('clearcue:cancel-ai-stream'),

  onShortcutAction: (callback) => {
    const listener = (_event, action) => {
      callback(action)
    }
    ipcRenderer.on('clearcue:shortcut-action', listener)
    return () => {
      ipcRenderer.removeListener('clearcue:shortcut-action', listener)
    }
  },

  onStateSync: (callback) => {
    const listener = (_event, partial) => {
      callback(partial)
    }
    ipcRenderer.on('clearcue:state-sync', listener)
    return () => {
      ipcRenderer.removeListener('clearcue:state-sync', listener)
    }
  },

  onAiStream: (callback) => {
    const listener = (_event, payload) => {
      callback(payload)
    }
    ipcRenderer.on('clearcue:ai-stream', listener)
    return () => {
      ipcRenderer.removeListener('clearcue:ai-stream', listener)
    }
  },
})
