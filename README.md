# vstPlayer

Desktop shell for hosting virtual instruments with:

- React + Vite frontend
- shadcn-style UI components
- Electron preload bridge
- native macOS host stub for Audio Units and future VST3 support

## Why this architecture

React and Vite are suitable for the control surface, browser-style state management, and plugin browser UI.

They are not enough to execute Audio Units or VST plugins directly.

Actual plugin hosting requires:

- native bundle scanning
- CoreAudio device management
- a real-time audio render loop
- MIDI event scheduling
- AU and VST SDK integration

This repository separates the problem into:

1. `src/`: React UI and operator workflow
2. `electron/`: desktop bridge and plugin discovery
3. `native/au-host/`: Swift command bridge that will become the real AU host

## Current state

Implemented now:

- React/Vite app shell
- shadcn-style component primitives
- plugin browser UI
- scan of standard macOS AU and VST3 folders
- IPC contract for load, unload, and note trigger actions

Not implemented yet:

- instantiating AU plugins
- opening vendor plugin editors
- CoreAudio render pipeline
- VST3 SDK integration
- parameter automation and transport sync

## Recommended implementation path

1. Build the frontend:
   - `npm install`
   - `npm run dev`
2. Run the desktop shell:
   - start Vite
   - set `VITE_DEV_SERVER_URL=http://127.0.0.1:5173`
   - run `npm run electron`
3. Build the native AU bridge:
   - `npm run native:au`

## Native hosting notes

### Audio Units

For AU instruments on macOS, the next concrete step is to replace the Swift stub with:

- `AVAudioEngine` or Core Audio graph setup
- `AudioComponentFindNext` / `AVAudioUnit.instantiate`
- render callback wiring
- MIDI note on/off event dispatch
- plugin view embedding in an `NSView`

### VST3

VST3 support requires vendoring the Steinberg VST3 SDK and writing a host wrapper in C++ or Objective-C++.

That should be a separate module because:

- AU and VST3 lifecycle APIs differ significantly
- UI embedding differs
- VST3 parameter and event buses need explicit host implementations

## Suggested next milestone

Replace the `loadPlugin` and `triggerNote` stubs with a native process bridge that:

- launches `au-host-bridge`
- sends JSON commands over stdio
- loads one AU instrument
- renders audio to the default output device
