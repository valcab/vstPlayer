export type PluginFormat = "AU" | "VST3";

export type PluginDescriptor = {
  id: string;
  name: string;
  vendor: string;
  format: PluginFormat;
  version: string;
  path: string;
  category: string;
  hasEditor: boolean;
};

export type PlaybackState = "stopped" | "loading" | "running" | "error";

export type HostSummary = {
  sampleRate: number;
  blockSize: number;
  engine: string;
  midiInputEnabled: boolean;
};

export type HostStatus = {
  state: PlaybackState;
  activePluginId?: string;
  message?: string;
};

export type PluginScanResult = {
  plugins: PluginDescriptor[];
  directories: string[];
  scannedAt: string;
};

export type ParameterDescriptor = {
  id: string;
  address: number;
  identifier: string;
  displayName: string;
  minValue: number;
  maxValue: number;
  defaultValue: number;
  currentValue: number;
  unitName?: string;
  valueLabel: string;
  flags: string[];
};

export type HostApi = {
  getHostSummary: () => Promise<HostSummary>;
  scanPlugins: () => Promise<PluginScanResult>;
  loadPlugin: (pluginId: string) => Promise<HostStatus>;
  unloadPlugin: () => Promise<HostStatus>;
  triggerNote: (note: number, velocity: number, durationMs: number) => Promise<HostStatus>;
  getParameters: () => Promise<ParameterDescriptor[]>;
  setParameter: (parameterId: string, value: number) => Promise<HostStatus>;
  openEditor: () => Promise<HostStatus>;
  closeEditor: () => Promise<HostStatus>;
};
