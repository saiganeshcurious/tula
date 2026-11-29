// Turn one spoken (or typed) line into a structured intent.
// With a key: Sarvam's model reads any language mix. Without: a small rule parser for typed lines.
// Either way the result is only structure. Prices and totals are worked out later, in plain code.

import { chatJson, hasKey } from './sarvam.js';
import { norm, wordToNumber, matchItem, matchPeople } from './match.js';

const KHATA_WORDS = ['khata', 'khaata', 'udhaar', 'udhar', 'udaar', 'hisab', 'hisaab', 'tab', 'credit', 'account', 'likh lo', 'likh do', 'baad mein', 'baadmein', 'later', 'raasko', 'raayi', 'rasko', 'bareyiri', 'bari', 'ezhudhu', 'ezhuthu', 'lekka', 'kanakku', 'खाता', 'उधार', 'ఖాతా', 'అప్పు', 'ಖಾತೆ', 'ಸಾಲ', 'கணக்கு'];
const CASH_WORDS = ['cash', 'nagad', 'naqad', 'nagadu', 'kaash', 'कैश', 'నగదు', 'ಕ್ಯಾಶ್'];
const UPI_WORDS = ['upi', 'gpay', 'phonepe', 'paytm', 'online', 'scan'];

export const QUESTIONS = ['collection_today', 'balance_of', 'top_debtors', 'open_bills'];

function systemPrompt(menu, people) {
  return `You read one line spoken by a shop owner at a busy counter in India and return JSON only.
The line can be in any Indian language or a mix with English (Hinglish, Tenglish, Kanglish, Tanglish and so on), in any script.

Return exactly this JSON shape:
{"intent":"sale|payment|question|undo|post|menu|unknown","customer":null,"company":null,"items":[{"name":"","qty":1}],"mode":null,"cash_given":null,"amount":null,"method":null,"question":null,"post":null,"menu":null,"lang":"en"}

Rules:
- intent "post": the owner wants to tell customers about an offer, a new arrival or a festival greeting and share it (e.g. "Dodla Dairy offer, 15 percent off on selected products, share with everyone", "ROK milk launched", "Rakhi available from 50 rupees", "Diwali crackers available", "Happy Dasara wish to all customers"). Then fill "post":
  {"type":"offer|new|greeting","occasion":null,"brand":null,"product":null,"discount_pct":null,"price_from":null,"headline":"","line":""}
  occasion is one of diwali, dasara, rakhi, holi, eid, christmas, newyear, sankranti, pongal, ugadi, onam, ganesh, or null.
  headline and line are what CUSTOMERS will read on the poster, written by the shop. They must never repeat the owner's instruction (no "share", "send", "everyone", "andariki", "sabko", "wish to all customers"). headline: at most 6 words. line: at most 14 words, warm, inviting. Write both in the language and script the owner spoke; brand and product names stay in English letters. Use a number only if the owner said it. Never invent a discount or price.
  Examples:
  "Dodla Dairy offer, 15 percent off on selected products, share with everyone" -> {"type":"offer","brand":"Dodla Dairy","product":"selected products","discount_pct":15,"headline":"Dodla Dairy: 15% off","line":"15% off on selected Dodla Dairy products. Come by today!"}
  "Dodla dairy lo 15 percent off, andariki share cheyyi" -> {"type":"offer","brand":"Dodla Dairy","discount_pct":15,"headline":"Dodla Dairy పై 15% తగ్గింపు","line":"ఎంపిక చేసిన Dodla Dairy ఉత్పత్తులపై 15% తగ్గింపు. ఈరోజే రండి!"}
  "ROK milk launched, share" -> {"type":"new","brand":"ROK","product":"milk","headline":"ROK milk is here","line":"Fresh ROK milk now at our shop. Try it today!"}
  "sabko Diwali ki shubhkamnayein bhejo" -> {"type":"greeting","occasion":"diwali","headline":"दिवाली की शुभकामनाएं","line":"आपको और आपके परिवार को रोशनी भरी दिवाली की शुभकामनाएं।"}
- intent "menu": the owner is adding items to the menu or setting prices, not selling (e.g. "burrito 180", "add samosa 20 and chai 15", "masala dosa price 70", "Dodla milk half litre 30 menu lo add cheyyi"). Then fill "menu": [{"name":"item in English letters","price":number}]. Never invent a price.
- intent "sale": items were ordered. "payment": a customer paid back money they owed (e.g. "Ravi paid 500", "Ravi ne 500 diye", "Ravi 500 ichadu", "Ravi 500 kottaru"). "question": the owner asks about money. "undo": cancel or undo the last entry. Otherwise "unknown".
- customer: the person's name if one is said, exactly as said, in English letters (e.g. "Sai", "Ravi", "Lakshmi"). Else null.
- company: a company or office name if said (e.g. "Scaler", "Swiggy"). Else null.
- items: each item with qty as a number. Use the menu name below ONLY when it is the very same dish (spelling or language differences only). If any word of the dish differs, keep the name exactly as said, in English letters: "mango lassi" is NOT "sweet lassi", "egg biryani" is NOT "veg biryani", "plain dosa" is NOT "masala dosa"; Tula will ask the owner the price. Number words in any language become digits (ek/oka/ondu/onnu=1, do/rendu/eradu=2, teen/moodu/mooru=3, dedh=1.5, aadha=0.5).
- mode for a sale: "khata" if it should go on credit (khata, udhaar, udhar, hisab, tab, credit, "likh lo", "baad mein", raasko, raayi, bareyiri, kanakku, lekka). "cash" if cash is said. "upi" if UPI, GPay, PhonePe or scan is said. Else null.
- cash_given: if the owner says how much cash was handed over (e.g. "hundred diya", "500 note"), that number. Else null.
- amount and method: only for intent "payment" (method "upi" or "cash", null if not said).
- question: "collection_today" (today's total, aaj kitna hua), "balance_of" (how much does X owe, kitna baaki), "top_debtors" (who owes the most), "open_bills" (unpaid bills). Else null.
- lang: the main language of the line as a 2-letter code (en, hi, te, kn, ta, bn, mr, gu, ml, pa).
- Never invent prices or totals. Never add items that were not said.

Menu: ${menu.join(', ')}.
Known customers: ${people.join(', ')}.`;
}

