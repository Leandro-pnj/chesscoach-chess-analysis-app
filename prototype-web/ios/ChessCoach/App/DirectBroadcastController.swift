import Foundation

/// Reads the frames written by the ReplayKit broadcast extension into the
/// shared App Group container and forwards them to the embedded web app.
/// The timer runs on the main run loop; while the system PiP is active and
/// the audio background mode is enabled, iOS keeps the app alive.
final class DirectBroadcastController {
    private var timer: Timer?
    private var lastSeq = -1
    private var lastActive: Bool?

    /// JPEG frame, base64 encoded, local only.
    var onFrame: ((String) -> Void)?
    /// Broadcast lifecycle: "started", "stopped" or "failed".
    var onState: ((String, String?) -> Void)?

    func start() {
        guard let directory = DirectShared.directoryURL() else {
            onState?("failed", "Groupe d'apps indisponible. Vérifiez la signature de l'application.")
            return
        }
        try? FileManager.default.removeItem(
            at: directory.appendingPathComponent(DirectShared.stopFilename)
        )
        try? FileManager.default.removeItem(
            at: directory.appendingPathComponent(DirectShared.frameMetaFilename)
        )
        // Clear a stale state left by a previous broadcast that ended without
        // cleanup. The extension writes `active = true` when it starts.
        DirectShared.writeBroadcast(active: false)
        lastSeq = -1
        // Start from the inactive state written above so the first poll does
        // not report a spurious "stopped" before the extension starts.
        lastActive = false
        if timer == nil {
            let timer = Timer(timeInterval: 0.15, repeats: true) { [weak self] _ in
                self?.poll()
            }
            RunLoop.main.add(timer, forMode: .common)
            self.timer = timer
        }
        poll()
    }

    func stop() {
        if let directory = DirectShared.directoryURL() {
            let stop = directory.appendingPathComponent(DirectShared.stopFilename)
            try? Data("stop".utf8).write(to: stop, options: .atomic)
        }
        timer?.invalidate()
        timer = nil
        lastActive = nil
        lastSeq = -1
    }

    private func poll() {
        guard let directory = DirectShared.directoryURL() else { return }
        let broadcastURL = directory.appendingPathComponent(DirectShared.broadcastFilename)
        let state = DirectShared.read(DirectShared.BroadcastState.self, from: broadcastURL)
        let active = state?.active ?? false
        if lastActive != active {
            lastActive = active
            onState?(active ? "started" : "stopped", nil)
        }
        guard active else { return }
        let metaURL = directory.appendingPathComponent(DirectShared.frameMetaFilename)
        guard let meta = DirectShared.read(DirectShared.FrameMeta.self, from: metaURL),
              meta.seq != lastSeq else {
            return
        }
        let frameURL = directory.appendingPathComponent(DirectShared.frameFilename)
        guard let data = try? Data(contentsOf: frameURL), !data.isEmpty else { return }
        lastSeq = meta.seq
        onFrame?(data.base64EncodedString())
    }
}
