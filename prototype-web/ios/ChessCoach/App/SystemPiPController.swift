import AVFoundation
import AVKit
import Combine
import CoreMedia
import UIKit

/// System Picture-in-Picture for the "Meilleur coup" card.
///
/// The web app renders the card (ready, analyzing or « Recherche de
/// l'échiquier… ») to a PNG and sends it through the `chesscoach` bridge.
/// This controller turns each PNG into a `CVPixelBuffer` / `CMSampleBuffer`
/// and feeds an `AVSampleBufferDisplayLayer`, which is the content source
/// of `AVPictureInPictureController`. The PiP window therefore stays above
/// the other app (the captured chessboard) and updates on every move.
final class SystemPiPController: NSObject {
    private let layer = AVSampleBufferDisplayLayer()
    private var container: UIView?
    private var pipController: AVPictureInPictureController?
    private var possibleObservation: AnyCancellable?
    private var heartbeat: Timer?
    private var lastPixelBuffer: CVPixelBuffer?
    private var lastFormat: CMVideoFormatDescription?
    private var wantsPictureInPicture = false

    /// "active", "inactive" or "unavailable".
    var onStateChange: ((String) -> Void)?

    func update(pngBase64: String, width: Int, height: Int) {
        guard let data = Data(base64Encoded: pngBase64, options: .ignoreUnknownCharacters),
              let cgImage = UIImage(data: data)?.cgImage else {
            return
        }
        _ = width
        _ = height
        wantsPictureInPicture = true
        guard attachIfNeeded() else { return }
        prepareIfNeeded()
        guard pipController != nil else { return }
        guard let buffer = makePixelBuffer(from: cgImage),
              let format = makeFormat(for: buffer) else {
            return
        }
        lastPixelBuffer = buffer
        lastFormat = format
        enqueue(buffer: buffer, format: format)
        startHeartbeatIfNeeded()
        startPiPIfNeeded()
    }

    func stop() {
        wantsPictureInPicture = false
        heartbeat?.invalidate()
        heartbeat = nil
        possibleObservation?.cancel()
        possibleObservation = nil
        if let controller = pipController {
            if controller.isPictureInPictureActive {
                controller.stopPictureInPicture()
            }
            controller.delegate = nil
        }
        pipController = nil
        layer.sampleBufferRenderer.flush()
        layer.removeFromSuperlayer()
        container?.removeFromSuperview()
        container = nil
        lastPixelBuffer = nil
        lastFormat = nil
        try? AVAudioSession.sharedInstance().setActive(
            false,
            options: .notifyOthersOnDeactivation
        )
    }

    // MARK: - Setup

    private func prepareIfNeeded() {
        guard pipController == nil else { return }
        activateAudioSession()
        guard AVPictureInPictureController.isPictureInPictureSupported() else {
            wantsPictureInPicture = false
            onStateChange?("unavailable")
            return
        }
        let source = AVPictureInPictureController.ContentSource(
            sampleBufferDisplayLayer: layer,
            playbackDelegate: self
        )
        let controller = AVPictureInPictureController(contentSource: source)
        controller.delegate = self
        controller.requiresLinearPlayback = true
        controller.canStartPictureInPictureAutomaticallyFromInline = false
        pipController = controller
        possibleObservation = controller.publisher(for: \.isPictureInPicturePossible)
            .receive(on: RunLoop.main)
            .sink { [weak self] possible in
                guard let self, possible else { return }
                self.startPiPIfNeeded()
            }
    }

    private func attachIfNeeded() -> Bool {
        if let container, container.superview != nil { return true }
        guard let view = Self.hostView() else { return false }
        let container = UIView(
            frame: CGRect(
                x: 0,
                y: max(0, view.bounds.height - 1),
                width: 1,
                height: 1
            )
        )
        container.backgroundColor = .clear
        container.isUserInteractionEnabled = false
        container.autoresizingMask = [.flexibleTopMargin, .flexibleRightMargin]
        layer.frame = container.bounds
        layer.videoGravity = .resizeAspect
        layer.backgroundColor = UIColor.clear.cgColor
        container.layer.addSublayer(layer)
        view.addSubview(container)
        self.container = container
        return true
    }

    private func startPiPIfNeeded() {
        guard wantsPictureInPicture, let controller = pipController else { return }
        guard controller.isPictureInPicturePossible, !controller.isPictureInPictureActive else {
            return
        }
        controller.startPictureInPicture()
    }

