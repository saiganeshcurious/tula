package app.tula.counter

import android.content.Context
import android.os.Bundle
import android.speech.tts.TextToSpeech
import java.util.Locale

/**
 * One shared phone voice for the app and the payment listener. Speaks in the owner's language when the phone has it.
 * The engine starts once, on first use, and is shut down when neither the screen nor the listener holds it.
 */
object Speaker {
    private var tts: TextToSpeech? = null
    private var ready = false
    private var users = 0
    private val waiting = ArrayList<Pair<String, String>>()

    @Synchronized
    fun acquire(@Suppress("UNUSED_PARAMETER") ctx: Context) {
        users++
    }

    @Synchronized
    fun release() {
        if (users > 0) users--
        if (users == 0) shutdown()
    }

    @Synchronized
    fun speak(ctx: Context, text: String, lang: String?) {
        if (text.isBlank()) return
        val l = (lang ?: "en").take(2).lowercase()
        if (tts == null) {
            waiting.add(text to l)
            var created: TextToSpeech? = null
            var earlyStatus: Int? = null
            created = TextToSpeech(ctx.applicationContext) { status ->
                // The engine can report a failure from inside its constructor, before `created` is set.
                if (created == null) earlyStatus = status else onReady(created, status == TextToSpeech.SUCCESS)
            }
            tts = created
            earlyStatus?.let { onReady(created, it == TextToSpeech.SUCCESS) }
            return
        }
        if (!ready) { waiting.add(text to l); return }
        say(text, l)
    }

    @Synchronized
    private fun onReady(engine: TextToSpeech?, ok: Boolean) {
        // A callback from an engine that was already shut down or replaced is ignored.
        if (engine == null || engine !== tts) { engine?.shutdown(); return }
        ready = ok
        if (!ok) { waiting.clear(); shutdown(); return }
        waiting.forEach { (t, l) -> say(t, l) }
        waiting.clear()
    }

    @Synchronized
    private fun shutdown() {
        try { tts?.stop(); tts?.shutdown() } catch (_: Exception) { }
        tts = null
        ready = false
        waiting.clear()
    }

    private fun say(text: String, lang: String) {
        val engine = tts ?: return
        val wanted = Locale(lang, "IN")
        val ok = engine.isLanguageAvailable(wanted) >= TextToSpeech.LANG_AVAILABLE
        engine.language = if (ok) wanted else Locale("en", "IN").takeIf {
            engine.isLanguageAvailable(it) >= TextToSpeech.LANG_AVAILABLE
        } ?: Locale.ENGLISH
        engine.speak(text, TextToSpeech.QUEUE_ADD, Bundle(), "tula-${System.nanoTime()}")
    }
}
