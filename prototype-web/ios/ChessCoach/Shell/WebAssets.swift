import Foundation

/// Locates the production web bundle copied into the application by
/// `ios/scripts/prepare-web.ps1` (or `.sh`). XcodeGen adds `ChessCoach/Web`
/// as a folder reference, so the whole directory is copied to the bundle root.
enum WebAssets {
    static let folderName = "Web"

    static var rootURL: URL? {
        var candidates: [URL] = []
        if let resourceURL = Bundle.main.resourceURL {
            candidates.append(resourceURL.appendingPathComponent(folderName, isDirectory: true))
        }
        candidates.append(Bundle.main.bundleURL.appendingPathComponent(folderName, isDirectory: true))

        let manager = FileManager.default
        for candidate in candidates {
            var isDirectory: ObjCBool = false
            guard manager.fileExists(atPath: candidate.path, isDirectory: &isDirectory), isDirectory.boolValue else {
                continue
            }
            let index = candidate.appendingPathComponent("index.html", isDirectory: false)
            if manager.fileExists(atPath: index.path) {
                return candidate
            }
        }
        return nil
    }
}
