package app.tula.counter

import android.content.ClipData
import android.content.Intent
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import android.widget.Toast
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.FileProvider
import java.io.File

/** What the web screens can ask of the phone, as window.TulaAndroid. */
class TulaBridge(private val activity: MainActivity) {

    @JavascriptInterface
    fun isAlertsEnabled(): Boolean = activity.bridgeAllowed() &&
        NotificationManagerCompat.getEnabledListenerPackages(activity).contains(activity.packageName)

    @JavascriptInterface
    fun openAlertSettings() {
        if (!activity.bridgeAllowed()) return
        activity.runOnUiThread { activity.openAlertSettings() }
    }

    @JavascriptInterface
    fun shareImage(base64Png: String, text: String, fileName: String) {
        if (!activity.bridgeAllowed()) return
        try {
            val bytes = Base64.decode(base64Png.substringAfter("base64,"), Base64.DEFAULT)
            val dir = File(activity.cacheDir, "share").apply { mkdirs() }
            var name = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "tula" }
            if (!name.lowercase().endsWith(".png")) name += ".png"
            val file = File(dir, name)
            file.writeBytes(bytes)
            val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.files", file)
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, uri)
                if (text.isNotBlank()) putExtra(Intent.EXTRA_TEXT, text)
                clipData = ClipData.newRawUri(name, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            activity.runOnUiThread {
                activity.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
            }
        } catch (_: Exception) {
            activity.runOnUiThread { Toast.makeText(activity, R.string.share_failed, Toast.LENGTH_SHORT).show() }
        }
    }

    @JavascriptInterface
    fun speak(text: String, lang: String) {
        if (activity.bridgeAllowed()) Speaker.speak(activity, text, lang)
    }

    @JavascriptInterface
    fun appVersion(): String = BuildConfig.VERSION_NAME

    @JavascriptInterface
    fun serverUrl(): String = if (activity.bridgeAllowed()) activity.serverUrl else ""

    companion object {
        fun alertSettingsIntent() = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
    }
}
