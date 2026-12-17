import AVFoundation
import SwiftUI
import WebKit

/// The Musync page, with what a browser would otherwise provide: sign-in, questions, downloads and background sound.
@MainActor
final class Player: NSObject {
    let webView: WKWebView
    var onSignInChanged: (String?) -> Void = { _ in }
    var onFailed: () -> Void = {}
    var onOpenServer: () -> Void = {}

    private var address: URL?
    private var hasLoaded = false
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var cookies: WKHTTPCookieStore { webView.configuration.websiteDataStore.httpCookieStore }

    override init() {
        let settings = WKWebViewConfiguration()
        settings.allowsInlineMediaPlayback = true
        settings.mediaTypesRequiringUserActionForPlayback = []
        // Musync shows its app settings when it sees this name.
        settings.applicationNameForUserAgent = "MusyncApp/1.0"
        webView = WKWebView(frame: .zero, configuration: settings)
        super.init()
        webView.isOpaque = false
        webView.backgroundColor = UIColor(Color.background)
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsBackForwardNavigationGestures = true
        webView.navigationDelegate = self
        webView.uiDelegate = self
        cookies.add(self)
        try? AVAudioSession.sharedInstance().setCategory(.playback)
    }

    func load(_ address: URL, token: String?) async {
        self.address = address
        hasLoaded = false
        if let token, let host = address.host() {
            var properties: [HTTPCookiePropertyKey: Any] = [
                .name: API.cookieName, .value: token, .domain: host, .path: "/",
                .expires: Date.now.addingTimeInterval(90 * 24 * 60 * 60), HTTPCookiePropertyKey("HttpOnly"): "TRUE", .sameSitePolicy: "lax",
            ]
            if address.scheme == "https" { properties[.secure] = "TRUE" }
            if let cookie = HTTPCookie(properties: properties) { await cookies.setCookie(cookie) }
        } else {
            await removeSignIn()
        }
        webView.load(URLRequest(url: address))
    }

    func clear() async {
        address = nil
        hasLoaded = false
        webView.loadHTMLString("", baseURL: nil)
        await WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
    }

    private func removeSignIn() async {
        for cookie in await cookies.allCookies() where cookie.name == API.cookieName { await cookies.deleteCookie(cookie) }
    }

    /// Keep a sign-in or sign-out made on the page, so it also counts at the server's other addresses.
    private func readSignIn() async {
        guard hasLoaded, let host = address?.host() else { return }
        let token = await cookies.allCookies().first { $0.name == API.cookieName && $0.domain == host }?.value
        guard hasLoaded, host == address?.host() else { return }
        onSignInChanged(token)
    }

    private func isMusync(_ url: URL) -> Bool {
        url.scheme == "blob" || url.scheme == "about" || (url.scheme == address?.scheme && url.host() == address?.host() && url.port == address?.port)
    }

    private func present(_ controller: UIViewController) -> Bool {
        guard var top = webView.window?.rootViewController else { return false }
        while let next = top.presentedViewController { top = next }
        controller.popoverPresentationController?.sourceView = webView
        // On an iPad, sharing opens in a bubble that needs a place to point at.
        controller.popoverPresentationController?.sourceRect = CGRect(x: webView.bounds.midX, y: webView.bounds.midY, width: 1, height: 1)
        controller.popoverPresentationController?.permittedArrowDirections = []
        top.present(controller, animated: true)
        return true
    }
}

extension Player: WKHTTPCookieStoreObserver {
    func cookiesDidChange(in cookieStore: WKHTTPCookieStore) { Task { await readSignIn() } }
}

extension Player: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if url.scheme == "musync-app" { onOpenServer(); return .cancel }
        if action.shouldPerformDownload { return .download }
        if isMusync(url) { return .allow }
        if action.navigationType == .linkActivated { await UIApplication.shared.open(url) }
        return .cancel
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        hasLoaded = address != nil
        Task { await readSignIn() }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // Links handed to another app and downloads end this way too.
        let code = (error as NSError).code
        if code != NSURLErrorCancelled && code != 102 { onFailed() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
}

extension Player: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, ["http", "https"].contains(url.scheme) { UIApplication.shared.open(url) }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        if !present(alert) { completionHandler(false) }
    }
}

extension Player: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appending(path: suggestedFilename.replacingOccurrences(of: "/", with: "-"))
        downloads[ObjectIdentifier(download)] = file
        return file
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        share.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        _ = present(share)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file = downloads.removeValue(forKey: ObjectIdentifier(download)) { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
    }
}

struct PlayerView: UIViewRepresentable {
    let player: Player
    func makeUIView(context: Context) -> WKWebView { player.webView }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
