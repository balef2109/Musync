package app.musync.companion

import android.app.Application
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import kotlinx.coroutines.MainScope

class MusyncApp : Application() {
    val connection by lazy { Connection(this, MainScope()) }

    override fun onCreate() {
        super.onCreate()
        // Lets a computer inspect the page in test builds only.
        if (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0) android.webkit.WebView.setWebContentsDebuggingEnabled(true)
    }
}

class MainActivity : ComponentActivity() {
    private val connection get() = (application as MusyncApp).connection
    private var onFilesChosen: ((Array<Uri>?) -> Unit)? = null
    private val chooseFiles = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        val several = data?.clipData?.let { clip -> Array(clip.itemCount) { clip.getItemAt(it).uri } }
        onFilesChosen?.invoke(if (result.resultCode == RESULT_OK) several ?: data?.data?.let { arrayOf(it) } else null)
        onFilesChosen = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(getColor(R.color.background)), SystemBarStyle.dark(getColor(R.color.background)))
        connection.player.attach(this)
        connection.player.onChooseFiles = { types, several, done ->
            onFilesChosen?.invoke(null)
            onFilesChosen = done
            chooseFiles.launch(Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(types.singleOrNull() ?: "*/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, types).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, several))
        }
        onBackPressedDispatcher.addCallback(this) {
            // At the first page, leave the app open behind the home screen, so the music plays on.
            if (connection.screen != Connection.Screen.Open || !connection.player.goBack()) moveTaskToBack(true)
        }
        setContent { MusyncTheme { Root(connection) } }
    }

    override fun onResume() { super.onResume(); connection.recheck() }
    override fun onStop() { super.onStop(); connection.player.saveSignIn() }

    override fun onDestroy() {
        onFilesChosen?.invoke(null)
        onFilesChosen = null
        connection.player.onChooseFiles = null
        connection.player.detach(this)
        super.onDestroy()
    }
}
