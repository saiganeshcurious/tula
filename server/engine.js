// The counter's brain. The AI only says what was asked for; everything here is plain code:
// prices, totals, change, khata balances, which bill a payment belongs to.

import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { now, json, balanceOf, companyBalance } from './db.js';
import { matchItem, matchPeople, norm } from './match.js';
import { say, itemsLine, inr } from './say.js';

export const events = new EventEmitter();
events.setMaxListeners(100);

const drafts = new Map(); // draft id -> draft, kept 15 minutes
const PUBLIC = (process.env.PUBLIC_URL || '').replace(/\/$/, ''); // full address for links in customer messages
const DRAFT_TTL = 15 * 60e3;
const OPEN_BILL_WINDOW = 3 * 3600e3; // a UPI alert matches bills from the last 3 hours

export function context(db) {
  return {
    shop: db.prepare('SELECT * FROM shop WHERE id = 1').get(),
    items: db.prepare('SELECT * FROM items ORDER BY name').all().map((i) => ({ ...i, aliases: json(i.aliases) })),
    people: db.prepare('SELECT a.*, c.name AS company FROM accounts a LEFT JOIN companies c ON c.id = a.company_id').all(),
    contacts: db.prepare('SELECT * FROM contacts ORDER BY name').all(),
    companies: db.prepare('SELECT * FROM companies ORDER BY name').all(),
  };
}

const id = () => randomBytes(6).toString('hex');
function keep(d) {
  d.id = id(); d.created = Date.now();
  drafts.set(d.id, d);
  for (const [k, v] of drafts) if (Date.now() - v.created > DRAFT_TTL) drafts.delete(k);
  return d;
}
export const getDraft = (draftId) => drafts.get(draftId) || null;

// Pick one person when the match is clear; ask when two are close.
function resolve(list, spoken) {
  const found = matchPeople(list, spoken);
  if (!found.length) return { none: true };
  if (found.length > 1 && found[0].score - found[1].score < 0.06) return { choose: found.slice(0, 3) };
  return { one: found[0] };
}

