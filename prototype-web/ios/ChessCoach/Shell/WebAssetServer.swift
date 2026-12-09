import Foundation
import Network

/// A tiny read-only HTTP/1.1 server bound to the loopback interface.
///
/// WKWebView cannot run Web Workers, fetch WASM with streaming, or use ES
/// modules reliably from `file://`. The validated web bundle is therefore
/// served from a fixed port. The fixed origin is also what keeps the
/// application's `localStorage` alive between launches.
///
/// The server only answers `GET` and `HEAD`, only serves files below its root,
/// and never lists a directory.
final class WebAssetServer {
    static let port: UInt16 = 41_783

    enum ServerError: LocalizedError {
        case portUnavailable
        case stoppedBeforeReady

        var errorDescription: String? {
            switch self {
            case .portUnavailable:
                return "Le port local 41783 est déjà utilisé. Fermez l'application qui l'occupe, puis réessayez."
            case .stoppedBeforeReady:
                return "Le serveur local n'a pas pu démarrer."
            }
        }
    }

    let root: URL
    var origin: URL { URL(string: "http://127.0.0.1:\(Self.port)/")! }

    private let queue = DispatchQueue(label: "com.chesscoach.webassets", qos: .userInitiated)
    private var listener: NWListener?
    private var connections: [ObjectIdentifier: NWConnection] = [:]

    init(root: URL) {
        self.root = root.standardizedFileURL
    }

