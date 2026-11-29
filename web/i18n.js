// Tula speaks the owner's language. The UI language follows the state the shop is in
// (Telangana or Andhra Pradesh: Telugu, Tamil Nadu: Tamil, ...) and can be changed in Profile.
// Every key has English; other languages fall back to English for any missing key.

export const LANGS = {
  en: 'English', hi: 'हिन्दी', te: 'తెలుగు', ta: 'தமிழ்', kn: 'ಕನ್ನಡ', ml: 'മലയാളം',
  mr: 'मराठी', bn: 'বাংলা', gu: 'ગુજરાતી', pa: 'ਪੰਜਾਬੀ', or: 'ଓଡ଼ିଆ',
};

// State -> language. Union territories and the north-east default to Hindi or English.
export const STATE_LANG = {
  'Andhra Pradesh': 'te', Telangana: 'te', 'Tamil Nadu': 'ta', Puducherry: 'ta', Karnataka: 'kn', Kerala: 'ml',
  Maharashtra: 'mr', Goa: 'mr', 'West Bengal': 'bn', Tripura: 'bn', Gujarat: 'gu', Punjab: 'pa', Odisha: 'or',
  Delhi: 'hi', 'Uttar Pradesh': 'hi', Bihar: 'hi', 'Madhya Pradesh': 'hi', Rajasthan: 'hi', Haryana: 'hi',
  Jharkhand: 'hi', Chhattisgarh: 'hi', Uttarakhand: 'hi', 'Himachal Pradesh': 'hi', Chandigarh: 'hi',
  'Jammu and Kashmir': 'hi', Assam: 'en', Meghalaya: 'en', Manipur: 'en', Mizoram: 'en', Nagaland: 'en',
  'Arunachal Pradesh': 'en', Sikkim: 'en', Ladakh: 'hi',
};

