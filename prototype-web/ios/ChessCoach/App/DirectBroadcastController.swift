import Foundation

/// Receives the frames and broadcast state posted by the ReplayKit extension to
/// the app's loopback HTTP server and forwards them to the embedded web app.
/// No App Group container is needed, so it works with a free signing profile.
final class DirectBroadcastController {
    private var active = false
    private var lastActive: Bool?

    /// JPEG frame, base64 encoded, local only.
    var onFrame: ((String) -> Void)?
    /// Broadcast lifecycle: "started", "stopped" or "failed".
    var onState: ((String, String?) -> Void)?

    func start() {
        active = true
        lastActive = false
    }

    func stop() {
        active = false
        lastActive = nil
    }

    /// Called on the main queue by `WebAssetServer` for POST /direct/frame.
    func receiveHTTPFrame(_ data: Data) {
        guard active else { return }
        if lastActive != true {
            lastActive = true
            onState?("started", nil)
        }
        onFrame?(data.base64EncodedString())
    }

    /// Called on the main queue by `WebAssetServer` for POST /direct/broadcast.
    func receiveHTTPBroadcast(active next: Bool) {
        guard active else { return }
        if lastActive != next {
            lastActive = next
            onState?(next ? "started" : "stopped", nil)
        }
    }
}
