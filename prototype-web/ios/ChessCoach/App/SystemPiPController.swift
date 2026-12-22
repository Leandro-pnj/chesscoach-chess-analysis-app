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
/// and feeds an `AVSampleBufferDisplayLayer`, the content source of
/// `AVPictureInPictureController`.
///
/// iOS only allows one app to own PiP at a time: another app can suspend ours
/// (`isPictureInPictureSuspended`). The controller watches that state, keeps
/// retrying failed starts, and automatically restarts/reclaims PiP so ChessCoach
/// comes back on top instead of staying hidden. A manual « Reprendre la PiP »
/// action is also available from the Direct panel.
final class SystemPiPController: NSObject {
    private let layer = AVSampleBufferDisplayLayer()
    private var container: UIView?
    private var pipController: AVPictureInPictureController?
    private var possibleObservation: AnyCancellable?
    private var activeObservation: AnyCancellable?
    private var suspendedObservation: AnyCancellable?
    private var appActiveObserver: NSObjectProtocol?
    private var heartbeat: Timer?
    private var watchdog: Timer?
    private var retryWorkItem: DispatchWorkItem?
    private var lastPixelBuffer: CVPixelBuffer?
    private var lastFormat: CMVideoFormatDescription?
    private var wantsPictureInPicture = false
    private var stopping = false
    private var reclaiming = false
    private var reclaimStartedAt: Date?
    private var startAttempts = 0
    private var notPossibleAttempts = 0
    private var lastReportedState: String?

    /// "active", "inactive", "suspended" or "unavailable".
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

