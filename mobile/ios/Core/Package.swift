// swift-tools-version:5.9
import PackageDescription

/// What the app needs apart from iOS. Its tests also run on Linux.
let package = Package(
    name: "ArcivaCore",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [.library(name: "ArcivaCore", targets: ["ArcivaCore"])],
    targets: [
        .target(name: "ArcivaCore"),
        .testTarget(name: "ArcivaCoreTests", dependencies: ["ArcivaCore"]),
    ]
)
