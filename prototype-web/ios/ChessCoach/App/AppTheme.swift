import SwiftUI

/// Palette and typography shared by the native iOS chrome. Values mirror the
/// web application's design tokens (`index.css`) so the shell and the embedded
/// screens feel like one app.
enum AppTheme {
    static let background = Color(red: 8 / 255, green: 12 / 255, blue: 15 / 255)
    static let backgroundSoft = Color(red: 11 / 255, green: 17 / 255, blue: 21 / 255)
    static let panel = Color(red: 15 / 255, green: 21 / 255, blue: 26 / 255)
    static let panelRaised = Color(red: 19 / 255, green: 27 / 255, blue: 33 / 255)
    static let line = Color(red: 32 / 255, green: 42 / 255, blue: 49 / 255)
    static let text = Color(red: 237 / 255, green: 242 / 255, blue: 239 / 255)
    static let muted = Color(red: 145 / 255, green: 160 / 255, blue: 154 / 255)
    static let mutedDim = Color(red: 138 / 255, green: 156 / 255, blue: 146 / 255)
    static let green = Color(red: 101 / 255, green: 230 / 255, blue: 164 / 255)
    static let greenDeep = Color(red: 27 / 255, green: 125 / 255, blue: 85 / 255)
    static let amber = Color(red: 245 / 255, green: 185 / 255, blue: 96 / 255)
    static let red = Color(red: 255 / 255, green: 122 / 255, blue: 118 / 255)

    static func manrope(_ size: CGFloat, _ weight: ManropeWeight = .regular) -> Font {
        .custom(weight.rawValue, size: size)
    }

    enum ManropeWeight: String {
        case regular = "Manrope-Regular"
        case medium = "Manrope-Medium"
        case semiBold = "Manrope-SemiBold"
        case bold = "Manrope-Bold"
        case extraBold = "Manrope-ExtraBold"
    }
}

enum AppSection: String, CaseIterable, Identifiable {
    case analyse
    case chesscom
    case moteurs
    case entrainement

    var id: String { rawValue }

    var title: String {
        switch self {
        case .analyse: return "Analyse"
        case .chesscom: return "Chess.com"
        case .moteurs: return "Moteurs"
        case .entrainement: return "Entraînement"
        }
    }

    var icon: String {
        switch self {
        case .analyse: return "magnifyingglass"
        case .chesscom: return "crown.fill"
        case .moteurs: return "cpu"
        case .entrainement: return "target"
        }
    }
}

enum OverlayKind: String {
    case settings
    case guide
    case fen

    var title: String {
        switch self {
        case .settings: return "Préférences"
        case .guide: return "Guide"
        case .fen: return "Éditeur FEN"
        }
    }
}