        // While another app owns PiP our layer is offscreen/paused. Keep only
        // the latest card in memory and flush it when PiP becomes usable again.
        let suspended = pipController?.isPictureInPictureSuspended ?? false
        let active = pipController?.isPictureInPictureActive ?? false
        if !(active && suspended) {
            enqueue(buffer: buffer, format: format)
        }
        startHeartbeatIfNeeded()
        startWatchdogIfNeeded()
        if active && suspended {
            scheduleReclaim(after: 0.25)
        } else if !active {
            scheduleAttempt(after: 0.05)
        }
    }

    /// Explicit user request from the Direct panel (app foreground).
    func reclaim() {
        guard wantsPictureInPicture, let controller = pipController else { return }
        reclaiming = false
        reclaimStartedAt = nil
        startAttempts = 0
        notPossibleAttempts = 0
        cancelRetry()
        activateAudioSession()
        if controller.isPictureInPictureActive {
            if controller.isPictureInPictureSuspended {
                scheduleReclaim(after: 0.05)
            } else {
                report("active")
            }
        } else {
            scheduleAttempt(after: 0.05)
        }
    }

    func stop() {
        stopping = true
        wantsPictureInPicture = false
        cancelRetry()
        watchdog?.invalidate()
        watchdog = nil
        heartbeat?.invalidate()
        heartbeat = nil
        possibleObservation?.cancel()
        possibleObservation = nil
        activeObservation?.cancel()
        activeObservation = nil
        suspendedObservation?.cancel()
        suspendedObservation = nil
        if let observer = appActiveObserver {
            NotificationCenter.default.removeObserver(observer)
        }
        appActiveObserver = nil
        if let controller = pipController {
            controller.delegate = nil
            if controller.isPictureInPictureActive {
                controller.stopPictureInPicture()
            }
        }
        pipController = nil
        layer.flush()
        layer.removeFromSuperlayer()
        container?.removeFromSuperview()
        container = nil
        lastPixelBuffer = nil
        lastFormat = nil
        reclaiming = false
        reclaimStartedAt = nil
        startAttempts = 0
        notPossibleAttempts = 0
        lastReportedState = nil
        try? AVAudioSession.sharedInstance().setActive(
            false,
            options: .notifyOthersOnDeactivation
        )
        stopping = false
    }

    // MARK: - Setup

    private func prepareIfNeeded() {
        guard pipController == nil else { return }
        activateAudioSession()
        guard AVPictureInPictureController.isPictureInPictureSupported() else {
            wantsPictureInPicture = false
            report("unavailable")
            return
        }
        let source = AVPictureInPictureController.ContentSource(
            sampleBufferDisplayLayer: layer,
            playbackDelegate: self
        )
        let controller = AVPictureInPictureController(contentSource: source)
        controller.delegate = self
        controller.canStartPictureInPictureAutomaticallyFromInline = false
        pipController = controller

        possibleObservation = controller.publisher(
            for: \.isPictureInPicturePossible,
            options: [.new]
        )
        .receive(on: RunLoop.main)
        .sink { [weak self] possible in
            guard let self, possible else { return }
            if self.pipController?.isPictureInPictureActive == true {
                if self.pipController?.isPictureInPictureSuspended == true {
                    self.scheduleReclaim(after: 0.25)
                }
            } else {
                self.scheduleAttempt(after: 0.05)
            }
        }

        activeObservation = controller.publisher(
            for: \.isPictureInPictureActive,
            options: [.new]
        )
        .receive(on: RunLoop.main)
        .sink { [weak self] active in
            guard let self else { return }
            if active {
                self.reclaiming = false
                self.reclaimStartedAt = nil
                self.startAttempts = 0
                self.notPossibleAttempts = 0
                self.cancelRetry()
                self.startHeartbeatIfNeeded()
                self.report("active")
            } else if !self.reclaiming {
                if controller.isPictureInPictureSuspended {
                    self.report("suspended")
                } else {
                    self.report("inactive")
                }
                if self.wantsPictureInPicture {
                    self.scheduleReclaim(after: 0.7)
                }
            }
        }

        suspendedObservation = controller.publisher(
            for: \.isPictureInPictureSuspended,
            options: [.new]
        )
        .receive(on: RunLoop.main)
        .sink { [weak self] suspended in
            guard let self else { return }
            if suspended {
                self.report("suspended")
                if self.wantsPictureInPicture {
                    // Another app took PiP: try to take it back automatically.
                    self.scheduleReclaim(after: 0.7)
                }
            } else if controller.isPictureInPictureActive {
                self.refreshLayer()
                self.startHeartbeatIfNeeded()
                self.cancelRetry()
                self.report("active")
            }
        }

        appActiveObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self, self.wantsPictureInPicture else { return }
            self.activateAudioSession()
            self.startAttempts = 0
            self.notPossibleAttempts = 0
            self.cancelRetry()
            if let controller = self.pipController, controller.isPictureInPictureActive {
                if controller.isPictureInPictureSuspended {
                    self.scheduleReclaim(after: 0.15)
                }
            } else {
                self.scheduleAttempt(after: 0.15)
            }
        }
    }

    private func attachIfNeeded() -> Bool {
        if let container, container.superview != nil { return true }
        guard let view = Self.hostView() else { return false }
        let container = UIView(
            frame: CGRect(x: -1000, y: 0, width: 960, height: 540)
        )
        container.backgroundColor = .clear
        container.isUserInteractionEnabled = false
        container.alpha = 0.01
        layer.frame = container.bounds
        layer.videoGravity = .resizeAspect
        layer.backgroundColor = UIColor.clear.cgColor
        container.layer.addSublayer(layer)
        view.addSubview(container)
        self.container = container
        return true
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

    // MARK: - Start, retry and reclaim

    private func scheduleAttempt(after delay: TimeInterval) {
        guard !reclaiming else { return }
        scheduleRetry(after: delay) { [weak self] in
            self?.attemptStart()
        }
    }

    private func scheduleReclaim(after delay: TimeInterval) {
        guard wantsPictureInPicture, !reclaiming else { return }
        scheduleRetry(after: delay) { [weak self] in
            self?.reclaimNow()
        }
    }

    private func scheduleRetry(after delay: TimeInterval, _ action: @escaping () -> Void) {
        retryWorkItem?.cancel()
        let item = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.retryWorkItem = nil
            action()
        }
        retryWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: item)
    }

    private func cancelRetry() {
        retryWorkItem?.cancel()
        retryWorkItem = nil
    }

    private func attemptStart() {
        guard wantsPictureInPicture, !stopping, !reclaiming, let controller = pipController else {
            return
        }
        if controller.isPictureInPictureActive {
            if controller.isPictureInPictureSuspended {
                scheduleReclaim(after: 0.2)
            }
            return
        }
        guard controller.isPictureInPicturePossible else {
            notPossibleAttempts += 1
            if notPossibleAttempts == 8 {
                report("inactive")
            }
            scheduleAttempt(after: 0.6)
            return
        }
        notPossibleAttempts = 0
        activateAudioSession()
        refreshLayer()
        startAttempts += 1
        controller.startPictureInPicture()
    }

    private func reclaimNow() {
        guard wantsPictureInPicture, !stopping, !reclaiming, let controller = pipController else {
            return
        }
        if controller.isPictureInPictureActive {
            if controller.isPictureInPictureSuspended {
                reclaiming = true
                reclaimStartedAt = Date()
                controller.stopPictureInPicture()
                scheduleRetry(after: 0.6) { [weak self] in
                    guard let self else { return }
                    self.reclaiming = false
                    self.reclaimStartedAt = nil
                    self.attemptStart()
                }
                return
            }
            report("active")
            return
        }
        scheduleAttempt(after: 0.05)
    }

    private func startWatchdogIfNeeded() {
        guard watchdog == nil else { return }
        let timer = Timer(timeInterval: 1.2, repeats: true) { [weak self] _ in
            guard let self, self.wantsPictureInPicture, !self.stopping else { return }
            guard let controller = self.pipController else { return }
            if self.reclaiming {
                if let startedAt = self.reclaimStartedAt, Date().timeIntervalSince(startedAt) > 2.0 {
                    self.reclaiming = false
                    self.reclaimStartedAt = nil
                    if self.retryWorkItem == nil {
                        self.scheduleAttempt(after: 0.1)
                    }
                }
                return
            }
            if controller.isPictureInPictureActive {
                if controller.isPictureInPictureSuspended, self.retryWorkItem == nil {
                    self.scheduleReclaim(after: 0.2)
                }
            } else if self.retryWorkItem == nil {
                self.scheduleAttempt(after: 0.2)
            }
        }
        RunLoop.main.add(timer, forMode: .common)
        watchdog = timer
    }

    private func refreshLayer() {
        guard let buffer = lastPixelBuffer, let format = lastFormat else { return }
        layer.flush()
        enqueue(buffer: buffer, format: format)
    }

    private func report(_ state: String) {
        guard !stopping, lastReportedState != state else { return }
        lastReportedState = state
        onStateChange?(state)
    }

    // MARK: - Sample buffers

    private func startHeartbeatIfNeeded() {
        guard heartbeat == nil else { return }
        let timer = Timer(timeInterval: 1.0, repeats: true) { [weak self] _ in
            guard let self, self.wantsPictureInPicture, !self.stopping else { return }
            guard let controller = self.pipController,
                  controller.isPictureInPictureActive,
                  !controller.isPictureInPictureSuspended else {
                return
            }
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
        if layer.status == .failed {
            layer.flush()
        }
        layer.enqueue(sample)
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
        reclaiming = false
        reclaimStartedAt = nil
        startAttempts = 0
        notPossibleAttempts = 0
        cancelRetry()
        startHeartbeatIfNeeded()
        report("active")
    }

    func pictureInPictureControllerDidStopPictureInPicture(
        _ pictureInPictureController: AVPictureInPictureController
    ) {
        if reclaiming {
            // Intentional stop before restarting PiP to reclaim it.
            return
        }
        if pictureInPictureController.isPictureInPictureSuspended {
            report("suspended")
        } else {
            report("inactive")
        }
        if wantsPictureInPicture {
            scheduleReclaim(after: 0.7)
        }
    }

    func pictureInPictureController(
        _ pictureInPictureController: AVPictureInPictureController,
        failedToStartPictureInPictureWithError error: Error
    ) {
        reclaiming = false
        reclaimStartedAt = nil
        if startAttempts >= 5 {
            report("unavailable")
            scheduleAttempt(after: 4.0)
        } else {
            report("inactive")
            let delay: TimeInterval
            switch startAttempts {
            case 0, 1: delay = 0.5
            case 2: delay = 1.0
            case 3: delay = 2.0
            default: delay = 3.0
            }
            scheduleAttempt(after: delay)
        }
    }

    func pictureInPictureControllerShouldProhibitBackgroundAudioPlayback(
        _ pictureInPictureController: AVPictureInPictureController
    ) -> Bool {
        false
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
        skipByInterval skipInterval: CMTime
    ) async {
        _ = skipInterval
    }
}
