const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('argusAPI', {
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  openSister: (app) => ipcRenderer.invoke('open-sister', app || ''),
  getPaths: () => ipcRenderer.invoke('get-paths'),
  baselineAssess: (data) => ipcRenderer.invoke('baseline-assess', data || {}),
  baselineList: (data) => ipcRenderer.invoke('baseline-list', data || {}),
  baselineCompare: (data) => ipcRenderer.invoke('baseline-compare', data || {}),
  baselineWatchlist: (data) => ipcRenderer.invoke('baseline-watchlist', data || {}),
  bridgeConnect: (data) => ipcRenderer.invoke('bridge-connect', data || {}),
  bridgeSnapshot: (data) => ipcRenderer.invoke('bridge-snapshot', data || {}),
  bridgeCaptureFreeze: (data) => ipcRenderer.invoke('bridge-capture-freeze', data || {}),
  adviseExplain: (data) => ipcRenderer.invoke('advise-explain', data || {}),
  getAiStatus: () => ipcRenderer.invoke('get-paths'),
});
