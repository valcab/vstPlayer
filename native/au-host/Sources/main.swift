import AppKit
import AVFoundation
import AudioToolbox
import CoreAudioKit
import Foundation

struct HostSummary: Codable {
    let sampleRate: Double
    let blockSize: Int
    let engine: String
    let midiInputEnabled: Bool
}

struct PluginDescriptor: Codable {
    let id: String
    let name: String
    let vendor: String
    let format: String
    let version: String
    let path: String
    let category: String
    let hasEditor: Bool
}

struct PluginScanResult: Codable {
    let plugins: [PluginDescriptor]
    let directories: [String]
    let scannedAt: String
}

struct ParameterDescriptor: Codable {
    let id: String
    let address: UInt64
    let identifier: String
    let displayName: String
    let minValue: Double
    let maxValue: Double
    let defaultValue: Double
    let currentValue: Double
    let unitName: String?
    let valueLabel: String
    let flags: [String]
}

struct HostStatus: Codable {
    let state: String
    let activePluginId: String?
    let message: String?
}

struct RequestEnvelope: Decodable {
    let id: String
    let command: Command
    let payload: RequestPayload?
}

struct RequestPayload: Decodable {
    let pluginId: String?
    let note: Int?
    let velocity: Int?
    let durationMs: Int?
    let parameterId: String?
    let value: Double?
}

struct ResponseEnvelope<Result: Encodable>: Encodable {
    let id: String
    let result: Result?
    let error: String?
}

enum Command: String, Decodable {
    case getSummary = "get-summary"
    case scanPlugins = "scan-plugins"
    case loadPlugin = "load-plugin"
    case unloadPlugin = "unload-plugin"
    case triggerNote = "trigger-note"
    case getParameters = "get-parameters"
    case setParameter = "set-parameter"
    case openEditor = "open-editor"
    case closeEditor = "close-editor"
}

struct DiscoveredInstrument {
    let description: AudioComponentDescription
    let descriptor: PluginDescriptor
}

enum HostError: LocalizedError {
    case malformedPayload(String)
    case pluginNotFound(String)
    case hostUnavailable(String)
    case parameterNotFound(String)
    case timedOut(String)

    var errorDescription: String? {
        switch self {
        case .malformedPayload(let message):
            return message
        case .pluginNotFound(let pluginId):
            return "Audio Unit not found: \(pluginId)"
        case .hostUnavailable(let message):
            return message
        case .parameterNotFound(let parameterId):
            return "Audio Unit parameter not found: \(parameterId)"
        case .timedOut(let message):
            return message
        }
    }
}

final class AUHostController: NSObject, NSWindowDelegate {
    private let engine = AVAudioEngine()
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()
    private let outputQueue = DispatchQueue(label: "au-host.output")
    private let dateFormatter = ISO8601DateFormatter()
    private let scanDirectories = [
        "/Library/Audio/Plug-Ins/Components",
        NSString(string: "~/Library/Audio/Plug-Ins/Components").expandingTildeInPath
    ]

    private var activeUnit: AVAudioUnit?
    private var activePluginId: String?
    private var activePluginName: String?
    private var scheduleBlock: AUScheduleMIDIEventBlock?
    private var parameterIndex: [String: AUParameter] = [:]
    private var editorWindow: NSWindow?

    override init() {
        encoder.outputFormatting = [.sortedKeys]
        super.init()
        NSApplication.shared.setActivationPolicy(.regular)
    }

    func start() {
        DispatchQueue.global(qos: .userInitiated).async {
            self.commandLoop()
            DispatchQueue.main.async {
                CFRunLoopStop(CFRunLoopGetMain())
            }
        }

        RunLoop.main.run()
    }

    func windowWillClose(_ notification: Notification) {
        editorWindow = nil
    }

