package app.tula.counter

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/**
 * The soundbox. Watches posted notifications, keeps only "money received" alerts, sends just that alert
 * to the Tula server (which marks the waiting bill paid) and says the reply out loud.
 */
class TulaPaymentListener : NotificationListenerService() {

    private val worker = Executors.newSingleThreadExecutor()

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val n = sbn ?: return
        if (n.packageName == packageName) return
        val note = n.notification ?: return
        if (note.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        val extras = note.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val short = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString().orEmpty()
        val text = if (big.length > short.length) big else short
        if (!MoneyFilter.looksLikeMoneyIn(title, text)) return
        if (!firstTime("${n.packageName}|$title|$text")) return

        val body = JSONObject()
            .put("package", n.packageName)
            .put("title", title)
            .put("text", text)
            .put("posted_at", Instant.ofEpochMilli(n.postTime).toString())
            .put("lang", Locale.getDefault().language.take(2))
            .toString()
        try { worker.execute { deliver(body) } } catch (_: RejectedExecutionException) { /* service is stopping */ }
    }

    private fun deliver(body: String) {
        val reply = try {
            post(ServerUrl.current(this), body)
        } catch (_: IOException) {
            // The server address may have moved; check for the new one once and try again.
            try { post(ServerUrl.refresh(this), body) } catch (_: Exception) { null }
        } catch (_: Exception) {
            null
        } ?: return
        val say = reply.optString("say")
        if (say.isNotBlank()) Speaker.speak(this, say, reply.optString("lang", "en"))
    }

    private fun post(base: String, body: String): JSONObject? {
        if (base.isBlank()) return null
        val conn = URL("$base/api/payments/notification").openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"
            conn.connectTimeout = 8000
            conn.readTimeout = 8000
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            if (code >= 500) throw IOException("server $code")
            if (code !in 200..299) return null
            return JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
        } finally {
            conn.disconnect()
        }
    }

    override fun onCreate() {
        super.onCreate()
        Speaker.acquire(this)
    }

    override fun onDestroy() {
        worker.shutdown()
        Speaker.release()
        super.onDestroy()
    }

    companion object {
        private const val TEN_MINUTES = 10 * 60 * 1000L
        private val seen = LinkedHashMap<String, Long>()

        /** True the first time this exact alert is seen in the last 10 minutes. */
        @Synchronized
        fun firstTime(key: String): Boolean {
            val now = System.currentTimeMillis()
            seen.entries.removeAll { now - it.value > TEN_MINUTES }
            if (seen.containsKey(key)) return false
            seen[key] = now
            return true
        }
    }
}
