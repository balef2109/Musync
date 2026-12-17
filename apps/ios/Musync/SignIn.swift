import Foundation
import Security

/// The sign-in, kept in the phone's Keychain and never in a backup.
enum SignIn {
    private static let query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "musync", kSecAttrAccount: "session"]

    static var token: String? {
        get {
            var result: CFTypeRef?
            let status = SecItemCopyMatching(query.merging([kSecReturnData: true]) { $1 } as CFDictionary, &result)
            return status == errSecSuccess ? (result as? Data).flatMap { String(data: $0, encoding: .utf8) } : nil
        }
        set {
            guard newValue != token else { return }
            SecItemDelete(query as CFDictionary)
            guard let data = newValue?.data(using: .utf8) else { return }
            // Readable while locked, because the music may need it in a pocket.
            SecItemAdd(query.merging([kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 } as CFDictionary, nil)
        }
    }
}