    func start() async throws {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            queue.async { [weak self] in
                guard let self else {
                    continuation.resume(throwing: ServerError.stoppedBeforeReady)
                    return
                }

                guard let port = NWEndpoint.Port(rawValue: Self.port) else {
                    continuation.resume(throwing: ServerError.portUnavailable)
                    return
                }

                let parameters = NWParameters.tcp
                parameters.allowLocalEndpointReuse = true
                parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: port)

                let listener: NWListener
                do {
                    listener = try NWListener(using: parameters)
                } catch {
                    continuation.resume(throwing: Self.friendly(error))
                    return
                }

                var didResume = false
                listener.stateUpdateHandler = { [weak self] state in
                    switch state {
                    case .ready:
                        if !didResume {
                            didResume = true
                            continuation.resume()
                        }
                    case .failed(let error):
                        if !didResume {
                            didResume = true
                            continuation.resume(throwing: Self.friendly(error))
                        }
                        self?.stopOnQueue()
                    case .waiting(let error):
                        if !didResume {
                            didResume = true
                            continuation.resume(throwing: Self.friendly(error))
                        }
                        self?.stopOnQueue()
                    case .cancelled:
                        if !didResume {
                            didResume = true
                            continuation.resume(throwing: ServerError.stoppedBeforeReady)
                        }
                    default:
                        break
                    }
                }
                listener.newConnectionHandler = { [weak self] connection in
                    self?.accept(connection)
                }

                self.listener = listener
                listener.start(queue: self.queue)
            }
        }
    }

    func stop() {
        queue.async { [weak self] in
            self?.stopOnQueue()
        }
    }

    // MARK: - Connections

    private func accept(_ connection: NWConnection) {
        connections[ObjectIdentifier(connection)] = connection
        connection.stateUpdateHandler = { [weak self] state in
            switch state {
            case .failed, .cancelled:
                self?.close(connection)
            default:
                break
            }
        }
        connection.start(queue: queue)
        receiveRequest(on: connection, buffer: Data())
    }

    private func receiveRequest(on connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 64 * 1024) { [weak self] content, _, isComplete, error in
            guard let self else { return }

            var buffer = buffer
            if let content {
                buffer.append(content)
            }

            if buffer.count > 128 * 1024 {
                self.sendError(status: "431 Request Header Fields Too Large", on: connection)
                return
            }

            if let headerEnd = buffer.range(of: Data("\r\n\r\n".utf8)) {
                let header = buffer.subdata(in: 0..<headerEnd.lowerBound)
                self.handle(header: header, on: connection)
                return
            }

            if isComplete || error != nil {
                self.close(connection)
                return
            }

            self.receiveRequest(on: connection, buffer: buffer)
        }
    }

    private func handle(header: Data, on connection: NWConnection) {
        guard let text = String(data: header, encoding: .utf8) else {
            sendError(status: "400 Bad Request", on: connection)
            return
        }
        let lines = text.components(separatedBy: "\r\n")
        guard let requestLine = lines.first else {
            sendError(status: "400 Bad Request", on: connection)
            return
        }
        let parts = requestLine.split(separator: " ", omittingEmptySubsequences: true)
        guard parts.count >= 2 else {
            sendError(status: "400 Bad Request", on: connection)
            return
        }

        let method = String(parts[0]).uppercased()
        guard method == "GET" || method == "HEAD" else {
            sendError(status: "405 Method Not Allowed", on: connection, extraHeaders: ["Allow": "GET, HEAD"])
            return
        }

        var target = String(parts[1])
        if let query = target.firstIndex(of: "?") {
            target = String(target[..<query])
        }
        if let fragment = target.firstIndex(of: "#") {
            target = String(target[..<fragment])
        }
        guard target.hasPrefix("/"), let decoded = target.removingPercentEncoding else {
            sendError(status: "400 Bad Request", on: connection)
            return
        }

        let relative = String(decoded.dropFirst())
        var fileURL = relative.isEmpty
            ? root.appendingPathComponent("index.html", isDirectory: false)
            : root.appendingPathComponent(relative, isDirectory: false)
        fileURL = fileURL.standardizedFileURL

        let rootPath = root.path.hasSuffix("/") ? root.path : root.path + "/"
        guard fileURL.path == root.path || fileURL.path.hasPrefix(rootPath) else {
            sendError(status: "403 Forbidden", on: connection)
            return
        }

        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: fileURL.path, isDirectory: &isDirectory),
              !isDirectory.boolValue else {
            sendError(status: "404 Not Found", on: connection)
            return
        }

        sendFile(fileURL, method: method, on: connection)
    }

    private func sendFile(_ fileURL: URL, method: String, on connection: NWConnection) {
        let manager = FileManager.default
        guard let attributes = try? manager.attributesOfItem(atPath: fileURL.path),
              let size = (attributes[.size] as? NSNumber)?.uint64Value,
              let handle = try? FileHandle(forReadingFrom: fileURL) else {
            sendError(status: "404 Not Found", on: connection)
            return
        }

        let mime = Self.mimeType(for: fileURL.pathExtension)
        var head = "HTTP/1.1 200 OK\r\n"
        head += "Content-Type: \(mime)\r\n"
        head += "Content-Length: \(size)\r\n"
        head += "Cache-Control: no-cache\r\n"
        head += "X-Content-Type-Options: nosniff\r\n"
        head += "Connection: close\r\n\r\n"

        connection.send(content: Data(head.utf8), completion: .contentProcessed { [weak self] error in
            guard let self else { return }
            if error != nil || method == "HEAD" || size == 0 {
                try? handle.close()
                self.close(connection)
                return
            }
            self.sendNextChunk(from: handle, on: connection)
        })
    }

    private func sendNextChunk(from handle: FileHandle, on connection: NWConnection) {
        let chunk: Data
        do {
            chunk = try handle.read(upToCount: 512 * 1024) ?? Data()
        } catch {
            try? handle.close()
            close(connection)
            return
        }

        if chunk.isEmpty {
            try? handle.close()
            close(connection)
            return
        }

        connection.send(content: chunk, completion: .contentProcessed { [weak self] error in
            guard let self else { return }
            if error != nil {
                try? handle.close()
                self.close(connection)
                return
            }
            self.sendNextChunk(from: handle, on: connection)
        })
    }

    private func sendError(status: String, on connection: NWConnection, extraHeaders: [String: String] = [:]) {
        let body = Data((status + "\n").utf8)
        var head = "HTTP/1.1 \(status)\r\n"
        head += "Content-Type: text/plain; charset=utf-8\r\n"
        head += "Content-Length: \(body.count)\r\n"
        head += "Cache-Control: no-store\r\n"
        head += "Connection: close\r\n"
        for (key, value) in extraHeaders {
            head += "\(key): \(value)\r\n"
        }
        head += "\r\n"

        var response = Data(head.utf8)
        response.append(body)
        connection.send(content: response, completion: .contentProcessed { [weak self] _ in
            self?.close(connection)
        })
    }

    private func close(_ connection: NWConnection) {
        connections.removeValue(forKey: ObjectIdentifier(connection))
        connection.cancel()
    }

    private func stopOnQueue() {
        listener?.stateUpdateHandler = nil
        listener?.newConnectionHandler = nil
        listener?.cancel()
        listener = nil
        let active = Array(connections.values)
        connections.removeAll()
        for connection in active {
            connection.stateUpdateHandler = nil
            connection.cancel()
        }
    }

    private static func friendly(_ error: Error) -> Error {
        if let nwError = error as? NWError, case .posix(let code) = nwError, code == .EADDRINUSE {
            return ServerError.portUnavailable
        }
        return error
    }

    private static func mimeType(for extensionName: String) -> String {
        switch extensionName.lowercased() {
        case "html", "htm":
            return "text/html; charset=utf-8"
        case "js", "mjs":
            return "text/javascript; charset=utf-8"
        case "css":
            return "text/css; charset=utf-8"
        case "json", "map":
            return "application/json; charset=utf-8"
        case "wasm":
            return "application/wasm"
        case "onnx":
            return "application/octet-stream"
        case "png":
            return "image/png"
        case "jpg", "jpeg":
            return "image/jpeg"
        case "webp":
            return "image/webp"
        case "gif":
            return "image/gif"
        case "svg":
            return "image/svg+xml"
        case "ico":
            return "image/x-icon"
        case "woff2":
            return "font/woff2"
        case "woff":
            return "font/woff"
        case "ttf":
            return "font/ttf"
        case "txt", "md":
            return "text/plain; charset=utf-8"
        default:
            return "application/octet-stream"
        }
    }
}
