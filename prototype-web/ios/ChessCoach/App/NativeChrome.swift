import SwiftUI

struct NativeHeader: View {
    @ObservedObject var model: WebShellModel
    @State private var showEngineInfo = false

    var body: some View {
        HStack(spacing: 8) {
            HStack(spacing: 8) {
                Image("Logo")
                    .resizable()
                    .interpolation(.high)
                    .frame(width: 26, height: 26)
                    .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                Text(model.overlay?.title ?? "ChessCoach")
                    .font(AppTheme.manrope(17, .semiBold))
                    .foregroundStyle(AppTheme.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }

            Spacer(minLength: 4)

            if model.hasOverlay {
                Button {
                    model.closeOverlay()
                } label: {
                    Text("Fermer")
                        .font(AppTheme.manrope(12.5, .bold))
                        .foregroundStyle(AppTheme.green)
                        .padding(.horizontal, 12)
                        .frame(height: 30)
                        .background(Capsule().fill(AppTheme.green.opacity(0.12)))
                        .overlay(Capsule().stroke(AppTheme.green.opacity(0.22), lineWidth: 0.5))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Fermer la fenêtre")
            } else {
                Button {
                    showEngineInfo = true
                } label: {
                    HStack(spacing: 5) {
                        Circle()
                            .fill(model.statusColor)
                            .frame(width: 6, height: 6)
                        Text(model.statusText)
                            .font(AppTheme.manrope(11, .medium))
                            .foregroundStyle(AppTheme.text.opacity(0.88))
                            .lineLimit(1)
                    }
                    .padding(.horizontal, 9)
                    .frame(height: 28)
                    .background(Capsule().fill(AppTheme.panelRaised.opacity(0.92)))
                    .overlay(Capsule().stroke(AppTheme.line.opacity(0.9), lineWidth: 0.5))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("État du moteur : \(model.statusText)")
                .accessibilityHint("Affiche les détails du moteur")

                HeaderIconButton(systemName: "book.closed", label: "Guide") {
                    model.openGuide()
                }
                HeaderIconButton(systemName: "slider.horizontal.3", label: "Réglages") {
                    model.openSettings()
                }
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 48)
        .background {
            Rectangle().fill(AppTheme.background.opacity(0.97))
                .ignoresSafeArea(edges: .top)
        }
        .overlay(alignment: .bottom) {
            Rectangle()
                .fill(AppTheme.line.opacity(0.65))
                .frame(height: 0.5)
        }
        .alert("Moteur", isPresented: $showEngineInfo) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(model.engineDescription)
        }
    }
}

private struct HeaderIconButton: View {
    let systemName: String
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(AppTheme.text.opacity(0.82))
                .frame(width: 32, height: 32)
                .background(RoundedRectangle(cornerRadius: 9, style: .continuous).fill(AppTheme.panelRaised.opacity(0.92)))
                .overlay(
                    RoundedRectangle(cornerRadius: 9, style: .continuous)
                        .stroke(AppTheme.line.opacity(0.9), lineWidth: 0.5)
                )
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

struct NativeTabBar: View {
    @ObservedObject var model: WebShellModel

    var body: some View {
        HStack(spacing: 0) {
            ForEach(AppSection.allCases) { section in
                let selected = model.section == section
                NativeTabItem(section: section, selected: selected) {
                    guard !selected else { return }
                    withAnimation(.easeOut(duration: 0.18)) {
                        model.select(section)
                    }
                }
            }
        }
        .padding(.top, 6)
        .padding(.bottom, 2)
        .background {
            Rectangle().fill(AppTheme.background.opacity(0.97))
                .ignoresSafeArea(edges: .bottom)
        }
        .overlay(alignment: .top) {
            Rectangle()
                .fill(AppTheme.line.opacity(0.65))
                .frame(height: 0.5)
        }
    }
}

private struct NativeTabItem: View {
    let section: AppSection
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 2) {
                icon
                Text(section.title)
                    .font(AppTheme.manrope(10.5, selected ? .semiBold : .medium))
                    .foregroundStyle(selected ? AppTheme.green : AppTheme.mutedDim)
                    .lineLimit(1)
                    .minimumScaleFactor(0.78)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(section.title)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private var icon: some View {
        ZStack {
            if selected {
                Capsule()
                    .fill(AppTheme.green.opacity(0.14))
                    .frame(width: 46, height: 27)
            }
            Image(systemName: section.icon)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(selected ? AppTheme.green : AppTheme.mutedDim)
        }
        .frame(height: 27)
    }
}

struct SplashView: View {
    @ObservedObject var model: WebShellModel
    @State private var appeared = false

    var body: some View {
        GeometryReader { proxy in
            ScrollView {
                VStack(spacing: 18) {
                    Spacer(minLength: 24)

                    Image("Logo")
                        .resizable()
                        .interpolation(.high)
                        .frame(width: 92, height: 92)
                        .clipShape(RoundedRectangle(cornerRadius: 23, style: .continuous))
                        .shadow(color: .black.opacity(0.25), radius: 18, y: 6)
                        .scaleEffect(appeared ? 1 : 0.92)
                        .opacity(appeared ? 1 : 0)

                    VStack(spacing: 5) {
                        Text("ChessCoach")
                            .font(AppTheme.manrope(27, .semiBold))
                            .foregroundStyle(AppTheme.text)
                        Text("Analyse · entraînement · Chess.com")
                            .font(AppTheme.manrope(12, .medium))
                            .foregroundStyle(AppTheme.muted)
                    }

                    if let error = model.bootError {
                        VStack(spacing: 12) {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .font(.system(size: 22, weight: .semibold))
                                .foregroundStyle(AppTheme.amber)
                            Text(error)
                                .font(AppTheme.manrope(11.5, .medium))
                                .foregroundStyle(AppTheme.muted)
                                .multilineTextAlignment(.center)
                                .lineSpacing(3)
                            Button {
                                model.retryBoot()
                            } label: {
                                Text("Réessayer")
                                    .font(AppTheme.manrope(12.5, .bold))
                                    .foregroundStyle(AppTheme.background)
                                    .padding(.horizontal, 20)
                                    .frame(height: 34)
                                    .background(Capsule().fill(AppTheme.green))
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(16)
                        .frame(maxWidth: 340)
                        .background(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .fill(AppTheme.panel.opacity(0.92))
                        )
                        .overlay(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .stroke(AppTheme.line.opacity(0.8), lineWidth: 0.5)
                        )
                        .padding(.top, 6)
                        .padding(.horizontal, 24)
                    } else {
                        ProgressView()
                            .progressViewStyle(.circular)
                            .tint(AppTheme.green)
                            .scaleEffect(1.1)
                            .padding(.top, 8)
                        Text("Préparation du moteur local…")
                            .font(AppTheme.manrope(11.5, .medium))
                            .foregroundStyle(AppTheme.mutedDim)
                    }

                    Spacer(minLength: 24)
                }
                .frame(minHeight: proxy.size.height)
                .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background {
            AppTheme.background
                .ignoresSafeArea()
        }
        .onAppear {
            withAnimation(.easeOut(duration: 0.55)) {
                appeared = true
            }
        }
    }
}

struct LoadErrorView: View {
    let message: String
    let retry: () -> Void

    var body: some View {
        ZStack {
            AppTheme.background.opacity(0.94).ignoresSafeArea()
            VStack(spacing: 12) {
                Image(systemName: "wifi.exclamationmark")
                    .font(.system(size: 26, weight: .semibold))
                    .foregroundStyle(AppTheme.amber)
                Text("Chargement interrompu")
                    .font(AppTheme.manrope(16, .bold))
                    .foregroundStyle(AppTheme.text)
                Text(message)
                    .font(AppTheme.manrope(11.5, .medium))
                    .foregroundStyle(AppTheme.muted)
                    .multilineTextAlignment(.center)
                    .lineSpacing(3)
                Button(action: retry) {
                    Text("Recharger")
                        .font(AppTheme.manrope(12.5, .bold))
                        .foregroundStyle(AppTheme.background)
                        .padding(.horizontal, 20)
                        .frame(height: 34)
                        .background(Capsule().fill(AppTheme.green))
                }
                .buttonStyle(.plain)
                .padding(.top, 2)
            }
            .padding(22)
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
    }
}