// ---------- one spoken line -> a draft the owner confirms ----------
export function draftFrom(db, parsed, said) {
  const ctx = context(db);
  const lang = parsed.lang || 'en';
  const base = { said, lang, parsed };

  if (parsed.intent === 'question') return answer(db, ctx, parsed, lang, said);
  if (parsed.intent === 'undo') {
    const last = db.prepare("SELECT * FROM entries WHERE status != 'void' AND said != '' ORDER BY id DESC LIMIT 1").get();
    if (!last) return keep({ ...base, kind: 'unknown', say: say('again', lang) });
    const e = getEntry(db, last.id);
    const what = e.kind === 'payment' ? `${first(e.customer || '')} ${inr(e.total)}` : `${itemsLine(e.items)} ${inr(e.total)}`;
    return keep({ ...base, kind: 'undo', target: last.id, what, say: say('undoAsk', lang, { what }), ready: true });
  }
  if (parsed.intent === 'menu' && parsed.menu?.length) {
    const lines = parsed.menu.map((m) => { const ex = matchItem(ctx.items, m.name); const same = ex && ex.score >= 0.9; return { name: same ? ex.item.name : m.name, price: m.price, was: same ? ex.item.price : null }; });
    return keep({ ...base, kind: 'menu', menu: lines, ready: true, say: say('menuReady', lang, { n: lines.length, list: lines.map((l) => `${l.name} ${l.price}`).join(', ') }) });
  }
  if (parsed.intent === 'post' && parsed.post) return keep({ ...base, kind: 'post', post: finishPost(parsed.post, ctx.shop, lang, said), ready: true, say: say('postReady', lang) });

  if (parsed.intent === 'payment') {
    const who = parsed.customer ? resolve(ctx.people, parsed.customer) : { none: true };
    if (who.choose) return keep({ ...base, kind: 'payment', amount: parsed.amount, method: parsed.method || 'cash', needs: { type: 'which', options: who.choose.map(pick) }, say: say('which', lang, { name: parsed.customer }) });
    if (!who.one || !parsed.amount) return keep({ ...base, kind: 'unknown', say: say('again', lang) });
    const bal = balanceOf(db, who.one.id);
    const amt = Math.round(parsed.amount);
    if (!(amt > 0) || amt > 1e7) return keep({ ...base, kind: 'unknown', say: say('again', lang) });
    const after = bal - amt;
    return keep({ ...base, kind: 'payment', account: pick(who.one), amount: amt, method: parsed.method || 'cash', balance_after: after, advance: after < 0 ? -after : 0, ready: true,
      say: after < 0 ? say('repaidAdvance', lang, { name: first(who.one.name), amount: amt, advance: -after }) : say('repaid', lang, { name: first(who.one.name), amount: amt, balance: after }) });
  }

  if (parsed.intent !== 'sale' || !parsed.items?.length) return keep({ ...base, kind: 'unknown', say: say('again', lang) });

  // Lines priced from the menu.
  const lines = []; const missing = [];
  for (const it of parsed.items) {
    const m = matchItem(ctx.items, it.name);
    const qty = it.qty === undefined || it.qty === null || it.qty === '' ? 1 : Number(it.qty);
    if (!(qty > 0) || qty > 1000) return keep({ ...base, kind: 'unknown', say: say('again', lang) });
    if (!m) { missing.push({ name: it.name, qty }); continue; }
    lines.push({ item_id: m.item.id, name: m.item.name, qty, price: m.item.price, amount: Math.round(m.item.price * qty) });
  }
  const total = lines.reduce((s, l) => s + l.amount, 0);

  // Pay now, cash, or khata. A company name means it goes on that company's account.
  if (total > 1e6) return keep({ ...base, kind: 'unknown', say: say('again', lang) });
  // Cash handed over means a cash sale, whichever path understood the line.
  let mode = parsed.mode || (parsed.cash_given ? 'cash' : parsed.company ? 'khata' : 'upi');
  const d = { ...base, kind: 'sale', mode, lines, total, missing, cash_given: parsed.cash_given ?? null };

  if (missing.length) {
    d.needs = { type: 'price', item: missing[0].name };
    d.say = say('price', lang, { item: missing[0].name });
    return keep(d);
  }

  if (mode === 'khata') {
    if (!parsed.customer) { d.mode = 'upi'; } else {
      const acct = resolve(ctx.people, parsed.customer);
      if (acct.one) d.account = pick(acct.one);
      else if (acct.choose) { d.needs = { type: 'which', options: acct.choose.map(pick) }; d.say = say('which', lang, { name: parsed.customer }); return keep(d); }
      else {
        // Credit only for people the owner knows: must be in the phone's contacts.
        const c = resolve(ctx.contacts, parsed.customer);
        if (c.one) { d.needs = { type: 'new_khata', contact: { name: c.one.name, phone: c.one.phone } }; d.say = say('newKhata', lang, { name: c.one.name }); return keep(d); }
        if (c.choose) { d.needs = { type: 'which_contact', options: c.choose.map((x) => ({ name: x.name, phone: x.phone })) }; d.say = say('which', lang, { name: parsed.customer }); return keep(d); }
        d.needs = { type: 'no_contact', name: parsed.customer }; d.say = say('noContact', lang, { name: parsed.customer });
        d.mode = 'upi';
        return keep(d);
      }
      if (parsed.company) {
        const co = ctx.companies.find((c) => norm(c.name) === norm(parsed.company));
        if (co) d.company = { id: co.id, name: co.name };
      } else if (d.account?.company_id) {
        d.company = { id: d.account.company_id, name: d.account.company };
      }
    }
  }

  d.ready = true;
  d.say = sayFor(db, d);
  return keep(d);
}

function sayFor(db, d) {
  const items = itemsLine(d.lines);
  if (d.mode === 'khata' && d.account) {
    const bal = balanceOf(db, d.account.id) + d.total;
    d.balance_after = bal;
    return `${items}. ${say('khata', d.lang, { name: first(d.account.name), total: d.total, balance: bal })}`;
  }
  let s = `${items}. ${say('total', d.lang, { total: d.total })}`;
  if (d.mode === 'cash') {
    s += ' ' + say('cash', d.lang);
    if (d.cash_given && d.cash_given > d.total) { d.change = d.cash_given - d.total; s += ' ' + say('change', d.lang, { change: d.change }); }
  }
  return s;
}

const first = (name) => String(name).split(' ')[0];
const pick = (p) => ({ id: p.id, name: p.name, phone: p.phone, company_id: p.company_id ?? null, company: p.company ?? null, lang: p.lang ?? 'en' });

