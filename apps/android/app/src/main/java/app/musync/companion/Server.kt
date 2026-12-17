package app.musync.companion

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** What the app knows about the Musync server it belongs to. The same server can have one address at home and another through Tailscale. */
data class Server(val id: String, val addresses: List<String>) {
    fun toJson(): String = JSONObject().put("id", id).put("addresses", JSONArray(addresses)).toString()

    companion object {
        fun fromJson(text: String): Server? = runCatching {
            val json = JSONObject(text)
            val list = json.getJSONArray("addresses")
            Server(json.getString("id"), List(list.length()) { list.getString(it) })
        }.getOrNull()
    }
}

/** Something to tell the person, in words they can act on. */
class Problem(message: String) : Exception(message)

/** The QR code's link, or an address typed by hand. */
data class ServerLink(val address: String, val code: String?) {
    companion object {
        fun read(input: String): ServerLink? {
            val text = input.trim()
            if (text.isEmpty()) return null
            val uri = runCatching { URI(if ("://" in text) text else "http://$text") }.getOrNull() ?: return null
            val scheme = uri.scheme?.lowercase()
            val host = uri.host?.lowercase()
            if (scheme !in listOf("http", "https") || host.isNullOrEmpty()) return null
            val port = if (uri.port == -1) "" else ":${uri.port}"
            return ServerLink("$scheme://$host$port", uri.rawFragment?.takeIf { it.startsWith("connect=") }?.removePrefix("connect="))
        }
    }
}

/** Addresses that also work away from home come first, so leaving the house does not interrupt the music. */
fun preference(address: String): Int {
    val uri = URI(address)
    if (uri.scheme == "https") return 0
    val numbers = uri.host.split(".").map { it.toIntOrNull() }
    val isTailscale = numbers.size == 4 && numbers[0] == 100 && (numbers[1] ?: 0) in 64..127
    return if (isTailscale || uri.host.endsWith(".ts.net")) 1 else 2
}

/** The few requests the app makes itself. Everything else happens in the Musync page. */
object Api {
    const val COOKIE = "musync_session"

    class Status(val serverId: String?)

    private fun connect(url: String, timeout: Int) = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = timeout
        readTimeout = timeout
        useCaches = false
        instanceFollowRedirects = false
    }

    suspend fun status(address: String, timeout: Int = 4000): Status? = withContext(Dispatchers.IO) {
        runCatching {
            val request = connect("$address/api/status", timeout)
            try {
                if (request.responseCode != 200) return@runCatching null
                val json = JSONObject(request.inputStream.bufferedReader().use { it.readText() })
                if (json.optString("app") == "musync") Status(json.optString("serverId").ifEmpty { null }) else null
            } finally { request.disconnect() }
        }.getOrNull()
    }

    /** Trade a one-time code for a sign-in that lasts. */
    suspend fun useCode(code: String, address: String): String = withContext(Dispatchers.IO) {
        val request = connect("$address/api/phone-code/use", 15_000)
        try {
            val status = try {
                request.requestMethod = "POST"
                request.doOutput = true
                request.setRequestProperty("X-Musync", "1")
                request.setRequestProperty("Content-Type", "application/json")
                request.outputStream.use { it.write(JSONObject().put("code", code).toString().toByteArray()) }
                request.responseCode
            } catch (_: java.io.IOException) { throw Problem("Musync could not be reached. Check your connection.") }
            if (status != 200) {
                val message = runCatching { JSONObject(request.errorStream.bufferedReader().use { it.readText() }).getString("message") }.getOrNull()
                throw Problem(message ?: "Musync could not sign this device in.")
            }
            request.headerFields.filterKeys { it.equals("Set-Cookie", ignoreCase = true) }.values.flatten()
                .firstNotNullOfOrNull { readCookie(it) } ?: throw Problem("Musync could not sign this device in.")
        } finally { request.disconnect() }
    }

    /** The sign-in inside a cookie header, if it has one. */
    fun readCookie(header: String?): String? = header?.split(";")?.map { it.trim() }
        ?.firstOrNull { it.startsWith("$COOKIE=") }?.removePrefix("$COOKIE=")?.ifEmpty { null }
}
