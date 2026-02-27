const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const pluginDirectories = [
  "/Library/Audio/Plug-Ins/Components",
  "/Library/Audio/Plug-Ins/VST3",
  path.join(app.getPath("home"), "Library/Audio/Plug-Ins/Components"),
  path.join(app.getPath("home"), "Library/Audio/Plug-Ins/VST3")
];

let loadedPlugin = null;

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

function scanPlugins() {
  const plugins = [];

  for (const directory of pluginDirectories) {
    if (!fs.existsSync(directory)) {
      continue;
    }

    const entries = fs.readdirSync(directory, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      const isComponent = entry.name.endsWith(".component");
      const isVst3 = entry.name.endsWith(".vst3");

      if (!isComponent && !isVst3) {
        continue;
      }

      plugins.push({
        id: `${directory}/${entry.name}`,
        name: entry.name.replace(/\.component$|\.vst3$/g, ""),
        vendor: "Unknown vendor",
        format: isComponent ? "AU" : "VST3",
        version: "Unknown",
        path: path.join(directory, entry.name),
        category: "Instrument",
        hasEditor: true
      });
    }
  }

  return {
    plugins,
    directories: pluginDirectories,
    scannedAt: new Date().toISOString()
  };
}

app.whenReady().then(() => {
  ipcMain.handle("host:get-summary", () => ({
    sampleRate: 48000,
    blockSize: 512,
    engine: "CoreAudio",
    midiInputEnabled: true
  }));

  ipcMain.handle("host:scan-plugins", () => scanPlugins());

  ipcMain.handle("host:load-plugin", (_event, pluginId) => {
    loadedPlugin = pluginId;

    return {
      state: "running",
      activePluginId: pluginId,
      message:
        "Plugin bundle selected. Replace this stub with a native AudioComponent/VST3 host to instantiate the instrument."
    };
  });

  ipcMain.handle("host:unload-plugin", () => {
    loadedPlugin = null;

    return {
      state: "stopped",
      message: "Plugin unloaded."
    };
  });

  ipcMain.handle("host:trigger-note", (_event, note, velocity, durationMs) => {
    if (!loadedPlugin) {
      throw new Error("No plugin is loaded.");
    }

    console.info("Trigger note", { note, velocity, durationMs, pluginId: loadedPlugin });
  });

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