// ---------- offers and festival posts (the growth loop) ----------
import { rulePost } from './understand.js';
const occasionIn = (t) => rulePost(`${t} share`)?.occasion || null;
const OCC_NAME = { diwali: 'Happy Diwali', dasara: 'Happy Dasara', rakhi: 'Happy Raksha Bandhan', holi: 'Happy Holi', eid: 'Eid Mubarak', christmas: 'Merry Christmas', newyear: 'Happy New Year', sankranti: 'Happy Sankranti', pongal: 'Happy Pongal', ugadi: 'Happy Ugadi', onam: 'Happy Onam', ganesh: 'Happy Ganesh Chaturthi' };
function finishPost(p, shop, lang = 'en', said = '') {
  // The poster speaks the owner's language: an English request never gets a Telugu poster.
  const indic = /[\u0900-\u0DFF]/;
  if (lang === 'en' && !indic.test(said) && (indic.test(p.headline || '') || indic.test(p.line || ''))) p = { ...p, headline: null, line: null };
  if (!p.occasion) p = { ...p, occasion: occasionIn(`${said} ${p.product || ''}`) };
  const what = [p.brand, p.product].filter(Boolean).join(' ') || 'Selected products';
  // Safety net: never print the owner's instruction on a customer poster.
  const strip = (t) => t && t.replace(/\b(share( it| this)?( with)?( everyone| all| all customers)?|send( to)?( all| everyone)?|andariki share cheyyi|andariki|sabko bhejo|sabko|wish to all customers|to all customers|with everyone)\b/gi, '').replace(/\s{2,}/g, ' ').replace(/[\s,]+$/, '').trim();
  p = { ...p, headline: strip(p.headline) || null, line: strip(p.line) || null };
  let headline = p.headline;
  if (!headline) {
    if (p.type === 'greeting') headline = OCC_NAME[p.occasion] || 'Warm wishes';
    else if (p.discount_pct) headline = `${p.discount_pct}% off`;
    else if (p.type === 'new') headline = 'Now available';
    else headline = p.occasion ? `${OCC_NAME[p.occasion].replace('Happy ', '')} specials` : 'Special offer';
  }
  let line = p.line;
  if (!line) {
    if (p.type === 'greeting') line = `Warm wishes to you and your family from ${shop.name}.`;
    else line = `${what}${p.price_from ? ` from ₹${inr(p.price_from)}` : ''}${p.discount_pct ? `, ${p.discount_pct}% off` : ''} at ${shop.name}.`;
  }
  const share = `${headline}\n${line}\n\n${shop.name}${shop.phone ? ' · Order on WhatsApp: ' + shop.phone : ''}`;
  return { ...p, what, headline, line, shop: shop.name, shop_phone: shop.phone || null, share };
}

// ---------- the owner's answers to a "needs" question ----------
export function resolveDraft(db, d, answer) {
  const ctx = context(db);
  if (d.needs?.type === 'price' && answer.price > 0) {
    const name = d.missing[0].name;
    db.prepare('INSERT INTO items (name, aliases, price, unit) VALUES (?, ?, ?, ?)').run(norm(name), '[]', Math.round(answer.price), 'piece');
    events.emit('event', { type: 'menu_changed' });
    return draftFrom(db, d.parsed, d.said);
  }
  if ((d.needs?.type === 'which' || d.needs?.type === 'which_contact') && answer.choice) {
    const p = { ...d.parsed, customer: answer.choice.name };
    if (d.needs.type === 'which_contact') return startKhata(db, d, answer.choice);
    // Exact pick: re-run with the full name so it matches one person.
    return draftFrom(db, p, d.said);
  }
  if (d.needs?.type === 'new_khata' && answer.start) return startKhata(db, d, d.needs.contact);
  if (answer.add_contact && answer.add_contact.phone) {
    const c = addContact(db, answer.add_contact);
    return startKhata(db, d, c);
  }
  if (answer.pay_now && d.kind === 'sale' && d.lines?.length && !d.missing?.length) {
    const next = keep({ ...d, mode: 'upi', account: null, company: null, needs: null, ready: true });
    next.say = sayFor(db, next);
    drafts.delete(d.id);
    return next;
  }
  return d;
}