export async function understand(line, ctx, hint = null) {
  const text = String(line || '').trim();
  if (!text) return { intent: 'unknown', items: [], source: 'empty' };
  if (hint === 'menu') { const menu = ruleMenu(text); if (menu.length && !hasKey()) return { intent: 'menu', menu, items: [], lang: scriptLang(text), source: 'rules' }; }
  if (hasKey()) {
    try {
      const sys = systemPrompt(ctx.items.map((i) => i.name), ctx.people.map((p) => p.name)) + (hint === 'menu' ? '\nThe owner is on the MENU screen: this line adds items with prices, so use intent "menu".' : '');
      const { data, ms } = await chatJson(sys, text);
      const c = clean(data);
      // Menu lines: if the model named the intent but not the prices, read them straight from the sentence.
      if (c.intent === 'menu' && !c.menu?.length) c.menu = ruleMenu(text);
      if (hint === 'menu' && c.intent !== 'menu' && ruleMenu(text).length) { c.intent = 'menu'; c.menu = ruleMenu(text); }
      return { ...c, source: 'model', ms };
    } catch (e) {
      // The model failing must never stop the counter: fall back to rules.
      return { ...ruleParse(text, ctx), source: 'rules', error: String(e.message || e) };
    }
  }
  return { ...ruleParse(text, ctx), source: 'rules' };
}

