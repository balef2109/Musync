package app.musync.companion

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import androidx.core.content.edit
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FilterInputStream
import java.io.InputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/** A song in the Downloads playlist, with the paths the page gave for it. */
data class Wanted(val id: String, val stream: String, val cover: String)

/**
 * Keeps the songs of the Downloads playlist in the app's own folder, which no other app can read.
 * Also keeps a copy of the page and the song list, so the app can open with no connection.
 * The settings are used on the main thread; the files are read from the web view's own threads too.
 */
class Downloads(context: Context, private val scope: CoroutineScope) {
    var onStatus: (JSONObject) -> Unit = {}

    private val store = context.getSharedPreferences("musync-downloads", Context.MODE_PRIVATE)
    private val network = context.getSystemService(ConnectivityManager::class.java)
    private val root = File(context.filesDir, "offline")
    private val songs = File(root, "songs")
    private val page = File(root, "page")
    private val api = File(root, "api")
    private var job: Job? = null
    private var pageJob: Job? = null

    /** The server and person the saved files belong to. Another one starts over. */
    var serverId: String? = null
    @Volatile private var saved: Map<String, SavedSong> = readSaved()
    private var current: String? = null
    private var failed = setOf<String>()
    private var waitingForWifi = false
    /** Where the real page is open, to carry on from when Wi-Fi comes back. */
    private var onlineAddress: String? = null

