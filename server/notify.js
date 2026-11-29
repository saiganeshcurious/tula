// Payment alerts from the shop owner's phone. The Android app forwards only notifications that look
// like money coming in; this file decides for sure, pulls out amount / payer / reference, and hands
// the result to the engine so an open bill turns green without anyone checking their phone.

import { say } from './say.js';

// Known payment apps by Android package name. Anything else is treated as an SMS app or unknown.
const APPS = [
  [/^com\.google\.android\.apps\.nbu\.paisa\.merchant/, 'Google Pay for Business'],
  [/^com\.google\.android\.apps\.nbu\.paisa/, 'Google Pay'],
  [/phonepe.*(business|merchant)|(business|merchant).*phonepe/, 'PhonePe Business'],
  [/phonepe/, 'PhonePe'],
  [/^com\.paytm\.business|paytm.*(business|merchant)/, 'Paytm for Business'],
  [/^net\.one97\.paytm|paytm/, 'Paytm'],
  [/^in\.org\.npci\.upiapp/, 'BHIM'],
  [/bharatpe/, 'BharatPe'],
  [/amazon/, 'Amazon Pay'],
  [/cred/, 'CRED'],
  [/mobikwik/, 'MobiKwik'],
];
const SMS_APP = /messaging|\.mms|\.sms|truecaller|textra|messages/;
// Chat, social and email apps: anyone can type "received ₹500" there, so they never count as proof.
const NEVER = /^(com\.whatsapp|com\.whatsapp\.w4b|org\.telegram|org\.thunderdog\.challegram|com\.instagram|com\.facebook|com\.snapchat|org\.thoughtcrime\.securesms|com\.discord|com\.slack|com\.linkedin|com\.twitter|com\.sharechat|in\.mohalla|com\.google\.android\.gm|com\.microsoft\.office\.outlook|com\.yahoo\.mobile|com\.android\.email|com\.samsung\.android\.email|com\.google\.android\.youtube|com\.android\.chrome|com\.google\.android\.apps\.dynamite|us\.zoom|com\.truecaller\.chat|jp\.naver\.line|com\.skype|com\.viber|com\.imo|com\.hike|com\.arattai)/;
// Bank / app SMS come from DLT headers such as "AD-HDFCBK", "VM-SBIUPI-S" or "ICICIB". A phone number or a
// contact name means a person typed it.
const DLT_HEADER = /^(?:[A-Z]{2}-)?[A-Z0-9]{5,9}(?:-[A-Z])?$/;
const BANKS = [
  [/\bsbi\b|state bank/i, 'SBI'],
  [/hdfc/i, 'HDFC Bank'],
  [/icici/i, 'ICICI Bank'],
  [/\baxis\b/i, 'Axis Bank'],
  [/kotak/i, 'Kotak Bank'],
  [/canara/i, 'Canara Bank'],
  [/union bank|\bubi\b/i, 'Union Bank'],
  [/bank of baroda|\bbob\b/i, 'Bank of Baroda'],
  [/\bpnb\b|punjab national/i, 'PNB'],
  [/indian bank/i, 'Indian Bank'],
  [/\byes bank/i, 'YES Bank'],
  [/\bidfc/i, 'IDFC FIRST Bank'],
];

function sourceApp(pkg, text) {
  const p = String(pkg || '').toLowerCase();
  for (const [re, name] of APPS) if (re.test(p)) return name;
  if (!p || SMS_APP.test(p)) {
    for (const [re, name] of BANKS) if (re.test(text)) return name;
    return 'SMS';
  }
  return p;
}

