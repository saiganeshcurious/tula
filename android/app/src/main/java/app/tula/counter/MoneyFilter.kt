package app.tula.counter

/** Cheap on-phone check: only alerts that look like money coming in ever leave the phone. */
object MoneyFilter {
    private val currency = Regex("₹|\\bRs\\b|\\bINR\\b", RegexOption.IGNORE_CASE)
    private val incoming = Regex("received|credited|paid you|sent you|deposited|added to", RegexOption.IGNORE_CASE)
    private val outgoing = Regex("debited|\\bsent\\b(?!\\s+you)|\\bOTP\\b|cashback", RegexOption.IGNORE_CASE)
    // Bank SMS end with "Never share OTP ..." safety lines; those do not make a credit alert an OTP.
    private val safetyLine = Regex(
        "\\b(never|do not|don'?t|please do not)\\s+(share|disclose)\\s+(your\\s+)?(otp|pin|password)[^.]*",
        RegexOption.IGNORE_CASE
    )

    fun looksLikeMoneyIn(title: String, text: String): Boolean {
        val all = "$title\n$text"
        if (!currency.containsMatchIn(all) || !incoming.containsMatchIn(all)) return false
        return !outgoing.containsMatchIn(all.replace(safetyLine, " "))
    }
}
