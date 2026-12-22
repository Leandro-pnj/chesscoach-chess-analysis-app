import CoreImage
import CoreMedia
import ImageIO
import ReplayKit
import UIKit

/// ReplayKit "Broadcast Upload" extension: captures the screen of any app or
/// tab (the chessboard) and POSTs at most two JPEG frames per second to the
/// containing app's own loopback HTTP server on 127.0.0.1:41783. No App Group
/// is required, so the Direct mode works with free SideStore signing. Nothing
/// leaves the iPhone.
final class SampleHandler: RPBroadcastSampleHandler {
    private let context = CIContext()
    private let networkQueue = DispatchQueue(
        label: "com.chesscoach.direct.network",
        qos: .userInitiated
    )
    private let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 1.0
        configuration.timeoutIntervalForResource = 2.0
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.httpMaximumConnectionsPerHost = 2
        configuration.waitsForConnectivity = false
        return URLSession(configuration: configuration)
    }()
    private var lastWrite: TimeInterval = 0
    private var lastStopCheck: TimeInterval = 0
    private var ended = false
    private var frameUploadInFlight = false
    private var stopCheckInFlight = false

    override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
        networkQueue.async { [weak self] in
            guard let self else { return }
            self.ended = false
            self.frameUploadInFlight = false
            self.stopCheckInFlight = false
        }
        lastWrite = 0
        lastStopCheck = 0
        sendBroadcastState(active: true, wait: false)
    }

    override func broadcastFinished() {
        networkQueue.async { [weak self] in self?.ended = true }
        // Final state for the app; block briefly so the loopback POST can
        // complete before the extension process is torn down.
        sendBroadcastState(active: false, wait: true)
    }

    override func processSampleBuffer(
        _ sampleBuffer: CMSampleBuffer,
        with sampleBufferType: RPSampleBufferType
    ) {
        guard sampleBufferType == .video else { return }
        let now = Date().timeIntervalSince1970
        if now - lastStopCheck >= 0.5 {
            lastStopCheck = now
            networkQueue.async { [weak self] in self?.checkStopRequest() }
        }
        guard now - lastWrite >= 0.5 else { return }
        guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        lastWrite = now
        let orientation = Self.orientation(from: sampleBuffer)
        guard let jpeg = makeJPEG(from: pixelBuffer, orientation: orientation) else { return }
        networkQueue.async { [weak self] in self?.uploadFrame(jpeg) }
    }

    // MARK: - Loopback HTTP

    private func uploadFrame(_ data: Data) {
        guard !ended, !frameUploadInFlight else { return }
        frameUploadInFlight = true
        var request = URLRequest(url: DirectShared.endpoint("direct/frame"))
        request.httpMethod = "POST"
        request.setValue("image/jpeg", forHTTPHeaderField: "Content-Type")
        request.httpBody = data
        request.timeoutInterval = 1.0
        session.dataTask(with: request) { [weak self] _, _, _ in
            guard let self else { return }
            self.networkQueue.async { self.frameUploadInFlight = false }
        }.resume()
    }

    private func checkStopRequest() {
        guard !ended, !stopCheckInFlight else { return }
        stopCheckInFlight = true
        var request = URLRequest(url: DirectShared.endpoint("direct/stop"))
        request.httpMethod = "GET"
        request.timeoutInterval = 0.5
        session.dataTask(with: request) { [weak self] data, _, _ in
            guard let self else { return }
            let stop = data.flatMap { String(data: $0, encoding: .utf8) }
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) == "stop" } ?? false
            self.networkQueue.async {
                self.stopCheckInFlight = false
                guard stop, !self.ended else { return }
                self.ended = true
                self.finishBroadcastWithError(
                    NSError(
                        domain: "com.chesscoach.direct",
                        code: 0,
                        userInfo: [NSLocalizedDescriptionKey: "Diffusion arrêtée depuis ChessCoach."]
                    )
                )
            }
        }.resume()
    }

    private func sendBroadcastState(active: Bool, wait: Bool) {
        var request = URLRequest(url: DirectShared.endpoint("direct/broadcast"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data("{\"active\":\(active ? "true" : "false")}".utf8)
        request.timeoutInterval = 1.0
        if wait {
            let semaphore = DispatchSemaphore(value: 0)
            session.dataTask(with: request) { _, _, _ in
                semaphore.signal()
            }.resume()
            _ = semaphore.wait(timeout: .now() + 1.0)
        } else {
            session.dataTask(with: request).resume()
        }
    }

    // MARK: - Frames

    private func makeJPEG(
        from pixelBuffer: CVPixelBuffer,
        orientation: CGImagePropertyOrientation?
    ) -> Data? {
        var image = CIImage(cvPixelBuffer: pixelBuffer)
        if let orientation {
            image = image.oriented(orientation)
        }
        let extent = image.extent
        guard extent.width > 1, extent.height > 1 else { return nil }
        let maxEdge: CGFloat = 1280
        let scale = min(1, maxEdge / max(extent.width, extent.height))
        if scale < 0.999 {
            image = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        }
        guard let cgImage = context.createCGImage(image, from: image.extent) else { return nil }
        let uiImage = UIImage(cgImage: cgImage, scale: 1, orientation: .up)
        return uiImage.jpegData(compressionQuality: 0.58)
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