    private func commandLoop() {
        while let line = readLine() {
            guard !line.isEmpty else {
                continue
            }

            do {
                let request = try decoder.decode(RequestEnvelope.self, from: Data(line.utf8))

                switch request.command {
                case .getSummary:
                    try writeResponse(id: request.id, result: hostSummary())
                case .scanPlugins:
                    try writeResponse(id: request.id, result: scanPlugins())
                case .loadPlugin:
                    let payload = try request.payload.unwrap(or: HostError.malformedPayload("Missing payload"))
                    let pluginId = try payload.pluginId.unwrap(or: HostError.malformedPayload("Missing pluginId"))
                    try writeResponse(id: request.id, result: try loadPlugin(pluginId: pluginId))
                case .unloadPlugin:
                    try writeResponse(id: request.id, result: try unloadPlugin())
                case .triggerNote:
                    let payload = try request.payload.unwrap(or: HostError.malformedPayload("Missing payload"))
                    let note = try payload.note.unwrap(or: HostError.malformedPayload("Missing note"))
                    let velocity = try payload.velocity.unwrap(or: HostError.malformedPayload("Missing velocity"))
                    let durationMs = try payload.durationMs.unwrap(or: HostError.malformedPayload("Missing durationMs"))
                    try writeResponse(id: request.id, result: try triggerNote(note: note, velocity: velocity, durationMs: durationMs))
                case .getParameters:
                    try writeResponse(id: request.id, result: try getParameters())
                case .setParameter:
                    let payload = try request.payload.unwrap(or: HostError.malformedPayload("Missing payload"))
                    let parameterId = try payload.parameterId.unwrap(or: HostError.malformedPayload("Missing parameterId"))
                    let value = try payload.value.unwrap(or: HostError.malformedPayload("Missing value"))
                    try writeResponse(id: request.id, result: try setParameter(parameterId: parameterId, value: value))
                case .openEditor:
                    try writeResponse(id: request.id, result: try openEditor())
                case .closeEditor:
                    try writeResponse(id: request.id, result: try closeEditor())
                }
            } catch {
                try? writeError(id: parseRequestId(from: line) ?? "unknown", error: error)
            }
        }
    }

    private func hostSummary() -> HostSummary {
        HostSummary(
            sampleRate: 48_000,
            blockSize: 512,
            engine: "CoreAudio / AVAudioEngine",
            midiInputEnabled: true
        )
    }

    private func scanPlugins() -> PluginScanResult {
        PluginScanResult(
            plugins: discoverInstruments().map(\.descriptor),
            directories: scanDirectories,
            scannedAt: dateFormatter.string(from: Date())
        )
    }

    private func loadPlugin(pluginId: String) throws -> HostStatus {
        let discovered = try discoverInstruments().first(where: { $0.descriptor.id == pluginId })
            .unwrap(or: HostError.pluginNotFound(pluginId))

        let instantiated = try instantiate(description: discovered.description)

        return try onMain {
            try self.closeEditorWindow()

            if let existingUnit = self.activeUnit {
                self.engine.stop()
                self.engine.disconnectNodeOutput(existingUnit)
                self.engine.detach(existingUnit)
            }

            self.activeUnit = instantiated
            self.activePluginId = discovered.descriptor.id
            self.activePluginName = discovered.descriptor.name
            self.scheduleBlock = instantiated.auAudioUnit.scheduleMIDIEventBlock

            self.engine.attach(instantiated)
            self.engine.connect(instantiated, to: self.engine.mainMixerNode, format: nil)
            self.engine.prepare()
            try self.engine.start()

            self.rebuildParameterIndex()

            return HostStatus(
                state: "running",
                activePluginId: discovered.descriptor.id,
                message: "Loaded \(discovered.descriptor.name) and started the CoreAudio engine."
            )
        }
    }

    private func unloadPlugin() throws -> HostStatus {
        try onMain {
            try self.closeEditorWindow()

            if let activeUnit = self.activeUnit {
                self.engine.stop()
                self.engine.disconnectNodeOutput(activeUnit)
                self.engine.detach(activeUnit)
            }

            self.activeUnit = nil
            self.activePluginId = nil
            self.activePluginName = nil
            self.scheduleBlock = nil
            self.parameterIndex = [:]

            return HostStatus(state: "stopped", activePluginId: nil, message: "Plugin unloaded.")
        }
    }

