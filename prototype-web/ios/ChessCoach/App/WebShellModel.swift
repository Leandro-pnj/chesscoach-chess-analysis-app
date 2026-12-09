import SwiftUI
import UIKit
import WebKit

/// Single source of truth for the native shell. It owns the local web server
/// and the one WKWebView instance, so switching tabs never reloads the app and
/// every ChessCoach screen keeps its state.
@MainActor
final class WebShellModel: ObservableObject {
    @Published private(set) var webView: WKWebView?
    @Published private(set) var isReady = false
    @Published private(set) var isBooting = false
    @Published private(set) var bootError: String?
    @Published private(set) var loadError: String?
    @Published private(set) var section: AppSection = .analyse
    @Published private(set) var overlay: OverlayKind?
    @Published private(set) var engineReady = false
    @Published private(set) var engineName = "Stockfish"
    @Published private(set) var engineError: String?
    @Published private(set) var engineRange: String?

    private var server: WebAssetServer?
    private var bridge: WebBridge?
    private var bootTimeout: Task<Void, Never>?

    var hasOverlay: Bool { overlay != nil }

    var statusColor: Color {
        if engineError != nil { return AppTheme.red }
        return engineReady ? AppTheme.green : AppTheme.amber
    }

    var statusText: String {
        if engineError != nil { return "Erreur" }
        return engineReady ? "Moteur" : "Moteur…"
    }

    var engineDescription: String {
        var lines: [String] = []
        lines.append("Moteur : \(engineName)")
        if let engineRange {
            lines.append("Plage : \(engineRange)")
        }
        if let engineError {
            lines.append("État : indisponible")
            lines.append(engineError)
        } else {
            lines.append(engineReady ? "État : prêt" : "État : chargement…")
        }
        lines.append("Stockfish et la reconnaissance d'échiquier s'exécutent uniquement sur cet iPhone.")
        return lines.joined(separator: "\n")
    }

    func boot() async {
        guard webView == nil, !isBooting else { return }
        isBooting = true
        bootError = nil
        defer { isBooting = false }

        guard let webRoot = WebAssets.rootURL else {
            bootError = "Le bundle web est absent. Exécutez ios/scripts/prepare-web.ps1 (ou .sh), puis recompilez l'application."
            return
        }

        let server = WebAssetServer(root: webRoot)
        do {
            _ = try await server.start()
            self.server = server
            let webView = makeWebView()
            self.webView = webView
            webView.load(URLRequest(url: server.origin))
            startBootTimeout()
        } catch {
            server.stop()
            bootError = error.localizedDescription
        }
    }

    func retryBoot() {
        guard !isBooting else { return }
        bootTimeout?.cancel()
        bootTimeout = nil
        teardown()
        bootError = nil
        loadError = nil
        isReady = false
        Task {
            // The previous NWListener is cancelled asynchronously; give the
            // loopback port a moment to be released before binding it again.
            try? await Task.sleep(nanoseconds: 300_000_000)
            await boot()
        }
    }

    func reloadPage() {
        loadError = nil
        if let webView {
            if webView.url == nil, let server {
                webView.load(URLRequest(url: server.origin))
            } else {
                webView.reload()
            }
        } else {
            retryBoot()
        }
    }

    func handleForeground() {
        guard let server, !isBooting, let webView, webView.url == nil else { return }
        webView.load(URLRequest(url: server.origin))
    }

    func select(_ section: AppSection) {
        if overlay != nil {
            overlay = nil
            send("chesscoach:escape")
        }
        self.section = section
        send("chesscoach:navigate", detail: section.rawValue)
    }