// A new person the owner gives credit to: into the phone book, then a khata.
export function addContact(db, { name, phone, email = null, company = null, khata = false }) {
  const clean = String(phone || '').replace(/[^\d+]/g, '');
  const digits = clean.replace(/\D/g, '');
  if (!name || digits.length < 10) throw Object.assign(new Error('Name and a 10-digit number are needed'), { status: 400 });
  const full = clean.startsWith('+') ? clean : digits.length === 10 ? `+91${digits}` : `+${digits}`;
  const ex = db.prepare('SELECT * FROM contacts WHERE phone = ?').get(full);
  if (!ex) db.prepare('INSERT INTO contacts (name, phone) VALUES (?, ?)').run(String(name).trim().slice(0, 60), full);
  if (khata || company || email) {
    let companyId = null;
    if (company) {
      companyId = (db.prepare('SELECT id FROM companies WHERE lower(name) = lower(?)').get(company)
        || { id: Number(db.prepare('INSERT INTO companies (name) VALUES (?)').run(String(company).trim()).lastInsertRowid) }).id;
    }
    const acct = db.prepare('SELECT * FROM accounts WHERE phone = ?').get(full);
    if (acct && norm(acct.name) !== norm(name)) throw Object.assign(new Error(`This number is already saved as ${acct.name}`), { status: 409 });
    if (acct) db.prepare('UPDATE accounts SET email = COALESCE(?, email), company_id = COALESCE(?, company_id) WHERE id = ?').run(email || null, companyId, acct.id);
    else db.prepare('INSERT INTO accounts (name, phone, company_id, email, lang, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(String(name).trim(), full, companyId, email || null, 'en', now());
  }
  events.emit('event', { type: 'contacts_changed' });
  return { name: String(name).trim(), phone: full };
}

function startKhata(db, d, contact) {
  const lang = d.parsed.lang || 'en';
  const exists = db.prepare('SELECT * FROM accounts WHERE phone = ?').get(contact.phone);
  if (!exists) {
    let companyId = null;
    if (d.parsed.company) {
      const co = db.prepare('SELECT id FROM companies WHERE lower(name) = lower(?)').get(d.parsed.company)
        || { id: Number(db.prepare('INSERT INTO companies (name) VALUES (?)').run(d.parsed.company).lastInsertRowid) };
      companyId = co.id;
    }
    db.prepare('INSERT INTO accounts (name, phone, company_id, lang, created_at) VALUES (?, ?, ?, ?, ?)').run(contact.name, contact.phone, companyId, lang, now());
  }
  return draftFrom(db, { ...d.parsed, customer: contact.name }, d.said);
}

// ---------- save ----------
export function save(db, d, opts = {}) {
  if (!drafts.has(d.id)) throw Object.assign(new Error('already saved'), { status: 409 });
  if (d.kind === 'sale' && !d.ready) throw Object.assign(new Error('draft is not ready'), { status: 409 });
  drafts.delete(d.id); // one draft, one save: a second tap gets "already saved"
  if (d.kind === 'undo') return d.target ? voidEntry(db, d.target, d.lang) : undoLast(db, d.lang);
  if (d.kind === 'menu') {
    const up = db.prepare('INSERT INTO items (name, price) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET price = excluded.price');
    for (const m of d.menu) up.run(m.name, m.price);
    drafts.delete(d.id);
    events.emit('event', { type: 'menu_changed' });
    return { menu: d.menu, say: say('saved', d.lang) };
  }
  if (d.kind === 'payment') return savePayment(db, d.account.id, d.amount, d.method, d.lang, d.said, null, opts.baseUrl);
  if (d.kind !== 'sale' || !d.ready) throw Object.assign(new Error('draft is not ready'), { status: 409 });
  const mode = opts.mode && ['upi', 'cash', 'khata'].includes(opts.mode) ? opts.mode : d.mode;
  if (mode === 'khata' && !d.account) throw Object.assign(new Error('khata needs a known customer'), { status: 409 });
  const ts = now();
  const status = mode === 'upi' ? 'open' : mode === 'cash' ? 'paid' : 'done';
  const token = mode === 'upi' ? id() : null;
  const r = db.prepare(`INSERT INTO entries (ts, kind, mode, status, account_id, company_id, items, total, cash_given, said, lang, paid_at, paid_via, token)
    VALUES (?, 'sale', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(ts, mode, status, mode === 'khata' ? d.account.id : null, mode === 'khata' ? d.company?.id ?? null : null,
    JSON.stringify(d.lines), d.total, d.cash_given, d.said || '', d.lang, mode === 'cash' ? ts : null, mode === 'cash' ? 'cash' : null, token);
  drafts.delete(d.id);
  const entry = getEntry(db, Number(r.lastInsertRowid));
  const out = { entry };
  if (mode === 'khata') {
    out.balance = balanceOf(db, d.account.id);
    out.message = queueMessage(db, 'khata_added', d.account.id, entry, out.balance, opts.baseUrl);
    events.emit('event', { type: 'khata_added', entry, balance: out.balance });
  } else if (mode === 'upi') {
    events.emit('event', { type: 'bill_open', entry });
  } else {
    events.emit('event', { type: 'bill_paid', entry });
  }
  return out;
}

export function savePayment(db, accountId, amount, method, lang, said = '', ref = null, baseUrl = PUBLIC) {
  const ts = now();
  const r = db.prepare(`INSERT INTO entries (ts, kind, mode, status, account_id, items, total, said, lang, paid_at, paid_via, pay_ref)
    VALUES (?, 'payment', ?, 'paid', ?, '[]', ?, ?, ?, ?, ?, ?)`).run(ts, method || 'cash', accountId, Math.round(amount), said, lang || 'en', ts, method || 'cash', ref);
  const entry = getEntry(db, Number(r.lastInsertRowid));
  const balance = balanceOf(db, accountId);
  const message = queueMessage(db, 'repaid', accountId, entry, balance, baseUrl);
  events.emit('event', { type: 'khata_paid', entry, balance });
  return { entry, balance, message };
}

export function undoLast(db, lang = 'en') {
  const last = db.prepare("SELECT * FROM entries WHERE status != 'void' AND said != '' ORDER BY id DESC LIMIT 1").get();
  if (!last) return { entry: null, say: say('again', lang) };
  return voidEntry(db, last.id, lang);
}
export function voidEntry(db, entryId, lang = 'en') {
  db.prepare("UPDATE entries SET status = 'void' WHERE id = ?").run(entryId);
  const entry = getEntry(db, entryId);
  events.emit('event', { type: 'entry_void', entry });
  return { entry, say: say('undone', lang) };
}

export function getEntry(db, entryId) {
  const e = db.prepare(`SELECT e.*, a.name AS customer, a.phone AS phone, c.name AS company FROM entries e
    LEFT JOIN accounts a ON a.id = e.account_id LEFT JOIN companies c ON c.id = e.company_id WHERE e.id = ?`).get(entryId);
  return e ? { ...e, items: json(e.items) } : null;
}

// ---------- money arrives: a payment alert read on the owner's phone ----------
// Never marks paid on a guess: one clear match, else ask, else leave it.
export function paymentAlert(db, a) {
  const amount = Math.round(Number(a.amount));
  if (!(amount > 0)) throw Object.assign(new Error('amount missing'), { status: 400 });
  if (a.reference) {
    const dup = db.prepare('SELECT * FROM alerts WHERE reference = ?').get(String(a.reference));
    if (dup) return { result: 'duplicate', entry: dup.entry_id ? getEntry(db, dup.entry_id) : null };
  }
  const seen = a.seen_at || now();
  const since = new Date(Date.now() - OPEN_BILL_WINDOW).toISOString();
  const open = db.prepare("SELECT id FROM entries WHERE kind = 'sale' AND mode = 'upi' AND status = 'open' AND total = ? AND ts >= ? ORDER BY id DESC").all(amount, since);
  const log = (result, entryId = null) => db.prepare('INSERT INTO alerts (amount, payer_name, source_app, reference, seen_at, result, entry_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(amount, a.payer_name || null, a.source_app || null, a.reference ? String(a.reference) : null, seen, result, entryId);

  const source = a.via_notification ? 'notification' : a.source_app === 'demo' ? 'demo' : 'api';
  const link = liveLink(db, amount);
  // The payer is the khata customer this link was sent to: it is their repayment, not a counter bill.
  const payerIsLinkOwner = link && a.payer_name && linkOwners(db, link).some((n) => matchPeople([{ name: n }], a.payer_name, 0.8).length);
  if (link && (!open.length || payerIsLinkOwner)) return settleLink(db, link, amount, a, log, source);
  if (open.length === 1) {
    const entry = markPaid(db, open[0].id, 'upi', a.reference, source);
    log('matched', entry.id);
    return { result: 'matched', entry, say: say('received', entry.lang, { amount }) };
  }
  if (open.length > 1) {
    const r = log('choose');
    const out = { result: 'choose', alert_id: Number(r.lastInsertRowid), amount, options: open.map((o) => getEntry(db, o.id)), say: say('received', 'en', { amount }) };
    events.emit('event', { type: 'payment_choose', alert_id: out.alert_id, amount, options: out.options });
    return out;
  }
  const r = log('unmatched');
  events.emit('event', { type: 'payment_unmatched', alert_id: Number(r.lastInsertRowid), amount, payer_name: a.payer_name || null });
  return { result: 'unmatched', say: say('received', 'en', { amount }) };
}

// The one live pay link for this amount, if any: unused, and still covered by what is owed.
function liveLink(db, amount) {
  const links = db.prepare('SELECT * FROM pay_links WHERE amount = ? AND used_at IS NULL ORDER BY created_at DESC').all(amount)
    .filter((l) => (l.company_id ? companyBalance(db, l.company_id) : balanceOf(db, l.account_id)) >= amount);
  return links.length === 1 ? links[0] : null;
}
const linkOwners = (db, l) => l.company_id
  ? db.prepare('SELECT name FROM accounts WHERE company_id = ?').all(l.company_id).map((r) => r.name)
  : [db.prepare('SELECT name FROM accounts WHERE id = ?').get(l.account_id)?.name].filter(Boolean);
function settleLink(db, link, amount, a, log, source) {
  db.prepare('UPDATE pay_links SET used_at = ? WHERE token = ?').run(now(), link.token);
  if (link.company_id) {
    // A company pays its month: each person's khata is cleared in turn, biggest first.
    let left = amount, lastEntry = null;
    const people = db.prepare('SELECT * FROM accounts WHERE company_id = ?').all(link.company_id)
      .map((p) => ({ ...p, bal: balanceOf(db, p.id) })).filter((p) => p.bal > 0).sort((x, y) => y.bal - x.bal);
    for (const p of people) { if (left <= 0) break; const part = Math.min(left, p.bal); lastEntry = savePayment(db, p.id, part, 'upi', p.lang, '', a.reference || null).entry; left -= part; }
    if (left > 0 && people[0]) lastEntry = savePayment(db, people[0].id, left, 'upi', people[0].lang, '', a.reference || null).entry;
    const co = db.prepare('SELECT * FROM companies WHERE id = ?').get(link.company_id);
    log('matched', lastEntry?.id ?? null);
    events.emit('event', { type: 'khata_paid', entry: lastEntry, balance: companyBalance(db, link.company_id), source });
    return { result: 'matched', entry: lastEntry, balance: companyBalance(db, link.company_id), say: say('received', 'en', { amount }), company: co?.name };
  }
  const acct = db.prepare('SELECT * FROM accounts WHERE id = ?').get(link.account_id);
  const res = savePayment(db, acct.id, amount, 'upi', acct.lang, '', a.reference || null);
  log('matched', res.entry.id);
  return { result: 'matched', entry: res.entry, balance: res.balance, say: say('repaid', acct.lang, { name: first(acct.name), amount, balance: res.balance }) };
}

// Payments that came in without a matching bill, newest first.
export function unmatched(db) {
  return db.prepare("SELECT * FROM alerts WHERE result IN ('unmatched', 'choose') ORDER BY id DESC LIMIT 30").all();
}

// The owner says what an unmatched payment was: a waiting bill, a khata repayment, a new sale, or nothing.
export function assignAlert(db, alertId, how) {
  const al = db.prepare('SELECT * FROM alerts WHERE id = ?').get(alertId);
  if (!al) throw Object.assign(new Error('no such payment'), { status: 404 });
  if (!['unmatched', 'choose'].includes(al.result)) throw Object.assign(new Error('already sorted'), { status: 409 });
  let entry = null;
  if (how.entry_id) {
    entry = markPaid(db, Number(how.entry_id), 'upi', al.reference);
    if (!entry || entry.status !== 'paid') throw Object.assign(new Error('that bill is not waiting'), { status: 409 });
  } else if (how.account_id) {
    const acct = db.prepare('SELECT * FROM accounts WHERE id = ?').get(Number(how.account_id));
    if (!acct) throw Object.assign(new Error('no such customer'), { status: 404 });
    entry = savePayment(db, acct.id, al.amount, 'upi', acct.lang, '', al.reference).entry;
  } else if (how.sale) {
    const ts = now();
    const r = db.prepare(`INSERT INTO entries (ts, kind, mode, status, items, total, said, lang, paid_at, paid_via, pay_ref)
      VALUES (?, 'sale', 'upi', 'paid', '[]', ?, '', 'en', ?, 'upi', ?)`).run(ts, al.amount, ts, al.reference);
    entry = getEntry(db, Number(r.lastInsertRowid));
    events.emit('event', { type: 'bill_paid', entry });
  } else if (!how.ignore) {
    throw Object.assign(new Error('say what this payment was'), { status: 400 });
  }
  db.prepare('UPDATE alerts SET result = ?, entry_id = ? WHERE id = ?').run(how.ignore ? 'ignored' : 'assigned', entry ? entry.id : null, alertId);
  events.emit('event', { type: 'alert_sorted', alert_id: alertId });
  return { ok: true, entry };
}

export function choosePayment(db, alertId, entryId) {
  const al = db.prepare('SELECT * FROM alerts WHERE id = ?').get(alertId);
  if (!al) throw Object.assign(new Error('no such alert'), { status: 404 });
  if (al.result !== 'choose') throw Object.assign(new Error('already sorted'), { status: 409 });
  const entry = markPaid(db, entryId, 'upi', al.reference);
  if (!entry || entry.status !== 'paid') throw Object.assign(new Error('that bill is not waiting'), { status: 409 });
  db.prepare("UPDATE alerts SET result = 'matched', entry_id = ? WHERE id = ?").run(entryId, alertId);
  events.emit('event', { type: 'alert_sorted', alert_id: alertId });
  return { result: 'matched', entry, say: say('received', entry.lang, { amount: entry.total }) };
}

function markPaid(db, entryId, via, ref, source = 'api') {
  db.prepare("UPDATE entries SET status = 'paid', paid_at = ?, paid_via = ?, pay_ref = ? WHERE id = ? AND status = 'open'").run(now(), via, ref ? String(ref) : null, entryId);
  const entry = getEntry(db, entryId);
  events.emit('event', { type: 'bill_paid', entry, source });
  return entry;
}

// ---------- questions ----------
function todayStart() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); }

export function summary(db) {
  const t = todayStart();
  const r = db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN kind='sale' AND mode='upi' AND status='paid' THEN total END),0) AS upi,
      COALESCE(SUM(CASE WHEN kind='sale' AND mode='cash' AND status='paid' THEN total END),0) AS cash,
      COALESCE(SUM(CASE WHEN kind='sale' AND mode='khata' AND status!='void' THEN total END),0) AS khata,
      COALESCE(SUM(CASE WHEN kind='payment' AND status!='void' THEN total END),0) AS repaid,
      COALESCE(SUM(CASE WHEN kind='sale' AND mode='upi' AND status='open' THEN total END),0) AS open_amount,
      COUNT(CASE WHEN kind='sale' AND mode='upi' AND status='open' THEN 1 END) AS open_count
    FROM entries WHERE ts >= ?`).get(t);
  const due = khataList(db).reduce((s, a) => s + Math.max(a.balance, 0), 0);
  return { ...r, collected: r.upi + r.cash + r.repaid, sales: r.upi + r.cash + r.khata, khata_due: due };
}

export function khataList(db) {
  const accts = db.prepare('SELECT a.*, c.name AS company FROM accounts a LEFT JOIN companies c ON c.id = a.company_id').all();
  return accts.map((a) => ({ ...a, balance: balanceOf(db, a.id), last: db.prepare("SELECT ts FROM entries WHERE account_id = ? AND status != 'void' ORDER BY ts DESC LIMIT 1").get(a.id)?.ts || null }))
    .sort((x, y) => y.balance - x.balance);
}

export function companyList(db) {
  return db.prepare('SELECT * FROM companies ORDER BY name').all().map((c) => ({ ...c, balance: companyBalance(db, c.id),
    people: db.prepare('SELECT id, name FROM accounts WHERE company_id = ?').all(c.id) }));
}

function answer(db, ctx, parsed, lang, said) {
  const base = { kind: 'answer', said, lang, parsed };
  if (parsed.question === 'collection_today') {
    const s = summary(db);
    return keep({ ...base, data: s, say: say('collection', lang, { total: s.collected, upi: s.upi, cash: s.cash, khata: s.khata }) });
  }
  if (parsed.question === 'balance_of' && parsed.customer) {
    const who = resolve(ctx.people, parsed.customer);
    if (!who.one) return keep({ ...base, say: say('again', lang) });
    const balance = balanceOf(db, who.one.id);
    return keep({ ...base, data: { account: pick(who.one), balance }, say: say('balance', lang, { name: first(who.one.name), balance }) });
  }
  if (parsed.question === 'top_debtors') {
    const list = khataList(db).filter((a) => a.balance > 0).slice(0, 3);
    if (!list.length) return keep({ ...base, say: say('noKhataSaid', lang) });
    return keep({ ...base, data: list, say: say('top', lang, { list: list.map((a) => `${first(a.name)} ${inr(a.balance)}`).join(', ') }) });
  }
  if (parsed.question === 'open_bills') {
    const s = summary(db);
    return keep({ ...base, data: s, say: say('open', lang, { count: s.open_count, total: s.open_amount }) });
  }
  return keep({ ...base, kind: 'unknown', say: say('again', lang) });
}

// ---------- messages to customers ----------
export function upiLink(shop, amount, note) {
  const q = new URLSearchParams({ pa: shop.upi_id, pn: shop.upi_name, am: String(amount), cu: 'INR', tn: note.slice(0, 60) });
  return `upi://pay?${q.toString()}`;
}

export function payLink(db, accountId, amount, baseUrl = PUBLIC, companyId = null) {
  const token = id();
  // Only the newest link per person (or company) is live, so an old link never catches new money.
  if (companyId) db.prepare('UPDATE pay_links SET used_at = ? WHERE company_id = ? AND used_at IS NULL').run(now(), companyId);
  else db.prepare('UPDATE pay_links SET used_at = ? WHERE account_id = ? AND company_id IS NULL AND used_at IS NULL').run(now(), accountId);
  db.prepare('INSERT INTO pay_links (token, account_id, company_id, amount, created_at) VALUES (?, ?, ?, ?, ?)').run(token, accountId, companyId, Math.round(amount), now());
  return { token, url: `${baseUrl}/pay/${token}` };
}

const dateStr = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function queueMessage(db, kind, accountId, entry, balance, baseUrl = PUBLIC) {
  const shop = db.prepare('SELECT * FROM shop WHERE id = 1').get();
  const acct = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
  const firstEver = db.prepare("SELECT COUNT(*) AS n FROM entries WHERE account_id = ? AND id != ? AND status != 'void'").get(accountId, entry.id).n === 0;
  const link = balance > 0 ? payLink(db, accountId, balance, baseUrl) : null;
  let text;
  if (kind === 'khata_added') {
    text = `${shop.name} · ${dateStr(entry.ts)}\n${itemsLine(entry.items)}: ₹${inr(entry.total)} on khata\nBalance: ₹${inr(balance)}`;
    if (firstEver) text = `Hi ${first(acct.name)}, ${shop.name} has started a khata for you. You will get a line here for every entry.\n\n` + text;
  } else {
    text = `${shop.name} · ${dateStr(entry.ts)}\nReceived ₹${inr(entry.total)}, thank you.\n${balance < 0 ? `Advance with us: ₹${inr(-balance)}` : `Balance: ₹${inr(balance)}`}`;
  }
  if (link) text += `\nPay now: ${link.url}`;
  text += '\nReply if anything is wrong. Reply STOP to stop these.';
  const r = db.prepare('INSERT INTO messages (ts, account_id, phone, kind, text, status) VALUES (?, ?, ?, ?, ?, ?)').run(now(), accountId, acct.phone, kind, text, 'queued');
  const msg = { id: Number(r.lastInsertRowid), phone: acct.phone, text, wa: waLink(acct.phone, text) };
  events.emit('event', { type: 'message_queued', message: msg });
  return msg;
}

export const waLink = (phone, text) => `https://wa.me/${String(phone).replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

// Month-end statement for one person or a whole company.
export function statement(db, kind, refId, baseUrl = PUBLIC) {
  const shop = db.prepare('SELECT * FROM shop WHERE id = 1').get();
  const accts = kind === 'company'
    ? db.prepare('SELECT * FROM accounts WHERE company_id = ?').all(refId)
    : db.prepare('SELECT * FROM accounts WHERE id = ?').all(refId);
  if (!accts.length) throw Object.assign(new Error('no such account'), { status: 404 });
  const company = kind === 'company' ? db.prepare('SELECT * FROM companies WHERE id = ?').get(refId) : null;
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const lines = [];
  let total = 0;
  for (const a of accts) {
    const rows = db.prepare("SELECT * FROM entries WHERE account_id = ? AND status != 'void' AND ts >= ? ORDER BY ts").all(a.id, monthStart.toISOString());
    const bal = balanceOf(db, a.id);
    total += bal;
    if (company) lines.push(`\n${a.name}: ₹${inr(bal)}`);
    for (const r of rows) {
      const its = json(r.items);
      lines.push(r.kind === 'payment' ? `${dateStr(r.ts)} paid ₹${inr(r.total)}` : `${dateStr(r.ts)} ${itemsLine(its)} ₹${inr(r.total)}`);
    }
  }
  const who = company ? company.name : first(accts[0].name);
  const link = total > 0 ? payLink(db, accts[0].id, total, baseUrl, company ? company.id : null) : null;
  let text = `${shop.name} · statement for ${who}\n${lines.join('\n')}\n\nTotal due: ₹${inr(total)}`;
  if (link) text += `\nPay now: ${link.url}`;
  const email = company ? company.email : accts[0].email;
  const month = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const subject = `${shop.name}: ${month} bill for ${who} (₹${inr(total)})`;
  const mail = email ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` : null;
  return { to: who, phone: accts[0].phone, email: email || null, total, text, subject, wa: waLink(accts[0].phone, text), mail, upi: total > 0 ? upiLink(shop, total, `${shop.name} ${who}`) : null };
}
