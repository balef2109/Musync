package app.musync.companion

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.webkit.CookieManager
import androidx.core.content.ContextCompat
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class Song(val title: String, val artist: String, val album: String, val artwork: String)

/** What the page is playing, for the lock screen. Used on the main thread only. */
object Playback {
    var onAction: (action: String, seconds: Double?) -> Unit = { _, _ -> }
    var song: Song? = null; private set
    var cover: Bitmap? = null; private set
    var isPlaying = false; private set
    var duration = 0L; private set
    private var position = 0L
    private var measuredAt = 0L
    private val scope: CoroutineScope = MainScope()
    private var coverJob: Job? = null
    var service: PlaybackService? = null

    /** The page reports its position now and then; in between, the clock fills in. */
    fun positionNow(): Long {
        val passed = if (isPlaying) SystemClock.elapsedRealtime() - measuredAt else 0
        return if (duration > 0) (position + passed).coerceIn(0, duration) else position + passed
    }

    fun setSong(context: Context, value: Song, address: String?) {
        if (value == song) return
        song = value.takeIf { it.title.isNotEmpty() }
        position = 0; duration = 0; measuredAt = SystemClock.elapsedRealtime()
        cover = null
        coverJob?.cancel()
        // The sign-in only goes along to Musync itself.
        if (address != null && value.artwork.startsWith("$address/")) coverJob = scope.launch {
            cover = loadCover(value.artwork, CookieManager.getInstance().getCookie(address))
            service?.show()
        }
        service?.show()
    }

    fun setPlaying(context: Context, value: Boolean) {
        position = positionNow()
        measuredAt = SystemClock.elapsedRealtime()
        isPlaying = value
        val running = service
        if (running != null) running.show()
        // Android refuses this in the background, but there the service is already running.
        else if (value) try { ContextCompat.startForegroundService(context, Intent(context, PlaybackService::class.java)) } catch (_: IllegalStateException) {}
    }

    fun setPosition(at: Long, length: Long) {
        position = at; duration = length; measuredAt = SystemClock.elapsedRealtime()
        service?.show()
    }

    /** The page went away. */
    fun reset() {
        coverJob?.cancel()
        song = null; cover = null; isPlaying = false; position = 0; duration = 0
        service?.show()
    }

    private suspend fun loadCover(url: String, cookie: String?): Bitmap? = withContext(Dispatchers.IO) {
        runCatching {
            val request = (URL(url).openConnection() as HttpURLConnection).apply { connectTimeout = 8000; readTimeout = 8000; instanceFollowRedirects = false; if (cookie != null) setRequestProperty("Cookie", cookie) }
            try {
                val bytes = request.inputStream.use { it.readBytes() }
                val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
                var sample = 1
                while (maxOf(size.outWidth, size.outHeight) / sample > 1024) sample *= 2
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
            } finally { request.disconnect() }
        }.getOrNull()
    }
}

/** Keeps the music going with the screen off, and shows it on the lock screen. */
class PlaybackService : Service() {
    private lateinit var session: MediaSession
    private lateinit var wakeLock: PowerManager.WakeLock
    private lateinit var wifiLock: WifiManager.WifiLock
    private val handler = Handler(Looper.getMainLooper())
    private val stopLater = Runnable { stop() }
    private var listensForUnplug = false

    private val onUnplugged = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) { act("pause") }
    }

    override fun onBind(intent: Intent?) = null

    override fun onCreate() {
        super.onCreate()
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(CHANNEL, "Playing now", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        // Without these, the phone falls asleep between songs and the next one never loads.
        wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "musync:playing").apply { setReferenceCounted(false) }
        @Suppress("DEPRECATION")
        wifiLock = applicationContext.getSystemService(WifiManager::class.java).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "musync:playing").apply { setReferenceCounted(false) }
        session = MediaSession(this, "Musync").apply {
            setSessionActivity(openApp())
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = act("play")
                override fun onPause() = act("pause")
                override fun onStop() = act("pause")
                override fun onSkipToNext() = act("nexttrack")
                override fun onSkipToPrevious() = act("previoustrack")
                override fun onSeekTo(position: Long) = Playback.onAction("seekto", position / 1000.0)
            })
            isActive = true
        }
        Playback.service = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NOTIFICATION, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        intent?.action?.let(::act)
        show()
        return START_NOT_STICKY
    }

    /** Closing the app from the list of recent apps also stops the music. */
    override fun onTaskRemoved(rootIntent: Intent?) { act("pause"); stop() }

    override fun onDestroy() {
        Playback.service = null
        handler.removeCallbacks(stopLater)
        if (listensForUnplug) unregisterReceiver(onUnplugged)
        wakeLock.release()
        wifiLock.release()
        session.release()
        super.onDestroy()
    }

    private fun act(action: String) = Playback.onAction(action, null)
    private fun stop() { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf() }

    /** Bring the lock screen, and what keeps the phone awake, up to date. */
    // Android always shows a playing app's controls, so they need no permission for notifications.
    @SuppressLint("NotificationPermission", "WakelockTimeout")
    fun show() {
        val song = Playback.song
        val isPlaying = Playback.isPlaying
        session.setMetadata(MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, song?.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, song?.artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, song?.album)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, Playback.duration.takeIf { it > 0 } ?: -1)
            .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, Playback.cover).build())
        session.setPlaybackState(PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO)
            .setState(if (isPlaying) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, Playback.positionNow(), if (isPlaying) 1f else 0f).build())
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification())

        handler.removeCallbacks(stopLater)
        if (isPlaying) { wakeLock.acquire(); wifiLock.acquire() }
        else {
            wakeLock.release()
            wifiLock.release()
            // Pausing for a while should not lose the place, but the app does not stay forever.
            handler.postDelayed(stopLater, if (song == null) 5_000 else KEEP_PAUSED)
        }
        if (isPlaying != listensForUnplug) {
            if (isPlaying) ContextCompat.registerReceiver(this, onUnplugged, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED)
            else unregisterReceiver(onUnplugged)
            listensForUnplug = isPlaying
        }
    }

    private fun openApp() = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)

    private fun button(icon: Int, name: String, action: String) = Notification.Action.Builder(Icon.createWithResource(this, icon), name,
        PendingIntent.getService(this, 0, Intent(this, PlaybackService::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE)).build()

    private fun notification() = Notification.Builder(this, CHANNEL)
        .setSmallIcon(R.drawable.ic_bars)
        .setContentTitle(Playback.song?.title ?: "Musync")
        .setContentText(Playback.song?.artist)
        .setLargeIcon(Playback.cover)
        .setContentIntent(openApp())
        .setVisibility(Notification.VISIBILITY_PUBLIC)
        .setOngoing(Playback.isPlaying)
        .setShowWhen(false)
        .addAction(button(R.drawable.ic_previous, "Previous", "previoustrack"))
        .addAction(if (Playback.isPlaying) button(R.drawable.ic_pause, "Pause", "pause") else button(R.drawable.ic_play, "Play", "play"))
        .addAction(button(R.drawable.ic_next, "Next", "nexttrack"))
        .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken).setShowActionsInCompactView(0, 1, 2))
        .build()

    private companion object {
        const val CHANNEL = "playing"
        const val NOTIFICATION = 1
        const val KEEP_PAUSED = 30 * 60 * 1000L
    }
}