    func openSettings() {
        overlay = .settings
        send("chesscoach:open-settings")
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    func openGuide() {
        overlay = .guide
        send("chesscoach:open-guide")
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    func closeOverlay() {
        overlay = nil
        send("chesscoach:escape")
    }

    func send(_ event: String, detail: String? = nil) {
        guard let webView else { return }
        let javascript: String
        if let detail {
            let escaped = detail
                .replacingOccurrences(of: "\\", with: "\\\\")
                .replacingOccurrences(of: "'", with: "\\'")
                .replacingOccurrences(of: "\n", with: "\\n")
            javascript = "window.dispatchEvent(new CustomEvent('\(event)', { detail: '\(escaped)' }));"
        } else {
            javascript = "window.dispatchEvent(new CustomEvent('\(event)'));"
        }
        webView.evaluateJavaScript(javascript, completionHandler: nil)
    }

    // MARK: - Messages from the web application

    func handle(_ message: [String: Any]) {
        switch message["type"] as? String {
        case "ready":
            bootTimeout?.cancel()
            bootTimeout = nil
            bootError = nil
            loadError = nil
            isReady = true
        case "state":
            readState(message)
        default:
            break
        }
    }

    func navigationFailed(_ error: Error) {
        let nsError = error as NSError
        guard nsError.code != NSURLErrorCancelled else { return }
        if isReady {
            loadError = "La page n'a pas pu se charger : \(nsError.localizedDescription)"
        } else {
            bootError = "Chargement impossible : \(nsError.localizedDescription)"
        }
    }

    func contentProcessTerminated() {
        guard let webView else { return }
        webView.reload()
    }

    // MARK: - Private

    private func makeWebView() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.userContentController.addUserScript(
            WKUserScript(
                source: "window.__CHESSCOACH_IOS__ = true;",
                injectionTime: .atDocumentStart,
                forMainFrameOnly: false
            )
        )

        let bridge = WebBridge(model: self)
        configuration.userContentController.add(bridge, name: WebBridge.handlerName)
        self.bridge = bridge

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = bridge
        webView.uiDelegate = bridge
        webView.isOpaque = false
        webView.backgroundColor = UIColor(AppTheme.background)
        webView.scrollView.backgroundColor = UIColor(AppTheme.background)
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.keyboardDismissMode = .interactive
        webView.allowsBackForwardNavigationGestures = false
        webView.allowsLinkPreview = false
        webView.accessibilityLabel = "ChessCoach"
        return webView
    }

    private func startBootTimeout() {
        bootTimeout?.cancel()
        bootTimeout = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 35_000_000_000)
            guard !Task.isCancelled, let self else { return }
            if !self.isReady, self.bootError == nil {
                self.bootError = "L'application web n'a pas répondu. Vérifiez que le bundle Web est présent, puis réessayez."
            }
        }
    }

    private func teardown() {
        bootTimeout?.cancel()
        bootTimeout = nil
        if let webView {
            webView.stopLoading()
            if let bridge {
                webView.configuration.userContentController.removeScriptMessageHandler(forName: WebBridge.handlerName)
                webView.navigationDelegate = nil
                webView.uiDelegate = nil
                _ = bridge
            }
        }
        webView = nil
        bridge = nil
        server?.stop()
        server = nil
    }

    private func readState(_ message: [String: Any]) {
        if let rawView = message["view"] as? String, let view = AppSection(rawValue: rawView) {
            section = view
        }

        if let engine = message["engine"] as? [String: Any] {
            engineReady = (engine["ready"] as? NSNumber)?.boolValue ?? (engine["ready"] as? Bool) ?? false
            if let name = engine["name"] as? String, !name.isEmpty {
                engineName = name
            }
            engineError = (engine["error"] as? String).flatMap { $0.isEmpty ? nil : $0 }
            if let range = engine["range"] as? [String: Any],
               let min = (range["min"] as? NSNumber)?.intValue,
               let max = (range["max"] as? NSNumber)?.intValue {
                engineRange = "\(min)–\(max) Elo"
            } else {
                engineRange = nil
            }
        }

        if let overlays = message["overlays"] as? [String: Any] {
            let settings = (overlays["settings"] as? NSNumber)?.boolValue ?? (overlays["settings"] as? Bool) ?? false
            let guide = (overlays["guide"] as? NSNumber)?.boolValue ?? (overlays["guide"] as? Bool) ?? false
            let fen = (overlays["fen"] as? NSNumber)?.boolValue ?? (overlays["fen"] as? Bool) ?? false
            if settings {
                overlay = .settings
            } else if guide {
                overlay = .guide
            } else if fen {
                overlay = .fen
            } else {
                overlay = nil
            }
        }
    }
}
