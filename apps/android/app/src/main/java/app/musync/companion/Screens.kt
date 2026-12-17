package app.musync.companion

import android.view.ViewGroup
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.launch

@Composable
fun MusyncTheme(content: @Composable () -> Unit) {
    val background = colorResource(R.color.background)
    MaterialTheme(darkColorScheme(
        primary = colorResource(R.color.musync), onPrimary = Color(0xFF171310), background = background, surface = background,
        secondaryContainer = Color(0xFF2A2521), onSecondaryContainer = Color(0xFFF1D9CC),
        surfaceContainerLow = Color(0xFF1B1918), surfaceContainerHigh = Color(0xFF252321), error = Color(0xFFFF9980),
    ), content = content)
}

@Composable
fun Root(connection: Connection) {
    Surface(Modifier.fillMaxSize()) {
        Box(Modifier.windowInsetsPadding(WindowInsets.safeDrawing)) {
            when (connection.screen) {
                Connection.Screen.Connect -> ConnectScreen(connection)
                Connection.Screen.Unreachable -> UnreachableScreen(connection)
                Connection.Screen.Opening -> Column(Modifier.fillMaxSize(), Arrangement.spacedBy(16.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
                    CircularProgressIndicator(); Text("Opening Musync…")
                }
                // A page that had to be replaced is a new view.
                Connection.Screen.Open -> key(connection.player.webView) {
                    AndroidView({ connection.player.webView.apply { (parent as? ViewGroup)?.removeView(this) } }, Modifier.fillMaxSize())
                }
            }
        }
    }
    if (connection.showsServer) ServerSheet(connection)
}

@Composable
private fun UnreachableScreen(connection: Connection) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp), Arrangement.spacedBy(12.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
        Text("Musync can’t be reached", Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text("At home, check your Wi-Fi and that your NAS is on. Away from home, turn on Tailscale.", Modifier.widthIn(max = 420.dp).padding(bottom = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        Button(connection::open) { Text("Try again") }
        TextButton({ connection.showsServer = true }) { Text("Server settings") }
    }
}

@Composable
private fun ConnectScreen(connection: Connection) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val keyboard = LocalSoftwareKeyboardController.current
    var address by remember { mutableStateOf("") }
    var found by remember { mutableStateOf<List<String>?>(null) }
    var isFinding by remember { mutableStateOf(false) }
    var isConnecting by remember { mutableStateOf(false) }
    var isScanning by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf("") }

    fun connect(link: ServerLink?) {
        keyboard?.hide()
        if (link == null) { problem = "That address is not right. It should look like 192.168.1.20:3737."; return }
        problem = ""
        isConnecting = true
        scope.launch {
            try { connection.connect(link) } catch (reason: Problem) { problem = reason.message.orEmpty() } finally { isConnecting = false }
        }
    }

    Box(Modifier.fillMaxSize(), Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 460.dp).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 48.dp), Arrangement.spacedBy(14.dp), Alignment.CenterHorizontally) {
            Image(painterResource(R.drawable.ic_launcher_bars), null, Modifier.size(76.dp).clip(RoundedCornerShape(22.dp)).background(MaterialTheme.colorScheme.primary))
            Text("Connect to Musync", Modifier.padding(top = 8.dp).semantics { heading() }, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
            Text("On your computer, open Musync and go to Settings, then Connect a phone. Scan the code it shows.", Modifier.padding(bottom = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
            Button({ problem = ""; isScanning = true }, Modifier.fillMaxWidth().heightIn(min = 52.dp), !isConnecting) { Text("Scan code") }
            FilledTonalButton({ scope.launch { isFinding = true; found = Finder.findServers(context); isFinding = false } }, Modifier.fillMaxWidth().heightIn(min = 52.dp), !isFinding && !isConnecting) { Text(if (isFinding) "Looking…" else "Find on my Wi-Fi") }
            found?.let { servers ->
                if (servers.isEmpty()) Text("No Musync was found. Check that this device is on your Wi-Fi and that your NAS is on.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                for (server in servers) OutlinedButton({ connect(ServerLink.read(server)) }, Modifier.fillMaxWidth().heightIn(min = 52.dp), !isConnecting) { Text(server.removePrefix("http://")) }
            }
            Row(Modifier.padding(top = 12.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
                OutlinedTextField(address, { address = it }, Modifier.weight(1f), !isConnecting, label = { Text("Server address") }, placeholder = { Text("192.168.1.20:3737") }, singleLine = true,
                    keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go), keyboardActions = KeyboardActions(onGo = { connect(ServerLink.read(address)) }))
                FilledTonalButton({ connect(ServerLink.read(address)) }, enabled = address.isNotBlank() && !isConnecting) { Text("Connect") }
            }
            if (isConnecting) CircularProgressIndicator()
            if (problem.isNotEmpty()) Text(problem, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
        }
    }
    if (isScanning) ScannerDialog(onFound = { isScanning = false; connect(it) }, onClose = { isScanning = false })
}

/** The addresses of the connected server. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ServerSheet(connection: Connection) {
    val scope = rememberCoroutineScope()
    var address by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }
    var isAdding by remember { mutableStateOf(false) }
    var asksToForget by remember { mutableStateOf(false) }
    val addresses = connection.server?.addresses.orEmpty()

    fun add() {
        val link = ServerLink.read(address) ?: run { problem = "That address is not right."; return }
        problem = ""
        isAdding = true
        scope.launch {
            try { connection.add(link); address = "" } catch (reason: Problem) { problem = reason.message.orEmpty() } finally { isAdding = false }
        }
    }

    ModalBottomSheet({ connection.showsServer = false }, sheetState = rememberBottomSheetState(SheetValue.Hidden, setOf(SheetValue.Hidden, SheetValue.Expanded))) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(bottom = 24.dp), Arrangement.spacedBy(8.dp)) {
            Text("Server", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            for (item in addresses) Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(item)
                    if (item == connection.current) Text("In use", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodySmall)
                }
                if (addresses.size > 1) TextButton({ connection.remove(item) }) { Text("Remove") }
            }
            Text("Musync uses whichever address works. Addresses that also work away from home are tried first.", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
            OutlinedTextField(address, { address = it }, Modifier.fillMaxWidth().padding(top = 8.dp), !isAdding, label = { Text("Another address") }, placeholder = { Text("100.64.0.5:3737") }, singleLine = true, isError = problem.isNotEmpty(),
                supportingText = { Text(problem.ifEmpty { "Add your Tailscale address to listen away from home." }) },
                keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Uri, imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { add() }))
            FilledTonalButton(::add, Modifier.fillMaxWidth(), address.isNotBlank() && !isAdding) { Text(if (isAdding) "Checking…" else "Add address") }
            TextButton({ asksToForget = true }, Modifier.fillMaxWidth()) { Text("Disconnect this device", color = MaterialTheme.colorScheme.error) }
        }
    }
    if (asksToForget) AlertDialog({ asksToForget = false }, title = { Text("Disconnect this device?") },
        text = { Text("Your music and playlists stay on your server. You can connect again with a new code.") },
        confirmButton = { TextButton({ asksToForget = false; connection.forget() }) { Text("Disconnect", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton({ asksToForget = false }) { Text("Cancel") } })
}
