import type { HostApi } from "../shared/plugin";

declare global {
  interface Window {
    pluginHost?: HostApi;
  }
}

export {};
