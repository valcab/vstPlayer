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

struct HostStatus: Codable {
    let state: String
    let activePluginId: String?
    let message: String?
}

enum Command: String {
    case summary
    case scan
    case load
    case unload
    case note
}

let pluginDirectories = [
    "/Library/Audio/Plug-Ins/Components",
    "/Library/Audio/Plug-Ins/VST3",
    NSString(string: "~/Library/Audio/Plug-Ins/Components").expandingTildeInPath,
    NSString(string: "~/Library/Audio/Plug-Ins/VST3").expandingTildeInPath
]

func encode<T: Encodable>(_ value: T) throws {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    let data = try encoder.encode(value)
    FileHandle.standardOutput.write(data)
}

func scanPlugins() -> PluginScanResult {
    let fileManager = FileManager.default
    var plugins: [PluginDescriptor] = []

    for directory in pluginDirectories where fileManager.fileExists(atPath: directory) {
        guard let entries = try? fileManager.contentsOfDirectory(atPath: directory) else {
            continue
        }

        for entry in entries where entry.hasSuffix(".component") || entry.hasSuffix(".vst3") {
            let format = entry.hasSuffix(".component") ? "AU" : "VST3"
            let name = entry.replacingOccurrences(of: ".component", with: "").replacingOccurrences(of: ".vst3", with: "")

            plugins.append(
                PluginDescriptor(
                    id: "\(directory)/\(entry)",
                    name: name,
                    vendor: "Unknown vendor",
                    format: format,
                    version: "Unknown",
                    path: "\(directory)/\(entry)",
                    category: "Instrument",
                    hasEditor: true
                )
            )
        }
    }

    return PluginScanResult(plugins: plugins, directories: pluginDirectories, scannedAt: ISO8601DateFormatter().string(from: Date()))
}

let command = Command(rawValue: CommandLine.arguments.dropFirst().first ?? "")

do {
    switch command {
    case .summary:
        try encode(HostSummary(sampleRate: 48000, blockSize: 512, engine: "CoreAudio", midiInputEnabled: true))
    case .scan:
        try encode(scanPlugins())
    case .load:
        let pluginId = CommandLine.arguments.dropFirst(2).first ?? ""
        try encode(
            HostStatus(
                state: "running",
                activePluginId: pluginId,
                message: "Stub load complete. Replace this with AudioComponent instantiation and render callbacks."
            )
        )
    case .unload:
        try encode(HostStatus(state: "stopped", activePluginId: nil, message: "Plugin unloaded."))
    case .note:
        try encode(HostStatus(state: "running", activePluginId: nil, message: "Stub MIDI note event acknowledged."))
    case nil:
        throw NSError(domain: "AUHostBridge", code: 1, userInfo: [NSLocalizedDescriptionKey: "No command provided"])
    }
} catch {
    fputs("\(error.localizedDescription)\n", stderr)
    exit(1)
}
