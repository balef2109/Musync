package app.musync.companion

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Remembers the server, picks the address that works right now, and keeps the phone signed in. Used on the main thread only. */
class Connection(context: Context, private val scope: CoroutineScope) {
    enum class Screen { Connect, Opening, Unreachable, Open }

    // Only this app can read it, and it is left out of backups.
    private val store = context.getSharedPreferences("musync", Context.MODE_PRIVATE)

    var screen by mutableStateOf(Screen.Opening); private set
    var server by mutableStateOf(store.getString("server", null)?.let(Server::fromJson)); private set
    var current by mutableStateOf<String?>(null); private set
    var showsServer by mutableStateOf(false)

    val player = Player(context, scope, Downloads(context, scope))
    private var isRechecking = false

    private var signIn: String?
        get() = store.getString("sign-in", null)
        set(value) { if (value != signIn) store.edit { putString("sign-in", value) } }

    init {
        player.onSignInChanged = { signIn = it }
        player.onFailed = { screen = Screen.Unreachable }
        player.onOpenServer = { showsServer = true }
        context.getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) { recheck() }
        })
        open()
    }

    /** Runs apart from the screen that asks for it, because that screen goes away meanwhile. */
    fun open() { scope.launch { openPage() } }
    fun recheck() { scope.launch { switchIfNeeded() } }

    private suspend fun openPage() {
        val server = server ?: run { screen = Screen.Connect; return }
        if (screen != Screen.Open) screen = Screen.Opening
        player.downloads.serverId = server.id
        val address = bestAddress(server) ?: run {
            // With songs saved, the kept copy of the page opens instead.
            val saved = player.downloads.address
            if (saved != null && player.downloads.canOpenOffline(server.id)) { current = null; screen = Screen.Open; player.load(saved, signIn, offline = true) }
            else screen = Screen.Unreachable
            return
        }
        current = address
        // First, so that a page that fails to load can still change it.
        screen = Screen.Open
        player.load(address, signIn)
    }

    /** After leaving or coming home, move to another address, but only if the current one stopped working. */
    private suspend fun switchIfNeeded() {
        val server = server ?: return
        val current = current
        if (isRechecking || screen !in listOf(Screen.Open, Screen.Unreachable)) return
        isRechecking = true
        try {
            if (player.isOffline) {
                // Back online, open the real page, but not in the middle of a song.
                if (!Playback.isPlaying && bestAddress(server) != null) openPage()
                return
            }
            if (screen == Screen.Open && current != null) {
                repeat(2) { attempt ->
                    if (Api.status(current)?.serverId == server.id) return
                    if (attempt == 0) delay(2000)
                }
                // Keep showing the page: songs already loaded can go on playing.
                if (bestAddress(server) == null) return
            }
            openPage()
        } finally { isRechecking = false }
    }

    /** Connect to the server in a scanned code, or at a typed address. */
    suspend fun connect(link: ServerLink) {
        val status = Api.status(link.address, 8000)
            ?: throw Problem("No Musync was found at that address. Check that this device is on the same Wi-Fi, or that Tailscale is on.")
        val id = status.serverId ?: throw Problem("This Musync is too old for the app. Update it on your NAS first.")
        val known = server?.takeIf { it.id == id }
        if (link.code != null) signIn = Api.useCode(link.code, link.address)
        else if (known == null) signIn = null
        save(Server(id, (known?.addresses.orEmpty() + link.address).distinct()))
        open()
    }

    /** Add another way to reach the same server. */
    suspend fun add(link: ServerLink) {
        val server = server ?: return
        val status = Api.status(link.address, 8000)
            ?: throw Problem("No Musync was found at that address. For a Tailscale address, turn Tailscale on first.")
        if (status.serverId != server.id) throw Problem("That address belongs to a different Musync.")
        save(server.copy(addresses = (server.addresses + link.address).distinct()))
    }

    fun remove(address: String) {
        val server = server ?: return
        if (server.addresses.size < 2) return
        save(server.copy(addresses = server.addresses - address))
        if (address == current) open()
    }

    fun forget() {
        showsServer = false
        signIn = null
        store.edit { remove("server") }
        server = null
        current = null
        screen = Screen.Connect
        player.clear()
    }

    private fun save(value: Server) {
        server = value
        store.edit { putString("server", value.toJson()) }
    }

    /** Only an address that answers with this server's ID is used, so the sign-in is not sent to someone else's Musync. */
    private suspend fun bestAddress(server: Server): String? = coroutineScope {
        server.addresses.map { address -> async { address.takeIf { Api.status(it)?.serverId == server.id } } }
            .awaitAll().filterNotNull().minByOrNull(::preference)
    }
}
