import { useEffect, useMemo, useState } from "react";
import { PanelsTopLeft, Piano, RefreshCcw, SlidersHorizontal, Waves } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { HostStatus, HostSummary, ParameterDescriptor, PluginScanResult } from "@/shared/plugin";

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
  directories: ["/Library/Audio/Plug-Ins/Components", "~/Library/Audio/Plug-Ins/Components"],
  scannedAt: new Date(0).toISOString(),
  plugins: []
};

const fallbackStatus: HostStatus = {
  state: "stopped",
  message: "Native host bridge not connected yet."
};

export default function App() {
  const [hostSummary, setHostSummary] = useState<HostSummary>(fallbackHostSummary);
  const [scanResult, setScanResult] = useState<PluginScanResult>(fallbackScanResult);
  const [status, setStatus] = useState<HostStatus>(fallbackStatus);
  const [parameters, setParameters] = useState<ParameterDescriptor[]>([]);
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

  const loadParameters = async () => {
    if (!window.pluginHost) {
      return;
    }

    const nextParameters = await window.pluginHost.getParameters();
    setParameters(nextParameters);
  };

  const handleScan = async () => {
    if (!window.pluginHost) {
      return;
    }

    try {
      const result = await window.pluginHost.scanPlugins();
      setScanResult(result);
      setSelectedPluginId((current) => current ?? result.plugins[0]?.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to rescan plugins.");
    }
  };

  const handleLoad = async () => {
    if (!window.pluginHost || !selectedPluginId) {
      return;
    }

    try {
      setStatus({ state: "loading", activePluginId: selectedPluginId, message: "Loading instrument..." });
      const nextStatus = await window.pluginHost.loadPlugin(selectedPluginId);
      setStatus(nextStatus);
      await loadParameters();
    } catch (cause) {
      setParameters([]);
      setStatus({
        state: "error",
        activePluginId: selectedPluginId,
        message: cause instanceof Error ? cause.message : "Failed to load instrument."
      });
    }
  };

  const handleUnload = async () => {
    if (!window.pluginHost) {
      return;
    }

    try {
      const nextStatus = await window.pluginHost.unloadPlugin();
      setParameters([]);
      setStatus(nextStatus);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to unload instrument.");
    }
  };

  const handleNote = async (note: number) => {
    if (!window.pluginHost || status.state !== "running") {
      return;
    }

    try {
      const nextStatus = await window.pluginHost.triggerNote(note, 100, 700);
      setStatus(nextStatus);
    } catch (cause) {
      setStatus({
        state: "error",
        activePluginId: status.activePluginId,
        message: cause instanceof Error ? cause.message : "Failed to trigger note."
      });
    }
  };

  const handleParameterChange = async (parameterId: string, value: number) => {
    if (!window.pluginHost) {
      return;
    }

    setParameters((current) =>
      current.map((parameter) =>
        parameter.id === parameterId
          ? {
              ...parameter,
              currentValue: value,
              valueLabel: value.toFixed(3)
            }
          : parameter
      )
    );

    try {
      const nextStatus = await window.pluginHost.setParameter(parameterId, value);
      setStatus(nextStatus);
      await loadParameters();
    } catch (cause) {
      setStatus({
        state: "error",
        activePluginId: status.activePluginId,
        message: cause instanceof Error ? cause.message : "Failed to update parameter."
      });
    }
  };

  const handleOpenEditor = async () => {
    if (!window.pluginHost) {
      return;
    }

    try {
      const nextStatus = await window.pluginHost.openEditor();
      setStatus(nextStatus);
    } catch (cause) {
      setStatus({
        state: "error",
        activePluginId: status.activePluginId,
        message: cause instanceof Error ? cause.message : "Failed to open plugin editor."
      });
    }
  };

  const handleCloseEditor = async () => {
    if (!window.pluginHost) {
      return;
    }

    try {
      const nextStatus = await window.pluginHost.closeEditor();
      setStatus(nextStatus);
    } catch (cause) {
      setStatus({
        state: "error",
        activePluginId: status.activePluginId,
        message: cause instanceof Error ? cause.message : "Failed to close plugin editor."
      });
    }
  };

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(249,115,22,0.14),_transparent_28%),linear-gradient(180deg,_#fff7ed_0%,_#fafaf9_38%,_#f5f5f4_100%)] text-zinc-950">
      <div className="mx-auto flex min-h-screen max-w-7xl flex-col gap-6 px-6 py-8">
        <header className="grid gap-4 md:grid-cols-[1.7fr_1fr]">
          <div className="space-y-4">
            <Badge>macOS desktop host</Badge>
            <div className="space-y-2">
              <h1 className="max-w-3xl text-4xl tracking-tight md:text-6xl">
                Open, automate, and edit Audio Units from a React control surface.
              </h1>
              <p className="max-w-2xl text-sm text-zinc-700 md:text-base">
                The frontend now discovers AU parameters and can open the vendor editor in a native AppKit
                window while the instrument runs in the Swift host.
              </p>
            </div>
          </div>

          <Card className="border-orange-200 bg-white/70">
            <CardHeader>
              <CardTitle>Engine</CardTitle>
              <CardDescription>Current audio runtime contract</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm text-zinc-700">
              <div className="flex items-center justify-between rounded-2xl bg-orange-50 px-4 py-3">
                <span>Audio backend</span>
                <strong>{hostSummary.engine}</strong>
              </div>
              <div className="flex items-center justify-between rounded-2xl bg-zinc-50 px-4 py-3">
                <span>Sample rate</span>
                <strong>{hostSummary.sampleRate} Hz</strong>
              </div>
              <div className="flex items-center justify-between rounded-2xl bg-zinc-50 px-4 py-3">
                <span>Block size</span>
                <strong>{hostSummary.blockSize}</strong>
              </div>
              <div className="flex items-center justify-between rounded-2xl bg-zinc-50 px-4 py-3">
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

        <section className="grid gap-6 xl:grid-cols-[1.2fr_0.85fr_0.95fr]">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <CardTitle>Plugin Library</CardTitle>
                <CardDescription>Scans installed Audio Unit instruments through the native host.</CardDescription>
              </div>
              <Button variant="outline" onClick={handleScan}>
                <RefreshCcw className="h-4 w-4" />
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
                    No Audio Unit instruments discovered yet. Install an AU music device and rescan.
                  </div>
                ) : null}

                {scanResult.plugins.map((plugin) => {
                  const isSelected = plugin.id === selectedPluginId;

                  return (
                    <button
                      key={plugin.id}
                      className={cn(
                        "grid gap-2 rounded-2xl border p-4 text-left transition",
                        isSelected
                          ? "border-zinc-950 bg-zinc-950 text-white"
                          : "border-zinc-200 bg-white hover:border-orange-300 hover:bg-orange-50"
                      )}
                      onClick={() => setSelectedPluginId(plugin.id)}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="text-base font-semibold">{plugin.name}</div>
                          <div className={isSelected ? "text-zinc-300" : "text-zinc-500"}>{plugin.vendor}</div>
                        </div>
                        <Badge variant={isSelected ? "inverse" : "default"}>{plugin.format}</Badge>
                      </div>
                      <div className={cn("text-xs", isSelected ? "text-zinc-300" : "text-zinc-600")}>
                        {plugin.category} · {plugin.version} · {plugin.hasEditor ? "Custom editor" : "No editor"}
                      </div>
                      <code className={cn("text-xs", isSelected ? "text-zinc-400" : "text-zinc-500")}>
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
                <CardDescription>Load one instrument at a time, trigger MIDI notes, and open the native editor.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-2xl bg-zinc-50 p-4 text-sm text-zinc-700">
                  <div className="flex items-center gap-2 font-medium text-zinc-950">
                    <Piano className="h-4 w-4" />
                    Selected plugin
                  </div>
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

                <div className="grid grid-cols-2 gap-3">
                  <Button variant="outline" onClick={handleOpenEditor} disabled={status.state !== "running"}>
                    <PanelsTopLeft className="h-4 w-4" />
                    Open Editor
                  </Button>
                  <Button variant="outline" onClick={handleCloseEditor} disabled={status.state === "stopped"}>
                    Close Editor
                  </Button>
                </div>

                <div className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-700">
                  <div className="flex items-center gap-2 font-medium text-zinc-950">
                    <Waves className="h-4 w-4" />
                    Host status
                  </div>
                  <div className="mt-2 capitalize">{status.state}</div>
                  <div className="mt-1 text-xs text-zinc-500">{status.message ?? "Ready."}</div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Performance Pad</CardTitle>
                <CardDescription>The native host translates these events into MIDI note on/off pairs.</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {keyboard.map((key) => (
                  <Button
                    key={key.note}
                    variant="outline"
                    className="h-16 rounded-2xl"
                    onClick={() => handleNote(key.note)}
                    disabled={status.state !== "running"}
                  >
                    {key.label}
                  </Button>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Parameters</CardTitle>
              <CardDescription>Discovered from the AU parameter tree after the instrument is loaded.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-2xl bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4" />
                  Discovered controls
                </div>
                <strong>{parameters.length}</strong>
              </div>

              {parameters.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-8 text-sm text-zinc-600">
                  Load an instrument to query its AU parameter tree.
                </div>
              ) : null}

              <div className="grid max-h-[42rem] gap-3 overflow-auto pr-1">
                {parameters.map((parameter) => (
                  <div key={parameter.id} className="rounded-2xl border border-zinc-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-sm font-medium text-zinc-950">
                          <SlidersHorizontal className="h-4 w-4" />
                          {parameter.displayName}
                        </div>
                        <div className="mt-1 text-xs text-zinc-500">
                          {parameter.identifier}
                          {parameter.unitName ? ` · ${parameter.unitName}` : ""}
                          {parameter.flags.length ? ` · ${parameter.flags.join(", ")}` : ""}
                        </div>
                      </div>
                      <Badge>{parameter.valueLabel}</Badge>
                    </div>

                    <div className="mt-4 space-y-2">
                      <input
                        type="range"
                        min={parameter.minValue}
                        max={parameter.maxValue}
                        step={(parameter.maxValue - parameter.minValue) / 200 || 0.01}
                        value={parameter.currentValue}
                        onChange={(event) => handleParameterChange(parameter.id, Number(event.target.value))}
                        className="w-full accent-zinc-950"
                      />
                      <div className="flex items-center justify-between text-xs text-zinc-500">
                        <span>{parameter.minValue.toFixed(2)}</span>
                        <span>default {parameter.defaultValue.toFixed(2)}</span>
                        <span>{parameter.maxValue.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  );
}
