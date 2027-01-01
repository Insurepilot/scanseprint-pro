const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agentApi', {
  getState: () => ipcRenderer.invoke('agent:getState'),
  pair: (payload) => ipcRenderer.invoke('agent:pair', payload),
  unpair: () => ipcRenderer.invoke('agent:unpair'),
  saveSettings: (patch) => ipcRenderer.invoke('agent:saveSettings', patch),
  refreshPrinters: () => ipcRenderer.invoke('agent:refreshPrinters'),
  pollNow: () => ipcRenderer.invoke('agent:pollNow'),
  demoPrint: () => ipcRenderer.invoke('agent:demoPrint'),
  openOutputFolder: () => ipcRenderer.invoke('agent:openOutputFolder'),
  openLastOutput: () => ipcRenderer.invoke('agent:openLastOutput'),
  onState: (cb) => ipcRenderer.on('agent:state', (_e, data) => cb(data)),
  onLog: (cb) => ipcRenderer.on('agent:log', (_e, logs) => cb(logs)),
  onPrintState: (cb) => ipcRenderer.on('agent:printState', (_e, st) => cb(st)),
});