    private func activateAudioSession() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .moviePlayback, options: [.mixWithOthers])
        try? session.setActive(true)
    }

    private static func hostView() -> UIView? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let windows = scenes.flatMap(\.windows)
        let window = windows.first(where: \.isKeyWindow) ?? windows.first
        return window
    }

    // MARK: - Sample buffers

    private func startHeartbeatIfNeeded() {
        guard heartbeat == nil else { return }
        let timer = Timer(timeInterval: 1.0, repeats: true) { [weak self] _ in
            guard let self, self.wantsPictureInPicture else { return }
            guard let buffer = self.lastPixelBuffer, let format = self.lastFormat else { return }
            self.enqueue(buffer: buffer, format: format)
        }
        RunLoop.main.add(timer, forMode: .common)
        heartbeat = timer
    }

    private func enqueue(buffer: CVPixelBuffer, format: CMVideoFormatDescription) {
        let pts = CMClockGetTime(CMClockGetHostTimeClock())
        var timing = CMSampleTimingInfo(
            duration: CMTime(value: 1, timescale: 1),
            presentationTimeStamp: pts,
            decodeTimeStamp: .invalid
        )
        var sample: CMSampleBuffer?
        let status = CMSampleBufferCreateReadyWithImageBuffer(
            allocator: kCFAllocatorDefault,
            imageBuffer: buffer,
            formatDescription: format,
            sampleTiming: &timing,
            sampleBufferOut: &sample
        )
        guard status == noErr, let sample else { return }
        if layer.sampleBufferRenderer.status == .failed {
            layer.sampleBufferRenderer.flush()
        }
        layer.sampleBufferRenderer.enqueue(sample)
    }

    private func makeFormat(for buffer: CVPixelBuffer) -> CMVideoFormatDescription? {
        var format: CMVideoFormatDescription?
        let status = CMVideoFormatDescriptionCreateForImageBuffer(
            allocator: kCFAllocatorDefault,
            imageBuffer: buffer,
            formatDescriptionOut: &format
        )
        return status == noErr ? format : nil
    }

    private func makePixelBuffer(from image: CGImage) -> CVPixelBuffer? {
        let width = image.width
        let height = image.height
        guard width > 0, height > 0 else { return nil }
        let attributes: [CFString: Any] = [
            kCVPixelBufferCGImageCompatibilityKey: true,
            kCVPixelBufferCGBitmapContextCompatibilityKey: true,
            kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary,
        ]
        var buffer: CVPixelBuffer?
        let status = CVPixelBufferCreate(
            kCFAllocatorDefault,
            width,
            height,
            kCVPixelFormatType_32BGRA,
            attributes as CFDictionary,
            &buffer
        )
        guard status == kCVReturnSuccess, let buffer else { return nil }
        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        guard let base = CVPixelBufferGetBaseAddress(buffer),
              let context = CGContext(
                data: base,
                width: width,
                height: height,
                bitsPerComponent: 8,
                bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue
                    | CGBitmapInfo.byteOrder32Little.rawValue
              ) else {
            return nil
        }
        context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        return buffer
    }
}

extension SystemPiPController: AVPictureInPictureControllerDelegate {
    func pictureInPictureControllerDidStartPictureInPicture(
        _ pictureInPictureController: AVPictureInPictureController
    ) {
        startHeartbeatIfNeeded()
        onStateChange?("active")
    }

    func pictureInPictureControllerDidStopPictureInPicture(
        _ pictureInPictureController: AVPictureInPictureController
    ) {
        heartbeat?.invalidate()
        heartbeat = nil
        onStateChange?("inactive")
    }

    func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        failedToStartPictureInPictureWithError error: Error
    ) {
        onStateChange?("unavailable")
    }
}

extension SystemPiPController: AVPictureInPictureSampleBufferPlaybackDelegate {
    func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        setPlaying playing: Bool
    ) {
        // Live card: always playing; nothing to pause.
        _ = playing
    }

    func pictureInPictureControllerTimeRangeForPlayback(
        _ pictureInPictureController: AVPictureInPictureController
    ) -> CMTimeRange {
        // Live content: positive infinity keeps the PiP window open.
        CMTimeRange(start: .zero, duration: .positiveInfinity)
    }

    func pictureInPictureControllerIsPlaybackPaused(
        _ pictureInPictureController: AVPictureInPictureController
    ) -> Bool {
        false
    }

    func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        didTransitionToRenderSize newRenderSize: CMVideoDimensions
    ) {
        _ = newRenderSize
    }

    func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        skipByInterval skipInterval: CMTime,
        completion completionHandler: @escaping () -> Void
    ) {
        _ = skipInterval
        completionHandler()
    }
}
