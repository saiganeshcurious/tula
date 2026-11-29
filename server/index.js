// Tula server: one process, plain Node. Serves the web screens and the API.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { openDb } from './db.js';
import { hasKey, transcribe, speak } from './sarvam.js';
import { understand } from './understand.js';
import * as E from './engine.js';
import { inr } from './say.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WEB = join(ROOT, 'web');
const PORT = Number(process.env.PORT || 3000);
const DEMO = (process.env.DEMO_MODE ?? 'true') !== 'false';
const db = openDb(process.env.DB_FILE || join(ROOT, 'data', 'tula.db'));

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};
const fail = (res, e) => send(res, e.status || 500, { error: e.message || String(e) });

async function body(req, limit = 6e6) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('too large'), { status: 413 }); chunks.push(c); }
  return Buffer.concat(chunks);
}
const jsonBody = async (req) => { const b = await body(req, 2e5); try { return b.length ? JSON.parse(b) : {}; } catch { throw Object.assign(new Error('bad json'), { status: 400 }); } };
const baseUrl = (req) => process.env.PUBLIC_URL?.replace(/\/$/, '') || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`;

function state() {
  const ctx = E.context(db);
  const recent = db.prepare("SELECT id FROM entries WHERE status != 'void' ORDER BY ts DESC, id DESC LIMIT 12").all().map((r) => E.getEntry(db, r.id));
  const open = db.prepare("SELECT id FROM entries WHERE kind='sale' AND mode='upi' AND status='open' ORDER BY id DESC LIMIT 20").all().map((r) => E.getEntry(db, r.id));
  return {
    shop: ctx.shop, voice: hasKey(), demo: DEMO,
    summary: E.summary(db), recent, open,
    khata: E.khataList(db), companies: E.companyList(db),
    items: ctx.items, contacts: ctx.contacts,
    messages: db.prepare("SELECT * FROM messages WHERE kind != 'post' ORDER BY id DESC LIMIT 10").all(),
    posts_shared: db.prepare("SELECT COUNT(*) AS n FROM messages WHERE kind = 'post'").get().n,
    unmatched: db.prepare("SELECT COUNT(*) AS n FROM alerts WHERE result IN ('unmatched', 'choose')").get().n,
    voice_today: db.prepare("SELECT COUNT(*) AS n FROM entries WHERE said != '' AND ts >= ?").get(new Date(new Date().setHours(0, 0, 0, 0)).toISOString()).n,
  };
}

// Read-back audio cache: the same sentence is never paid for twice.
const ttsCache = new Map();
async function tts(text, lang) {
  const k = `${lang}|${text}`;
  if (ttsCache.has(k)) return ttsCache.get(k);
  const a = await speak(text, lang);
  if (ttsCache.size > 300) ttsCache.delete(ttsCache.keys().next().value);
  ttsCache.set(k, a);
  return a;
}

async function handleLine(text, extra = {}, hint = null, uiLang = null) {
  const ctx = E.context(db);
  const parsed = await understand(text, ctx, hint);
  // A line in English or Roman letters is answered in the app's language (the owner chose it).
  if (uiLang && /^[a-z]{2}$/.test(uiLang) && (!parsed.lang || parsed.lang === 'en')) parsed.lang = uiLang;
  const draft = E.draftFrom(db, parsed, text);
  return { ...extra, transcript: text, draft: publicDraft(draft) };
}
const publicDraft = (d) => { const { parsed, created, ...rest } = d; return { ...rest, understood_by: parsed?.source, parsed }; };

const sse = new Set();
E.events.on('event', (ev) => { const data = `data: ${JSON.stringify(ev)}\n\n`; for (const r of sse) r.write(data); });
setInterval(() => { for (const r of sse) r.write(': ping\n\n'); }, 20000).unref();

async function api(req, res, path) {
  const m = req.method;
  if (path === '/api/health') return send(res, 200, { ok: true, voice_key: hasKey(), demo: DEMO, whatsapp: 'tap_to_send' });
  if (path === '/api/state' && m === 'GET') return send(res, 200, state());

  if (path === '/api/voice' && m === 'POST') {
    if (!hasKey()) return send(res, 503, { error: 'key_not_set', message: 'Voice key not set. Type the order instead, or set SARVAM_API_KEY.' });
    const audio = await body(req);
    if (audio.length < 1200) return send(res, 200, { transcript: '', draft: { kind: 'unknown', say: "Didn't catch that. Please say it again.", lang: 'en' } });
    const t0 = Date.now();
    const stt = await transcribe(audio, req.headers['content-type'] || 'audio/webm');
    if (!stt.text) return send(res, 200, { transcript: '', draft: { kind: 'unknown', say: "Didn't catch that. Please say it again.", lang: stt.lang || 'en' } });
    const qs = new URL(req.url, 'http://x').searchParams;
    const out = await handleLine(stt.text, { stt_lang: stt.lang, ms: { stt: stt.ms } }, qs.get('hint'), qs.get('ui'));
    out.ms.total = Date.now() - t0;
    return send(res, 200, out);
  }
  if (path === '/api/parse' && m === 'POST') {
    const { text, hint, ui } = await jsonBody(req);
    return send(res, 200, await handleLine(String(text || ''), {}, hint || null, ui || null));
  }
  let mm;
  if ((mm = path.match(/^\/api\/drafts\/(\w+)\/answer$/)) && m === 'POST') {
    const d = E.getDraft(mm[1]);
    if (!d) return send(res, 404, { error: 'draft expired, say it again' });
    const next = E.resolveDraft(db, d, await jsonBody(req));
    return send(res, 200, { draft: publicDraft(next) });
  }
  if (path === '/api/entries' && m === 'POST') {
    const b = await jsonBody(req);
    const d = E.getDraft(b.draft_id);
    if (!d) return send(res, 404, { error: 'draft expired, say it again' });
    const out = E.save(db, d, { mode: b.mode, baseUrl: baseUrl(req) });
    if (out.entry?.mode === 'upi' && out.entry.status === 'open') {
      out.upi = E.upiLink(E.context(db).shop, out.entry.total, `Bill ${out.entry.id}`);
    }
    return send(res, 200, out);
  }
  if ((mm = path.match(/^\/api\/entries\/(\d+)$/)) && m === 'DELETE') return send(res, 200, E.voidEntry(db, Number(mm[1])));
  if ((mm = path.match(/^\/api\/entries\/(\d+)\/paid$/)) && m === 'POST') {
    // Owner marks a waiting bill paid by hand: cash, or UPI they saw on their payment app.
    const via = (await jsonBody(req)).via === 'upi' ? 'upi' : 'cash';
    db.prepare("UPDATE entries SET status='paid', mode=?, paid_at=?, paid_via=? WHERE id=? AND status='open'").run(via, new Date().toISOString(), via, Number(mm[1]));
    const entry = E.getEntry(db, Number(mm[1]));
    E.events.emit('event', { type: 'bill_paid', entry });
    return send(res, 200, { entry });
  }

  if (path === '/api/speak' && m === 'POST') {
    const { text, lang } = await jsonBody(req);
    if (!hasKey()) return send(res, 200, { audio: null, reason: 'key_not_set' });
    return send(res, 200, { audio: await tts(String(text || '').slice(0, 480), lang || 'en'), format: 'wav' });
  }

  if (path === '/api/payments/alert' && m === 'POST') return send(res, 200, E.paymentAlert(db, await jsonBody(req)));
  if (path === '/api/payments/notification' && m === 'POST') {
    // The Tula Android app forwards "money received" alerts from payment apps and bank SMS.
    const body = await jsonBody(req);
    let N;
    try { N = await import('./notify.js'); } catch { return send(res, 501, { error: 'notification parser not installed' }); }
    return send(res, 200, await N.handleNotification(db, E, body));
  }
  if (path === '/api/alerts/unmatched' && m === 'GET') return send(res, 200, { alerts: E.unmatched(db), open: db.prepare("SELECT id FROM entries WHERE kind='sale' AND mode='upi' AND status='open' ORDER BY id DESC LIMIT 20").all().map((r) => E.getEntry(db, r.id)) });
  if ((mm = path.match(/^\/api\/alerts\/(\d+)\/assign$/)) && m === 'POST') return send(res, 200, E.assignAlert(db, Number(mm[1]), await jsonBody(req)));
  if (path === '/api/where' && m === 'GET') {
    // Which state is this shop in? From the network address; the app uses it to pick the language.
    const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (!ip || /^(127\.|::1|::ffff:127\.|10\.|192\.168\.)/.test(ip)) return send(res, 200, { state: null, reason: 'local' });
    try {
      const r = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,regionName,countryCode`, { signal: AbortSignal.timeout(3000) });
      const j = await r.json();
      return send(res, 200, { state: j.status === 'success' && j.countryCode === 'IN' ? j.regionName : null });
    } catch { return send(res, 200, { state: null, reason: 'lookup failed' }); }
  }
  if (path === '/api/payments/choose' && m === 'POST') { const b = await jsonBody(req); return send(res, 200, E.choosePayment(db, Number(b.alert_id), Number(b.entry_id))); }
  if (path === '/api/demo/simulate-payment' && m === 'POST') {
    if (!DEMO) return send(res, 403, { error: 'demo mode is off' });
    const b = await jsonBody(req);
    const e = b.entry_id ? E.getEntry(db, Number(b.entry_id)) : null;
    const amount = e ? e.total : Number(b.amount);
    return send(res, 200, E.paymentAlert(db, { amount, payer_name: 'Demo customer', source_app: 'demo', reference: `demo-${Date.now()}` }));
  }

  if (path === '/api/contacts' && m === 'POST') {
    const b = await jsonBody(req);
    const c = E.addContact(db, { ...b, khata: true });
    return send(res, 200, { contact: c, people: E.khataList(db) });
  }
  if (path === '/api/khata' && m === 'GET') return send(res, 200, { people: E.khataList(db), companies: E.companyList(db) });
  if ((mm = path.match(/^\/api\/statement\/(person|company)\/(\d+)$/))) return send(res, 200, E.statement(db, mm[1], Number(mm[2]), baseUrl(req)));
  if (path === '/api/statements' && m === 'GET') {
    // Month end: one statement per company, and one per person who is not in a company.
    const out = [];
    for (const c of E.companyList(db)) if (c.balance > 0) out.push({ kind: 'company', id: c.id, ...E.statement(db, 'company', c.id, baseUrl(req)) });
    for (const a of E.khataList(db)) if (a.balance > 0 && !a.company_id) out.push({ kind: 'person', id: a.id, ...E.statement(db, 'person', a.id, baseUrl(req)) });
    return send(res, 200, { count: out.length, total: out.reduce((s, x) => s + x.total, 0), statements: out });
  }
  if (path === '/api/posts/shared' && m === 'POST') {
    // The owner shared a post: count it (shares are the growth loop's first number).
    const { headline, channel } = await jsonBody(req);
    db.prepare("INSERT INTO messages (ts, kind, text, status) VALUES (?, 'post', ?, ?)").run(new Date().toISOString(), String(headline || '').slice(0, 120), channel === 'status' ? 'status' : 'shared');
    return send(res, 200, { shares: db.prepare("SELECT COUNT(*) AS n FROM messages WHERE kind = 'post'").get().n });
  }
  if ((mm = path.match(/^\/api\/messages\/(\d+)\/sent$/)) && m === 'POST') { db.prepare("UPDATE messages SET status='opened_for_owner' WHERE id=?").run(Number(mm[1])); return send(res, 200, { ok: true }); }

  if (path === '/api/shop' && m === 'PATCH') {
    const b = await jsonBody(req);
    const cur = E.context(db).shop;
    const v = (k, max) => (typeof b[k] === 'string' && b[k].trim() ? b[k].trim().slice(0, max) : cur[k]);
    db.prepare('UPDATE shop SET name = ?, owner = ?, upi_id = ?, upi_name = ?, phone = ? WHERE id = 1').run(v('name', 60), v('owner', 40), v('upi_id', 80), v('name', 60), v('phone', 20));
    E.events.emit('event', { type: 'shop_changed' });
    return send(res, 200, E.context(db).shop);
  }
  if ((mm = path.match(/^\/api\/items\/(\d+)$/)) && m === 'DELETE') { db.prepare('DELETE FROM items WHERE id = ?').run(Number(mm[1])); E.events.emit('event', { type: 'menu_changed' }); return send(res, 200, { ok: true }); }
  if (path === '/api/items' && m === 'GET') return send(res, 200, E.context(db).items);
  if (path === '/api/items' && m === 'POST') {
    const { name, price } = await jsonBody(req);
    if (!name || !(Number(price) > 0)) return send(res, 400, { error: 'name and price needed' });
    db.prepare('INSERT INTO items (name, price) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET price = excluded.price').run(String(name).toLowerCase().trim(), Math.round(Number(price)));
    E.events.emit('event', { type: 'menu_changed' });
    return send(res, 200, E.context(db).items);
  }

  if (path === '/api/qr' && m === 'GET') {
    const data = new URL(req.url, 'http://x').searchParams.get('d') || '';
    const svg = await QRCode.toString(data, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    return send(res, 200, svg, 'image/svg+xml');
  }
  if (path === '/api/tested' && m === 'GET') {
    try { return send(res, 200, JSON.parse(await readFile(join(ROOT, 'tests', 'results', 'latest.json'), 'utf8'))); }
    catch { return send(res, 200, { ready: false }); }
  }
  if (path === '/api/events' && m === 'GET') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write(': hello\n\n');
    sse.add(res); req.on('close', () => sse.delete(res));
    return;
  }
  return send(res, 404, { error: 'not found' });
}