// Bank SMS end with safety lines such as "Never share OTP". Those are not OTP messages.
const DISCLAIMERS = /\b(never|do not|don'?t|pls do not|please do not)\s+(share|disclose)\s+(your\s+)?(otp|pin|password|card details)[^.]*\.?|\bnot (you|done by you)\??[^.]*\.?|\bif not (you|done by you|initiated by you)[^.]*\.?/gi;

const NEGATIVE = [
  /\bdebit(ed)?\b/i,
  /\bsent\b(?!\s+you\b)/i,               // "you sent", "sent to" (but "X sent you ₹40" is money in)
  /\byou\s+(have\s+)?paid\b/i,
  /\bpaid\s+(?:(?:₹|rs\.?|inr)\s*[\d,.]+\s+)?to\b(?!\s+your\s+(bank|account|a\/c|wallet))/i,
  /\bspent\b/i,
  /\bwithdraw(n|al)?\b/i,
  /\botp\b|one[\s-]time password|verification code/i,
  /\bcash\s*back\b|\breward|\boffer\b|\bcoupon|\bvoucher|\bscratch\s*card|\bwin\b|\bwon\b|\bget\s+(?:up\s*to\s+)?(?:₹|rs\.?|inr)|\bearn\s+(?:up\s*to\s+)?(?:₹|rs\.?|inr|\d|cashback|rewards?|points|coins)/i,
  /\brequest(ed|ing|s)?\b|\bcollect\b/i,
  /\bfail(ed|ure)?\b|\bdeclined\b|\bunsuccessful\b|\bpending\b|\bcould not\b|\bnot (been )?(received|credited)\b/i,
  /\brefund/i,
  /\bdue\b|\bemi\b|\boverdue\b|\bbill (is )?generated\b/i,
  /\brevers(ed|al)\b|\bcredited back\b|\breturned\b|\bchargeback\b/i,   // our own money coming back
  /\bself[\s-]*transfer|\bown account|\badd(ed)?\s+money\b|\badded to (your )?wallet\b/i,
  /\b(credit\s*card|card)\s+(bill|payment|dues?)\b|\bbill payment\b|\brecharge\b|\byour order\b|\bdelivery\b/i,
];

const POSITIVE = /\breceived\b|\bcredited\b|\bpaid you\b|\bsent you\b|\bhas paid\b|\bdeposited\b|\badded to\b|\bcredit(ed)? of\b|\bpayment of .{0,20} from\b/i;

const AMOUNT = /(?:₹|\brs\b\.?|\binr\b)\s*[:.]?\s*(\d[\d,]*(?:\.\d{1,2})?)/gi;
const BALANCE_BEFORE = /(bal(ance)?|avl|avail(able)?|limit|total)[\s.:a-z]{0,12}$/i;

function findAmount(text) {
  for (const m of text.matchAll(AMOUNT)) {
    const before = text.slice(Math.max(0, m.index - 16), m.index);
    if (BALANCE_BEFORE.test(before)) continue;
    const n = Number(m[1].replace(/,/g, ''));
    if (n > 0 && Number.isFinite(n)) return n;
  }
  return null;
}

const REF_PATTERNS = [
  /upi\/p2[am]\/(\d{10,14})\//i,
  /(?:upi\s*)?(?:ref(?:erence)?|rrn|utr|txn|transaction)\s*(?:no|num|number|id)?\s*[.:#-]?\s*(?:no\.?\s*)?[:#-]?\s*(\d{10,14})\b/i,
  /\bupi\s*[:#-]?\s*(\d{10,14})\b/i,
  /\b(\d{12})\b/,
];
function findRef(text) {
  for (const re of REF_PATTERNS) { const m = text.match(re); if (m) return m[1]; }
  return null;
}

const NOT_A_NAME = /\b(a\/?c|acct|account|bank|upi|wallet|imps|neft|rtgs|mob ?bk|net ?banking|your|you|customer|transfer|xx+|\*+)\b|\d{4,}/i;
const STOP = '(?=\\s+(?:on|via|in|into|to|ref|upi|at|towards|using|for|through|is|has|was|dated|with|thru)\\b|\\s*[.,;:()\\n|]|\\s+-|$)';
const NAME_PATTERNS = [
  /upi\/p2[am]\/\d{10,14}\/([^/\n]+)\//i,
  new RegExp(`\\b(?:trf|transfer|transferred)\\s+from\\s+([A-Za-z][A-Za-z .'&]{1,60}?)${STOP}`, 'i'),
  /\bfrom\s+(?:vpa\s+)?([\w.-]{2,}@[a-z][a-z0-9]+)\b/i,
  new RegExp(`\\bfrom\\s+(?:vpa\\s+)?([A-Za-z][\\w .'&@-]{1,60}?)${STOP}`, 'i'),
  /^\s*([A-Za-z][A-Za-z .'&]{1,60}?)\s+(?:has\s+)?(?:paid|sent)\s+you\b/im,
  new RegExp(`\\bby\\s+vpa\\s+([\\w.-]+@[\\w.-]+?)${STOP}`, 'i'),
];
const VPA = /\b([\w.-]{2,}@[a-z][a-z0-9]{1,})\b/i;

function cleanName(s) {
  if (!s) return null;
  let n = s.replace(/\s+/g, ' ').trim().replace(/[.\-]+$/, '').trim();
  if (n.length < 2 || n.length > 60) return null;
  if (!n.includes('@') && NOT_A_NAME.test(n)) return null;
  if (/^(rs|inr|₹)\b/i.test(n)) return null;
  return n;
}
function findPayer(lines) {
  for (const re of NAME_PATTERNS) {
    for (const line of lines) {
      const m = line.match(re);
      const n = m && cleanName(m[1]);
      if (n) return n;
    }
  }
  for (const line of lines) {
    const m = line.match(VPA);
    if (m) return m[1];
  }
  return null;
}

export function parseNotification({ package: pkg, title, text } = {}) {
  const t = String(title || '').trim();
  const x = String(text || '').trim();
  if (!t && !x) return null;
  const all = `${t}\n${x}`;
  const p = String(pkg || '').toLowerCase();
  if (NEVER.test(p)) return null;
  const checked = all.replace(DISCLAIMERS, ' ');
  if (!POSITIVE.test(checked)) return null;
  // An SMS from a person (number or contact name, not a bank header) is a chat, not a bank alert.
  // Google Messages shows verified senders by brand ("HDFC Bank"), so a known bank name also counts.
  if ((!p || SMS_APP.test(p)) && t && !DLT_HEADER.test(t) && !/\bbank\b/i.test(t) && !BANKS.some(([re]) => re.test(t))) return null;
  for (const re of NEGATIVE) if (re.test(checked)) return null;

  const amt = findAmount(x) ?? findAmount(t);
  if (!amt) return null;
  return {
    amount: Math.round(amt),
    payer_name: findPayer([x, t].filter(Boolean)),
    reference: findRef(all),
    source_app: sourceApp(pkg, all),
  };
}

const LANG2 = (l) => (typeof l === 'string' && /^[a-z]{2}/i.test(l) ? l.slice(0, 2).toLowerCase() : null);

export function handleNotification(db, E, body = {}) {
  const p = parseNotification(body);
  if (!p) return { result: 'ignored' };
  const lang = LANG2(body.lang) || 'en';
  const out = E.paymentAlert(db, { ...p, seen_at: body.posted_at || undefined, via_notification: true });
  const reply = { ...out, amount: p.amount, payer_name: p.payer_name, source_app: p.source_app };
  if (out.result === 'duplicate') {
    // Already counted (same UPI reference): stay quiet so the phone does not announce it twice.
    return { ...reply, say: '', lang };
  }
  if (out.result === 'matched' && out.say) {
    return { ...reply, lang: out.entry?.lang || lang };
  }
  return { ...reply, say: say('received', lang, { amount: p.amount }), lang };
}
