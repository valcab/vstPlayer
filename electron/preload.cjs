const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pluginHost", {
  getHostSummary: () => ipcRenderer.invoke("host:get-summary"),
  scanPlugins: () => ipcRenderer.invoke("host:scan-plugins"),
  loadPlugin: (pluginId) => ipcRenderer.invoke("host:load-plugin", pluginId),
  unloadPlugin: () => ipcRenderer.invoke("host:unload-plugin"),
  triggerNote: (note, velocity, durationMs) =>
    ipcRenderer.invoke("host:trigger-note", note, velocity, durationMs),
  getParameters: () => ipcRenderer.invoke("host:get-parameters"),
  setParameter: (parameterId, value) => ipcRenderer.invoke("host:set-parameter", parameterId, value),
  openEditor: () => ipcRenderer.invoke("host:open-editor"),
  closeEditor: () => ipcRenderer.invoke("host:close-editor")
});
