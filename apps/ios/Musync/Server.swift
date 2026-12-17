import Foundation

/// What the app knows about the Musync server it belongs to.
struct Server: Codable, Equatable {
    var id: String
    /// The same server can have one address at home and another through Tailscale.
    var addresses: [URL]
}

struct Problem: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

/// The QR code's link, or an address typed by hand.
struct ServerLink {
    let address: URL
    let code: String?

    init?(_ input: String) {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, let parts = URLComponents(string: text.contains("://") ? text : "http://\(text)"),
              let scheme = parts.scheme?.lowercased(), ["http", "https"].contains(scheme), let host = parts.host, !host.isEmpty else { return nil }
        var origin = URLComponents()
        origin.scheme = scheme
        origin.host = host
        origin.port = parts.port
        guard let address = origin.url else { return nil }
        self.address = address
        let prefix = "connect="
        code = parts.fragment.flatMap { $0.hasPrefix(prefix) ? String($0.dropFirst(prefix.count)) : nil }
    }
}

extension URL {
    /// Addresses that also work away from home come first, so leaving the house does not interrupt the music.
    var preference: Int {
        if scheme == "https" { return 0 }
        let numbers = (host() ?? "").split(separator: ".").compactMap { Int($0) }
        let isTailscale = numbers.count == 4 && numbers[0] == 100 && (64...127).contains(numbers[1])
        return isTailscale || host()?.hasSuffix(".ts.net") == true ? 1 : 2
    }
}

/// The few requests the app makes itself. Everything else happens in the Musync page.
enum API {
    static let cookieName = "musync_session"

    struct Status: Decodable { let app: String; let serverId: String? }
    private struct Failure: Decodable { let message: String? }

    private static let session: URLSession = {
        let settings = URLSessionConfiguration.ephemeral
        settings.httpShouldSetCookies = false
        settings.httpCookieAcceptPolicy = .never
        settings.waitsForConnectivity = false
        return URLSession(configuration: settings)
    }()

    static func status(of address: URL, timeout: TimeInterval = 4) async -> Status? {
        let request = URLRequest(url: address.appending(path: "api/status"), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        guard let (data, response) = try? await session.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200,
              let status = try? JSONDecoder().decode(Status.self, from: data), status.app == "musync" else { return nil }
        return status
    }

    /// Trade a one-time code for a sign-in that lasts.
    static func useCode(_ code: String, at address: URL) async throws -> String {
        var request = URLRequest(url: address.appending(path: "api/phone-code/use"), timeoutInterval: 15)
        request.httpMethod = "POST"
        request.setValue("1", forHTTPHeaderField: "X-Musync")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(["code": code])
        let data: Data, response: URLResponse
        do { (data, response) = try await session.data(for: request) } catch { throw Problem("Musync could not be reached. Check your connection.") }
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw Problem((try? JSONDecoder().decode(Failure.self, from: data))?.message ?? "Musync could not sign this device in.")
        }
        let headers = http.allHeaderFields as? [String: String] ?? [:]
        guard let cookie = HTTPCookie.cookies(withResponseHeaderFields: headers, for: address).first(where: { $0.name == cookieName }) else {
            throw Problem("Musync could not sign this device in.")
        }
        return cookie.value
    }
}
