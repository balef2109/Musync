import Foundation

/// Looks for Musync on the phone's Wi-Fi by asking each nearby address. Runs only when the person asks for it.
enum Finder {
    static func findServers() async -> [URL] {
        guard let own = wifiAddress() else { return [] }
        let parts = own.split(separator: ".")
        guard parts.count == 4 else { return [] }
        let candidates = (1...254).compactMap { URL(string: "http://\(parts[0]).\(parts[1]).\(parts[2]).\($0):3737") }
        return await withTaskGroup(of: URL?.self) { group in
            var waiting = candidates.makeIterator()
            var found: [URL] = []
            func addNext() {
                guard let address = waiting.next() else { return }
                group.addTask { await API.status(of: address, timeout: 2.5) == nil ? nil : address }
            }
            for _ in 0..<40 { addNext() }
            for await address in group {
                if let address { found.append(address) }
                addNext()
            }
            return found
        }
    }

    private static func wifiAddress() -> String? {
        var list: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&list) == 0 else { return nil }
        defer { freeifaddrs(list) }
        for entry in sequence(first: list, next: { $0?.pointee.ifa_next }) {
            guard let interface = entry?.pointee, let address = interface.ifa_addr, address.pointee.sa_family == UInt8(AF_INET), String(cString: interface.ifa_name) == "en0" else { continue }
            var name = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            if getnameinfo(address, socklen_t(address.pointee.sa_len), &name, socklen_t(name.count), nil, 0, NI_NUMERICHOST) == 0 { return String(cString: name) }
        }
        return nil
    }
}
