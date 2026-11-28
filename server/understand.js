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
{"intent":"sale|payment|question|undo|unknown","customer":null,"company":null,"items":[{"name":"","qty":1}],"mode":null,"cash_given":null,"amount":null,"method":null,"question":null,"lang":"en"}

Rules:
- intent "sale": items were ordered. "payment": a customer paid back money they owed (e.g. "Ravi paid 500", "Ravi ne 500 diye", "Ravi 500 ichadu", "Ravi 500 kottaru"). "question": the owner asks about money. "undo": cancel or undo the last entry. Otherwise "unknown".
- customer: the person's name if one is said, exactly as said, in English letters (e.g. "Sai", "Ravi", "Lakshmi"). Else null.
- company: a company or office name if said (e.g. "Scaler", "Swiggy"). Else null.
- items: each item with qty as a number. Use the menu name below when it is clearly the same dish, else the item name as said in English letters. Number words in any language become digits (ek/oka/ondu/onnu=1, do/rendu/eradu=2, teen/moodu/mooru=3, dedh=1.5, aadha=0.5).
- mode for a sale: "khata" if it should go on credit (khata, udhaar, udhar, hisab, tab, credit, "likh lo", "baad mein", raasko, raayi, bareyiri, kanakku, lekka). "cash" if cash is said. "upi" if UPI, GPay, PhonePe or scan is said. Else null.
- cash_given: if the owner says how much cash was handed over (e.g. "hundred diya", "500 note"), that number. Else null.
- amount and method: only for intent "payment" (method "upi" or "cash", null if not said).
- question: "collection_today" (today's total, aaj kitna hua), "balance_of" (how much does X owe, kitna baaki), "top_debtors" (who owes the most), "open_bills" (unpaid bills). Else null.
- lang: the main language of the line as a 2-letter code (en, hi, te, kn, ta, bn, mr, gu, ml, pa).
- Never invent prices or totals. Never add items that were not said.

Menu: ${menu.join(', ')}.
Known customers: ${people.join(', ')}.`;
}

export async function understand(line, ctx) {
  const text = String(line || '').trim();
  if (!text) return { intent: 'unknown', items: [], source: 'empty' };
  if (hasKey()) {
    try {
      const { data, ms } = await chatJson(systemPrompt(ctx.items.map((i) => i.name), ctx.people.map((p) => p.name)), text);
      return { ...clean(data), source: 'model', ms };
    } catch (e) {
      // The model failing must never stop the counter: fall back to rules.
      return { ...ruleParse(text, ctx), source: 'rules', error: String(e.message || e) };
    }
  }
  return { ...ruleParse(text, ctx), source: 'rules' };
}

function clean(d) {
  const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  const intent = ['sale', 'payment', 'question', 'undo'].includes(d.intent) ? d.intent : 'unknown';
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
    lang: typeof d.lang === 'string' && /^[a-z]{2}$/.test(d.lang) ? d.lang : 'en',
  };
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
  if (line.includes(',') && !/\d/.test(firstChunk) && firstChunk.trim().split(/\s+/).length <= 3 && !matchItem(ctx.items, firstChunk)) {
    base.customer = firstChunk.trim();
    rest = norm(line.slice(firstChunk.length + 1));
  } else if (matchPeople(people, firstWord, 0.85).length && !matchItem(ctx.items, firstWord)) {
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

  // Items with quantities.
  const words = rest.split(' ');
  const used = new Set();
  let qty = null;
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
        base.items.push({ name: m.item.name, qty: qty ?? 1 });
        for (let k = i; k < i + span; k++) used.add(k);
        qty = null; i += span - 1;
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
