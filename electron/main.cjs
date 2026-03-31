const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const { NativeAuHostClient } = require("./au-host.cjs");

const hostClient = new NativeAuHostClient();

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 980,
    minWidth: 1100,
    minHeight: 760,
    titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const viteUrl = process.env.VITE_DEV_SERVER_URL;

  if (viteUrl) {
    win.loadURL(viteUrl);
  } else {
    win.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

app.whenReady().then(() => {
  ipcMain.handle("host:get-summary", () => hostClient.request("get-summary"));
  ipcMain.handle("host:scan-plugins", () => hostClient.request("scan-plugins"));
  ipcMain.handle("host:load-plugin", (_event, pluginId) =>
    hostClient.request("load-plugin", { pluginId })
  );
  ipcMain.handle("host:unload-plugin", () => hostClient.request("unload-plugin"));
  ipcMain.handle("host:trigger-note", (_event, note, velocity, durationMs) =>
    hostClient.request("trigger-note", { note, velocity, durationMs })
  );
  ipcMain.handle("host:get-parameters", () => hostClient.request("get-parameters"));
  ipcMain.handle("host:set-parameter", (_event, parameterId, value) =>
    hostClient.request("set-parameter", { parameterId, value })
  );
  ipcMain.handle("host:open-editor", () => hostClient.request("open-editor"));
  ipcMain.handle("host:close-editor", () => hostClient.request("close-editor"));

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  hostClient.stop();
});
