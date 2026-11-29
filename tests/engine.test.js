// Runs without any API key: the rule parser and the money engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, balanceOf } from '../server/db.js';
import { ruleParse } from '../server/understand.js';
import * as E from '../server/engine.js';
import { matchPeople, matchItem } from '../server/match.js';

const fresh = () => openDb(':memory:');
const draft = (db, line) => E.draftFrom(db, ruleParse(line, E.context(db)), line);

test('walk-in order is priced from the menu and waits for UPI', () => {
  const db = fresh();
  const d = draft(db, 'ek chicken biryani, ek coke');
  assert.equal(d.kind, 'sale'); assert.equal(d.mode, 'upi'); assert.equal(d.total, 210);
  const { entry } = E.save(db, d);
  assert.equal(entry.status, 'open');
});

test('cash with change due', () => {
  const db = fresh();
  const d = draft(db, '2 chai, 1 samosa, cash, 100 diya');
  assert.equal(d.total, 50); assert.equal(d.mode, 'cash'); assert.equal(d.change, 50);
});

test('Telugu number words', () => {
  const db = fresh();
  const d = draft(db, 'rendu masala dosa oka coffee');
  assert.equal(d.total, 165);
});

test('khata adds to the right person and queues a WhatsApp line with a pay link', () => {
  const db = fresh();
  const before = balanceOf(db, E.context(db).people.find((p) => p.name === 'Sai Ganesh').id);
  const d = draft(db, 'Sai, one habanero burrito, khata');
  assert.equal(d.mode, 'khata'); assert.equal(d.account.name, 'Sai Ganesh'); assert.equal(d.company.name, 'Scaler');
  const out = E.save(db, d, { baseUrl: 'https://x' });
  assert.equal(out.balance, before + 180);
  assert.match(out.message.text, /Pay now: https:\/\/x\/pay\//);
});

test('credit only for known people: a contact needs a yes, a stranger gets pay-now', () => {
  const db = fresh();
  const known = draft(db, 'Kavya, 2 chai, udhaar');
  assert.equal(known.needs.type, 'new_khata');
  const started = E.resolveDraft(db, known, { start: true });
  assert.equal(started.ready, true); assert.equal(started.account.name, 'Kavya');
  const stranger = draft(db, 'Bob, 1 coke, khata');
  assert.equal(stranger.needs.type, 'no_contact');
  const pay = E.resolveDraft(db, stranger, { pay_now: true });
  assert.equal(pay.mode, 'upi'); assert.equal(pay.ready, true);
});

test('a UPI alert marks the one matching bill paid, and never guesses between two', () => {
  const db = fresh();
  E.save(db, draft(db, '1 coke'));
  const one = E.paymentAlert(db, { amount: 40, reference: 'r1' });
  assert.equal(one.result, 'matched'); assert.equal(one.entry.status, 'paid');
  assert.equal(E.paymentAlert(db, { amount: 40, reference: 'r1' }).result, 'duplicate');
  E.save(db, draft(db, '1 coke')); E.save(db, draft(db, '1 coke'));
  const two = E.paymentAlert(db, { amount: 40, reference: 'r2' });
  assert.equal(two.result, 'choose'); assert.equal(two.options.length, 2);
  assert.equal(E.paymentAlert(db, { amount: 999, reference: 'r3' }).result, 'unmatched');
});

test('repayment lowers the khata', () => {
  const db = fresh();
  const ravi = E.context(db).people.find((p) => p.name === 'Ravi Auto');
  const before = balanceOf(db, ravi.id);
  const d = draft(db, 'Ravi paid 200');
  assert.equal(d.kind, 'payment');
  E.save(db, d);
  assert.equal(balanceOf(db, ravi.id), before - 200);
});

test('company statement covers all its people', () => {
  const db = fresh();
  const scaler = E.context(db).companies.find((c) => c.name === 'Scaler');
  const st = E.statement(db, 'company', scaler.id, 'https://x');
  assert.match(st.text, /Sai Ganesh/); assert.match(st.text, /Priya Sharma/);
  assert.ok(st.total > 0);
});

test('undo voids the last spoken entry', () => {
  const db = fresh();
  const { entry } = E.save(db, draft(db, '1 coke'));
  const u = E.undoLast(db);
  assert.equal(u.entry.id, entry.id); assert.equal(u.entry.status, 'void');
});

test('matching handles spelling variants and first names', () => {
  const people = [{ name: 'Lakshmi' }, { name: 'Ravi Auto' }, { name: 'Ravi Kumar' }];
  assert.equal(matchPeople(people, 'Laxmi')[0].name, 'Lakshmi');
  assert.equal(matchPeople(people, 'Ravi').length, 2);
  const items = [{ name: 'chicken biryani', aliases: ['biryani', 'biriyani'] }, { name: 'chai', aliases: ['chaya', 'tea'] }];
  assert.equal(matchItem(items, 'biriyani').item.name, 'chicken biryani');
  assert.equal(matchItem(items, 'chaya').item.name, 'chai');
  assert.equal(matchItem(items, 'pizza'), null);
});

test('posts: offers and festival wishes become a shareable poster, never quoting the instruction', () => {
  const db = fresh();
  const offer = draft(db, 'Dodla Dairy offer 15% off, share with everyone');
  assert.equal(offer.kind, 'post'); assert.equal(offer.post.discount_pct, 15);
  assert.doesNotMatch(offer.post.line + offer.post.headline, /share with everyone/i);
  assert.match(offer.post.share, /Order on WhatsApp/);
  const wish = draft(db, 'Happy Diwali wish to all customers');
  assert.equal(wish.post.type, 'greeting'); assert.equal(wish.post.occasion, 'diwali'); assert.equal(wish.post.headline, 'Happy Diwali');
  const rakhi = draft(db, 'Rakhi available from 50 rupees, share');
  assert.equal(rakhi.post.price_from, 50); assert.equal(rakhi.post.occasion, 'rakhi');
});

test('a draft saves once: a double tap never records twice (payment, undo, sale)', () => {
  const db = fresh();
  const pay = draft(db, 'Ravi paid 50');
  E.save(db, pay);
  assert.throws(() => E.save(db, pay), /already saved/);
  const sale = draft(db, '1 coke'); E.save(db, sale);
  assert.throws(() => E.save(db, sale), /already saved/);
  E.save(db, draft(db, '1 chai'));
  const u = E.draftFrom(db, { intent: 'undo', lang: 'en' }, 'undo');
  assert.match(u.what, /chai/);
  E.save(db, u);
  assert.throws(() => E.save(db, u), /already saved/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM entries WHERE status = 'void'").get().n, 1);
});

test('"Ravi Kumar" is never Ravi Auto', () => {
  const db = fresh();
  const d = draft(db, 'Ravi Kumar, 1 chai, khata');
  assert.notEqual(d.account?.name, 'Ravi Auto');
  assert.equal(d.needs.type, 'new_khata'); assert.equal(d.needs.contact.name, 'Ravi Kumar');
});

test('money words: decimals, lakh commas, quantity after the item, cash given', () => {
  const db = fresh();
  assert.equal(draft(db, 'chai 2, samosa 3').total, 90);
  assert.equal(draft(db, '2.5 chai').lines[0].qty, 2.5);
  assert.equal(draft(db, 'Ravi paid 1,500').amount, 1500);
  const c = E.draftFrom(db, { intent: 'sale', items: [{ name: 'chai', qty: 2 }], cash_given: 100, lang: 'en' }, 'x');
  assert.equal(c.mode, 'cash'); assert.equal(c.change, 70);
  assert.equal(draft(db, '0 chai').kind, 'unknown');
  assert.equal(draft(db, '5000 chai').kind, 'unknown');
});

test('overpayment is an advance, never a negative due', () => {
  const db = fresh();
  const d = draft(db, 'Ravi paid 99999');
  assert.ok(d.advance > 0); assert.match(d.say, /advance/);
  const out = E.save(db, d);
  assert.match(out.message.text, /Advance with us/);
  assert.doesNotMatch(out.message.text, /₹-/);
});

test('pay links: full address, only the newest is live, company money is split across its people', () => {
  const db = fresh();
  const ctx = E.context(db);
  const scaler = ctx.companies.find((c) => c.name === 'Scaler');
  const people = ctx.people.filter((p) => p.company_id === scaler.id);
  const before = people.map((p) => balanceOf(db, p.id));
  const st = E.statement(db, 'company', scaler.id, 'https://shop.example');
  assert.match(st.text, /Pay now: https:\/\/shop\.example\/pay\//);
  const r = E.paymentAlert(db, { amount: st.total, reference: 'co-1', payer_name: 'Scaler' });
  assert.equal(r.result, 'matched');
  people.forEach((p, i) => assert.equal(balanceOf(db, p.id), 0, `${p.name} cleared (was ${before[i]})`));
  // an old link stops catching money once a newer one exists
  const sai = ctx.people.find((p) => p.name === 'Sai Ganesh');
  E.save(db, draft(db, 'Sai, one habanero burrito, khata'), { baseUrl: 'https://shop.example' });
  E.save(db, draft(db, 'Sai, 1 chai, khata'), { baseUrl: 'https://shop.example' });
  const live = db.prepare('SELECT * FROM pay_links WHERE account_id = ? AND used_at IS NULL').all(sai.id);
  assert.equal(live.length, 1);
  assert.equal(E.paymentAlert(db, { amount: 180, reference: 'old-link' }).result, 'unmatched');
});

test('a payer who owns a pay link is a repayment even when a counter bill has the same amount', () => {
  const db = fresh();
  E.save(db, draft(db, 'Kavya, 2 chai, udhaar') /* needs a yes */ .ready ? draft(db, 'x') : draft(db, '1 coke'));
  const lak = E.context(db).people.find((p) => p.name === 'Lakshmi');
  const link = E.payLink(db, lak.id, balanceOf(db, lak.id), 'https://shop.example');
  const amount = balanceOf(db, lak.id);
  // a waiting counter bill of the same amount
  db.prepare("INSERT INTO entries (ts, kind, mode, status, items, total, said, lang) VALUES (?, 'sale', 'upi', 'open', '[]', ?, 'x', 'en')").run(new Date().toISOString(), amount);
  const r = E.paymentAlert(db, { amount, reference: 'lak-1', payer_name: 'LAKSHMI' });
  assert.equal(r.result, 'matched'); assert.equal(r.entry.kind, 'payment'); assert.equal(balanceOf(db, lak.id), 0);
  assert.ok(link.url.startsWith('https://shop.example/pay/'));
});

test('a number that is already someone else is not silently renamed', () => {
  const db = fresh();
  assert.throws(() => E.addContact(db, { name: 'Someone Else', phone: '+919000000103', khata: true }), /already saved as Ravi Auto/);
});