// Rough centre of each state (lat, lon). The nearest centre to the phone's location names the state.
const STATE_CENTRES = [
  ['Telangana', 17.9, 79.0], ['Andhra Pradesh', 15.6, 79.7], ['Tamil Nadu', 11.0, 78.4], ['Puducherry', 11.9, 79.8],
  ['Karnataka', 14.6, 75.9], ['Kerala', 10.4, 76.4], ['Maharashtra', 19.4, 75.7], ['Goa', 15.4, 74.0],
  ['West Bengal', 23.4, 87.9], ['Gujarat', 22.5, 71.7], ['Punjab', 30.9, 75.6], ['Odisha', 20.5, 84.4],
  ['Delhi', 28.65, 77.2], ['Uttar Pradesh', 26.9, 80.9], ['Bihar', 25.7, 85.5], ['Madhya Pradesh', 23.6, 78.0],
  ['Rajasthan', 26.6, 73.8], ['Haryana', 29.2, 76.1], ['Jharkhand', 23.6, 85.3], ['Chhattisgarh', 21.3, 81.9],
  ['Uttarakhand', 30.1, 79.2], ['Himachal Pradesh', 31.9, 77.2], ['Jammu and Kashmir', 33.6, 75.0],
  ['Assam', 26.3, 92.6], ['Tripura', 23.8, 91.6], ['Meghalaya', 25.5, 91.3], ['Manipur', 24.7, 93.9],
  ['Mizoram', 23.3, 92.8], ['Nagaland', 26.1, 94.4], ['Arunachal Pradesh', 28.0, 94.6], ['Sikkim', 27.5, 88.5],
];
export function stateFromLatLon(lat, lon) {
  let best = null;
  for (const [name, a, b] of STATE_CENTRES) {
    const d = (a - lat) ** 2 + ((b - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (!best || d < best.d) best = { name, d };
  }
  return best && best.d < 25 ? best.name : null; // farther than ~5 degrees from any centre: not in India
}

export const EN = {
  'tab.home': 'Home', 'tab.khata': 'Khata', 'tab.offers': 'Offers', 'tab.profile': 'Profile',
  'home.namaste': 'Namaste, {shop}', 'home.tap': 'Tap and say the order', 'home.listening': 'Listening…',
  'home.tapAgain': 'Tap again when done', 'home.counting': 'Counting…', 'home.oneSecond': 'One second',
  'home.today': 'Today', 'home.khata': 'Khata', 'home.typeInstead': 'Type instead', 'home.go': 'Go',
  'home.voiceOff': 'Voice is off on this copy. Type the order; it works the same way.',
  'home.alertsOn': 'Payment alerts on: Tula hears every UPI payment', 'home.alertsOff': 'Turn on payment alerts',
  'home.unmatched': '{n} payments without a bill', 'home.demo': 'Demo shop',
  'bill.youSaid': 'You said', 'bill.walkin': 'Walk-in', 'bill.total': 'Total', 'bill.upi': 'UPI', 'bill.cash': 'Cash',
  'bill.khata': 'Khata', 'bill.save': 'Save', 'bill.giveBack': 'Give back ₹{n}', 'bill.given': '₹{n} given',
  'bill.account': '{name} account', 'bill.waiting': 'Waiting for payment', 'bill.scan': 'Customer scans with any UPI app.',
  'bill.listening': 'Listening for the payment alert on this phone…', 'bill.paidCash': 'Paid cash', 'bill.paidUpi': 'Paid by UPI',
  'bill.simulate': 'Simulate UPI ✓', 'bill.hide': 'Hide', 'bill.received': '₹{n} received', 'bill.cashReceived': 'cash received',
  'bill.upiReceived': 'UPI received', 'bill.onKhata': 'On khata', 'bill.khataTotal': 'Khata total ₹{n}',
  'bill.nextOrder': 'Next order', 'bill.whatsappTo': 'WhatsApp to {phone}', 'bill.sendWhatsapp': 'Send on WhatsApp',
  'bill.price': 'Set price', 'bill.startKhata': 'Start khata for {name}', 'bill.payNow': 'Take payment now instead',
  'bill.newPerson': '{name} is new. Add the WhatsApp number to start a khata.', 'bill.add': 'Add',
  'bill.addMenu': 'Add to menu', 'bill.new': 'new', 'bill.edit': 'edit', 'bill.removeLast': 'Remove the last entry?',
  'bill.keep': 'Keep', 'bill.remove': 'Remove', 'bill.paidBack': 'paid back', 'bill.receivedLabel': 'Received',
  'bill.khataAfter': 'Khata after this: ₹{n}.', 'bill.which': 'Which bill was this?',
  'khata.title': 'Khata', 'khata.lead': 'Who owes {shop}. Every entry reaches them on WhatsApp.', 'khata.totalDue': 'Total due',
  'khata.sendAll': 'Send month-end bills', 'khata.add': '＋ Add customer', 'khata.companies': 'Companies', 'khata.people': 'People',
  'khata.recent': 'Recent', 'khata.statement': 'Month-end statement', 'khata.email': 'Email', 'khata.whatsapp': 'WhatsApp',
  'khata.emailTo': 'Email goes to {email}', 'khata.close': 'Close', 'khata.person': 'person', 'khata.peopleN': 'people',
  'khata.name': 'Name', 'khata.phone': 'WhatsApp number', 'khata.company': 'Company (optional)', 'khata.emailOpt': 'Email (optional)',
  'khata.cancel': 'Cancel', 'khata.undo': 'Undo', 'khata.last': 'last {date}', 'khata.newTag': 'new',
  'offers.title': 'Offers', 'offers.lead': 'Say an offer or a festival wish. Tula makes the poster in your language.',
  'offers.say': 'Say an offer', 'offers.orTap': 'Or tap one', 'offers.festivals': 'Festivals coming up',
  'offers.shared': 'posters shared', 'offers.sharedSub': 'Each one shows your shop and “Made with Tula”.',
  'offers.regulars': 'Send to regulars', 'offers.share': 'Share', 'offers.shareHint': 'Share opens WhatsApp with the poster, for Status or any chat.',
  'profile.title': 'Profile', 'profile.edit': 'Edit', 'profile.menu': 'Menu', 'profile.addVoice': 'Add items by voice',
  'profile.payments': 'Payments', 'profile.refer': 'Refer a shop', 'profile.shareWa': 'Share on WhatsApp', 'profile.more': 'More',
  'profile.language': 'Language', 'profile.languageAuto': 'Auto: {state}', 'profile.customerScreen': 'Customer screen',
  'profile.howWell': 'How well Tula hears', 'profile.how': 'How Tula works', 'profile.images': 'Images to share',
  'profile.messages': 'Messages', 'profile.shopName': 'Shop name', 'profile.yourName': 'Your name', 'profile.upi': 'UPI ID',
  'profile.save': 'Save', 'profile.scanQr': 'Scan your shop’s UPI QR', 'profile.qrFound': 'UPI ID found: {id}', 'profile.qrBad': 'That is not a UPI QR. Try the QR your payment app gave you.', 'profile.qrHow': 'One time: scan your shop QR. Tula puts the amount in it for every bill.', 'profile.payStraight': 'Money goes straight to your UPI', 'profile.payStraightSub': 'No gateway, no cut. Tula only notices when it lands.',
  'profile.paidItself': 'Paid shows by itself', 'profile.paidItselfSub': 'The Tula app reads your payment app’s “received” alert and says it aloud, like a soundbox. Same amount twice, it asks. A screenshot never counts.',
  'profile.alertsOn': 'Payment alerts are on', 'profile.alertsOff': 'Turn on payment alerts', 'profile.getApp': 'Get the Tula app',
  'intro.title': 'Say it. Tula counts.', 'intro.s1': 'Say the order', 'intro.s1b': 'Bill and UPI QR. Paid shows green.',
  'intro.s2': 'Add the name and “khata”', 'intro.s2b': 'Goes on their account. They get it on WhatsApp.',
  'intro.s3': 'Say an offer or a wish', 'intro.s3b': 'A poster in your language for WhatsApp.',
  'intro.any': 'Any Indian language. Any mix with English.', 'intro.start': 'Start',
  'inbox.title': 'Money without a bill', 'inbox.lead': 'These payments came in but did not match an open bill.',
  'inbox.toBill': 'Match to a bill', 'inbox.toKhata': 'Khata repayment', 'inbox.sale': 'Count as a sale', 'inbox.from': 'from {name}',
  'misc.nothingYet': 'Nothing yet. Say the first order.', 'misc.noMessages': 'No messages yet.', 'misc.micBlocked': 'Microphone is blocked',
  'misc.micAllow': 'Allow it, or type instead', 'misc.micHttps': 'Open the https link, or type instead', 'misc.makePoster': 'Make a poster',
  'misc.typeIt': 'Voice is off on this copy. Type it the way you would say it.', 'misc.receipt': 'Receipt', 'misc.oneTap': 'One tap each. Opens WhatsApp with the message ready.',
  'misc.monthEnd': 'Month end', 'misc.location': 'Use my location', 'misc.locationDenied': 'Location not allowed', 'misc.outsideIndia': 'Location is outside India',
  'misc.howPaid': 'How is it paid', 'misc.alreadySaved': 'Already saved', 'bill.advance': '₹{n} advance', 'bill.overpay': 'More than due: ₹{n} becomes advance.',
  'profile.customerScreenSub': 'A second phone facing the customer.', 'profile.howWellSub': '47 of 52 spoken orders right, 7 languages.',
  'profile.imagesSub': 'Refer card, posters and screens. Opens for anyone.',
  'toast.saved': 'Saved', 'toast.removed': 'Removed', 'toast.menuUpdated': 'Menu updated', 'toast.shared': 'Shared',
  'toast.added': 'Customer added', 'toast.needNumber': 'Please enter a 10-digit number', 'toast.offline': 'Could not reach the server.',
};

let dict = { ...EN };
let current = 'en';
export const lang = () => current;
export function setLang(code, table) { current = code; dict = { ...EN, ...(table || {}) }; document.documentElement.lang = code; }
export function t(key, vars = {}) {
  const s = dict[key] ?? EN[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}
// Fill every element marked data-i18n (text) or data-i18n-ph (placeholder).
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
}