    private func triggerNote(note: Int, velocity: Int, durationMs: Int) throws -> HostStatus {
        guard let scheduleBlock, let activePluginId else {
            throw HostError.hostUnavailable("No loaded Audio Unit is available for MIDI playback.")
        }

        let safeNote = UInt8(clamping: note)
        let safeVelocity = UInt8(clamping: velocity)

        sendMIDI(status: 0x90, note: safeNote, velocity: safeVelocity, scheduleBlock: scheduleBlock)

        DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + .milliseconds(max(durationMs, 10))) {
            self.sendMIDI(status: 0x80, note: safeNote, velocity: 0, scheduleBlock: scheduleBlock)
        }

        return HostStatus(
            state: "running",
            activePluginId: activePluginId,
            message: "Triggered note \(note) for \(durationMs) ms."
        )
    }

    private func getParameters() throws -> [ParameterDescriptor] {
        try onMain {
            guard self.activeUnit != nil else {
                throw HostError.hostUnavailable("Load an Audio Unit before requesting parameters.")
            }

            self.rebuildParameterIndex()
            return self.parameterIndex.values
                .sorted { $0.address < $1.address }
                .map { self.describe(parameter: $0) }
        }
    }

    private func setParameter(parameterId: String, value: Double) throws -> HostStatus {
        try onMain {
            guard let activePluginId = self.activePluginId else {
                throw HostError.hostUnavailable("Load an Audio Unit before changing parameters.")
            }

            guard let parameter = self.parameterIndex[parameterId] else {
                throw HostError.parameterNotFound(parameterId)
            }

            let clampedValue = max(Double(parameter.minValue), min(Double(parameter.maxValue), value))
            parameter.setValue(AUValue(clampedValue), originator: nil)

            return HostStatus(
                state: "running",
                activePluginId: activePluginId,
                message: "Updated \(parameter.displayName) to \(self.parameterValueLabel(parameter))."
            )
        }
    }

    private func openEditor() throws -> HostStatus {
        try onMain {
            guard let activeUnit = self.activeUnit, let activePluginId = self.activePluginId else {
                throw HostError.hostUnavailable("Load an Audio Unit before opening the editor.")
            }

            let viewController = try self.requestEditorViewController(for: activeUnit)
            let window = self.editorWindow ?? NSWindow(
                contentRect: NSRect(x: 0, y: 0, width: 980, height: 680),
                styleMask: [.titled, .closable, .miniaturizable, .resizable],
                backing: .buffered,
                defer: false
            )

            window.delegate = self
            window.title = "\(self.activePluginName ?? "Audio Unit") Editor"
            window.contentViewController = viewController

            let preferredSize = viewController.preferredContentSize
            if preferredSize.width > 0, preferredSize.height > 0 {
                window.setContentSize(preferredSize)
            }

            window.center()
            window.makeKeyAndOrderFront(nil)
            NSApplication.shared.activate(ignoringOtherApps: true)
            self.editorWindow = window

            return HostStatus(
                state: "running",
                activePluginId: activePluginId,
                message: "Opened the native plugin editor window."
            )
        }
    }

    private func closeEditor() throws -> HostStatus {
        try onMain {
            try self.closeEditorWindow()

            return HostStatus(
                state: self.activePluginId == nil ? "stopped" : "running",
                activePluginId: self.activePluginId,
                message: "Closed the native plugin editor window."
            )
        }
    }

    private func closeEditorWindow() throws {
        if let editorWindow {
            editorWindow.orderOut(nil)
            editorWindow.close()
            self.editorWindow = nil
        }
    }

    private func rebuildParameterIndex() {
        parameterIndex = [:]

        guard let parameters = activeUnit?.auAudioUnit.parameterTree?.allParameters else {
            return
        }

        for parameter in parameters {
            parameterIndex[parameter.identifier] = parameter
        }
    }

    private func describe(parameter: AUParameter) -> ParameterDescriptor {
        ParameterDescriptor(
            id: parameter.identifier,
            address: parameter.address,
            identifier: parameter.identifier,
            displayName: parameter.displayName,
            minValue: Double(parameter.minValue),
            maxValue: Double(parameter.maxValue),
            defaultValue: Double(parameter.value),
            currentValue: Double(parameter.value),
            unitName: parameter.unitName,
            valueLabel: parameterValueLabel(parameter),
            flags: parameterFlags(parameter)
        )
    }

    private func parameterValueLabel(_ parameter: AUParameter) -> String {
        let rendered = parameter.string(fromValue: nil)
        if !rendered.isEmpty {
            return rendered
        }

        return String(format: "%.3f", Double(parameter.value))
    }

    private func parameterFlags(_ parameter: AUParameter) -> [String] {
        let raw = parameter.flags.rawValue
        var flags: [String] = []

        if raw & AudioUnitParameterOptions.flag_IsReadable.rawValue != 0 {
            flags.append("readable")
        }
        if raw & AudioUnitParameterOptions.flag_IsWritable.rawValue != 0 {
            flags.append("writable")
        }
        if raw & AudioUnitParameterOptions.flag_CanRamp.rawValue != 0 {
            flags.append("ramp")
        }
        if raw & AudioUnitParameterOptions.flag_DisplayLogarithmic.rawValue != 0 {
            flags.append("log")
        }
        if raw & AudioUnitParameterOptions.flag_ValuesHaveStrings.rawValue != 0 {
            flags.append("strings")
        }

        return flags
    }

    private func discoverInstruments() -> [DiscoveredInstrument] {
        var searchDescription = AudioComponentDescription(
            componentType: OSType(kAudioUnitType_MusicDevice),
            componentSubType: 0,
            componentManufacturer: 0,
            componentFlags: 0,
            componentFlagsMask: 0
        )

        var instruments: [DiscoveredInstrument] = []
        var component = AudioComponentFindNext(nil, &searchDescription)

        while let current = component {
            var componentDescription = AudioComponentDescription()
            AudioComponentGetDescription(current, &componentDescription)

            let fullName = copyComponentName(current) ?? fourCCString(componentDescription.componentSubType)
            let parts = fullName.split(separator: ":", maxSplits: 1).map { String($0).trimmingCharacters(in: .whitespaces) }
            let vendor = parts.count > 1 ? parts[0] : fourCCString(componentDescription.componentManufacturer)
            let name = parts.count > 1 ? parts[1] : parts[0]

            var versionValue: UInt32 = 0
            AudioComponentGetVersion(current, &versionValue)

            instruments.append(
                DiscoveredInstrument(
                    description: componentDescription,
                    descriptor: PluginDescriptor(
                        id: componentIdentifier(componentDescription),
                        name: name,
                        vendor: vendor,
                        format: "AU",
                        version: versionString(versionValue),
                        path: "AudioUnit \(fourCCString(componentDescription.componentSubType))",
                        category: "Instrument",
                        hasEditor: true
                    )
                )
            )

            component = AudioComponentFindNext(current, &searchDescription)
        }

        return instruments.sorted {
            $0.descriptor.name.localizedCaseInsensitiveCompare($1.descriptor.name) == .orderedAscending
        }
    }

    private func instantiate(description: AudioComponentDescription) throws -> AVAudioUnit {
        let semaphore = DispatchSemaphore(value: 0)
        var instantiatedUnit: AVAudioUnit?
        var instantiationError: Error?

        AVAudioUnit.instantiate(with: description, options: []) { unit, error in
            instantiatedUnit = unit
            instantiationError = error
            semaphore.signal()
        }

        guard semaphore.wait(timeout: .now() + .seconds(20)) == .success else {
            throw HostError.timedOut("Timed out while instantiating the Audio Unit.")
        }

        if let instantiationError {
            throw instantiationError
        }

        return try instantiatedUnit.unwrap(or: HostError.hostUnavailable("Audio Unit instantiation returned no node."))
    }

    private func requestEditorViewController(for unit: AVAudioUnit) throws -> NSViewController {
        let semaphore = DispatchSemaphore(value: 0)
        var viewController: NSViewController?

        unit.auAudioUnit.requestViewController { controller in
            viewController = controller
            semaphore.signal()
        }

        guard semaphore.wait(timeout: .now() + .seconds(10)) == .success else {
            throw HostError.timedOut("Timed out while requesting the Audio Unit editor view.")
        }

        return try viewController.unwrap(or: HostError.hostUnavailable("The Audio Unit does not expose a native editor view."))
    }

    private func sendMIDI(status: UInt8, note: UInt8, velocity: UInt8, scheduleBlock: @escaping AUScheduleMIDIEventBlock) {
        var midiBytes = [status, note, velocity]
        midiBytes.withUnsafeMutableBufferPointer { buffer in
            guard let baseAddress = buffer.baseAddress else {
                return
            }

            scheduleBlock(AUEventSampleTimeImmediate, 0, buffer.count, baseAddress)
        }
    }

    private func writeResponse<Result: Encodable>(id: String, result: Result) throws {
        let envelope = ResponseEnvelope(id: id, result: result, error: nil)
        try writeEnvelope(envelope)
    }

    private func writeError(id: String, error: Error) throws {
        let envelope = ResponseEnvelope<HostStatus>(id: id, result: nil, error: error.localizedDescription)
        try writeEnvelope(envelope)
    }

    private func writeEnvelope<Result: Encodable>(_ envelope: ResponseEnvelope<Result>) throws {
        let data = try encoder.encode(envelope)

        outputQueue.sync {
            FileHandle.standardOutput.write(data)
            FileHandle.standardOutput.write(Data([0x0a]))
        }
    }

    private func onMain<T>(_ body: @escaping () throws -> T) throws -> T {
        if Thread.isMainThread {
            return try body()
        }

        let semaphore = DispatchSemaphore(value: 0)
        var result: Result<T, Error>!

        DispatchQueue.main.async {
            do {
                result = .success(try body())
            } catch {
                result = .failure(error)
            }

            semaphore.signal()
        }

        semaphore.wait()
        return try result.get()
    }

    private func copyComponentName(_ component: AudioComponent) -> String? {
        var unmanagedName: Unmanaged<CFString>?
        let status = AudioComponentCopyName(component, &unmanagedName)

        guard status == noErr else {
            return nil
        }

        return unmanagedName?.takeRetainedValue() as String?
    }

    private func componentIdentifier(_ description: AudioComponentDescription) -> String {
        [description.componentType, description.componentSubType, description.componentManufacturer]
            .map(fourCCString)
            .joined(separator: ":")
    }

    private func fourCCString(_ value: OSType) -> String {
        let bigEndianValue = value.bigEndian
        let data = Data([
            UInt8((bigEndianValue >> 24) & 0xff),
            UInt8((bigEndianValue >> 16) & 0xff),
            UInt8((bigEndianValue >> 8) & 0xff),
            UInt8(bigEndianValue & 0xff)
        ])

        if let string = String(data: data, encoding: .macOSRoman)?
            .trimmingCharacters(in: .whitespacesAndNewlines),
           !string.isEmpty {
            return string
        }

        return String(format: "%08X", value)
    }

    private func versionString(_ version: UInt32) -> String {
        let major = (version >> 16) & 0xff
        let minor = (version >> 8) & 0xff
        let patch = version & 0xff

        return "\(major).\(minor).\(patch)"
    }

    private func parseRequestId(from line: String) -> String? {
        guard let data = line.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return nil
        }

        return object["id"] as? String
    }
}

extension Optional {
    func unwrap(or error: @autoclosure () -> Error) throws -> Wrapped {
        guard let value = self else {
            throw error()
        }

        return value
    }
}

AUHostController().start()
