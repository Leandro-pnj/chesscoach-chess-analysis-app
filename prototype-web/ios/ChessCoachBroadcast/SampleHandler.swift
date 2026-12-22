import CoreImage
import CoreMedia
import ImageIO
import ReplayKit
import UIKit

/// ReplayKit "Broadcast Upload" extension: captures the screen of any app or
/// tab (the chessboard) and writes at most ~2 JPEG frames per second into the
/// shared App Group container. The containing app reads them through
/// `DirectBroadcastController`, forwards them to the web recognizer, and shows
/// the best move in the system PiP. Nothing leaves the iPhone.
final class SampleHandler: RPBroadcastSampleHandler {
    private let context = CIContext()
    private var lastWrite: TimeInterval = 0
    private var lastStopCheck: TimeInterval = 0
    private var sequence = 0
    private var ended = false

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        _ = DirectShared.directoryURL()
        if let directory = DirectShared.directoryURL() {
            try? FileManager.default.removeItem(
                at: directory.appendingPathComponent(DirectShared.frameMetaFilename)
            )
            try? FileManager.default.removeItem(
                at: directory.appendingPathComponent(DirectShared.stopFilename)
            )
        }
        sequence = 0
        ended = false
        lastWrite = 0
        lastStopCheck = 0
        DirectShared.writeBroadcast(active: true)
    }

    override func broadcastFinished() {
        ended = true
        DirectShared.writeBroadcast(active: false)
        if let directory = DirectShared.directoryURL() {
            try? FileManager.default.removeItem(
                at: directory.appendingPathComponent(DirectShared.stopFilename)
            )
        }
    }

    override func processSampleBuffer(
        _ sampleBuffer: CMSampleBuffer,
        with sampleBufferType: RPSampleBufferType
    ) {
        guard sampleBufferType == .video else { return }
        let now = Date().timeIntervalSince1970
        if now - lastStopCheck >= 0.25 {
            lastStopCheck = now
            checkStopRequest()
            if ended { return }
        }
        guard now - lastWrite >= 0.5 else { return }
        guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        lastWrite = now
        let orientation = Self.orientation(from: sampleBuffer)
        writeFrame(from: pixelBuffer, orientation: orientation)
    }

    private func checkStopRequest() {
        guard let directory = DirectShared.directoryURL() else { return }
        let stopURL = directory.appendingPathComponent(DirectShared.stopFilename)
        guard FileManager.default.fileExists(atPath: stopURL.path) else { return }
        ended = true
        DirectShared.writeBroadcast(active: false)
        try? FileManager.default.removeItem(at: stopURL)
        finishBroadcastWithError(
            NSError(
                domain: "com.chesscoach.direct",
                code: 0,
                userInfo: [NSLocalizedDescriptionKey: "Diffusion arrêtée depuis ChessCoach."]
            )
        )
    }

    private func writeFrame(
        from pixelBuffer: CVPixelBuffer,
        orientation: CGImagePropertyOrientation?
    ) {
        guard let directory = DirectShared.directoryURL() else { return }
        var image = CIImage(cvPixelBuffer: pixelBuffer)
        if let orientation {
            image = image.oriented(orientation)
        }
        let extent = image.extent
        guard extent.width > 1, extent.height > 1 else { return }
        let maxEdge: CGFloat = 1280
        let scale = min(1, maxEdge / max(extent.width, extent.height))
        if scale < 0.999 {
            image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        }
        guard let cgImage = context.createCGImage(image, from: image.extent) else { return }
        let uiImage = UIImage(cgImage: cgImage, scale: 1, orientation: .up)
        guard let data = uiImage.jpegData(compressionQuality: 0.58) else { return }
        do {
            try data.write(
                to: directory.appendingPathComponent(DirectShared.frameFilename),
                options: .atomic
            )
            sequence += 1
            let meta = DirectShared.FrameMeta(
                seq: sequence,
                timestamp: Date().timeIntervalSince1970,
                width: cgImage.width,
                height: cgImage.height
            )
            try DirectShared.write(
                meta,
                to: directory.appendingPathComponent(DirectShared.frameMetaFilename)
            )
        } catch {
            // The next frame retries; a dropped frame never stops the broadcast.
        }
    }

    private static func orientation(from sampleBuffer: CMSampleBuffer) -> CGImagePropertyOrientation? {
        guard let number = CMGetAttachment(
            sampleBuffer,
            key: RPVideoSampleOrientationKey as CFString,
            attachmentModeOut: nil
        ) as? NSNumber,
              let orientation = CGImagePropertyOrientation(rawValue: number.uint32Value) else {
            return nil
        }
        return orientation
    }
}
