import ReplayKit
import SwiftUI

/// Small native sheet that lets the user start the ReplayKit "Broadcast Upload"
/// extension. The system picker view is the only public way to launch it; once
/// the broadcast starts, `WebShellModel` hides this sheet automatically.
struct DirectBroadcastPickerOverlay: View {
    @ObservedObject var model: WebShellModel

    var body: some View {
        ZStack {
            Color.black.opacity(0.62).ignoresSafeArea()
            VStack(spacing: 12) {
                Text("Diffusion d'écran")
                    .font(AppTheme.manrope(16, .bold))
                    .foregroundStyle(AppTheme.text)
                Text(
                    "Touchez l'icône d'enregistrement, choisissez ChessCoach puis ouvrez l'application ou l'onglet avec l'échiquier. La carte « Meilleur coup » reste en PiP."
                )
                .font(AppTheme.manrope(11.5, .medium))
                .foregroundStyle(AppTheme.muted)
                .multilineTextAlignment(.center)
                .lineSpacing(3)
                DirectBroadcastPickerView()
                    .frame(width: 56, height: 56)
                Button {
                    model.stopDirect()
                } label: {
                    Text("Annuler")
                        .font(AppTheme.manrope(12, .bold))
                        .foregroundStyle(AppTheme.text.opacity(0.85))
                        .padding(.horizontal, 16)
                        .frame(height: 32)
                        .background(Capsule().fill(AppTheme.panelRaised))
                        .overlay(Capsule().stroke(AppTheme.line, lineWidth: 0.5))
                }
                .buttonStyle(.plain)
            }
            .padding(20)
            .frame(maxWidth: 330)
            .background(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(AppTheme.panel)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(AppTheme.line, lineWidth: 0.5)
            )
            .padding(24)
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Diffusion d'écran")
    }
}

/// `RPSystemBroadcastPickerView` for the ChessCoach broadcast extension.
private struct DirectBroadcastPickerView: UIViewRepresentable {
    func makeUIView(context: Context) -> RPSystemBroadcastPickerView {
        let picker = RPSystemBroadcastPickerView(
            frame: CGRect(x: 0, y: 0, width: 56, height: 56)
        )
        picker.preferredExtension = "com.chesscoach.ios.broadcast"
        picker.showsMicrophoneButton = false
        return picker
    }

    func updateUIView(_ uiView: RPSystemBroadcastPickerView, context: Context) {}
}