    init {
        network.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(network: Network, abilities: NetworkCapabilities) {
                if (!abilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)) return
                scope.launch { val address = onlineAddress; if (waitingForWifi && isOn && address != null) start(address) }
            }
        })
    }

    private data class SavedSong(val file: String, val mime: String, val bytes: Long)

    private var isOn: Boolean
        get() = store.getBoolean("on", false)
        set(value) = store.edit { putBoolean("on", value) }
    private var mobileData: Boolean
        get() = store.getBoolean("mobile-data", false)
        set(value) = store.edit { putBoolean("mobile-data", value) }
    private var wanted: List<Wanted>
        get() = runCatching {
            val list = JSONArray(store.getString("songs", "[]"))
            List(list.length()) { list.getJSONObject(it).let { song -> Wanted(song.getString("id"), song.getString("stream"), song.optString("cover")) } }
        }.getOrDefault(emptyList())
        set(value) = store.edit { putString("songs", JSONArray(value.map { JSONObject().put("id", it.id).put("stream", it.stream).put("cover", it.cover) }).toString()) }
    private val owner get() = store.getString("owner", null)
    /** The address the saved page came from. Offline, the page opens at it again. */
    val address get() = store.getString("address", null)

    /** True when there is a saved page and song list for this server to open with no connection. */
    // The library is kept for every account, so it can be browsed offline even when no songs are saved.
    fun canOpenOffline(serverId: String) = owner?.substringBefore('|') == serverId && File(page, "index.html").exists() && File(api, "library.json").exists()

    /** A message from the page. `address` is where the page is open, or null when it is the saved copy. */
    fun receive(message: JSONObject, address: String?) {
        when (message.getString("type")) {
            "downloads-switch" -> {
                waitingForWifi = false
                isOn = message.getBoolean("on")
                if (!isOn) { job?.cancel(); deleteAll() }
            }
            "downloads-mobile" -> mobileData = message.getBoolean("on")
            "downloads-list" -> {
                // Offline, the page only shows what is saved, so its list says nothing new.
                if (address == null) { report(offline = true); return }
                val list = message.getJSONArray("songs")
                val songs = List(list.length()) { list.getJSONObject(it).let { song -> Wanted(song.getString("id"), song.getString("stream"), song.optString("cover")) } }
                val person = "$serverId|${message.get("userId")}"
                if (owner != person) {
                    job?.cancel()
                    deleteAll()
                    if (owner != null) isOn = false
                    store.edit { putString("owner", person) }
                }
                wanted = songs
                store.edit { putString("address", address) }
            }
        }
        onlineAddress = address
        if (address != null && isOn) start(address) else report(offline = address == null)
        if (address != null && !isOn) savePageSoon(address)
    }

    /** With saving off, the page and library are still kept, a moment after the last change, so the app opens offline. */
    private fun savePageSoon(address: String) {
        pageJob?.cancel()
        pageJob = scope.launch {
            delay(3_000)
            val cookie = CookieManager.getInstance().getCookie(address)
            withContext(Dispatchers.IO) { runCatching { savePage(address, cookie) } }
        }
    }

    /** Signing out of the app, or forgetting the server. */
    fun clear() {
        job?.cancel()
        pageJob?.cancel()
        deleteAll()
        store.edit { clear() }
    }

    private fun deleteAll() {
        root.deleteRecursively()
        saved = emptyMap()
        failed = emptySet()
        current = null
        waitingForWifi = false
    }

    private fun start(address: String) {
        job?.cancel()
        job = scope.launch {
            failed = emptySet()
            report()
            val cookie = CookieManager.getInstance().getCookie(address)
            withContext(Dispatchers.IO) { runCatching { savePage(address, cookie) } }
            val songs = wanted
            val keep = songs.map { it.id }.toSet()
            // Songs taken out of Downloads leave this phone.
            for ((id, song) in saved) if (id !in keep) { File(this@Downloads.songs, song.file).delete(); File(api, "tracks/${name(id)}.json").delete() }
            saved = saved.filterKeys { it in keep }
            writeSaved()
            for (song in songs) {
                if (song.id in saved) continue
                waitingForWifi = network.isActiveNetworkMetered && !mobileData
                if (waitingForWifi) break
                current = song.id
                report()
                val result = withContext(Dispatchers.IO) { runCatching { saveSong(address, cookie, song) } }
                ensureActive()
                result.onSuccess { saved = saved + (song.id to it); writeSaved() }.onFailure { failed = failed + song.id }
            }
            current = null
            report()
        }
    }

    private fun report(offline: Boolean = false) {
        val wantedIds = wanted.map { it.id }.toSet()
        onStatus(JSONObject()
            .put("type", "downloads-status")
            .put("on", isOn)
            .put("mobileData", mobileData)
            .put("offline", offline)
            .put("saved", JSONArray(saved.keys.toList()))
            .put("failed", JSONArray(failed.toList()))
            .put("current", current ?: JSONObject.NULL)
            .put("bytes", saved.filterKeys { it in wantedIds }.values.sumOf { it.bytes })
            .put("waitingForWifi", waitingForWifi))
    }

    /** The page itself and the song list, so the app can open with no connection. */
    private fun savePage(address: String, cookie: String?) {
        val html = String(fetch("$address/", cookie).use { it.readBytes() })
        val files = Regex("""(?:src|href)="(/[^"#?]+)"""").findAll(html).map { it.groupValues[1] }.toSet() +
            listOf("/no-cover.svg", "/icon-192.png", "/icon-512.png", "/icons.svg")
        File(page, "assets").mkdirs()
        for (path in files) {
            val file = File(page, path.removePrefix("/"))
            // Asset names change with their content, so one already saved is still right.
            if (path.startsWith("/assets/") && file.exists()) continue
            runCatching { download("$address$path", cookie, file) }
        }
        val assets = files.filter { it.startsWith("/assets/") }.map { it.removePrefix("/assets/") }.toSet()
        File(page, "assets").listFiles()?.forEach { if (it.name !in assets) it.delete() }
        for ((path, name) in listOf("/api/status" to "status.json", "/api/library" to "library.json", "/api/library/status" to "library-status.json")) download("$address$path", cookie, File(api, name))
        writeAtomically(File(page, "index.html")) { it.write(html.toByteArray()) }
    }

    private fun saveSong(address: String, cookie: String?, song: Wanted): SavedSong {
        runCatching { download("$address/api/tracks/${song.id}", cookie, File(api, "tracks/${name(song.id)}.json")) }
        if (song.cover.startsWith("/api/covers/")) File(page, song.cover.removePrefix("/")).let { if (!it.exists()) runCatching { download("$address${song.cover}", cookie, it) } }
        val request = connect("$address${song.stream}", cookie)
        try {
            if (request.responseCode != 200) error("The server answered ${request.responseCode}")
            val mime = request.contentType?.substringBefore(';') ?: "audio/mpeg"
            val file = File(songs, name(song.id))
            writeAtomically(file) { output -> request.inputStream.use { it.copyTo(output) } }
            return SavedSong(file.name, mime, file.length())
        } finally { request.disconnect() }
    }

    /** Serves saved files to the page: songs always, and everything else while offline. Called on the web view's threads. */
    fun intercept(request: WebResourceRequest, offline: Boolean): WebResourceResponse? {
        val path = request.url.path ?: return null
        val stream = Regex("^/api/tracks/([^/]+)/stream$").find(path)?.groupValues?.get(1)
        if (stream != null && request.method == "GET") {
            val song = saved[stream]
            val file = song?.let { File(songs, it.file) }
            if (song != null && file!!.exists()) return serveSong(file, song.mime, request.requestHeaders.entries.firstOrNull { it.key.equals("Range", true) }?.value)
        }
        if (!offline) return null
        if (request.method != "GET") return offlineAnswer()
        val file = when {
            path == "/" || path == "/index.html" -> File(page, "index.html")
            path == "/api/status" -> File(api, "status.json")
            path == "/api/library" -> File(api, "library.json")
            path == "/api/library/status" -> File(api, "library-status.json")
            path.startsWith("/api/covers/") -> File(page, path.removePrefix("/"))
            path.startsWith("/api/tracks/") -> File(api, "tracks/${name(path.removePrefix("/api/tracks/"))}.json")
            path.startsWith("/api/") -> return offlineAnswer()
            else -> File(page, path.removePrefix("/"))
        }
        if (!file.canonicalPath.startsWith(root.canonicalPath) || !file.isFile) return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        return WebResourceResponse(mimeOf(file.name), null, 200, "OK", mapOf("Cache-Control" to "no-store"), file.inputStream())
    }

    private fun offlineAnswer() = WebResourceResponse("application/json", "utf-8", 503, "Offline", emptyMap(),
        ByteArrayInputStream(JSONObject().put("message", "You’re offline, so this can’t be done until you reconnect.").toString().toByteArray()))

    /** Music players ask for parts of a song as they go. */
    private fun serveSong(file: File, mime: String, range: String?): WebResourceResponse {
        val length = file.length()
        val match = range?.let { Regex("""bytes=(\d*)-(\d*)""").find(it) }
        if (match == null || length == 0L) return WebResourceResponse(mime, null, 200, "OK", mapOf("Accept-Ranges" to "bytes", "Content-Length" to "$length"), file.inputStream())
        val (from, to) = match.destructured
        val start = if (from.isEmpty()) (length - (to.toLongOrNull() ?: 0)).coerceAtLeast(0) else from.toLong()
        val end = if (from.isEmpty() || to.isEmpty()) length - 1 else minOf(to.toLong(), length - 1)
        if (start >= length || start > end) return WebResourceResponse(mime, null, 416, "Range Not Satisfiable", mapOf("Content-Range" to "bytes */$length"), ByteArrayInputStream(ByteArray(0)))
        val input = RandomAccessFile(file, "r").apply { seek(start) }
        val part = end - start + 1
        val body = object : FilterInputStream(java.io.FileInputStream(input.fd)) {
            var left = part
            override fun read(): Int = if (left <= 0) -1 else super.read().also { if (it >= 0) left-- }
            override fun read(b: ByteArray, off: Int, len: Int): Int = if (left <= 0) -1 else super.read(b, off, minOf(len.toLong(), left).toInt()).also { if (it > 0) left -= it }
            override fun close() { super.close(); input.close() }
        }
        return WebResourceResponse(mime, null, 206, "Partial Content", mapOf("Accept-Ranges" to "bytes", "Content-Range" to "bytes $start-$end/$length", "Content-Length" to "$part"), body)
    }

    private fun connect(url: String, cookie: String?) = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15_000
        readTimeout = 30_000
        instanceFollowRedirects = false
        if (cookie != null) setRequestProperty("Cookie", cookie)
    }

    private fun fetch(url: String, cookie: String?): InputStream {
        val request = connect(url, cookie)
        if (request.responseCode != 200) { request.disconnect(); error("The server answered ${request.responseCode}") }
        return request.inputStream
    }

    private fun download(url: String, cookie: String?, file: File) = writeAtomically(file) { output -> fetch(url, cookie).use { it.copyTo(output) } }

    /** A file cut short by a lost connection is never left in place of a whole one. */
    private fun writeAtomically(file: File, write: (java.io.OutputStream) -> Unit) {
        file.parentFile?.mkdirs()
        val part = File(file.parentFile, "${file.name}.part")
        try {
            part.outputStream().use(write)
            if (!part.renameTo(file)) error("Could not save ${file.name}")
        } finally { part.delete() }
    }

    private fun readSaved(): Map<String, SavedSong> = runCatching {
        val json = JSONObject(File(root, "saved.json").readText())
        json.keys().asSequence().associateWith { id -> json.getJSONObject(id).let { SavedSong(it.getString("file"), it.getString("mime"), it.getLong("bytes")) } }
            .filterValues { File(songs, it.file).exists() }
    }.getOrDefault(emptyMap())

    private fun writeSaved() {
        val json = JSONObject()
        for ((id, song) in saved) json.put(id, JSONObject().put("file", song.file).put("mime", song.mime).put("bytes", song.bytes))
        writeAtomically(File(root, "saved.json")) { it.write(json.toString().toByteArray()) }
    }

    companion object {
        /** Song IDs come from the server, so they are never used as file names directly. */
        fun name(id: String): String = MessageDigest.getInstance("SHA-1").digest(id.toByteArray()).joinToString("") { "%02x".format(it) }

        fun mimeOf(name: String) = when (name.substringAfterLast('.').lowercase()) {
            "html" -> "text/html"
            "js" -> "text/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "webmanifest" -> "application/manifest+json"
            "woff2" -> "font/woff2"
            else -> "application/octet-stream"
        }
    }
}
