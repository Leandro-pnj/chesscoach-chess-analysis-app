import Foundation
import UIKit
import WebKit

/// Bridges the embedded React application and the native shell.
///
/// WebKit delivers all delegate callbacks and script messages on the main
/// thread. `MainActor.assumeIsolated` lets those callbacks touch the
/// `@MainActor` model synchronously without weakening the model's isolation.
final class WebBridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    static let handlerName = "chesscoach"

    private weak var model: WebShellModel?

    init(model: WebShellModel) {
        self.model = model
        super.init()
    }

    // MARK: - Messages from JavaScript

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == Self.handlerName,
              let body = message.body as? [String: Any],
              let type = body["type"] as? String else {
            return
        }

        MainActor.assumeIsolated {
            switch type {
            case "ready", "state":
                model?.handle(body)
            case "copy":
                if let text = body["text"] as? String {
                    copyToPasteboard(text)
                }
            case "share":
                let items = (body["items"] as? [Any])?.compactMap { $0 as? [String: Any] } ?? []
                presentShareSheet(for: items)
            case "direct-start":
                model?.startDirect()
            case "direct-stop":
                model?.stopDirect()
            case "direct-pip-reclaim":
                model?.reclaimDirectPiP()
            case "direct-card":
                if let png = body["png"] as? String {
                    let width = (body["width"] as? NSNumber)?.intValue ?? 960
                    let height = (body["height"] as? NSNumber)?.intValue ?? 540
                    model?.updateDirectCard(pngBase64: png, width: width, height: height)
                }
            default:
                break
            }
        }
    }

    // MARK: - Navigation

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }

        if isLocal(url) {
            decisionHandler(.allow)
            return
        }

        openExternally(url)
        decisionHandler(.cancel)
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            if isLocal(url) {
                webView.load(URLRequest(url: url))
            } else {
                openExternally(url)
            }
        }
        return nil
    }

    func webView(
        _ webView: WKWebView,
        didFailProvisionalNavigation navigation: WKNavigation!,
        withError error: Error
    ) {
        MainActor.assumeIsolated {
            model?.navigationFailed(error)
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        MainActor.assumeIsolated {
            model?.navigationFailed(error)
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        MainActor.assumeIsolated {
            model?.contentProcessTerminated()
        }
    }

    // MARK: - JavaScript panels

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        MainActor.assumeIsolated {
            presentAlert(message: message, completion: completionHandler)
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        MainActor.assumeIsolated {
            presentConfirmation(message: message, completion: completionHandler)
        }
    }

    // MARK: - Camera

    func webView(
        _ webView: WKWebView,
        requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo,
        type: WKMediaCaptureType,
        decisionHandler: @escaping (WKPermissionDecision) -> Void
    ) {
        guard isLocal(origin) else {
            decisionHandler(.deny)
            return
        }

        switch type {
        case .camera:
            decisionHandler(.grant)
        case .microphone, .cameraAndMicrophone:
            // ChessCoach only uses the rear camera (audio is always disabled).
            decisionHandler(.deny)
        @unknown default:
            decisionHandler(.deny)
        }
    }

    // MARK: - Helpers

    private func isLocal(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https" else {
            return false
        }
        guard let host = url.host?.lowercased(), host == "127.0.0.1" || host == "localhost" else {
            return false
        }
        return url.port == Int(WebAssetServer.port)
    }

    private func isLocal(_ origin: WKSecurityOrigin) -> Bool {
        let host = origin.host.lowercased()
        return (host == "127.0.0.1" || host == "localhost") && origin.port == Int(WebAssetServer.port)
    }

    private func openExternally(_ url: URL) {
        guard let scheme = url.scheme?.lowercased(),
              ["http", "https", "mailto", "tel"].contains(scheme) else {
            return
        }
        MainActor.assumeIsolated {
            UIApplication.shared.open(url)
        }
    }

    private func copyToPasteboard(_ text: String) {
        UIPasteboard.general.string = text
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    private func presentShareSheet(for items: [[String: Any]]) {
        guard let image = items.first(where: { ($0["kind"] as? String) == "image" }),
              let base64 = image["base64"] as? String,
              let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters) else {
            return
        }

        let filename = safeFilename(image["filename"] as? String ?? "chesscoach.png")
        let fileURL = FileManager.default.temporaryDirectory.appendingPathComponent(filename, isDirectory: false)
        do {
            try data.write(to: fileURL, options: .atomic)
        } catch {
            return
        }

        guard let presenter = Self.topViewController(), presenter.view.window != nil else {
            try? FileManager.default.removeItem(at: fileURL)
            return
        }

        let controller = UIActivityViewController(activityItems: [fileURL], applicationActivities: nil)
        if let popover = controller.popoverPresentationController {
            popover.sourceView = presenter.view
            popover.sourceRect = CGRect(
                x: presenter.view.bounds.midX,
                y: presenter.view.bounds.midY,
                width: 1,
                height: 1
            )
            popover.permittedArrowDirections = []
        }
        controller.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: fileURL)
        }
        presenter.present(controller, animated: true)
    }

    private func safeFilename(_ raw: String) -> String {
        let base = URL(fileURLWithPath: raw).lastPathComponent
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "._- "))
        let cleaned = base.components(separatedBy: allowed.inverted).joined()
        let name = cleaned.isEmpty ? "chesscoach.png" : cleaned
        return name.lowercased().hasSuffix(".png") ? name : name + ".png"
    }

    private func presentAlert(message: String, completion: @escaping () -> Void) {
        guard let presenter = Self.topViewController(), presenter.view.window != nil else {
            completion()
            return
        }
        let alert = UIAlertController(title: "ChessCoach", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in
            completion()
        })
        presenter.present(alert, animated: true)
    }

    private func presentConfirmation(message: String, completion: @escaping (Bool) -> Void) {
        guard let presenter = Self.topViewController(), presenter.view.window != nil else {
            completion(false)
            return
        }
        let alert = UIAlertController(title: "ChessCoach", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Annuler", style: .cancel) { _ in
            completion(false)
        })
        alert.addAction(UIAlertAction(title: "Confirmer", style: .destructive) { _ in
            completion(true)
        })
        presenter.present(alert, animated: true)
    }

    private static func topViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let windows = scenes.flatMap(\.windows)
        guard let window = windows.first(where: { $0.isKeyWindow }) ?? windows.first,
              var top = window.rootViewController else {
            return nil
        }
        while let presented = top.presentedViewController {
            top = presented
        }
        return top
    }
}
