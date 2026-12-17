package app.musync.companion

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import android.util.Size
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.view.LifecycleCameraController
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import java.util.concurrent.Executors

/** Reads QR codes from camera pictures. */
private class CodeReader(private val onText: (String) -> Unit) : ImageAnalysis.Analyzer {
    private val reader = MultiFormatReader().apply { setHints(mapOf(DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE), DecodeHintType.TRY_HARDER to true)) }

    override fun analyze(image: ImageProxy) = image.use {
        // The first plane is the picture in shades of gray, which is all a code needs.
        val plane = it.planes[0]
        val gray = ByteArray(plane.buffer.remaining()).also(plane.buffer::get)
        // The last row can come without its padding.
        val picture = if (gray.size < plane.rowStride * it.height) gray.copyOf(plane.rowStride * it.height) else gray
        try { onText(reader.decodeWithState(BinaryBitmap(HybridBinarizer(PlanarYUVLuminanceSource(picture, plane.rowStride, it.height, 0, 0, it.width, it.height, false)))).text) }
        catch (_: ReaderException) { /* No code in this picture. */ }
        finally { reader.reset() }
    }
}

@Composable
fun ScannerDialog(onFound: (ServerLink) -> Unit, onClose: () -> Unit) {
    val context = LocalContext.current
    val hasCamera = remember { context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY) }
    fun allowed() = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
    var isAllowed by remember { mutableStateOf(if (allowed()) true else null) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { isAllowed = it }
    LaunchedEffect(Unit) { if (hasCamera && isAllowed == null) ask.launch(Manifest.permission.CAMERA) }
    // The person may have allowed it in Settings meanwhile.
    LifecycleResumeEffect(Unit) { if (allowed()) isAllowed = true; onPauseOrDispose { } }

    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.fillMaxSize()) {
            Box(Modifier.windowInsetsPadding(WindowInsets.safeDrawing)) {
                when {
                    !hasCamera -> Message("No camera", "Type your server’s address instead.")
                    isAllowed == false -> Message("Camera is off for Musync", "Allow it in Settings to scan the code, or type your server’s address instead.") {
                        Button({ context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))) }) { Text("Open Settings") }
                    }
                    isAllowed == true -> {
                        Camera(onFound)
                        Text("On your computer, open Musync, then Settings, then Connect a phone.",
                            Modifier.align(Alignment.BottomCenter).padding(24.dp).background(Color.Black.copy(alpha = .75f), RoundedCornerShape(14.dp)).padding(16.dp), Color.White, textAlign = TextAlign.Center)
                    }
                }
                FilledTonalButton(onClose, Modifier.align(Alignment.TopStart).padding(12.dp)) { Text("Cancel") }
            }
        }
    }
}

@Composable
private fun Message(title: String, text: String, action: @Composable () -> Unit = {}) =
    Column(Modifier.fillMaxSize().padding(32.dp), Arrangement.spacedBy(12.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
        Text(title, style = MaterialTheme.typography.titleLarge)
        Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        action()
    }

/** The camera, reading QR codes until one belongs to Musync. */
@Composable
private fun Camera(onFound: (ServerLink) -> Unit) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val found by rememberUpdatedState(onFound)
    val controller = remember { LifecycleCameraController(context) }
    DisposableEffect(owner) {
        val worker = Executors.newSingleThreadExecutor()
        val main = ContextCompat.getMainExecutor(context)
        var isDone = false
        controller.cameraSelector = CameraSelector.DEFAULT_BACK_CAMERA
        controller.setEnabledUseCases(LifecycleCameraController.IMAGE_ANALYSIS)
        // The standard size is too coarse to read a code from a comfortable distance.
        controller.imageAnalysisResolutionSelector = ResolutionSelector.Builder()
            .setResolutionStrategy(ResolutionStrategy(Size(1280, 960), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)).build()
        controller.setImageAnalysisAnalyzer(worker, CodeReader { text ->
            val link = ServerLink.read(text)
            if (link?.code != null) main.execute { if (!isDone) { isDone = true; found(link) } }
        })
        controller.bindToLifecycle(owner)
        onDispose { isDone = true; controller.unbind(); controller.clearImageAnalysisAnalyzer(); worker.shutdown() }
    }
    AndroidView({ PreviewView(it).apply { this.controller = controller } }, Modifier.fillMaxSize())
}
