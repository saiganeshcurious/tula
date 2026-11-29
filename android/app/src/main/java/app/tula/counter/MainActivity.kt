package app.tula.counter

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.view.View
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.app.NotificationManagerCompat
import kotlin.concurrent.thread

class MainActivity : Activity() {

    private lateinit var web: WebView
    private lateinit var splash: View
    private lateinit var offline: View

    @Volatile var serverUrl: String = ""
        private set

    /** Address of the page now in the main frame; the JS bridge only answers while this is the Tula server. */
    @Volatile private var pageUrl: String = ""

    private var pageFailed = false
    private var pendingMic: PermissionRequest? = null
    private var pendingGeo: Pair<String, GeolocationPermissions.Callback>? = null
    private val prefs by lazy { getSharedPreferences("tula", Context.MODE_PRIVATE) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        Speaker.acquire(this)
        web = findViewById(R.id.web)
        splash = findViewById(R.id.splash)
        offline = findViewById(R.id.offline)
        findViewById<View>(R.id.retry).setOnClickListener { start() }
        setUpWebView()
        if (savedInstanceState != null && web.restoreState(savedInstanceState) != null) {
            serverUrl = ServerUrl.current(this)
            splash.visibility = View.GONE
            web.visibility = View.VISIBLE
        } else {
            start()
        }
    }

