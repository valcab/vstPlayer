# Electron host layer

This folder provides the desktop shell and the JavaScript-side IPC contract used by the React app.

Current state:

- The scanner enumerates installed `.component` and `.vst3` bundles from standard macOS plugin folders.
- `loadPlugin` and `triggerNote` are placeholders. They do not instantiate or render audio yet.
- Real playback requires a native host binary or addon that talks to CoreAudio and the AU/VST SDKs.

Recommended next step:

1. Keep the React UI and IPC contract stable.
2. Replace the IPC handlers with calls into `native/au-host`.
3. Add a VST3 host implementation once the Steinberg VST3 SDK is vendored and the license terms are accepted.
