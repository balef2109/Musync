package app.musync.companion

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.net.Uri
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JsResult
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONObject
import kotlin.coroutines.resume

/** The Musync page, with what a browser would otherwise provide: sign-in, questions, files and background sound.
 *  It belongs to the app and not to a screen, so the music outlives the window. */
class Player(private val app: Context, scope: CoroutineScope, val downloads: Downloads) {
    var onSignInChanged: (String?) -> Unit = {}
    var onFailed: () -> Unit = {}
    var onOpenServer: () -> Unit = {}
    /** Opens the phone's file picker, for Import music. */
    var onChooseFiles: ((types: Array<String>, several: Boolean, done: (Array<Uri>?) -> Unit) -> Unit)? = null

    private val context = MutableContextWrapper(app)
    private val cookies = CookieManager.getInstance()
    private val files = FileSaver(app, scope)
    private val script = app.assets.open("bridge.js").bufferedReader().use { it.readText() }
    private var address: String? = null
    private var hasLoaded = false
    private var hasFailed = false
    private var page: JavaScriptReplyProxy? = null
    private var installed: ScriptHandler? = null
    /** The page is the copy kept for listening with no connection. */
    @Volatile var isOffline = false; private set

    var webView by mutableStateOf(makeWebView()); private set

    init {
        Playback.onAction = { action, seconds -> act(action, seconds) }
        downloads.onStatus = { status -> page?.postMessage(status.toString()) }
    }

    /** Windows such as a question or a list of choices need the screen they open on. */
    fun attach(activity: Activity) { context.baseContext = activity }
    fun detach(activity: Activity) { if (context.baseContext === activity) context.baseContext = app; saveSignIn() }

    suspend fun load(address: String, token: String?, offline: Boolean = false) {
        this.address = address
        isOffline = offline
        hasLoaded = false
        hasFailed = false
        Playback.reset()
        setCookie(address, if (token == null) "${Api.COOKIE}=; Max-Age=0; Path=/" else
            "${Api.COOKIE}=$token; Max-Age=${90 * 24 * 60 * 60}; Path=/; HttpOnly; SameSite=Lax" + if (address.startsWith("https")) "; Secure" else "")
        connectPage(address)
        webView.loadUrl("$address/")
    }

    fun clear() {
        downloads.clear()
        isOffline = false
        address = null
        hasLoaded = false
        Playback.reset()
        webView.loadUrl("about:blank")
        webView.clearCache(true)
        cookies.removeAllCookies(null)
        WebStorage.getInstance().deleteAllData()
    }

    fun goBack(): Boolean = webView.canGoBack().also { if (it) webView.goBack() }

    /** Keep a sign-in or sign-out made on the page, so it also counts at the server's other addresses. */
    fun saveSignIn() {
        val address = address ?: return
        if (!hasLoaded) return
        onSignInChanged(Api.readCookie(cookies.getCookie(address)))
        cookies.flush()
    }

    private suspend fun setCookie(address: String, value: String) = suspendCancellableCoroutine { done -> cookies.setCookie(address, value) { done.resume(Unit) } }

    /** Only the Musync page itself can talk to the app. */
    private fun connectPage(address: String) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        installed?.remove()
        if (installed != null) WebViewCompat.removeWebMessageListener(webView, "MusyncApp")
        WebViewCompat.addWebMessageListener(webView, "MusyncApp", setOf(address)) { _, message, _, isMainFrame, reply ->
            val text = message.data
            if (isMainFrame && text != null) { page = reply; receive(JSONObject(text)) }
        }
        installed = WebViewCompat.addDocumentStartJavaScript(webView, script, setOf(address))
    }

    private fun receive(message: JSONObject) {
        val type = message.getString("type")
        when {
            type == "song" -> Playback.setSong(app, Song(message.getString("title"), message.getString("artist"), message.getString("album"), message.getString("artwork")), address)
            type == "state" -> Playback.setPlaying(app, message.getBoolean("playing"))
            type == "position" -> Playback.setPosition((message.getDouble("position") * 1000).toLong(), (message.getDouble("duration") * 1000).toLong())
            type.startsWith("file-") -> files.receive(message)
            type.startsWith("downloads-") -> downloads.receive(message, address.takeUnless { isOffline })
        }
    }

    private fun act(action: String, seconds: Double?) {
        page?.postMessage(JSONObject().put("action", action).apply { if (seconds != null) put("seekTime", seconds) }.toString())
    }

    private fun isMusync(url: Uri): Boolean {
        val own = address?.toUri() ?: return false
        return url.scheme == own.scheme && url.host == own.host && url.port == own.port
    }

    private fun openElsewhere(url: Uri) {
        if (url.scheme != "http" && url.scheme != "https") return
        try { app.startActivity(Intent(Intent.ACTION_VIEW, url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: ActivityNotFoundException) {}
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun makeWebView() = WebView(context).apply {
        layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setBackgroundColor(app.getColor(R.color.background))
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        // Musync shows its app settings when it sees this name.
        settings.userAgentString += " MusyncApp/1.0"
        // Android would otherwise end the page first when it needs memory, and the music with it.
        setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        // The screen already keeps the page clear of the clock, the navigation bar and the keyboard.
        ViewCompat.setOnApplyWindowInsetsListener(this) { _, _ -> WindowInsetsCompat.CONSUMED }
        webViewClient = Pages()
        webChromeClient = Questions()
    }

    private inner class Pages : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            if (isMusync(request.url)) downloads.intercept(request, isOffline) else null

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (isMusync(url)) return false
            if (url.scheme == "musync-app") onOpenServer()
            else if (request.isForMainFrame && request.hasGesture()) openElsewhere(url)
            return true
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (hasFailed || address == null || !isMusync(url.toUri())) return
            // Back should not lead to a page at an address used before.
            if (!hasLoaded) view.clearHistory()
            hasLoaded = true
            saveSignIn()
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame && address != null) { hasFailed = true; onFailed() }
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            (view.parent as? ViewGroup)?.removeView(view)
            view.destroy()
            installed = null
            page = null
            Playback.reset()
            webView = makeWebView()
            address?.let { connectPage(it); hasLoaded = false; webView.loadUrl("$it/") }
            return true
        }
    }

    private inner class Questions : WebChromeClient() {
        override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult): Boolean {
            if (context.baseContext !is Activity) { result.cancel(); return true }
            AlertDialog.Builder(context.baseContext).setMessage(message)
                .setPositiveButton("OK") { _, _ -> result.confirm() }
                .setNegativeButton("Cancel") { _, _ -> result.cancel() }
                .setOnCancelListener { result.cancel() }.show()
            return true
        }

        override fun onShowFileChooser(view: WebView, done: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            val choose = onChooseFiles ?: return false
            // The picker knows file types, not endings such as ".mp3".
            val types = params.acceptTypes.flatMap { it.split(",") }.map { it.trim() }.filter { "/" in it }.ifEmpty { listOf("*/*") }
            choose(types.toTypedArray(), params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) { done.onReceiveValue(it) }
            return true
        }
    }
}
