import Foundation

/// Local exchange protocol between the containing app and the ReplayKit
/// "Broadcast Upload" extension. Everything lives in the shared App Group
/// container: JPEG frames sampled at ~2 Hz and a few small JSON files. No
/// frame ever leaves the iPhone.
enum DirectShared {
    static let appGroup = "group.com.chesscoach.ios"
    static let folderName = "Direct"
    static let frameFilename = "frame.jpg"
    static let frameMetaFilename = "frame.json"
    static let broadcastFilename = "broadcast.json"
    static let stopFilename = "stop.request"

    struct FrameMeta: Codable {
        var seq: Int
        var timestamp: Double
        var width: Int
        var height: Int
    }

    struct BroadcastState: Codable {
        var active: Bool
        var updatedAt: Double
    }

    static func now() -> Double {
        Date().timeIntervalSince1970
    }

    static func directoryURL(fileManager: FileManager = .default) -> URL? {
        guard let container = fileManager.containerURL(
            forSecurityApplicationGroupIdentifier: appGroup
        ) else {
            return nil
        }
        let directory = container.appendingPathComponent(folderName, isDirectory: true)
        do {
            try fileManager.createDirectory(
                at: directory,
                withIntermediateDirectories: true,
                attributes: nil
            )
        } catch {
            return nil
        }
        return directory
    }

    static func write<T: Encodable>(_ value: T, to url: URL) throws {
        let data = try JSONEncoder().encode(value)
        try data.write(to: url, options: .atomic)
    }

    static func read<T: Decodable>(_ type: T.Type, from url: URL) -> T? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    static func writeBroadcast(active: Bool) {
        guard let directory = directoryURL() else { return }
        let state = BroadcastState(active: active, updatedAt: now())
        try? write(state, to: directory.appendingPathComponent(broadcastFilename))
    }
}
