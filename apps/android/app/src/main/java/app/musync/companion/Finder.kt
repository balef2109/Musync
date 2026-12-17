package app.musync.companion

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import java.net.Inet4Address
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit

/** Looks for Musync on the phone's Wi-Fi by asking each nearby address. Runs only when the person asks for it. */
object Finder {
    suspend fun findServers(context: Context): List<String> {
        val network = (wifiAddress(context) ?: return emptyList()).substringBeforeLast(".")
        val atOnce = Semaphore(40)
        return coroutineScope {
            (1..254).map { "http://$network.$it:3737" }
                .map { address -> async { atOnce.withPermit { address.takeIf { Api.status(it, 2500) != null } } } }
                .awaitAll().filterNotNull()
        }
    }

    /** With Tailscale on, the phone's main network is the VPN, so look for the Wi-Fi itself. */
    @Suppress("DEPRECATION")
    private fun wifiAddress(context: Context): String? {
        val manager = context.getSystemService(ConnectivityManager::class.java)
        return manager.allNetworks.firstNotNullOfOrNull { network ->
            val abilities = manager.getNetworkCapabilities(network)
            if (abilities == null || abilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return@firstNotNullOfOrNull null
            if (!abilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) && !abilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return@firstNotNullOfOrNull null
            manager.getLinkProperties(network)?.linkAddresses?.map { it.address }?.filterIsInstance<Inet4Address>()?.firstOrNull()?.hostAddress
        }
    }
}
