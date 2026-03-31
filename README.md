# vstPlayer

Desktop shell for hosting virtual instruments with:

- React + Vite frontend
- Tailwind + shadcn-compatible UI components
- Electron preload bridge
- native macOS host process for Audio Units and future VST3 support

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
2. `electron/`: desktop bridge and stdio transport to the native host
3. `native/au-host/`: Swift Audio Unit host process

## Current state

Implemented now:

- React/Vite app shell with Tailwind
- shadcn-compatible component primitives
- Audio Unit scan via `AudioComponent` enumeration
- real AU load/unload in a native `AVAudioEngine`
- MIDI note trigger over Electron IPC and stdio
- AU parameter discovery and host-driven parameter updates
- native AU editor window hosting through AppKit/CoreAudioKit when the plugin exposes a view
- scripts for native bootstrap and desktop dev startup

Not implemented yet:

- VST3 SDK integration
- parameter automation and transport sync

## Recommended implementation path

1. Install dependencies:
   - `npm install`
2. Build the native AU bridge:
   - `npm run bootstrap`
3. Start the desktop app:
   - `npm run dev`
4. Build for production:
   - `npm run build`

## Native hosting notes

### Audio Units

The Swift bridge now:

- enumerates `kAudioUnitType_MusicDevice` components
- instantiates the selected AU with `AVAudioUnit.instantiate`
- attaches it to an `AVAudioEngine`
- starts CoreAudio playback
- schedules MIDI note on/off messages through `scheduleMIDIEventBlock`
- queries the AU parameter tree and exposes parameters to the React UI
- requests a native AU view controller and opens it in an AppKit window when available

### VST3

VST3 support requires vendoring the Steinberg VST3 SDK and writing a host wrapper in C++ or Objective-C++.

That should be a separate module because:

- AU and VST3 lifecycle APIs differ significantly
- UI embedding differs
- VST3 parameter and event buses need explicit host implementations

## Suggested next milestone

Add parameter grouping, automation recording, and preset management so the host can move beyond raw AU parameter trees.
