package app.tula.counter

import android.content.Context
import java.net.HttpURLConnection
import java.net.URL

/** Where the Tula server lives. The address can change, so the latest one is published on GitHub. */
object ServerUrl {
    private const val PREFS = "tula"
    private const val KEY = "server_url"

    /** Saved address, else the one baked into this build. */
    fun current(ctx: Context): String {
        val saved = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
        return (saved ?: BuildConfig.SERVER_URL).trimEnd('/')
    }

    /** Blocking: ask GitHub for the newest address (3 s), save it if it looks right, return what to use. */
    fun refresh(ctx: Context): String {
        fetchLatest()?.let { url ->
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, url).apply()
            return url
        }
        return current(ctx)
    }

    private fun fetchLatest(): String? {
        var conn: HttpURLConnection? = null
        return try {
            val bust = System.currentTimeMillis() / 1000
            conn = (URL("${BuildConfig.SERVER_URL_SOURCE}?t=$bust").openConnection() as HttpURLConnection).apply {
                connectTimeout = 3000
                readTimeout = 3000
                useCaches = false
                setRequestProperty("Cache-Control", "no-cache")
                setRequestProperty("Pragma", "no-cache")
            }
            if (conn.responseCode != 200) return null
            val text = conn.inputStream.bufferedReader().use { it.readText() }.trim()
            val first = text.lineSequence().firstOrNull()?.trim().orEmpty()
            if (Regex("^https://[A-Za-z0-9.-]+(:\\d+)?(/\\S*)?$").matches(first)) first.trimEnd('/') else null
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }
}
