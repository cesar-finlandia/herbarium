package app.herbarium.field

import android.graphics.BitmapFactory
import android.os.Build
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.firebase.Firebase
import com.google.firebase.ai.ai
import com.google.firebase.ai.ondevice.DownloadStatus
import com.google.firebase.ai.ondevice.FirebaseAIOnDevice
import com.google.firebase.ai.ondevice.OnDeviceModelStatus
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.content
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

// Runs a model call through Firebase AI Logic with an on-device first lane and reports which lane answered. Methods: status, download, generate. Event: hybridDownload.
// Every method resolves; a failure is an `error` word, never a rejection, so an uncaught throw cannot end the app. Below API 26 the on-device artifact is never touched.
@OptIn(PublicPreviewAPI::class)
@CapacitorPlugin(name = "ShellHybridInference")
class ShellHybridInferencePlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    override fun handleOnDestroy() {
        scope.cancel()
    }

    private fun onDeviceSupported(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O

    private fun modeOf(name: String): InferenceMode? = when (name) {
        "PREFER_ON_DEVICE" -> InferenceMode.PREFER_ON_DEVICE
        "ONLY_ON_DEVICE" -> InferenceMode.ONLY_ON_DEVICE
        "PREFER_IN_CLOUD" -> InferenceMode.PREFER_IN_CLOUD
        "ONLY_IN_CLOUD" -> InferenceMode.ONLY_IN_CLOUD
        else -> null
    }

    private fun failure(word: String): JSObject = JSObject().put("error", word)

    @PluginMethod
    fun status(call: PluginCall) {
        if (!onDeviceSupported()) {
            call.resolve(JSObject().put("status", "unavailable"))
            return
        }
        scope.launch {
            val word = try {
                when (FirebaseAIOnDevice.checkStatus()) {
                    OnDeviceModelStatus.AVAILABLE -> "available"
                    OnDeviceModelStatus.DOWNLOADABLE -> "downloadable"
                    OnDeviceModelStatus.DOWNLOADING -> "downloading"
                    else -> "unavailable"
                }
            } catch (e: Exception) {
                "unavailable"
            }
            call.resolve(JSObject().put("status", word))
        }
    }

    @PluginMethod
    fun download(call: PluginCall) {
        if (!onDeviceSupported()) {
            call.resolve(JSObject().put("completed", false))
            return
        }
        scope.launch {
            var completed = false
            try {
                FirebaseAIOnDevice.download().collect { state ->
                    when (state) {
                        is DownloadStatus.DownloadInProgress -> notifyListeners("hybridDownload", JSObject().put("bytes", state.totalBytesDownloaded))
                        is DownloadStatus.DownloadCompleted -> completed = true
                        else -> Unit
                    }
                }
            } catch (e: Exception) {
                completed = false
            }
            call.resolve(JSObject().put("completed", completed))
        }
    }

    @PluginMethod
    fun generate(call: PluginCall) {
        val mode = modeOf(call.getString("mode") ?: "")
        val cloudModel = call.getString("cloudModel") ?: ""
        val prompt = call.getString("prompt") ?: ""
        val maxOutputTokens = call.getInt("maxOutputTokens") ?: 0
        val image = call.getObject("image")
        if (mode == null || cloudModel.isEmpty() || prompt.isEmpty() || maxOutputTokens < 1 || maxOutputTokens > 4096) {
            call.resolve(failure("bad_request"))
            return
        }
        if (!onDeviceSupported() && mode == InferenceMode.ONLY_ON_DEVICE) {
            call.resolve(failure("unavailable"))
            return
        }
        scope.launch {
            try {
                if (mode == InferenceMode.ONLY_ON_DEVICE && FirebaseAIOnDevice.checkStatus() != OnDeviceModelStatus.AVAILABLE) {
                    call.resolve(failure("unavailable"))
                    return@launch
                }
                val model = Firebase.ai(backend = GenerativeBackend.googleAI()).generativeModel(
                    modelName = cloudModel,
                    onDeviceConfig = OnDeviceConfig(mode = mode, maxOutputTokens = maxOutputTokens),
                )
                val request = content {
                    if (image != null) {
                        val bytes = Base64.decode(image.getString("base64") ?: "", Base64.DEFAULT)
                        val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                        if (bitmap != null) image(bitmap)
                    }
                    text(prompt)
                }
                val response = model.generateContent(request)
                val out = JSObject()
                    .put("text", response.text ?: "")
                    .put("inferenceSource", if (response.inferenceSource == InferenceSource.ON_DEVICE) "ON_DEVICE" else "IN_CLOUD")
                response.usageMetadata?.let {
                    out.put("inputTokens", it.promptTokenCount)
                    out.put("outputTokens", it.candidatesTokenCount)
                }
                call.resolve(out)
            } catch (e: Exception) {
                val text = e.toString()
                call.resolve(
                    failure(
                        when {
                            text.contains("BUSY") -> "busy"
                            text.contains("QUOTA") -> "quota"
                            else -> "failed"
                        },
                    ),
                )
            }
        }
    }
}
