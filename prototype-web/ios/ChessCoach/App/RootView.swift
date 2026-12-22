import SwiftUI
import WebKit

struct RootView: View {
    @StateObject private var model = WebShellModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack {
            AppTheme.background.ignoresSafeArea()

            if let webView = model.webView {
                WebAppView(webView: webView)
                    .safeAreaInset(edge: .top, spacing: 0) {
                        NativeHeader(model: model)
                    }
                    .safeAreaInset(edge: .bottom, spacing: 0) {
                        if !model.hasOverlay {
                            NativeTabBar(model: model)
                        }
                    }
                    .opacity(model.isReady ? 1 : 0)
            }

            if !model.isReady {
                SplashView(model: model)
                    .transition(.opacity)
                    .zIndex(2)
            }

            if model.isReady, let error = model.loadError {
                LoadErrorView(message: error) {
                    model.reloadPage()
                }
                .zIndex(3)
            }

            if model.showBroadcastPicker {
                DirectBroadcastPickerOverlay(model: model)
                    .zIndex(4)
                    .transition(.opacity)
            }
        }
        .background(AppTheme.background)
        .preferredColorScheme(.dark)
        .animation(.easeOut(duration: 0.35), value: model.isReady)
        .animation(.easeOut(duration: 0.2), value: model.showBroadcastPicker)
        .task { await model.boot() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                model.handleForeground()
            }
        }
    }
}

struct WebAppView: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView {
        webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