function clean(d) {
  const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  const intent = ['sale', 'payment', 'question', 'undo', 'post', 'menu'].includes(d.intent) ? d.intent : 'unknown';
  return {
    intent,
    customer: d.customer ? String(d.customer).trim() : null,
    company: d.company ? String(d.company).trim() : null,
    items: Array.isArray(d.items) ? d.items.filter((i) => i && i.name).map((i) => ({ name: String(i.name).trim(), qty: num(i.qty) ?? 1 })) : [],
    mode: ['upi', 'cash', 'khata'].includes(d.mode) ? d.mode : null,
    cash_given: num(d.cash_given),
    amount: num(d.amount),
    method: ['upi', 'cash'].includes(d.method) ? d.method : null,
    question: QUESTIONS.includes(d.question) ? d.question : null,
    post: d.intent === 'post' && d.post ? cleanPost(d.post) : null,
    menu: d.intent === 'menu' && Array.isArray(d.menu) ? d.menu.filter((m) => m && m.name && Number(m.price) > 0).map((m) => ({ name: String(m.name).trim().toLowerCase().slice(0, 40), price: Math.round(Number(m.price)) })) : null,
    lang: typeof d.lang === 'string' && /^[a-z]{2}$/.test(d.lang) ? d.lang : 'en',
  };
}

export const OCCASIONS = ['diwali', 'dasara', 'rakhi', 'holi', 'eid', 'christmas', 'newyear', 'sankranti', 'pongal', 'ugadi', 'onam', 'ganesh'];
function cleanPost(p) {
  const n = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  const str = (v, max) => (v ? String(v).trim().slice(0, max) : null);
  return {
    type: ['offer', 'new', 'greeting'].includes(p.type) ? p.type : 'offer',
    occasion: OCCASIONS.includes(p.occasion) ? p.occasion : null,
    brand: str(p.brand, 40), product: str(p.product, 60),
    discount_pct: n(p.discount_pct), price_from: n(p.price_from),
    headline: str(p.headline, 60), line: str(p.line, 140),
  };
}

// Typed posts without a model: "Dodla Dairy offer 15% off, share", "Happy Diwali wish", "Rakhi from 50 rupees".
const OCC_WORDS = { diwali: ['diwali', 'deepavali', 'patakha', 'pataka', 'crackers', 'dipawali'], dasara: ['dasara', 'dussehra', 'dasera', 'vijayadashami'], rakhi: ['rakhi', 'raksha bandhan', 'rakshabandhan'], holi: ['holi'], eid: ['eid'], christmas: ['christmas', 'xmas'], newyear: ['new year'], sankranti: ['sankranti', 'sankranthi'], pongal: ['pongal'], ugadi: ['ugadi'], onam: ['onam'], ganesh: ['ganesh', 'vinayaka', 'chaturthi'] };
export function rulePost(line) {
  const t = norm(line);
  const occasion = Object.keys(OCC_WORDS).find((k) => OCC_WORDS[k].some((w) => t.includes(w))) || null;
  const isShare = /\b(share|offer|off|discount|launch|launched|new|arrived|available|wish|wishes|happy|greet|sale)\b/.test(t) || /%/.test(line);
  if (!isShare && !occasion) return null;
  const pct = line.match(/(\d{1,2})\s*(%|percent|per cent|pc)/i);
  const from = line.match(/(?:from|starting|se shuru|nunchi)\s*(?:rs\.?|₹)?\s*(\d+)|(?:rs\.?|₹)\s*(\d+)/i);
  const greeting = /\b(happy|wish|wishes|greet)\b/.test(t) && !pct;
  const launched = /\b(launch|launched|new|arrived)\b/.test(t);
  const subject = line.replace(/\b(share|cheyyi|cheyyandi|andariki|andarki|sabko|bhejo|bhej do|karo|lo|with everyone|to everyone|to all|all customers|customers|offer|launched|launch|available|please|wish|wishes|percent|off)\b/gi, ' ')
    .replace(/(\d{1,2})\s*(%|percent|per cent|pc)\s*(off)?/gi, ' ').replace(/[,.!]/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    type: greeting ? 'greeting' : launched ? 'new' : 'offer', occasion,
    brand: null, product: subject.slice(0, 60) || null,
    discount_pct: pct ? Number(pct[1]) : null, price_from: from ? Number(from[1] || from[2]) : null,
    headline: null, line: null,
  };
}