    /** Find the server (GitHub first, then the last one that worked, then the built-in one) and open it. */
    private fun start() {
        offline.visibility = View.GONE
        splash.visibility = View.VISIBLE
        thread(name = "tula-url") {
            val url = ServerUrl.refresh(this)
            runOnUiThread {
                serverUrl = url
                if (url.isBlank()) { showOffline(); return@runOnUiThread }
                pageFailed = false
                web.loadUrl(url)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpWebView() {
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
            setGeolocationEnabled(true)
            allowFileAccess = false
            allowContentAccess = false
            userAgentString = "$userAgentString TulaAndroid/${BuildConfig.VERSION_NAME}"
        }
        web.addJavascriptInterface(TulaBridge(this), "TulaAndroid")
        web.webViewClient = PageClient()
        web.webChromeClient = ChromeClient()
        web.setDownloadListener { url, _, _, _, _ -> if (url.startsWith("http")) openOutside(url) }
    }

    private fun showOffline() {
        splash.visibility = View.GONE
        web.visibility = View.INVISIBLE
        offline.visibility = View.VISIBLE
    }

    private fun isOurs(uri: Uri): Boolean {
        val server = Uri.parse(serverUrl)
        val host = server.host ?: return false
        return uri.scheme.equals(server.scheme, ignoreCase = true) &&
            uri.host.equals(host, ignoreCase = true) && uri.port == server.port
    }

    private fun isOurs(url: String?): Boolean = !url.isNullOrBlank() && isOurs(Uri.parse(url))

    /** For TulaBridge: true only while the main frame shows the Tula server's own page. */
    fun bridgeAllowed(): Boolean = isOurs(pageUrl)

    /** True when the link was handled outside the page (or blocked). */
    fun route(url: String): Boolean {
        val uri = Uri.parse(url)
        when (uri.scheme?.lowercase()) {
            null, "about", "blob", "javascript" -> return false
            // Never let the page open local files, content providers or data: documents in the app's WebView.
            "file", "content", "data" -> return true
        }
        if (isOurs(uri)) return false
        openOutside(url)
        return true
    }

    private fun openOutside(url: String) {
        try {
            if (url.startsWith("intent:", ignoreCase = true)) {
                val intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME).apply {
                    addCategory(Intent.CATEGORY_BROWSABLE); component = null; selector = null
                }
                try {
                    startActivity(intent)
                } catch (e: ActivityNotFoundException) {
                    val fallback = intent.getStringExtra("browser_fallback_url")
                        ?.takeIf { it.startsWith("https://", true) || it.startsWith("http://", true) }
                    if (fallback != null) startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(fallback))) else throw e
                }
                return
            }
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show()
        }
    }

    fun openAlertSettings() {
        try { startActivity(TulaBridge.alertSettingsIntent()) } catch (_: Exception) {
            Toast.makeText(this, R.string.no_app, Toast.LENGTH_SHORT).show()
        }
    }

    private fun alertsEnabled() = NotificationManagerCompat.getEnabledListenerPackages(this).contains(packageName)

    /** Once, after the first good load: offer the payment soundbox. */
    private fun maybeAskForAlerts() {
        if (alertsEnabled() || prefs.getBoolean("alerts_asked", false)) return
        prefs.edit().putBoolean("alerts_asked", true).apply()
        AlertDialog.Builder(this, R.style.Theme_Tula_Dialog)
            .setTitle(R.string.alerts_title)
            .setMessage(R.string.alerts_body)
            .setPositiveButton(R.string.alerts_on) { _, _ -> openAlertSettings() }
            .setNegativeButton(R.string.alerts_later, null)
            .show()
    }

    override fun onResume() {
        super.onResume()
        // Let the page refresh its "payment alerts on/off" state after the owner returns from Settings.
        if (::web.isInitialized) web.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('tula-native',{detail:{alerts:${alertsEnabled()}}}))", null
        )
    }

    private inner class PageClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url.toString()
            // A frame inside the page never launches other apps; it may only stay on the Tula server.
            if (!request.isForMainFrame) return !isOurs(request.url) && !url.startsWith("about:")
            return route(url)
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            pageUrl = url.orEmpty()
            pageFailed = false
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
            pageUrl = url.orEmpty()
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) { pageFailed = true; showOffline() }
        }

        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
            if (request.isForMainFrame && response.statusCode >= 500) { pageFailed = true; showOffline() }
        }

        override fun onPageFinished(view: WebView, url: String?) {
            if (pageFailed || url == null || url.startsWith("about:")) return
            splash.visibility = View.GONE
            offline.visibility = View.GONE
            web.visibility = View.VISIBLE
            maybeAskForAlerts()
        }
    }

    private inner class ChromeClient : WebChromeClient() {
        override fun onPermissionRequest(request: PermissionRequest) {
            runOnUiThread {
                if (!isOurs(request.origin) || !request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    request.deny(); return@runOnUiThread
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    pendingMic?.deny()
                    pendingMic = request
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
                }
            }
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            if (pendingMic == request) pendingMic = null
        }

        override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
            if (!isOurs(origin)) { callback.invoke(origin, false, false); return }
            pendingGeo?.let { (o, cb) -> cb.invoke(o, false, false) }
            if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                callback.invoke(origin, true, false)
            } else {
                pendingGeo = origin to callback
                requestPermissions(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION), REQ_GEO)
            }
        }

        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
            // window.open: catch the first address the new window asks for and route it like a link.
            val catcher = WebView(this@MainActivity)
            catcher.webViewClient = object : WebViewClient() {
                private var done = false
                private fun take(url: String) {
                    if (done || url.isBlank() || url == "about:blank") return
                    done = true
                    if (!route(url)) web.loadUrl(url)
                    catcher.stopLoading()
                    catcher.post { catcher.destroy() }
                }
                override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                    take(request.url.toString()); return true
                }
                override fun onPageStarted(v: WebView, url: String?, favicon: Bitmap?) { url?.let { take(it) } }
            }
            (resultMsg.obj as WebView.WebViewTransport).webView = catcher
            resultMsg.sendToTarget()
            return true
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        when (requestCode) {
            REQ_MIC -> {
                val req = pendingMic ?: return
                pendingMic = null
                if (granted) req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else {
                    req.deny()
                    Toast.makeText(this, R.string.mic_needed, Toast.LENGTH_LONG).show()
                }
            }
            REQ_GEO -> {
                val (origin, cb) = pendingGeo ?: return
                pendingGeo = null
                cb.invoke(origin, granted, false)
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Activity back handling")
    override fun onBackPressed() {
        if (offline.visibility != View.VISIBLE && web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        pendingMic?.deny(); pendingMic = null
        web.removeJavascriptInterface("TulaAndroid")
        web.destroy()
        Speaker.release()
        super.onDestroy()
    }

    companion object {
        private const val REQ_MIC = 41
        private const val REQ_GEO = 42
    }
}