// The page a khata customer opens from WhatsApp: shop, amount, QR, and a button for the payment app.
async function payPage(res, token) {
  const link = db.prepare('SELECT * FROM pay_links WHERE token = ?').get(token);
  const shop = E.context(db).shop;
  if (!link) return send(res, 404, '<h1>This pay link has expired.</h1>', 'text/html; charset=utf-8');
  const acct = db.prepare('SELECT * FROM accounts WHERE id = ?').get(link.account_id);
  const upi = E.upiLink(shop, link.amount, `${shop.name} ${acct.name}`);
  const qr = await QRCode.toString(upi, { type: 'svg', margin: 1 });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pay ${esc(shop.name)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&display=swap"><link rel="stylesheet" href="/style.css"></head>
<body class="pay"><main class="paycard"><p class="label">${esc(shop.name)}</p><h1>₹${inr(link.amount)}</h1>
<p>Khata balance for ${esc(acct.name)}</p><div class="qr">${qr}</div><p class="small">Scan with any UPI app</p>
<a class="pop sun" href="${esc(upi)}">Open UPI app</a>
<p class="small">${link.used_at ? 'Already paid. Thank you.' : 'The shop sees your payment automatically.'}</p><p class="small">Made with Tula तुला</p></main></body></html>`;
  return send(res, 200, html, 'text/html; charset=utf-8');
}

async function sharePage(res, req) {
  const imgs = ['tula-invite-card.png', 'tula-poster-offer-telugu.png', 'tula-poster-rok.png', 'tula-poster-rakhi.png', 'tula-poster-diwali.png', 'tula-screen-01-home.png', 'tula-screen-02-bill.png', 'tula-screen-03-khata.png', 'tula-screen-07-profile.png'];
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tula · share</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;800&display=swap"><link rel="stylesheet" href="/style.css"></head>
<body><main class="page" style="padding-top:8px"><header class="pagehead"><h1>Tula, to share</h1><p>Tap an image to open it full size, then long-press to save or share on WhatsApp.</p></header>
<p><a class="pop go" style="width:100%" href="https://wa.me/?text=${encodeURIComponent('Tula: say the order, it does the bill, the khata and the WhatsApp. Any Indian language. Try it: ' + baseUrl(req))}">Send the Tula link on WhatsApp</a></p>
<div class="menugrid" style="grid-template-columns:1fr">${imgs.map((f) => `<a href="/media/${f}" target="_blank" rel="noopener"><img src="/media/${f}" alt="${f.replace(/tula-|\.png/g, '').replace(/-/g, ' ')}" style="width:100%;border-radius:18px;display:block;box-shadow:var(--shadow)"></a>`).join('')}</div></main></body></html>`;
  return send(res, 200, html, 'text/html; charset=utf-8');
}

async function file(res, path) {
  let p = path === '/' ? '/index.html' : path;
  if (p === '/customer') p = '/customer.html';
  if (p === '/tested') p = '/tested.html';
  const media = path.match(/^\/media\/([\w.-]+\.png)$/);
  if (media) { try { res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600' }); return res.end(await readFile(join(ROOT, 'media', media[1]))); } catch { return send(res, 404, 'Not found', 'text/plain'); } }
  const full = normalize(join(WEB, p));
  if (!full.startsWith(WEB)) return send(res, 403, 'no', 'text/plain');
  try {
    const s = await stat(full);
    if (!s.isFile()) throw new Error();
    res.writeHead(200, { 'content-type': TYPES[extname(full)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(await readFile(full));
  } catch { send(res, 404, 'Not found', 'text/plain'); }
}

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  try {
    if (path.startsWith('/api/')) return await api(req, res, path);
    if (path === '/share') return await sharePage(res, req);
    if (path === '/download' || path === '/tula.apk') {
      const apk = process.env.APK_FILE || join(ROOT, 'dist', 'tula.apk');
      try { const buf = await readFile(apk); res.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-disposition': 'attachment; filename="tula.apk"', 'content-length': buf.length, 'cache-control': 'no-cache' }); return res.end(buf); }
      catch { res.writeHead(302, { location: 'https://github.com/saiganeshcurious/tula/releases/latest/download/tula.apk' }); return res.end(); }
    }
    const pm = path.match(/^\/pay\/(\w+)$/);
    if (pm) return await payPage(res, pm[1]);
    return await file(res, path);
  } catch (e) {
    if (!res.headersSent) fail(res, e);
    else res.end();
  }
}).listen(PORT, () => console.log(`Tula on http://localhost:${PORT}  voice key: ${hasKey() ? 'set' : 'not set'}  demo: ${DEMO}`));
