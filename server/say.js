// What Tula says back, in the owner's language. Fixed phrases with numbers filled in by code,
// so the spoken total is always the computed total.

export const inr = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');

const P = {
  total: { en: 'Total {total} rupees.', hi: 'कुल {total} रुपये।', te: 'మొత్తం {total} రూపాయలు.', kn: 'ಒಟ್ಟು {total} ರೂಪಾಯಿ.', ta: 'மொத்தம் {total} ரூபாய்.', bn: 'মোট {total} টাকা।', mr: 'एकूण {total} रुपये.' },
  change: { en: 'Give back {change}.', hi: '{change} वापस दीजिए।', te: '{change} తిరిగి ఇవ్వండి.', kn: '{change} ವಾಪಸ್ ಕೊಡಿ.', ta: '{change} மீதி கொடுங்கள்.', bn: '{change} ফেরত দিন।', mr: '{change} परत द्या.' },
  cash: { en: 'Cash.', hi: 'कैश।', te: 'క్యాష్.', kn: 'ಕ್ಯಾಶ್.', ta: 'கேஷ்.', bn: 'ক্যাশ।', mr: 'रोख.' },
  khata: { en: '{name}, {total} on khata. Total due {balance}.', hi: '{name}, {total} खाते में। कुल बाकी {balance}।', te: '{name}, {total} ఖాతాలో. మొత్తం బాకీ {balance}.', kn: '{name}, {total} ಖಾತೆಗೆ. ಒಟ್ಟು ಬಾಕಿ {balance}.', ta: '{name}, {total} கணக்கில். மொத்த பாக்கி {balance}.', bn: '{name}, {total} খাতায়। মোট বাকি {balance}।', mr: '{name}, {total} खात्यात. एकूण बाकी {balance}.' },
  received: { en: '{amount} rupees received.', hi: '{amount} रुपये मिल गए।', te: '{amount} రూపాయలు వచ్చాయి.', kn: '{amount} ರೂಪಾಯಿ ಬಂತು.', ta: '{amount} ரூபாய் வந்தது.', bn: '{amount} টাকা পাওয়া গেছে।', mr: '{amount} रुपये मिळाले.' },
  repaid: { en: '{name} paid {amount}. Now due {balance}.', hi: '{name} ने {amount} दिए। अब बाकी {balance}।', te: '{name} {amount} ఇచ్చారు. ఇంకా బాకీ {balance}.', kn: '{name} {amount} ಕೊಟ್ಟರು. ಈಗ ಬಾಕಿ {balance}.', ta: '{name} {amount} கொடுத்தார். இன்னும் பாக்கி {balance}.', bn: '{name} {amount} দিলেন। এখন বাকি {balance}।', mr: '{name} ने {amount} दिले. आता बाकी {balance}.' },
  again: { en: "Didn't catch that. Please say it again.", hi: 'समझ नहीं आया, फिर से बोलिए।', te: 'అర్థం కాలేదు, మళ్ళీ చెప్పండి.', kn: 'ಅರ್ಥ ಆಗಲಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ.', ta: 'புரியவில்லை, மீண்டும் சொல்லுங்கள்.', bn: 'বুঝতে পারিনি, আবার বলুন।', mr: 'समजलं नाही, पुन्हा सांगा.' },
  price: { en: 'What is the price of {item}?', hi: '{item} का दाम कितना है?', te: '{item} ధర ఎంత?', kn: '{item} ಬೆಲೆ ಎಷ್ಟು?', ta: '{item} விலை என்ன?', bn: '{item} এর দাম কত?', mr: '{item} ची किंमत किती?' },
  newKhata: { en: 'No khata for {name} yet. Start one?', hi: '{name} का खाता नहीं है। नया खाता खोलें?', te: '{name} కి ఖాతా లేదు. కొత్త ఖాతా తెరవాలా?', kn: '{name} ಅವರಿಗೆ ಖಾತೆ ಇಲ್ಲ. ಹೊಸ ಖಾತೆ ತೆರೆಯಬೇಕಾ?', ta: '{name} க்கு கணக்கு இல்லை. புதிய கணக்கு திறக்கவா?', bn: '{name} এর খাতা নেই। নতুন খাতা খুলব?', mr: '{name} चं खातं नाही. नवीन खातं उघडू?' },
  noContact: { en: '{name} is not in your contacts. Take payment now, or save the number first.', hi: '{name} कॉन्टैक्ट में नहीं है। अभी पेमेंट लें, या पहले नंबर सेव करें।', te: '{name} కాంటాక్ట్స్ లో లేరు. ఇప్పుడే డబ్బులు తీసుకోండి, లేదా ముందు నంబర్ సేవ్ చేయండి.', kn: '{name} ಕಾಂಟ್ಯಾಕ್ಟ್‌ನಲ್ಲಿ ಇಲ್ಲ. ಈಗಲೇ ಹಣ ತೆಗೆದುಕೊಳ್ಳಿ, ಅಥವಾ ಮೊದಲು ನಂಬರ್ ಸೇವ್ ಮಾಡಿ.', ta: '{name} தொடர்புகளில் இல்லை. இப்போதே பணம் வாங்குங்கள், அல்லது முதலில் எண்ணை சேமியுங்கள்.', bn: '{name} কন্টাক্টে নেই। এখনই টাকা নিন, বা আগে নম্বর সেভ করুন।', mr: '{name} कॉन्टॅक्टमध्ये नाही. आत्ता पैसे घ्या, किंवा आधी नंबर सेव्ह करा.' },
  which: { en: 'Which {name}?', hi: 'कौन से {name}?', te: 'ఏ {name}?', kn: 'ಯಾವ {name}?', ta: 'எந்த {name}?', bn: 'কোন {name}?', mr: 'कोणते {name}?' },
  collection: { en: "Today's collection {total} rupees. UPI {upi}, cash {cash}, khata {khata}.", hi: 'आज का कलेक्शन {total} रुपये। UPI {upi}, कैश {cash}, खाता {khata}।', te: 'ఈరోజు కలెక్షన్ {total} రూపాయలు. UPI {upi}, క్యాష్ {cash}, ఖాతా {khata}.', kn: 'ಇವತ್ತಿನ ಕಲೆಕ್ಷನ್ {total} ರೂಪಾಯಿ. UPI {upi}, ಕ್ಯಾಶ್ {cash}, ಖಾತೆ {khata}.', ta: 'இன்றைய வசூல் {total} ரூபாய். UPI {upi}, கேஷ் {cash}, கணக்கு {khata}.', bn: 'আজকের কালেকশন {total} টাকা। UPI {upi}, ক্যাশ {cash}, খাতা {khata}।', mr: 'आजचं कलेक्शन {total} रुपये. UPI {upi}, रोख {cash}, खातं {khata}.' },
  balance: { en: '{name} owes {balance}.', hi: '{name} का बाकी {balance}।', te: '{name} బాకీ {balance}.', kn: '{name} ಬಾಕಿ {balance}.', ta: '{name} பாக்கி {balance}.', bn: '{name} এর বাকি {balance}।', mr: '{name} ची बाकी {balance}.' },
  top: { en: 'Most due: {list}.', hi: 'सबसे ज़्यादा बाकी: {list}।', te: 'ఎక్కువ బాకీ: {list}.', kn: 'ಹೆಚ್ಚು ಬಾಕಿ: {list}.', ta: 'அதிக பாக்கி: {list}.', bn: 'সবচেয়ে বেশি বাকি: {list}।', mr: 'सर्वात जास्त बाकी: {list}.' },
  open: { en: '{count} bills waiting for payment, {total} rupees.', hi: '{count} बिल बाकी, {total} रुपये।', te: '{count} బిల్లులు పెండింగ్, {total} రూపాయలు.', kn: '{count} ಬಿಲ್ ಬಾಕಿ, {total} ರೂಪಾಯಿ.', ta: '{count} பில்கள் நிலுவையில், {total} ரூபாய்.', bn: '{count} টি বিল বাকি, {total} টাকা।', mr: '{count} बिलं बाकी, {total} रुपये.' },
  undone: { en: 'Removed the last entry.', hi: 'आखिरी एंट्री हटा दी।', te: 'చివరి ఎంట్రీ తీసేశాను.', kn: 'ಕೊನೆಯ ಎಂಟ್ರಿ ತೆಗೆದೆ.', ta: 'கடைசி பதிவு நீக்கப்பட்டது.', bn: 'শেষ এন্ট্রি মুছে দিয়েছি।', mr: 'शेवटची नोंद काढली.' },
  saved: { en: 'Saved.', hi: 'सेव हो गया।', te: 'సేవ్ అయింది.', kn: 'ಸೇವ್ ಆಯಿತು.', ta: 'சேமிக்கப்பட்டது.', bn: 'সেভ হয়েছে।', mr: 'सेव्ह झालं.' },
  menuReady: { en: 'Adding {n} to the menu: {list}.', hi: 'मेन्यू में {n} जोड़ रहा हूँ: {list}।', te: 'మెనూలో {n} చేరుస్తున్నాను: {list}.', kn: 'ಮೆನುಗೆ {n} ಸೇರಿಸುತ್ತಿದ್ದೇನೆ: {list}.', ta: 'மெனுவில் {n} சேர்க்கிறேன்: {list}.', bn: 'মেনুতে {n}টি যোগ করছি: {list}।', mr: 'मेन्यूमध्ये {n} जोडतो: {list}.' },
  undoAsk: { en: 'Remove {what}?', hi: '{what} हटाऊँ?', te: '{what} తీసేయాలా?', kn: '{what} ತೆಗೆಯಲಾ?', ta: '{what} நீக்கவா?', bn: '{what} মুছব?', mr: '{what} काढू?' },
  repaidAdvance: { en: '{name} paid {amount}. {advance} is advance.', hi: '{name} ने {amount} दिए। {advance} एडवांस है।', te: '{name} {amount} ఇచ్చారు. {advance} అడ్వాన్స్.', kn: '{name} {amount} ಕೊಟ್ಟರು. {advance} ಅಡ್ವಾನ್ಸ್.', ta: '{name} {amount} கொடுத்தார். {advance} முன்பணம்.', bn: '{name} {amount} দিলেন। {advance} অগ্রিম।', mr: '{name} ने {amount} दिले. {advance} आगाऊ.' },
  postReady: { en: 'Your post is ready. Share it on WhatsApp.', hi: 'पोस्ट तैयार है। WhatsApp पर शेयर कीजिए।', te: 'పోస్ట్ రెడీ. WhatsApp లో షేర్ చేయండి.', kn: 'ಪೋಸ್ಟ್ ರೆಡಿ. WhatsApp ನಲ್ಲಿ ಶೇರ್ ಮಾಡಿ.', ta: 'போஸ்ட் தயார். WhatsApp-ல் ஷேர் செய்யுங்கள்.', bn: 'পোস্ট তৈরি। WhatsApp এ শেয়ার করুন।', mr: 'पोस्ट तयार आहे. WhatsApp वर शेअर करा.' },
  noKhataSaid: { en: 'Nobody has a khata yet.', hi: 'अभी किसी का खाता नहीं है।', te: 'ఇంకా ఎవరికీ ఖాతా లేదు.', kn: 'ಇನ್ನೂ ಯಾರಿಗೂ ಖಾತೆ ಇಲ್ಲ.', ta: 'இன்னும் யாருக்கும் கணக்கு இல்லை.', bn: 'এখনও কারও খাতা নেই।', mr: 'अजून कोणाचं खातं नाही.' },
};

export const LANGS = ['en', 'hi', 'te', 'kn', 'ta', 'bn', 'mr'];

export function say(key, lang, vars = {}) {
  const table = P[key];
  const t = table[lang] || table.en;
  return t.replace(/\{(\w+)\}/g, (_, k) => {
    const v = vars[k];
    return typeof v === 'number' ? inr(v) : String(v ?? '');
  });
}

// "2 chai, 1 samosa" in plain words that any voice can read.
export function itemsLine(lines) {
  return lines.map((l) => `${fmtQty(l.qty)} ${l.name}`).join(', ');
}
export function fmtQty(q) {
  if (q === 0.5) return 'half';
  if (q === 1.5) return '1.5';
  return String(q);
}
