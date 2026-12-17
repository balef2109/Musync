package app.musync.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ServerTest {
    @Test fun readsTheCodeInAScannedLink() =
        assertEquals(ServerLink("http://10.0.0.5:3737", "a-B_9"), ServerLink.read("http://10.0.0.5:3737/#connect=a-B_9"))

    @Test fun readsATypedAddress() {
        assertEquals(ServerLink("http://nas.local:3737", null), ServerLink.read(" NAS.local:3737 "))
        assertEquals(ServerLink("https://nas.example.ts.net", null), ServerLink.read("https://nas.example.ts.net/"))
    }

    @Test fun refusesAnythingElse() {
        for (text in listOf("", "   ", "ftp://10.0.0.5", "WIFI:S:home;;", "javascript://x", "http://")) assertNull(text, ServerLink.read(text))
    }

    @Test fun prefersAddressesThatWorkAwayFromHome() = assertEquals(
        listOf("https://nas.example.ts.net", "http://100.64.0.5:3737", "http://10.0.0.5:3737"),
        listOf("http://10.0.0.5:3737", "http://100.64.0.5:3737", "https://nas.example.ts.net").sortedBy(::preference),
    )

    @Test fun findsTheSignInAmongCookies() {
        assertEquals("abc", Api.readCookie("other=1; musync_session=abc; Path=/"))
        assertNull(Api.readCookie("musync_session=; Max-Age=0"))
        assertNull(Api.readCookie(null))
    }
}
