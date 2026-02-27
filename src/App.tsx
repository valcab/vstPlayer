import { useEffect, useMemo, useState } from "react";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./components/ui/card";
import type { HostStatus, HostSummary, PluginScanResult } from "./shared/plugin";

const keyboard = [
  { label: "C3", note: 48 },
  { label: "D3", note: 50 },
  { label: "E3", note: 52 },
  { label: "F3", note: 53 },
  { label: "G3", note: 55 },
  { label: "A3", note: 57 },
  { label: "B3", note: 59 },
  { label: "C4", note: 60 }
];

const fallbackHostSummary: HostSummary = {
  sampleRate: 48000,
  blockSize: 512,
  engine: "CoreAudio",
  midiInputEnabled: true
};

const fallbackScanResult: PluginScanResult = {
  directories: [
    "/Library/Audio/Plug-Ins/Components",
    "/Library/Audio/Plug-Ins/VST3",
    "~/Library/Audio/Plug-Ins/Components",
    "~/Library/Audio/Plug-Ins/VST3"
  ],
  scannedAt: new Date(0).toISOString(),
  plugins: [],
};

const fallbackStatus: HostStatus = {
  state: "stopped",
  message: "Native host bridge not connected yet."
};

export default function App() {
  const [hostSummary, setHostSummary] = useState<HostSummary>(fallbackHostSummary);
  const [scanResult, setScanResult] = useState<PluginScanResult>(fallbackScanResult);
  const [status, setStatus] = useState<HostStatus>(fallbackStatus);
  const [selectedPluginId, setSelectedPluginId] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    const load = async () => {
      if (!window.pluginHost) {
        setError("Electron preload API not found. The UI is running in standalone web mode.");
        return;
      }

      const [summary, plugins] = await Promise.all([
        window.pluginHost.getHostSummary(),
        window.pluginHost.scanPlugins()
      ]);

      setHostSummary(summary);
      setScanResult(plugins);
      setSelectedPluginId(plugins.plugins[0]?.id);
    };

    load().catch((cause) => {
      setError(cause instanceof Error ? cause.message : "Failed to initialize host.");
    });
  }, []);

  const selectedPlugin = useMemo(
    () => scanResult.plugins.find((plugin) => plugin.id === selectedPluginId),
    [scanResult.plugins, selectedPluginId]
  );

  const handleScan = async () => {
    if (!window.pluginHost) {
      return;
    }

    const result = await window.pluginHost.scanPlugins();
    setScanResult(result);
    setSelectedPluginId((current) => current ?? result.plugins[0]?.id);
  };

  const handleLoad = async () => {
    if (!window.pluginHost || !selectedPluginId) {
      return;
    }

    setStatus({ state: "loading", activePluginId: selectedPluginId, message: "Loading instrument..." });
    const nextStatus = await window.pluginHost.loadPlugin(selectedPluginId);
    setStatus(nextStatus);
  };

  const handleUnload = async () => {
    if (!window.pluginHost) {
      return;
    }

    const nextStatus = await window.pluginHost.unloadPlugin();
    setStatus(nextStatus);
  };

  const handleNote = async (note: number) => {
    if (!window.pluginHost || status.state !== "running") {
      return;
    }

    await window.pluginHost.triggerNote(note, 100, 700);
  };

  return (
    <main className="app-shell min-h-screen text-zinc-950">
      <div className="mx-auto flex min-h-screen max-w-7xl flex-col gap-6 px-6 py-8">
        <header className="grid gap-4 md:grid-cols-[1.7fr_1fr]">
          <div className="space-y-4">
            <Badge>macOS desktop host</Badge>
            <div className="space-y-2">
              <h1 className="max-w-3xl font-serif text-4xl tracking-tight text-zinc-950 md:text-6xl">
                Open and play Audio Units or VST3 instruments from a React control surface.
              </h1>
              <p className="max-w-2xl text-sm text-zinc-700 md:text-base">
                The frontend runs in React + Vite with shadcn-style components. Actual plugin execution belongs
                to the native host bridge, backed by CoreAudio on macOS.
              </p>
            </div>
          </div>

          <Card className="border-orange-200 bg-white/70">
            <CardHeader>
              <CardTitle>Engine</CardTitle>
              <CardDescription>Current audio runtime contract</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm text-zinc-700">
              <div className="flex items-center justify-between rounded-xl bg-orange-50 px-4 py-3">
                <span>Audio backend</span>
                <strong>{hostSummary.engine}</strong>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-zinc-50 px-4 py-3">
                <span>Sample rate</span>
                <strong>{hostSummary.sampleRate} Hz</strong>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-zinc-50 px-4 py-3">
                <span>Block size</span>
                <strong>{hostSummary.blockSize}</strong>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-zinc-50 px-4 py-3">
                <span>MIDI input</span>
                <strong>{hostSummary.midiInputEnabled ? "Enabled" : "Disabled"}</strong>
              </div>
            </CardContent>
          </Card>
        </header>

        {error ? (
          <Card className="border-red-200 bg-red-50/80">
            <CardContent className="pt-6 text-sm text-red-700">{error}</CardContent>
          </Card>
        ) : null}

        <section className="grid gap-6 lg:grid-cols-[1.25fr_0.9fr]">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <CardTitle>Plugin Library</CardTitle>
                <CardDescription>
                  Scans standard AU and VST3 folders. Add recursive scanning in the native layer once the host
                  binary is in place.
                </CardDescription>
              </div>
              <Button variant="outline" onClick={handleScan}>
                Rescan
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2 rounded-2xl bg-zinc-50 p-4 text-xs text-zinc-600">
                <span className="font-medium uppercase tracking-[0.18em] text-zinc-500">Scan paths</span>
                {scanResult.directories.map((directory) => (
                  <code key={directory} className="rounded bg-white px-2 py-1 text-zinc-800">
                    {directory}
                  </code>
                ))}
              </div>

              <div className="grid gap-3">
                {scanResult.plugins.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-8 text-sm text-zinc-600">
                    No plugins discovered yet. Wire the native scanner to enumerate installed `.component` and
                    `.vst3` bundles.
                  </div>
                ) : null}

                {scanResult.plugins.map((plugin) => {
                  const isSelected = plugin.id === selectedPluginId;

                  return (
                    <button
                      key={plugin.id}
                      className={`grid gap-2 rounded-2xl border p-4 text-left transition ${
                        isSelected
                          ? "border-zinc-950 bg-zinc-950 text-white"
                          : "border-zinc-200 bg-white hover:border-orange-300 hover:bg-orange-50"
                      }`}
                      onClick={() => setSelectedPluginId(plugin.id)}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="text-base font-semibold">{plugin.name}</div>
                          <div className={isSelected ? "text-zinc-300" : "text-zinc-500"}>{plugin.vendor}</div>
                        </div>
                        <Badge className={isSelected ? "border-white/20 bg-white/10 text-white" : ""}>
                          {plugin.format}
                        </Badge>
                      </div>
                      <div className={`text-xs ${isSelected ? "text-zinc-300" : "text-zinc-600"}`}>
                        {plugin.category} · {plugin.version} · {plugin.hasEditor ? "Custom editor" : "No editor"}
                      </div>
                      <code className={`text-xs ${isSelected ? "text-zinc-400" : "text-zinc-500"}`}>
                        {plugin.path}
                      </code>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Instrument Session</CardTitle>
                <CardDescription>Load one instrument at a time and send note events through the bridge.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-2xl bg-zinc-50 p-4 text-sm text-zinc-700">
                  <div className="font-medium text-zinc-950">Selected plugin</div>
                  <div className="mt-1">{selectedPlugin?.name ?? "None"}</div>
                  <div className="mt-2 text-xs text-zinc-500">{selectedPlugin?.path ?? "Pick a plugin to load."}</div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Button onClick={handleLoad} disabled={!selectedPluginId}>
                    Load Instrument
                  </Button>
                  <Button variant="outline" onClick={handleUnload}>
                    Unload
                  </Button>
                </div>

                <div className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-700">
                  <div className="font-medium text-zinc-950">Host status</div>
                  <div className="mt-2 capitalize">{status.state}</div>
                  <div className="mt-1 text-xs text-zinc-500">{status.message ?? "Ready."}</div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Performance Pad</CardTitle>
                <CardDescription>The native host should translate these events into MIDI note on/off pairs.</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {keyboard.map((key) => (
                  <Button
                    key={key.note}
                    variant="outline"
                    className="h-16"
                    onClick={() => handleNote(key.note)}
                    disabled={status.state !== "running"}
                  >
                    {key.label}
                  </Button>
                ))}
              </CardContent>
            </Card>
          </div>
        </section>
      </div>
    </main>
  );
}
