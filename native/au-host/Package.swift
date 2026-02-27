// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "AUHostBridge",
    platforms: [
        .macOS(.v13)
    ],
    products: [
        .executable(name: "au-host-bridge", targets: ["AUHostBridge"])
    ],
    targets: [
        .executableTarget(
            name: "AUHostBridge",
            path: "Sources"
        )
    ]
)
