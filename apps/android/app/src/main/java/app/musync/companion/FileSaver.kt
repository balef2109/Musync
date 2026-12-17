package app.musync.companion

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.webkit.MimeTypeMap
import android.widget.Toast
import java.io.OutputStream
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** Writes files the page hands over, piece by piece, into the phone's Downloads folder. */
class FileSaver(private val context: Context, scope: CoroutineScope) {
    private class Saving(val uri: Uri, val name: String, val output: OutputStream)

    private val messages = Channel<JSONObject>(Channel.UNLIMITED)
    private val open = mutableMapOf<String, Saving>()

    init { scope.launch { for (message in messages) withContext(Dispatchers.IO) { handle(message) } } }

    fun receive(message: JSONObject) { messages.trySend(message) }

    private suspend fun handle(message: JSONObject) {
        val id = message.getString("id")
        try {
            when (message.getString("type")) {
                "file-start" -> start(id, message.getString("name"), message.optString("mime"))
                "file-part" -> open[id]?.output?.write(Base64.decode(message.getString("data"), Base64.DEFAULT))
                "file-end" -> open.remove(id)?.let { file ->
                    file.output.close()
                    context.contentResolver.update(file.uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
                    tell("Saved “${file.name}” to Downloads")
                }
                "file-failed" -> fail(id)
            }
        } catch (_: Exception) { fail(id) }
    }

    private fun start(id: String, wanted: String, mime: String) {
        val name = wanted.replace(Regex("[/\\\\:*?\"<>|\\p{Cntrl}]"), "-").trim().ifEmpty { "Musync file" }
        val type = mime.ifEmpty { MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream" }
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.MIME_TYPE, type)
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = checkNotNull(context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values))
        open[id] = Saving(uri, name, checkNotNull(context.contentResolver.openOutputStream(uri)))
    }

    private suspend fun fail(id: String) {
        // Later pieces of a file that already failed arrive here without an entry.
        val file = open.remove(id) ?: return
        try { file.output.close() } catch (_: Exception) {}
        try { context.contentResolver.delete(file.uri, null, null) } catch (_: Exception) {}
        tell("“${file.name}” could not be saved")
    }

    private suspend fun tell(text: String) = withContext(Dispatchers.Main) { Toast.makeText(context, text, Toast.LENGTH_LONG).show() }
}
