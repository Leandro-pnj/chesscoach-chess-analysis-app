import Foundation

/// Local loopback channel between the ReplayKit "Broadcast Upload" extension
/// and the containing app. The extension POSTs JPEG frames to the app's own
/// 127.0.0.1 HTTP server (the one that already serves the web bundle), so no
/// App Group entitlement is required and free SideStore signing works.
enum DirectShared {
    static let host = "127.0.0.1"
    static let port: UInt16 = 41_783

    static var baseURL: URL {
        URL(string: "http://\(host):\(port)/")!
    }

    static func endpoint(_ path: String) -> URL {
        baseURL.appendingPathComponent(path)
    }
}
