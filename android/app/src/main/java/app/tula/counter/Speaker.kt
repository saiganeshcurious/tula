package app.tula.counter

import android.content.Context
import android.os.Bundle
import android.speech.tts.TextToSpeech
import java.util.Locale

/** One shared phone voice for the app and the payment listener. Speaks in the owner's language when the phone has it. */
object Speaker {
    private var tts: TextToSpeech? = null
    private var ready = false
    private val waiting = ArrayList<Pair<String, String>>()

    @Synchronized
    fun speak(ctx: Context, text: String, lang: String?) {
        if (text.isBlank()) return
        val l = (lang ?: "en").take(2).lowercase()
        if (tts == null) {
            waiting.add(text to l)
            tts = TextToSpeech(ctx.applicationContext) { status -> onReady(status == TextToSpeech.SUCCESS) }
            return
        }
        if (!ready) { waiting.add(text to l); return }
        say(text, l)
    }

    @Synchronized
    private fun onReady(ok: Boolean) {
        ready = ok
        if (!ok) { waiting.clear(); tts = null; return }
        waiting.forEach { (t, l) -> say(t, l) }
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
