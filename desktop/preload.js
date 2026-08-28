const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('argusAPI', {
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  openSister: (app) => ipcRenderer.invoke('open-sister', app || ''),
  getPaths: () => ipcRenderer.invoke('get-paths'),
});
