import Foundation
import Network
import Observation

/// Remembers the server, picks the address that works right now, and keeps the phone signed in.
@MainActor @Observable
final class Connection {
    enum Screen { case connect, opening, unreachable, open }

    private(set) var screen = Screen.opening
    private(set) var server: Server?
    private(set) var current: URL?
    var showsServer = false

    @ObservationIgnored let player = Player()
    @ObservationIgnored private let network = NWPathMonitor()
    @ObservationIgnored private var isRechecking = false

    init() {
        server = UserDefaults.standard.data(forKey: "server").flatMap { try? JSONDecoder().decode(Server.self, from: $0) }
        player.onSignInChanged = { SignIn.token = $0 }
        player.onFailed = { [weak self] in self?.screen = .unreachable }
        player.onOpenServer = { [weak self] in self?.showsServer = true }
        network.pathUpdateHandler = { [weak self] _ in Task { @MainActor in await self?.recheck() } }
        network.start(queue: .main)
    }

    func open() async {
        guard let server else { screen = .connect; return }
        if screen != .open { screen = .opening }
        guard let address = await bestAddress(of: server) else { screen = .unreachable; return }
        current = address
        await player.load(address, token: SignIn.token)
        screen = .open
    }

    /// After leaving or coming home, move to another address, but only if the current one stopped working.
    func recheck() async {
        guard !isRechecking, let server, let current, screen == .open || screen == .unreachable else { return }
        isRechecking = true
        defer { isRechecking = false }
        if screen == .open {
            for attempt in 0..<2 {
                if await API.status(of: current)?.serverId == server.id { return }
                if attempt == 0 { try? await Task.sleep(for: .seconds(2)) }
            }
            // Keep showing the page: songs already loaded can go on playing.
            guard await bestAddress(of: server) != nil else { return }
        }
        await open()
    }

    /// Connect to the server in a scanned code, or at a typed address.
    func connect(to link: ServerLink) async throws {
        guard let status = await API.status(of: link.address, timeout: 8) else {
            throw Problem("No Musync was found at that address. Check that this device is on the same Wi-Fi, or that Tailscale is on.")
        }
        guard let id = status.serverId else { throw Problem("This Musync is too old for the app. Update it on your NAS first.") }
        let isSameServer = server?.id == id
        if let code = link.code { SignIn.token = try await API.useCode(code, at: link.address) }
        else if !isSameServer { SignIn.token = nil }
        var addresses = isSameServer ? server?.addresses ?? [] : []
        if !addresses.contains(link.address) { addresses.append(link.address) }
        save(Server(id: id, addresses: addresses))
        await open()
    }

    /// Add another way to reach the same server.
    func add(_ link: ServerLink) async throws {
        guard let server else { return }
        guard let status = await API.status(of: link.address, timeout: 8) else {
            throw Problem("No Musync was found at that address. For a Tailscale address, turn Tailscale on first.")
        }
        guard status.serverId == server.id else { throw Problem("That address belongs to a different Musync.") }
        if !server.addresses.contains(link.address) { save(Server(id: server.id, addresses: server.addresses + [link.address])) }
    }

    func remove(_ address: URL) async {
        guard let server, server.addresses.count > 1 else { return }
        save(Server(id: server.id, addresses: server.addresses.filter { $0 != address }))
        if address == current { await open() }
    }

    func forget() async {
        showsServer = false
        SignIn.token = nil
        UserDefaults.standard.removeObject(forKey: "server")
        server = nil
        current = nil
        screen = .connect
        await player.clear()
    }

    private func save(_ server: Server) {
        self.server = server
        UserDefaults.standard.set(try? JSONEncoder().encode(server), forKey: "server")
    }

    /// Only an address that answers with this server's ID is used, so the sign-in is not sent to someone else's Musync.
    private func bestAddress(of server: Server) async -> URL? {
        await withTaskGroup(of: URL?.self) { group in
            for address in server.addresses {
                group.addTask { await API.status(of: address)?.serverId == server.id ? address : nil }
            }
            var working: [URL] = []
            for await address in group { if let address { working.append(address) } }
            return working.min { $0.preference < $1.preference }
        }
    }
}
