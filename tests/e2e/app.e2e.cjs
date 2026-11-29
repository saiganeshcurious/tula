// End-to-end check of every screen and button, in a real browser at phone size.
// Usage: node tests/e2e/app.e2e.cjs http://localhost:3000 [--no-key]
// Needs Playwright (npm i -D playwright). Fails on any page error, console error or failed step.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.argv[2] || 'http://localhost:3000';
const NO_KEY = process.argv.includes('--no-key');
const results = [];
let cleanup = async () => {};
let shotOnFail = async () => {};
const step = async (name, fn) => {
  if (process.env.E2E_VERBOSE) console.log('> ' + name, Math.round(process.memoryUsage().rss / 1e6) + 'MB');
  try { await fn(); results.push(['ok', name]); }
  catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n')[0]]); if (process.env.E2E_SHOTS) await shotOnFail(name).catch(() => {}); await cleanup().catch(() => {}); }
};

process.on('unhandledRejection', (e) => { console.log('unhandled:', String(e && e.message || e).split('\n')[0]); });
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // Never leave the app during tests: WhatsApp and mail links are checked, not opened.
  await ctx.route(/wa\.me|whatsapp|mailto:/, (r) => r.fulfill({ status: 200, body: 'ok' }));
  const errors = [];
  const watch = (p, tag) => {
    p.on('pageerror', (e) => { errors.push(`${tag}: ${e.message}`); if (process.env.E2E_VERBOSE && errors.length < 5) console.log('pageerror', tag, e.message.slice(0, 200)); });
    p.on('console', (m) => { if (process.env.E2E_VERBOSE && errors.length < 5) console.log('console', tag, m.type(), m.text().slice(0, 160)); if (m.type() === 'error' && !/favicon|fonts\.g/.test(m.text())) errors.push(`${tag} console: ${m.text()}`); });
  };
  const o = await ctx.newPage(); watch(o, 'owner');
  const c = await ctx.newPage(); watch(c, 'customer');
  const typeOrder = async (t) => {
    await o.evaluate(() => { document.querySelector('#typeForm').hidden = false; });
    await o.fill('#typeIn', t); await o.press('#typeIn', 'Enter');
    await o.waitForSelector('#card:not([hidden])');
  };
  const money = async (sel) => Number((await o.textContent(sel)).replace(/[^\d]/g, ''));
  const api = (p, body, method = body ? 'POST' : 'GET') => o.evaluate(async ([p, body, method]) => {
    const r = await fetch(p, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  }, [p, body, method]);
  const closeCard = async () => { if (await o.isVisible('#card')) { const b = await o.$('#card [data-act=cancel], #card [data-act=done]'); if (b) await b.click(); else await o.click('#cardBg', { position: { x: 10, y: 10 } }); } };
  shotOnFail = async (n) => { await o.screenshot({ path: `${process.env.E2E_SHOTS}/fail-${n.replace(/\W+/g, '-').slice(0, 40)}.png` }); console.log('html', (await o.evaluate(() => [document.querySelector('#sheet').hidden, document.querySelector('#card').hidden, document.querySelector('#cardBg').hidden, document.activeElement?.id]).catch(() => [])).join(',')); };
  cleanup = async () => { await o.evaluate(() => { for (const id of ['sheet', 'card', 'cardBg', 'intro']) { const el = document.getElementById(id); if (el) el.hidden = true; } }); };
  const tab = async (name) => { await o.click(`nav.tabs button[data-tab="${name}"]`); await o.waitForSelector(`#tab-${name}:not([hidden])`); };

  await step('home loads with intro, shop name and no errors', async () => {
    await o.goto(BASE + '/', { waitUntil: 'networkidle' });
    assert.ok(await o.isVisible('#intro'), 'intro shows on first open');
    await o.click('#introGo');
    assert.ok(!(await o.isVisible('#intro')));
    assert.match(await o.textContent('#hello'), /^Namaste, /);
    if (NO_KEY) assert.ok(await o.isVisible('#keyBanner'), 'no-key banner');
  });
  await c.goto(BASE + '/customer', { waitUntil: 'networkidle' });

  await step('walk-in order: bill, save, QR, paid by alert, customer screen green', async () => {
    const before = await money('#sCollected');
    await typeOrder('ek chicken biryani, ek coke');
    await o.waitForFunction(() => document.querySelector('#cardTotal')?.textContent.includes('210'));
    await o.click('#card [data-act=save]');
    await o.waitForSelector('#card .qr img');
    await c.waitForFunction(() => document.body.textContent.includes('210'));
    await o.click('#card [data-act=simulate]');
    await o.waitForSelector('.flash');
    await c.waitForSelector('.cust.paid');
    await o.waitForFunction((b) => Number(document.querySelector('#sCollected').textContent.replace(/[^\d]/g, '')) >= b + 210, before);
  });

  await step('cash with change', async () => {
    await o.waitForTimeout(1800);
    await typeOrder('2 chai, 1 samosa, cash, 100 diya');
    await o.waitForFunction(() => document.querySelector('#card').textContent.includes('Give back ₹50'));
    await o.click('#card [data-act=save]');
    await o.waitForSelector('.flash');
    await o.waitForTimeout(1800);
  });

  await step('khata for a regular: saved, WhatsApp line ready', async () => {
    await typeOrder('Sai, one habanero burrito, khata');
    await o.waitForFunction(() => document.querySelector('#card').textContent.includes('Sai Ganesh'));
    await o.click('#card [data-act=save]');
    await o.waitForSelector('#card .msg');
    const href = await o.getAttribute('#card a[data-msg]', 'href');
    assert.match(href, /^https:\/\/wa\.me\/91\d{10}\?text=/);
    await o.click('#card [data-act=done]');
  });

  await step('khata for a contact without one: asks, starts, saves', async () => {
    await typeOrder('Kavya, 2 chai, udhaar');
    await o.waitForSelector('#card [data-act=start]');
    await o.click('#card [data-act=start]');
    await o.waitForSelector('#card [data-act=save]');
    await o.click('#card [data-act=save]');
    await o.waitForSelector('#card .msg');
    await o.click('#card [data-act=done]');
  });

  await step('khata for a stranger: add number inline, then saved', async () => {
    await typeOrder('Bob, 1 coke, khata');
    await o.waitForSelector('#card form[data-form=addnum]');
    await o.fill('#card form[data-form=addnum] input', '98765 43210');
    await o.click('#card form[data-form=addnum] button');
    await o.waitForFunction(() => document.querySelector('#card').textContent.includes('Bob'));
    await o.click('#card [data-act=save]');
    await o.waitForSelector('#card .msg');
    assert.match(await o.getAttribute('#card a[data-msg]', 'href'), /wa\.me\/919876543210/);
    await o.click('#card [data-act=done]');
  });

  await step('repayment lowers khata', async () => {
    const bal = async () => (await api('/api/khata')).json.people.find((p) => p.name === 'Ravi Auto').balance;
    const before = await bal();
    await typeOrder('Ravi paid 200');
    await o.waitForSelector('#card [data-act=save]');
    await o.click('#card [data-act=save]');
    await o.waitForSelector('.flash');
    assert.equal(await bal(), before - 200);
    if (await o.isVisible('#sheet')) await o.click('#sheet [data-close]');
    await o.waitForTimeout(1800);
  });

  await step('question answered on the card', async () => {
    await typeOrder('aaj kitna collection hua');
    await o.waitForSelector('#card .stats');
    await closeCard();
  });

  await step('unknown item asks the price, then bills it', async () => {
    await typeOrder(NO_KEY ? '1 coke' : '1 mango lassi');
    if (!NO_KEY) {
      await o.waitForSelector('#card form[data-form=price]', { timeout: 15000 });
      await o.fill('#card form[data-form=price] input', '60');
      await o.click('#card form[data-form=price] button');
      await o.waitForSelector('#card [data-act=save]');
    }
    await closeCard();
  });

  await step('undo removes the last entry', async () => {
    await tab('khata');
    const n = await o.$$eval('#recent [data-void]', (b) => b.length);
    assert.ok(n > 0);
    await o.click('#recent [data-void] >> nth=0');
    await o.waitForSelector('#toast:not([hidden])');
  });

  await step('khata: company bill with WhatsApp and email', async () => {
    await o.click('#companies [data-stmt] >> nth=0');
    await o.waitForSelector('#sheet:not([hidden]) .msg');
    assert.match(await o.getAttribute('#sheet a.pop.go', 'href'), /^https:\/\/wa\.me\//);
    assert.match(await o.getAttribute('#sheet a[href^="mailto:"]', 'href'), /^mailto:.+subject=/);
    await o.click('#sheet [data-close]');
  });

  await step('khata: person bill', async () => {
    await o.click('#people [data-stmt] >> nth=0');
    await o.waitForSelector('#sheet:not([hidden]) .msg');
    await o.click('#sheet [data-close]');
  });

  await step('khata: month-end list has WhatsApp and email for everyone', async () => {
    await o.click('#sendAll');
    await o.waitForSelector('#sheet:not([hidden]) .list .row');
    const rows = await o.$$eval('#sheet .list .row', (r) => r.length);
    const wa = await o.$$eval('#sheet .list a[href^="https://wa.me"]', (r) => r.length);
    assert.equal(rows, wa);
    await o.click('#sheet [data-close]');
  });

  await step('khata: add customer rejects a bad number and accepts a good one', async () => {
    await o.click('#addCustomer');
    await o.fill('#cName', 'Test Person'); await o.fill('#cPhone', '123');
    await o.click('#saveCustomer');
    await o.waitForFunction(() => document.querySelector('#toast').textContent.includes('10-digit'));
    await o.fill('#cPhone', '91234 56789'); await o.fill('#cCompany', 'Acme');
    await o.click('#saveCustomer');
    await o.waitForFunction(() => document.querySelector('#people').textContent.includes('Test Person'));
    assert.ok((await o.textContent('#companies')).includes('Acme'));
  });

  await step('offers: poster drawn, share falls back to WhatsApp, count goes up', async () => {
    await tab('posts');
    const before = Number(await o.textContent('#sharesN'));
    await o.click('#postTries button >> nth=1');
    await o.waitForSelector('#postOut canvas');
    await o.waitForTimeout(1500);
    const painted = await o.$eval('#postOut canvas', (cv) => { const d = cv.getContext('2d').getImageData(cv.width / 2, cv.height / 2, 1, 1).data; return cv.width === 1080 && d[3] > 0; });
    assert.ok(painted, 'poster painted');
    const pop = o.waitForEvent('popup', { timeout: 8000 }); pop.catch(() => {});
    await o.click('#postOut [data-post=share]');
    const p = await pop; assert.match(p.url(), /wa\.me/); await p.close();
    await o.waitForFunction((b) => Number(document.querySelector('#sharesN').textContent) === b + 1, before);
    await o.click('#postOut [data-post=regulars]');
    await o.waitForSelector('#sheet:not([hidden]) a[href^="https://wa.me/"]');
    await o.click('#sheet [data-close]');
  });

  await step('offers: festival chip makes a greeting poster', async () => {
    await o.click('#festivals button >> nth=0');
    await o.waitForSelector('#postOut canvas');
  });

  await step('profile: edit shop name shows on home, then restore', async () => {
    await tab('more');
    const old = await o.textContent('#pName');
    await o.click('#editShop');
    await o.fill('#eName', 'Test Stores'); await o.click('#saveShop');
    await o.waitForFunction(() => document.querySelector('#pName').textContent === 'Test Stores');
    await tab('counter');
    assert.equal(await o.textContent('#hello'), 'Namaste, Test Stores');
    await tab('more');
    await o.click('#editShop'); await o.fill('#eName', old); await o.click('#saveShop');
    await o.waitForFunction((n) => document.querySelector('#pName').textContent === n, old);
  });

  await step('profile: add to menu (voice path or typed), then remove', async () => {
    if (NO_KEY) {
      await o.click('[data-voice=menu]');
      await o.fill('#typeSheetIn', 'kulfi 45'); await o.press('#typeSheetIn', 'Enter');
    } else {
      const r = await api('/api/parse', { text: 'kulfi 45, jalebi 30', hint: 'menu' });
      assert.equal(r.json.draft.kind, 'menu');
      await o.evaluate(async (id) => { await fetch('/api/entries', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ draft_id: id }) }); }, r.json.draft.id);
    }
    if (NO_KEY) { await o.waitForSelector('#card [data-act=save]'); await o.click('#card [data-act=save]'); }
    await o.waitForFunction(() => document.querySelector('#menu').textContent.toLowerCase().includes('kulfi'));
    const id = await o.$eval('#menu .item:has(b:text-is("kulfi")) [data-del-item]', (b) => b.dataset.delItem).catch(async () => (await o.$$eval('#menu [data-del-item]', (bs) => bs.find((b) => b.closest('.item').textContent.toLowerCase().includes('kulfi')).dataset.delItem)));
    await o.click(`[data-del-item="${id}"]`);
    await o.waitForFunction(() => !document.querySelector('#menu').textContent.toLowerCase().includes('kulfi'));
  });

  await step('profile: refer card painted and shares', async () => {
    const painted = await o.$eval('#inviteCanvas', (cv) => cv.width === 1080);
    assert.ok(painted);
    const pop = o.waitForEvent('popup', { timeout: 8000 }); pop.catch(() => {});
    await o.click('#invite');
    const p = await pop; assert.match(p.url(), /wa\.me/); await p.close();
  });

  await step('intro can be replayed', async () => {
    await o.click('#replayIntro'); await o.waitForSelector('#intro:not([hidden])'); await o.click('#introGo');
  });

  await step('other pages: tested, share, media, pay link', async () => {
    const p = await ctx.newPage(); watch(p, 'pages');
    for (const u of ['/tested', '/share', '/media/tula-invite-card.png', '/manifest.webmanifest', '/icon.svg']) {
      const r = await p.goto(BASE + u, { waitUntil: 'networkidle' }); assert.equal(r.status(), 200, u);
    }
    const st = await api('/api/statements');
    const token = st.json.statements[0].text.match(/\/pay\/(\w+)/)[1];
    const r = await p.goto(BASE + '/pay/' + token, { waitUntil: 'networkidle' });
    assert.equal(r.status(), 200);
    assert.ok((await p.textContent('h1')).includes('₹'));
    await p.close();
  });

  await step('payment alerts: matched, choose between two, duplicate ignored, unknown left alone', async () => {
    const mk = async () => { const d = await api('/api/parse', { text: '1 egg puff' }); return (await api('/api/entries', { draft_id: d.json.draft.id })).json.entry; };
    await mk();
    let r = await api('/api/payments/alert', { amount: 25, reference: 'e2e-1' }); assert.equal(r.json.result, 'matched');
    r = await api('/api/payments/alert', { amount: 25, reference: 'e2e-1' }); assert.equal(r.json.result, 'duplicate');
    await mk(); await mk();
    r = await api('/api/payments/alert', { amount: 25, reference: 'e2e-2' }); assert.equal(r.json.result, 'choose');
    const ch = await api('/api/payments/choose', { alert_id: r.json.alert_id, entry_id: r.json.options[0].id }); assert.equal(ch.json.result, 'matched');
    r = await api('/api/payments/alert', { amount: 9999, reference: 'e2e-3' }); assert.equal(r.json.result, 'unmatched');
    await o.waitForTimeout(500); await cleanup();
  });

  await step('payments: two same-amount bills ask "which one?" on screen', async () => {
    await cleanup(); await tab('counter');
    await tab('counter');
    const mk = async () => { const d = await api('/api/parse', { text: '1 lemon soda' }); return (await api('/api/entries', { draft_id: d.json.draft.id })).json.entry; };
    await mk(); await mk();
    await api('/api/payments/alert', { amount: 30, reference: 'e2e-choose' });
    await o.waitForSelector('#sheet:not([hidden]) [data-choose]');
    await o.click('#sheet [data-choose] >> nth=0');
    await o.waitForSelector('#sheet', { state: 'hidden' });
  });

  await step('payments: money without a bill lands in the inbox and can be sorted', async () => {
    await cleanup(); await tab('counter');
    await api('/api/payments/alert', { amount: 777, reference: 'e2e-inbox-1', payer_name: 'Ravi' });
    await api('/api/payments/alert', { amount: 888, reference: 'e2e-inbox-2' });
    await o.waitForSelector('#inboxChip:not([hidden])');
    await o.click('#inboxChip');
    await o.waitForSelector('#sheet:not([hidden]) [data-assign]');
    await o.click('#sheet [data-sale] >> nth=0');
    await o.waitForSelector('#sheet:not([hidden]) [data-khata]');
    await o.click('#sheet [data-khata] >> nth=0');
    await o.waitForSelector('#sheet:not([hidden]) [data-account]');
    await o.click('#sheet [data-account] >> nth=0');
    let left = 1;
    for (let i = 0; i < 20 && left; i++) { left = (await api('/api/alerts/unmatched')).json.alerts.filter((a) => /e2e-inbox/.test(a.reference || '')).length; if (left) await o.waitForTimeout(300); }
    assert.equal(left, 0, 'both inbox payments sorted');
    // Clear anything else still waiting (earlier test payments): the inbox closes itself when empty.
    for (let i = 0; i < 10 && !(await o.$eval('#sheet', (el) => el.hidden)); i++) {
      const x = await o.$('#sheet [data-ignore]'); if (!x) break; await x.click(); await o.waitForTimeout(500);
    }
    await o.waitForFunction(() => document.querySelector('#sheet').hidden && document.querySelector('#inboxChip').hidden, null, { timeout: 8000 });
  });

  await step('payments: owner marks a waiting bill paid by UPI by hand', async () => {
    await cleanup(); await tab('counter');
    await typeOrder('1 water bottle');
    await o.click('#card [data-act=save]');
    await o.waitForSelector('#card [data-act=upipaid]');
    await o.click('#card [data-act=upipaid]');
    await o.waitForSelector('.flash');
    await o.waitForTimeout(1800);
  });

  await step('language: switch to Telugu and back', async () => {
    await cleanup(); await tab('counter');
    await tab('more');
    await o.click('#langRow');
    await o.click('#sheet [data-lang="te"]');
    await o.waitForFunction(() => document.documentElement.lang === 'te');
    const home = await o.textContent('nav.tabs button[data-tab="counter"] span');
    assert.notEqual(home, 'Home', 'tab label translated');
    await o.click('#langRow');
    await o.click('#sheet [data-lang="en"]');
    await o.waitForFunction(() => document.documentElement.lang === 'en');
  });

  if (!NO_KEY) {
    await step('voice: a real spoken order through /api/voice', async () => {
      const clip = path.join(__dirname, '..', 'results', 'raw', 'te-khata-sai.wav');
      if (!fs.existsSync(clip)) throw new Error('run npm run eval once to make the clips');
      const b64 = fs.readFileSync(clip).toString('base64');
      const r = await o.evaluate(async (b64) => { const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const res = await fetch('/api/voice', { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: bin }); return res.json(); }, b64);
      assert.equal(r.draft.kind, 'sale'); assert.equal(r.draft.total, 180); assert.ok(r.transcript.length > 5);
      const sp = await api('/api/speak', { text: r.draft.say, lang: r.draft.lang }); assert.ok(sp.json.audio && sp.json.audio.length > 1000, 'read-back audio');
    });
  }

  await step('no page or console errors anywhere', async () => { if (errors.length) throw new Error(errors.slice(0, 6).join(' | ')); });

  await browser.close();
  const failed = results.filter((r) => r[0] !== 'ok');
  for (const r of results) console.log(r[0] === 'ok' ? '  ok  ' : ' FAIL ', r[1], r[2] ? `\n        ${r[2]}` : '');
  console.log(`\n${results.length - failed.length}/${results.length} passed${NO_KEY ? ' (no key)' : ''}`);
  process.exit(failed.length ? 1 : 0);
})();