// "burrito 180, chai 15 and samosa 20" -> [{name, price}] without a model.
export function ruleMenu(line) {
  const out = [];
  const re = /([\p{L}][\p{L} .'-]*?)\s*(?:price|rate|daam|-|:|=|at|for|rs\.?|₹|rupees|rupaye|rupay)*\s*(?:rs\.?|₹)?\s*(\d{1,5})\b/giu;
  for (const m of String(line).matchAll(re)) {
    const name = m[1].replace(/\b(add|and|aur|mariyu|menu|to|the|price|rate|item|items|lo|cheyyi|karo)\b/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    if (name.length >= 2) out.push({ name: name.slice(0, 40), price: Number(m[2]) });
  }
  return out;
}

// Script of the line tells us the language when there is no model.
export function scriptLang(s) {
  if (/[ఀ-౿]/.test(s)) return 'te';
  if (/[ಀ-೿]/.test(s)) return 'kn';
  if (/[஀-௿]/.test(s)) return 'ta';
  if (/[ঀ-৿]/.test(s)) return 'bn';
  if (/[ഀ-ൿ]/.test(s)) return 'ml';
  if (/[઀-૿]/.test(s)) return 'gu';
  if (/[ऀ-ॿ]/.test(s)) return 'hi';
  return 'en';
}

const has = (t, words) => words.some((w) => new RegExp(`(^|\\s)${norm(w)}(\\s|$)`, 'u').test(t));

// Rule parser for typed lines when there is no model. Handles the common counter phrasings.
export function ruleParse(line, ctx) {
  const t = norm(line);
  const lang = scriptLang(line);
  const base = { customer: null, company: null, items: [], mode: null, cash_given: null, amount: null, method: null, question: null, lang };

  if (/^(undo|cancel|galat|wrong|hatao|tees?eyi)\b/.test(t)) return { ...base, intent: 'undo' };
  if (/\b(menu|price|rate|daam)\b/.test(t) && ruleMenu(line).length) return { ...base, intent: 'menu', menu: ruleMenu(line) };
  if (/\b(share|offer|discount|launched|wish|happy)\b|%/.test(t + (line.includes('%') ? ' %' : ''))) {
    const post = rulePost(line);
    if (post) return { ...base, intent: 'post', post };
  }

  if (/(kitna|how much|entha|eshtu|evvalavu).*(collection|hua|today|aaj|ivala|ivattu|indru)|(collection|aaj ka total|today.?s total)/.test(t)) return { ...base, intent: 'question', question: 'collection_today' };
  if (/(who owes|sabse zyada|most due|top due|ekkuva baaki)/.test(t)) return { ...base, intent: 'question', question: 'top_debtors' };
  if (/(open bills|pending bills|baaki bills)/.test(t)) return { ...base, intent: 'question', question: 'open_bills' };
  const bal = t.match(/^(\p{L}+)(?: ka| ki| ke| di)? (?:kitna baaki|kitna dena|balance|how much (?:does )?\p{L}* ?owe|entha baaki|eshtu baaki)/u) || t.match(/how much (?:does )?(\p{L}+) owe/u);
  if (bal) return { ...base, intent: 'question', question: 'balance_of', customer: bal[1] };

  // Customer: the first word(s) before a comma, or the first word if it is a known person.
  const people = [...ctx.people, ...ctx.contacts];
  let rest = t;
  const firstChunk = line.split(/[,،]/)[0];
  const firstWord = t.split(' ')[0];
  if (line.includes(',') && !/\d/.test(firstChunk) && wordToNumber(norm(firstChunk).split(' ')[0]) === null && firstChunk.trim().split(/\s+/).length <= 3 && !matchItem(ctx.items, firstChunk)) {
    base.customer = firstChunk.trim();
    rest = norm(line.slice(firstChunk.length + 1));
  } else if ((matchPeople(people, firstWord, 0.85).length || (has(t, KHATA_WORDS) && /^\p{Lu}/u.test(line.trim()) && wordToNumber(firstWord) === null)) && !matchItem(ctx.items, firstWord)) {
    base.customer = firstWord;
    rest = t.split(' ').slice(1).join(' ');
  }
  // Company: a known company word anywhere.
  for (const c of ctx.companies) {
    if (new RegExp(`(^|\\s)${norm(c.name)}(\\s|$)`).test(rest)) { base.company = c.name; rest = rest.replace(norm(c.name), ' ').trim(); }
  }

  // Payment back: "<name> paid 500", "<name> ne 500 diye", "500 ichadu".
  const pay = rest.match(/(?:paid|pay kiya|ne|gave|diye|diya|ichadu|ichindi|kottaru|kotta|koduthaar|jama)\D*(\d+)|(\d+)\s*(?:paid|diye|diya|ichadu|kottaru|koduthaar|jama|received)/);
  if (base.customer && pay && !ctx.items.some((i) => rest.includes(norm(i.name)))) {
    return { ...base, intent: 'payment', amount: Number(pay[1] || pay[2]), method: has(rest, CASH_WORDS) ? 'cash' : has(rest, UPI_WORDS) ? 'upi' : null };
  }

  // Items with quantities. "2 chai" (number first) or "chai 2" (number after): decided by how the line starts.
  const words = rest.split(' ');
  const used = new Set();
  let qty = null;
  const qtyAfter = words.length > 1 && wordToNumber(words[0]) === null && !!matchItem(ctx.items, words[0]);
  for (let i = 0; i < words.length; i++) {
    const n = wordToNumber(words[i]);
    if (n !== null) { qty = n; continue; }
    for (const span of [3, 2, 1]) {
      if (i + span > words.length) continue;
      const span_words = words.slice(i, i + span);
      if (span_words.some((w) => wordToNumber(w) !== null)) continue;
      const phrase = span_words.join(' ');
      const m = matchItem(ctx.items, phrase);
      if (m && m.score >= (span > 1 ? 0.85 : 0.8) && !used.has(i)) {
        let q = qty;
        // "chai 2": a number right after the item, when no other item follows it, is this item's quantity.
        const after = words[i + span] !== undefined ? wordToNumber(words[i + span]) : null;
        const nextIsItem = words[i + span + 1] !== undefined && matchItem(ctx.items, words[i + span + 1]);
        if (q === null && after !== null && (qtyAfter || !nextIsItem) && !/^(diya|diye|note|ichadu|kottaru)$/.test(words[i + span + 1] || '')) { q = after; used.add(i + span); }
        base.items.push({ name: m.item.name, qty: q ?? 1 });
        for (let k = i; k < i + span; k++) used.add(k);
        qty = null; i += span - 1 + (used.has(i + span) ? 1 : 0);
        break;
      }
    }
  }
  if (has(rest, KHATA_WORDS)) base.mode = 'khata';
  else if (has(rest, CASH_WORDS)) base.mode = 'cash';
  else if (has(rest, UPI_WORDS)) base.mode = 'upi';
  const cg = rest.match(/(\d+)\s*(?:diya|diye|ichadu|note|given|kottaru|koduthaar)/);
  if (cg) { base.cash_given = Number(cg[1]); base.mode = base.mode || 'cash'; }
  // A bare number after the items with no "cash given" word is ignored on purpose: prices come from the menu.
  return { ...base, intent: base.items.length ? 'sale' : 'unknown' };
}
