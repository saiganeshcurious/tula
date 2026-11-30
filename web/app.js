// Tula owner app. Plain JS, no build step. Works on a Rs 10,000 Android in Chrome.
import { drawPoster, posterFile, drawInvite } from './poster.js';
import { t, setLang, applyI18n, LANGS, STATE_LANG, stateFromLatLon, lang } from './i18n.js';

const $ = (s) => document.querySelector(s);
const inr = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const api = async (path, opts = {}) => {
  const r = await fetch(path, { headers: opts.body && !(opts.body instanceof Blob) ? { 'content-type': 'application/json' } : opts.headers, ...opts });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.message || j.error || `HTTP ${r.status}`), { code: j.error });
  return j;
};
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
const SITE = location.origin;

let S = null;           // server state
let draft = null;       // what is being confirmed
let modeChoice = null;  // owner's payment-mode override
let openBill = null;    // saved UPI bill waiting for money
const NATIVE = window.TulaAndroid || null; // present inside the Tula Android app
const alertsOn = () => { try { return !!NATIVE?.isAlertsEnabled(); } catch { return false; } };
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } } };

// ---------------- language: follows the shop's state, or the owner's choice ----------------
let shopState = store.get('tula-state');
async function useLang(code) {
  let table = null;
  if (code !== 'en') { try { table = await (await fetch(`/lang/${code}.json`)).json(); } catch { table = null; } }
  setLang(table || code === 'en' ? code : 'en', table);
  applyI18n();
  if (S) refresh();
}
async function detectLang(force = false) {
  const chosen = store.get('tula-lang');
  if (chosen && !force) return useLang(chosen);
  if (!shopState || force) { try { shopState = (await api('/api/where')).state; if (shopState) store.set('tula-state', shopState); } catch { /* offline */ } }
  const code = (shopState && STATE_LANG[shopState]) || (navigator.language || 'en').slice(0, 2);
  await useLang(LANGS[code] ? code : 'en');
}
function locateByGps() {
  if (!navigator.geolocation) return toast(t('toast.offline'));
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const st = stateFromLatLon(pos.coords.latitude, pos.coords.longitude);
    if (!st) return toast(t('misc.outsideIndia'));
    shopState = st; store.set('tula-state', st); store.set('tula-lang', null);
    await useLang(STATE_LANG[st] || 'en'); toast(`${st} · ${LANGS[lang()]}`); $('#sheet').hidden = true;
  }, () => toast(t('misc.locationDenied')), { timeout: 8000, maximumAge: 3600e3 });
}

// ---------------- numbers that count up ----------------
function countTo(el, to, prefix = '₹') {
  const from = Number(el.dataset.v || 0); el.dataset.v = to;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || from === to) { el.textContent = prefix + inr(to); return; }
  const t0 = performance.now(), d = 520;
  const step = (t) => { const k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = prefix + inr(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// ---------------- state and lists ----------------
async function refresh() {
  S = await api('/api/state');
  $('#hello').textContent = t('home.namaste', { shop: S.shop.name });
  $('#date').textContent = new Date().toLocaleDateString(`${lang()}-IN`, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#shopChip').textContent = S.demo ? t('home.demo') : S.shop.name;
  $('#khataLead').textContent = t('khata.lead', { shop: S.shop.name });
  $('#langNow').textContent = `${LANGS[lang()]}${shopState && !store.get('tula-lang') ? ' · ' + t('profile.languageAuto', { state: shopState }) : ''}`;
  // Payment alerts: on inside the app; the inbox shows money that matched no bill.
  const on = alertsOn();
  $('#alertChip').hidden = !NATIVE;
  $('#alertChip').textContent = on ? t('home.alertsOn') : t('home.alertsOff');
  $('#alertChip').classList.toggle('on', on);
  $('#inboxChip').hidden = !S.unmatched;
  $('#inboxChip').textContent = t('home.unmatched', { n: S.unmatched });
  $('#upiCard').innerHTML = `<div class="info"><span class="ii">₹</span><div><b>${t('profile.upi')}: ${esc(S.shop.upi_id)}</b><p>${t('profile.qrHow')}</p><button class="pop sm" data-scanqr type="button" style="margin-top:8px">📷 ${t('profile.scanQr')}</button></div></div>`;
  $('#alertsCard').innerHTML = NATIVE
    ? (on ? `<div class="info"><span class="ii">✓</span><div><b>${t('profile.alertsOn')}</b><p>${t('profile.paidItselfSub')}</p></div></div>` : `<button class="pop sun" data-alerts>${t('profile.alertsOff')}</button>`)
    : `<a class="pop sun" href="https://github.com/saiganeshcurious/tula/releases/latest/download/tula.apk">${t('profile.getApp')}</a>`;
  $('#kTotal').textContent = '₹' + inr(S.summary.khata_due);
  $('#pAv').textContent = initials(S.shop.name);
  $('#pName').textContent = S.shop.name;
  $('#pMeta').textContent = [S.shop.owner, S.shop.phone].filter(Boolean).join(' · ');
  $('#pUpi').textContent = `${t('profile.upi')}: ${S.shop.upi_id}`;
  const inviteKey = S.shop.name + S.shop.phone;
  if (refresh.invite !== inviteKey) { refresh.invite = inviteKey; drawInvite($('#inviteCanvas'), S.shop, SITE.replace(/^https?:\/\//, ''), `/api/qr?d=${encodeURIComponent(SITE)}`); }
  $('#keyBanner').hidden = S.voice;
  if (!S.voice) { $('#typeForm').hidden = false; $('#showType').hidden = true; }
  countTo($('#sCollected'), S.summary.collected);
  countTo($('#sDue'), S.summary.khata_due);

  $('#sharesN').textContent = S.posts_shared;
  renderRecent(); renderKhata(); renderMenu(); renderMessages();
}
const time = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
function entryLine(e) {
  const its = (e.items || []).map((i) => `${i.qty} ${i.name}`).join(', ');
  if (e.kind === 'payment') return { title: `${e.customer} · ${t('bill.paidBack')}`, sub: `${e.paid_via || ''} · ${time(e.ts)}`, amt: `+₹${inr(e.total)}`, cls: 'in' };
  const who = e.customer ? `${e.customer}${e.company ? ' · ' + e.company : ''}` : t('bill.walkin');
  const tag = e.mode === 'khata' ? t('bill.khata') : e.status === 'open' ? t('bill.waiting') : e.paid_via === 'cash' ? t('bill.cash') : t('bill.upi');
  return { title: its || t('bill.total'), sub: `${who} · ${tag} · ${time(e.ts)}`, amt: `₹${inr(e.total)}`, cls: e.mode === 'khata' ? 'due' : e.status === 'paid' ? 'in' : '' };
}
function renderRecent() {
  $('#recent').innerHTML = S.recent.map((e) => {
    const l = entryLine(e);
    return `<div class="row" style="cursor:default"><span class="av ${l.cls === 'due' ? '' : 'in'}" aria-hidden="true">${avatar(e)}</span><div><b>${esc(l.title)}</b><div class="sub">${esc(l.sub)}</div></div>
      <div style="display:grid;gap:4px;justify-items:end"><span class="amt ${l.cls}">${l.amt}</span>${e.said ? `<button class="undo" data-void="${e.id}" aria-label="${t('khata.undo')}">${t('khata.undo')}</button>` : ''}</div></div>`;
  }).join('') || `<p class="small">${t('misc.nothingYet')}</p>`;
}
const initials = (n) => String(n || '').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
function avatar(e) { return e.customer ? esc(initials(e.customer)) : '₹'; }
function renderKhata() {
  $('#companies').innerHTML = S.companies.map((c) => `<button class="row" data-stmt="company/${c.id}"><span class="av" aria-hidden="true">${esc(initials(c.name))}</span><div><b>${esc(c.name)}</b><div class="sub">${c.people.length} ${c.people.length === 1 ? t('khata.person') : t('khata.peopleN')} · ${c.people.map((p) => esc(p.name.split(' ')[0])).join(', ')}</div></div><span class="amt due">₹${inr(c.balance)}</span></button>`).join('');
  $('#people').innerHTML = S.khata.map((a) => `<button class="row" data-stmt="person/${a.id}"><span class="av ${a.balance > 0 ? '' : 'in'}" aria-hidden="true">${esc(initials(a.name))}</span><div><b>${esc(a.name)}</b><div class="sub">${a.company ? esc(a.company) + ' · ' : ''}${a.last ? t('khata.last', { date: new Date(a.last).toLocaleDateString(`${lang()}-IN`, { day: 'numeric', month: 'short' }) }) : t('khata.newTag')}</div></div><span class="amt ${a.balance > 0 ? 'due' : 'in'}">₹${inr(a.balance)}</span></button>`).join('');
}
function renderMenu() {
  $('#menu').innerHTML = S.items.map((i) => `<div class="item"><b>${esc(i.name)}</b><span class="p num">₹${inr(i.price)}</span><button class="x" data-del-item="${i.id}" aria-label="Remove ${esc(i.name)}">✕</button></div>`).join('');
}
function renderMessages() {
  $('#messages').innerHTML = S.messages.map((m) => `<div class="row plain" style="cursor:default"><div><div class="msg">${esc(m.text)}</div><div class="sub">${esc(m.phone || '')} · ${m.status === 'queued' ? '⏳' : '✓'}</div></div></div>`).join('') || `<p class="small">${t('misc.noMessages')}</p>`;
}

// ---------------- speaking back ----------------
const player = new Audio();
async function speak(text, lang) {
  if (!text || !S?.voice) return;
  try { const { audio } = await post('/api/speak', { text, lang }); if (audio) { player.src = 'data:audio/wav;base64,' + audio; await player.play(); } } catch { /* the words are on screen */ }
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2400); }
function flashPaid(amount, label) {
  const f = document.createElement('div'); f.className = 'flash';
  f.innerHTML = `<div><svg class="tick" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="square"><path d="M10 25l9 9 19-20"/></svg><div class="big">₹${inr(amount)}</div><div style="font-weight:800;font-size:20px;margin-top:8px">${esc(label)}</div></div>`;
  document.body.appendChild(f); setTimeout(() => f.remove(), 1700);
  navigator.vibrate?.(60);
}

// ---------------- the mic, with a live waveform ----------------
let rec = null, chunks = [], downAt = 0, recording = false, audioCtx = null, raf = 0;
const mic = $('#mic'), wave = $('#wave');
function pickMime() {
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}
function drawWave(stream) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(stream), an = audioCtx.createAnalyser(); an.fftSize = 256; src.connect(an);
    const data = new Uint8Array(an.frequencyBinCount), g = wave.getContext('2d');
    const tick = () => {
      const w = (wave.width = wave.clientWidth * devicePixelRatio), h = (wave.height = wave.clientHeight * devicePixelRatio);
      an.getByteFrequencyData(data); g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.92)';
      const bars = 36, bw = w / bars;
      for (let i = 0; i < bars; i++) { const v = data[Math.floor((i / bars) * data.length * 0.7)] / 255; const bh = Math.max(6, v * h * 0.8); g.fillRect(i * bw + bw * 0.2, (h - bh) / 2, bw * 0.6, bh); }
      raf = requestAnimationFrame(tick);
    };
    tick();
  } catch { /* waveform is decoration */ }
}
let recHint = null, recBtn = null;
async function startRec(hint = null, btn = null) {
  if (recording) return;
  recHint = hint; recBtn = btn || mic;
  if (!S?.voice) { if (browserListen(hint)) return; setHint(t('home.voiceOff'), ''); $('#typeForm').hidden = false; $('#typeIn').focus(); return; }
  player.pause();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    const mime = pickMime();
    rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => { cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); sendAudio(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })); };
    rec.start(); recording = true; recBtn.classList.add('rec'); if (recBtn === mic) setHint(t('home.listening'), t('home.tapAgain')); else recBtn.querySelector('small').textContent = `${t('home.listening')} ${t('home.tapAgain')}`;
    drawWave(stream); navigator.vibrate?.(20);
  } catch {
    setHint(t('misc.micBlocked'), location.protocol === 'https:' || location.hostname === 'localhost' ? t('misc.micAllow') : t('misc.micHttps')); $('#typeForm').hidden = false;
  }
}
// No server voice key: use the phone's own speech recognition (Chrome), then the same text path.
let srec = null;
function browserListen(hint) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return false;
  if (srec) { try { srec.stop(); } catch {} return true; }
  srec = new SR(); const l = lang(); srec.lang = (l === 'en' ? 'en' : l) + '-IN'; srec.interimResults = false; srec.maxAlternatives = 1;
  const b = recBtn; b.classList.add('rec'); if (b === mic) setHint(t('home.listening'), t('home.tapAgain'));
  let got = false;
  srec.onresult = (e) => { got = true; const text = e.results[0][0].transcript; sendText(text, hint === 'post' ? 'posts' : null, hint === 'menu' ? 'menu' : null); };
  srec.onerror = () => { if (!got) { $('#typeForm').hidden = false; toast(t('home.voiceOff')); } };
  srec.onend = () => { b.classList.remove('rec'); srec = null; resetMic(); };
  try { srec.start(); } catch { srec = null; b.classList.remove('rec'); return false; }
  return true;
}
function stopRec() { if (!recording) return; recording = false; recBtn?.classList.remove('rec'); rec?.stop(); }
mic.addEventListener('pointerdown', (e) => { e.preventDefault(); downAt = Date.now(); if (recording) return stopRec(); startRec(); });
mic.addEventListener('pointerup', () => { if (recording && Date.now() - downAt > 350) stopRec(); }); // hold to talk; a quick tap toggles
mic.addEventListener('pointerleave', () => { if (recording && Date.now() - downAt > 350) stopRec(); });
mic.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); recording ? stopRec() : startRec(); } });
function setHint(a, b) { $('#sayHint').textContent = a; $('#example').textContent = b || ''; hintBusy = a !== t('home.tap'); }
let hintBusy = false;
const resetMic = () => { mic.classList.remove('busy'); hintBusy = false; $('#sayHint').textContent = t('home.tap'); rotate(); };
// One example at a time, cycling through the three things you can say.
const EXAMPLES = ['“ek chai, ek samosa”', '“Sai, one burrito, khata”', '“Ravi paid 500”', '“Diwali offer, share”', '“aaj kitna hua?”'];
let exI = 0;
function rotate() { if (hintBusy) return; const el = $('#example'); el.style.opacity = 0; setTimeout(() => { el.textContent = EXAMPLES[exI++ % EXAMPLES.length]; el.style.opacity = 1; }, 250); }
setInterval(rotate, 3200);
$('#showType').addEventListener('click', () => { $('#typeForm').hidden = !$('#typeForm').hidden; if (!$('#typeForm').hidden) $('#typeIn').focus(); });

async function sendAudio(blob) {
  mic.classList.add('busy'); setHint(t('home.counting'), t('home.oneSecond'));
  try {
    const out = await api(`/api/voice?ui=${lang()}` + (recHint ? `&hint=${recHint}` : ''), { method: 'POST', body: blob, headers: { 'content-type': blob.type } });
    lastHeard = out.transcript || '';
    show(out.draft);
  } catch (e) { toast(e.code === 'key_not_set' ? t('home.voiceOff') : t('toast.offline')); }
  finally { resetMic(); if (recBtn && recBtn !== mic) recBtn.querySelector('small').textContent = recBtn.dataset.voice === 'menu' ? '“burrito 180, chai 15, samosa 20”' : '“Dodla milk 15% off, share”'; }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-voice]'); if (!b) return;
  if (!S?.voice) { recBtn = b; if (browserListen(b.dataset.voice)) return; return typeSheet(b.dataset.voice); }
  if (recording) return stopRec(); startRec(b.dataset.voice, b);
});
// When voice is off (no key), the same thing can be typed.
function typeSheet(hint) {
  const ph = hint === 'menu' ? 'burrito 180, chai 15, samosa 20' : 'Dodla milk 15% off, share';
  openSheet(`<h2 class="disp" style="margin:0;font-size:22px">${hint === 'menu' ? t('bill.addMenu') : t('misc.makePoster')}</h2><p class="small" style="margin:0">${t('misc.typeIt')}</p>
    <form class="type" id="typeSheetForm"><input id="typeSheetIn" placeholder="${ph}" aria-label="${ph}"><button class="pop sun sm">${t('home.go')}</button></form><button class="pop ghost" data-close>${t('khata.cancel')}</button>`);
  $('#typeSheetIn').focus();
  $('#typeSheetForm').onsubmit = (ev) => { ev.preventDefault(); const v = $('#typeSheetIn').value; $('#sheet').hidden = true; sendText(v, hint === 'post' ? 'posts' : null, hint === 'menu' ? 'menu' : null); };
}
async function sendText(text, target, hint = null) {
  if (!text.trim()) return;
  if (!target) lastHeard = text;
  try { const out = await post('/api/parse', { text, hint, ui: lang() }); show(out.draft, target); }
  catch { toast(t('toast.offline')); }
}
$('#typeForm').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#typeIn').value; $('#typeIn').value = ''; sendText(v); });
$('#tries').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { $('#tries').hidden = true; sendText(b.textContent); } });
$('#postTries').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) sendText(b.textContent, 'posts'); });
$('#festivals').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) sendText(b.dataset.say, 'posts'); });

// ---------------- the card ----------------
const ic = (d) => `<svg class="i" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  upi: ic('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v7h-7"/>'),
  cash: ic('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>'),
  khata: ic('<path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z"/><path d="M8 9h6M8 13h6"/>'),
};
const card = $('#card');
let lastHeard = '';
// The bill sheet's backdrop follows the sheet; tapping it closes the sheet.
new MutationObserver(() => { $('#cardBg').hidden = card.hidden; if (!card.hidden) addHeard(); }).observe(card, { attributes: true, attributeFilter: ['hidden'], childList: true });
function addHeard() { if (lastHeard && !card.querySelector('.heardline')) card.insertAdjacentHTML('afterbegin', `<p class="heardline">${t('bill.youSaid')}: “${esc(lastHeard)}”</p>`); }
$('#cardBg').addEventListener('click', () => { if (!openBill) { card.hidden = true; draft = null; } });
function show(d, target) {
  draft = d; modeChoice = null;
  if (d.kind === 'post') { if (d.say) speak(d.say, d.lang); return showPost(d, target); }
  openBill = null;
  card.hidden = false; card.className = 'card';
  if (d.say) speak(d.say, d.lang);

  if (d.kind === 'unknown') { card.innerHTML = `<p style="margin:0;font-size:19px">${esc(d.say)}</p>`; return; }
  if (d.kind === 'menu') {
    card.innerHTML = `<span class="label">${t('bill.addMenu')}</span><div class="lines">${d.menu.map((m) => `<div class="line"><span class="q">${m.was ? t('bill.edit') : t('bill.new')}</span><span style="text-transform:capitalize">${esc(m.name)}</span><span class="num"><b>₹${inr(m.price)}</b>${m.was && m.was !== m.price ? ` <s class="small">₹${inr(m.was)}</s>` : ''}</span></div>`).join('')}</div>
      <div class="actions"><button class="pop ghost" data-act="cancel">✕</button><button class="pop sun" data-act="save">✓ ${t('bill.addMenu')}</button></div>`;
    return;
  }
  if (d.kind === 'answer') { card.innerHTML = answerHtml(d); return; }
  if (d.kind === 'undo') { card.innerHTML = `<p style="margin:0;font-size:19px;font-weight:700">${esc(d.what ? `${t('bill.remove')}: ${d.what}?` : t('bill.removeLast'))}</p><div class="actions"><button class="pop ghost" data-act="cancel">${t('bill.keep')}</button><button class="pop sun" data-act="save">${t('bill.remove')}</button></div>`; return; }
  if (d.kind === 'payment') {
    card.classList.add('khata');
    card.innerHTML = d.needs ? needsHtml(d) : `<div class="who"><b>${esc(d.account.name)}</b><span class="tag">${t('bill.paidBack')} · ${esc(d.method)}</span></div>
      <div class="total"><span class="label">${t('bill.receivedLabel')}</span><span class="v num">₹${inr(d.amount)}</span></div>
      <p class="small" style="margin:0">${d.advance ? t('bill.overpay', { n: inr(d.advance) }) : t('bill.khataAfter', { n: inr(d.balance_after) })}</p>
      <div class="actions"><button class="pop ghost" data-act="cancel">✕</button><button class="pop go" data-act="save">✓ ${t('bill.save')}</button></div>`;
    return;
  }
  const lines = (d.lines || []).map((l) => `<div class="line"><span class="q num">${l.qty}×</span><span>${esc(l.name)}</span><span class="num">₹${inr(l.amount)}</span></div>`).join('');
  if (d.mode === 'khata') card.classList.add('khata');
  card.innerHTML = `
    ${d.account || d.company ? `<div class="who">${d.account ? `<b>${esc(d.account.name)}</b>` : ''}${d.company ? `<span class="tag sun">${t('bill.account', { name: esc(d.company.name) })}</span>` : ''}</div>` : `<span class="label">${t('bill.walkin')}</span>`}
    <div class="lines">${lines}</div>
    <div class="total"><span class="label">${t('bill.total')}</span><span class="v num" id="cardTotal">₹0</span></div>
    ${d.change ? `<p style="margin:0;font-weight:800;font-size:19px">${t('bill.giveBack', { n: inr(d.change) })} <span class="small">(${t('bill.given', { n: inr(d.cash_given) })})</span></p>` : ''}
    ${d.needs ? needsHtml(d) : `
    <div class="modes" role="group" aria-label="${t('misc.howPaid')}">
      <button data-mode="upi" aria-pressed="${d.mode === 'upi'}">${ICON.upi}${t('bill.upi')}</button>
      <button data-mode="cash" aria-pressed="${d.mode === 'cash'}">${ICON.cash}${t('bill.cash')}</button>
      <button data-mode="khata" aria-pressed="${d.mode === 'khata'}" ${d.account ? '' : 'disabled'}>${ICON.khata}${t('bill.khata')}</button>
    </div>
    <div class="actions"><button class="pop ghost" data-act="cancel">✕</button><button class="pop sun" data-act="save">✓ ${t('bill.save')}</button></div>`}`;
  countTo($('#cardTotal'), d.total);
}
function needsHtml(d) {
  const n = d.needs;
  if (n.type === 'price') return `<div class="ask"><b>${esc(d.say)}</b><form class="type" data-form="price"><input name="price" inputmode="numeric" placeholder="₹" aria-label="Price"><button class="pop sun sm">${t('bill.price')}</button></form></div>`;
  if (n.type === 'which' || n.type === 'which_contact') return `<div class="ask"><b>${esc(d.say)}</b><div class="opts">${n.options.map((o, i) => `<button class="pop sm" data-choice="${i}">${esc(o.name)}${o.company ? ' · ' + esc(o.company) : ''}</button>`).join('')}</div></div>`;
  if (n.type === 'new_khata') return `<div class="ask"><b>${esc(d.say)}</b><div class="opts"><button class="pop sun sm" data-act="start">${t('bill.startKhata', { name: esc(n.contact.name) })}</button><button class="pop ghost sm" data-act="paynow">${t('bill.payNow')}</button></div></div>`;
  if (n.type === 'no_contact') return `<div class="ask"><b>${t('bill.newPerson', { name: esc(n.name) })}</b>
    <form class="type" data-form="addnum"><input name="phone" type="tel" inputmode="tel" placeholder="98765 43210" aria-label="WhatsApp number of ${esc(n.name)}"><button class="pop sun sm">${t('bill.add')}</button></form>
    <div class="opts"><button class="pop ghost sm" data-act="paynow">${t('bill.payNow')}</button></div></div>`;
  return '';
}
function answerHtml(d) {
  let extra = '';
  if (Array.isArray(d.data)) extra = `<div class="list">${d.data.map((a) => `<div class="row" style="cursor:default"><b>${esc(a.name)}</b><span class="amt due">₹${inr(a.balance)}</span></div>`).join('')}</div>`;
  else if (d.data?.upi !== undefined) extra = `<div class="stats"><div class="stat in"><span class="label">UPI</span><span class="v num">₹${inr(d.data.upi)}</span></div><div class="stat in"><span class="label">Cash</span><span class="v num">₹${inr(d.data.cash)}</span></div><div class="stat due"><span class="label">Khata</span><span class="v num">₹${inr(d.data.khata)}</span></div></div>`;
  else if (d.data?.balance !== undefined) extra = `<div class="total"><span class="label">${esc(d.data.account.name)} owes</span><span class="v num">₹${inr(d.data.balance)}</span></div>`;
  return `<p style="margin:0;font-size:19px;font-weight:700">${esc(d.say)}</p>${extra}`;
}

card.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'simulate' && openBill) return post('/api/demo/simulate-payment', { entry_id: openBill.id });
  if (act === 'cashpaid' && openBill) return post(`/api/entries/${openBill.id}/paid`, { via: 'cash' });
  if (act === 'upipaid' && openBill) return post(`/api/entries/${openBill.id}/paid`, { via: 'upi' });
  if (act === 'done') { card.hidden = true; return; }
  if (!draft) return;
  if (b.dataset.mode) { modeChoice = b.dataset.mode; card.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', x === b)); card.classList.toggle('khata', modeChoice === 'khata'); return; }
  if (b.dataset.choice !== undefined) return show((await post(`/api/drafts/${draft.id}/answer`, { choice: draft.needs.options[Number(b.dataset.choice)] })).draft);
  if (act === 'cancel') { card.hidden = true; draft = null; return; }
  if (act === 'start') return show((await post(`/api/drafts/${draft.id}/answer`, { start: true })).draft);
  if (act === 'paynow') return show((await post(`/api/drafts/${draft.id}/answer`, { pay_now: true })).draft);
  if (act === 'save') return saveDraft();
});
card.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  if (e.target.dataset.form === 'addnum') {
    if (String(fd.get('phone') || '').replace(/\D/g, '').length < 10) return toast(t('toast.needNumber'));
    try { show((await post(`/api/drafts/${draft.id}/answer`, { add_contact: { name: draft.needs.name, phone: fd.get('phone') } })).draft); refresh(); }
    catch (err) { toast(err.message); }
    return;
  }
  const price = Number(fd.get('price'));
  if (price > 0) show((await post(`/api/drafts/${draft.id}/answer`, { price })).draft);
});

let saving = false;
async function saveDraft() {
  if (saving) return; // a double tap never records twice
  saving = true; card.querySelectorAll('[data-act=save]').forEach((b) => { b.disabled = true; });
  try {
    const out = await post('/api/entries', { draft_id: draft.id, mode: modeChoice || undefined });
    const e = out.entry;
    if (draft.kind === 'undo') { toast(t('toast.removed')); card.hidden = true; draft = null; return refresh(); }
    if (draft.kind === 'menu') { toast(`${t('toast.menuUpdated')} · ${draft.menu.length}`); card.hidden = true; draft = null; return refresh(); }
    if (draft.kind === 'payment') { flashPaid(draft.amount, `${draft.account.name.split(' ')[0]} · ${t('bill.paidBack')}`); card.hidden = true; if (out.message) showMessage(out.message); draft = null; return refresh(); }
    draft = null;
    if (e.mode === 'upi' && e.status === 'open') { openBill = e; showOpenBill(e, out.upi); }
    else if (e.mode === 'khata') {
      card.className = 'card khata';
      card.innerHTML = `<div class="who"><b>${esc(e.customer)}</b>${e.company ? `<span class="tag sun">${esc(e.company)}</span>` : ''}</div>
        <div class="total"><span class="label">${t('bill.onKhata')}</span><span class="v num">₹${inr(e.total)}</span></div>
        <p class="small" style="margin:0">${t('bill.khataTotal', { n: inr(out.balance) })}</p>${msgHtml(out.message)}<button class="pop ghost" data-act="done">${t('bill.nextOrder')}</button>`;
    } else { flashPaid(e.total, out.entry.cash_given ? `${t('bill.cash')} · ${t('bill.giveBack', { n: inr(out.entry.cash_given - e.total) })}` : t('bill.cash')); card.hidden = true; }
    refresh();
  } catch (err) { toast(err.message === 'already saved' ? t('misc.alreadySaved') : err.message); }
  finally { saving = false; card.querySelectorAll('[data-act=save]').forEach((b) => { b.disabled = false; }); }
}
function showOpenBill(e, upi) {
  card.className = 'card waiting';
  const listening = alertsOn();
  card.innerHTML = `<div class="total"><span class="label">${t('bill.waiting')}</span><span class="v num">₹${inr(e.total)}</span></div>
    <div class="qr"><img alt="UPI QR ₹${inr(e.total)}" src="/api/qr?d=${encodeURIComponent(upi)}" width="196" height="196"></div>
    <p class="listen ${listening ? 'on' : ''}"><i aria-hidden="true"></i>${listening ? t('bill.listening') : t('bill.scan')}</p>
    <div class="sendrow"><button class="pop ghost" data-act="cashpaid">${ICON.cash}${t('bill.paidCash')}</button><button class="pop" data-act="upipaid">${ICON.upi}${t('bill.paidUpi')}</button></div>
    ${S.demo ? `<button class="pop go" data-act="simulate">${t('bill.simulate')}</button>` : `<button class="linkbtn" data-act="done">${t('bill.hide')}</button>`}`;
}
const msgHtml = (m) => !m ? '' : `<span class="label">${t('bill.whatsappTo', { phone: esc(m.phone) })}</span><div class="msg">${esc(m.text)}</div><a class="pop go" href="${esc(m.wa)}" target="_blank" rel="noopener" data-msg="${m.id}">${t('bill.sendWhatsapp')}</a>`;
const showMessage = (m) => openSheet(`<h2 class="disp" style="margin:0;font-size:22px">${t('misc.receipt')}</h2>${msgHtml(m)}<button class="pop ghost" data-close>${t('khata.close')}</button>`);

// ---------------- posts: offers and festival wishes ----------------
let lastPost = null;
async function showPost(d, target) {
  const box = target === 'posts' || !$('#tab-posts').hidden ? $('#postOut') : card;
  if (box === card) { card.hidden = false; card.className = 'card'; } else box.hidden = false;
  box.innerHTML = `<canvas class="poster" id="posterCanvas" aria-label="${esc(d.post.headline)}"></canvas>
    <div class="actions" style="grid-template-columns:1fr 1fr"><button class="pop ghost" data-post="regulars">${t('offers.regulars')}</button><button class="pop go" data-post="share">${t('offers.share')}</button></div>
    <p class="small" style="margin:0">${t('offers.shareHint')}</p>`;
  lastPost = d.post;
  await drawPoster(box.querySelector('canvas'), d.post, SITE.replace(/^https?:\/\//, ''));
  if (box !== card) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-post]'); if (!b || !lastPost) return;
  const canvas = b.closest('.card, .postwrap').querySelector('canvas');
  if (b.dataset.post === 'share') {
    const file = await posterFile(canvas);
    const text = `${lastPost.share}\n\nMade with Tula: ${SITE}`;
    if (!(await shareFile(file, text))) return;
    const r = await post('/api/posts/shared', { headline: lastPost.headline, channel: 'share' }); $('#sharesN').textContent = r.shares; toast(t('toast.shared'));
  }
  if (b.dataset.post === 'regulars') {
    const text = `${lastPost.share}\n\nMade with Tula: ${SITE}`;
    openSheet(`<h2 class="disp" style="margin:0;font-size:22px">${t('offers.regulars')}</h2><p class="small" style="margin:0">${t('misc.oneTap')}</p>
      <div class="list">${S.khata.map((a) => `<div class="row" style="cursor:default"><b>${esc(a.name)}</b><a class="pop go sm" target="_blank" rel="noopener" data-sent href="https://wa.me/${a.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}">${t('khata.whatsapp')}</a></div>`).join('')}</div>
      <button class="pop ghost" data-close>${t('khata.close')}</button>`);
  }
});

// Share an image: the phone's share sheet when it can take files, else save the image and open WhatsApp with the text.
async function shareFile(file, text) {
  if (NATIVE?.shareImage) {
    try { const b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(file); }); NATIVE.shareImage(b64, text, file.name); return true; }
    catch { /* fall through to the web paths */ }
  }
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return true; }
  } catch (err) { if (err && err.name === 'AbortError') return false; }
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); } catch { /* ignore */ }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  toast('Image saved. WhatsApp opened with the message.');
  return true;
}

// ---------------- live updates ----------------
const RECEIVED = { en: '{a} rupees received.', hi: '{a} रुपये मिल गए।', te: '{a} రూపాయలు వచ్చాయి.', kn: '{a} ರೂಪಾಯಿ ಬಂತು.', ta: '{a} ரூபாய் வந்தது.', bn: '{a} টাকা পাওয়া গেছে।', mr: '{a} रुपये मिळाले.' };
const es = new EventSource('/api/events');
es.onmessage = (ev) => {
  const e = JSON.parse(ev.data);
  if (e.type === 'bill_paid' && openBill && e.entry.id === openBill.id) {
    flashPaid(e.entry.total, e.entry.paid_via === 'cash' ? t('bill.cashReceived') : t('bill.upiReceived'));
    // Inside the app the phone's own voice already said it (soundbox); in a browser, say it here.
    if (!(alertsOn() && e.source === 'notification')) speak((RECEIVED[lang()] || RECEIVED.en).replace('{a}', inr(e.entry.total)), lang());
    card.hidden = true; openBill = null;
  }
  if (e.type === 'payment_choose') chooseSheet(e);
  // Sorted somewhere else (another phone, the inbox): close a stale "which bill?" question.
  if (e.type === 'alert_sorted' && $('#sheetBody').querySelector(`[data-choose^="${e.alert_id}:"]`)) $('#sheet').hidden = true;
  if (e.type === 'payment_unmatched') { toast(t('bill.received', { n: inr(e.amount) })); if (!alertsOn()) speak((RECEIVED[lang()] || RECEIVED.en).replace('{a}', inr(e.amount)), lang()); }
  if (e.type === 'khata_paid' && !draft) toast(`${e.entry.customer} paid ₹${inr(e.entry.total)}`);
  refresh();
};

// Two waiting bills with the same amount: the owner picks; Tula never guesses.
function chooseSheet(e) {
  openSheet(`<span class="label">₹${inr(e.amount)}</span><h2 class="disp" style="margin:0;font-size:22px">${t('bill.which')}</h2>
    <div class="list">${e.options.map((o) => `<button class="row" data-choose="${e.alert_id}:${o.id}"><span class="av">₹</span><div><b>${esc((o.items || []).map((i) => `${i.qty} ${i.name}`).join(', '))}</b><div class="sub">${time(o.ts)}</div></div><span class="amt">₹${inr(o.total)}</span></button>`).join('')}</div>
    <button class="pop ghost" data-close>${t('khata.close')}</button>`);
}
// Money that matched no bill: the owner says what it was.
async function inboxSheet() {
  const r = await api('/api/alerts/unmatched');
  if (!r.alerts.length) { $('#sheet').hidden = true; return refresh(); }
  openSheet(`<h2 class="disp" style="margin:0;font-size:22px">${t('inbox.title')}</h2><p class="small" style="margin:0">${t('inbox.lead')}</p>
    ${r.alerts.map((a) => `<div class="card inbox" style="position:static;transform:none;animation:none;width:auto;border-radius:20px;padding:14px">
      <div class="who"><b class="num" style="font-size:24px">₹${inr(a.amount)}</b>${a.payer_name ? `<span class="tag">${t('inbox.from', { name: esc(a.payer_name) })}</span>` : ''}<span class="small">${time(a.seen_at)}</span></div>
      ${r.open.filter((o) => o.total === a.amount).map((o) => `<button class="pop sm" data-assign="${a.id}" data-entry="${o.id}">${t('inbox.toBill')}: ${esc((o.items || []).map((i) => i.name).join(', '))}</button>`).join('')}
      <div class="sendrow"><button class="pop ghost sm" data-assign="${a.id}" data-khata="1">${t('inbox.toKhata')}</button><button class="pop ghost sm" data-assign="${a.id}" data-sale="1">${t('inbox.sale')}</button></div>
      <button class="linkbtn" data-assign="${a.id}" data-ignore="1">✕</button></div>`).join('')}
    <button class="pop ghost" data-close>${t('khata.close')}</button>`);
}
function pickPersonSheet(alertId) {
  openSheet(`<h2 class="disp" style="margin:0;font-size:22px">${t('inbox.toKhata')}</h2><div class="list">${S.khata.map((a) => `<button class="row" data-assign="${alertId}" data-account="${a.id}"><span class="av">${esc(initials(a.name))}</span><div><b>${esc(a.name)}</b></div><span class="amt due">₹${inr(a.balance)}</span></button>`).join('')}</div><button class="pop ghost" data-close>${t('khata.cancel')}</button>`);
}
document.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-choose]');
  if (c) { const [alertId, entryId] = c.dataset.choose.split(':').map(Number); try { await post('/api/payments/choose', { alert_id: alertId, entry_id: entryId }); } catch (err) { toast(err.message); } $('#sheet').hidden = true; return refresh(); }
  const a = e.target.closest('[data-assign]');
  if (a) {
    const id = a.dataset.assign;
    if (a.dataset.khata) return pickPersonSheet(id);
    const body = a.dataset.entry ? { entry_id: Number(a.dataset.entry) } : a.dataset.account ? { account_id: Number(a.dataset.account) } : a.dataset.sale ? { sale: true } : { ignore: true };
    try { await post(`/api/alerts/${id}/assign`, body); toast(t('toast.saved')); } catch (err) { toast(err.message); }
    return inboxSheet();
  }
  if (e.target.closest('#inboxChip')) return inboxSheet();
  if (e.target.closest('[data-alerts]') || (e.target.closest('#alertChip') && !alertsOn())) { try { NATIVE?.openAlertSettings(); } catch { /* not in the app */ } }
  if (e.target.closest('#langRow')) {
    openSheet(`<h2 class="disp" style="margin:0;font-size:22px">${t('profile.language')}</h2>
      <button class="row plain" data-lang="auto"><div><b>${t('profile.languageAuto', { state: shopState || '…' })}</b></div><span>${!store.get('tula-lang') ? '✓' : ''}</span></button>
      <button class="pop ghost sm" id="gpsLang">📍 ${t('misc.location')}</button>
      <div class="menugrid">${Object.entries(LANGS).map(([k, v]) => `<button class="item" data-lang="${k}" style="text-align:left;cursor:pointer;border:0"><b style="text-transform:none">${v}</b>${store.get('tula-lang') === k ? '<span class="p">✓</span>' : ''}</button>`).join('')}</div>
      <button class="pop ghost" data-close>${t('khata.close')}</button>`);
    $('#gpsLang').onclick = locateByGps;
  }
  const l = e.target.closest('[data-lang]');
  if (l) { if (l.dataset.lang === 'auto') { store.set('tula-lang', null); await detectLang(true); } else { store.set('tula-lang', l.dataset.lang); await useLang(l.dataset.lang); } $('#sheet').hidden = true; }
});
// Coming back to the app (for example after turning on alerts in Settings): refresh the status.
document.addEventListener('visibilitychange', () => { if (!document.hidden && S) refresh(); });

// ---------------- khata sheet, statements, undo, menu, invite ----------------
document.addEventListener('click', async (e) => {
  const v = e.target.closest('[data-void]');
  if (v) { await api(`/api/entries/${v.dataset.void}`, { method: 'DELETE' }); toast(t('toast.removed')); return refresh(); }
  const s = e.target.closest('[data-stmt]');
  if (s) {
    const st = await api(`/api/statement/${s.dataset.stmt}`);
    openSheet(`<span class="label">${t('khata.statement')}</span><h2 class="disp" style="margin:0;font-size:24px">${esc(st.to)} · ₹${inr(st.total)}</h2><div class="msg">${esc(st.text)}</div>
      ${st.upi ? `<div class="qr"><img alt="UPI QR" src="/api/qr?d=${encodeURIComponent(st.upi)}"></div>` : ''}
      <div class="sendrow"><a class="pop go" href="${esc(st.wa)}" target="_blank" rel="noopener">${t('khata.whatsapp')}</a>${st.mail ? `<a class="pop" href="${esc(st.mail)}">${t('khata.email')}</a>` : '<span></span>'}</div>
      ${st.email ? `<p class="small" style="margin:0;text-align:center">${t('khata.emailTo', { email: esc(st.email) })}</p>` : ''}<button class="pop ghost" data-close>${t('khata.close')}</button>`);
  }
  const di = e.target.closest('[data-del-item]');
  if (di) { await api(`/api/items/${di.dataset.delItem}`, { method: 'DELETE' }); toast(t('toast.removed')); return refresh(); }
  const m = e.target.closest('[data-msg]');
  if (m) post(`/api/messages/${m.dataset.msg}/sent`).then(refresh);
  if (e.target.closest('[data-close]') || e.target.id === 'sheet') $('#sheet').hidden = true;
});
function openSheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').hidden = false; }

$('#sendAll').addEventListener('click', async () => {
  const r = await api('/api/statements');
  openSheet(`<span class="label">${t('misc.monthEnd')}</span><h2 class="disp" style="margin:0;font-size:24px">${r.count} statements · ₹${inr(r.total)}</h2>
    <div class="list">${r.statements.map((st) => `<div class="row" style="cursor:default"><div><b>${esc(st.to)}</b><div class="sub">${st.kind === 'company' ? 'company account' : 'khata'}</div></div>
      <div style="display:flex;gap:8px;align-items:center"><span class="amt due">₹${inr(st.total)}</span><a class="pop go sm" href="${esc(st.wa)}" target="_blank" rel="noopener" aria-label="Send on WhatsApp">WA</a>${st.mail ? `<a class="pop sm" href="${esc(st.mail)}" aria-label="${t('khata.email')}">✉</a>` : ''}</div></div>`).join('')}</div>
    <button class="pop ghost" data-close>${t('khata.close')}</button>`);
});
// Refer a shop: share the invite card with a short message.
$('#invite').addEventListener('click', async () => {
  const text = `I run ${S.shop.name} by voice now. I just say the order and Tula does the bill, the khata and the WhatsApp. Any language. Try it: ${SITE}`;
  const file = await posterFile($('#inviteCanvas'), 'tula-invite.png');
  await shareFile(file, text);
});
// Add a customer with their WhatsApp number.
$('#addCustomer').addEventListener('click', () => {
  const f = (id, label, mode, ph) => `<label class="field"><span>${label}</span><input id="${id}" inputmode="${mode}" placeholder="${ph}"></label>`;
  openSheet(`<h2 class="disp" style="margin:0;font-size:22px">${t('khata.add')}</h2>${f('cName', t('khata.name'), 'text', 'Ravi')}${f('cPhone', t('khata.phone'), 'tel', '98765 43210')}${f('cCompany', t('khata.company'), 'text', 'Scaler')}${f('cEmail', t('khata.emailOpt'), 'email', 'ravi@gmail.com')}
    <button class="pop sun" id="saveCustomer">${t('bill.add')}</button><button class="pop ghost" data-close>${t('khata.cancel')}</button>`);
  $('#cName').focus();
  $('#saveCustomer').onclick = async () => {
    if (!$('#cName').value.trim() || $('#cPhone').value.replace(/\D/g, '').length < 10) return toast(t('toast.needNumber'));
    try { await post('/api/contacts', { name: $('#cName').value, phone: $('#cPhone').value, company: $('#cCompany').value || null, email: $('#cEmail').value || null }); $('#sheet').hidden = true; toast(t('toast.added')); refresh(); }
    catch (err) { toast(err.message); }
  };
});
// One-time setup: read the shop's own UPI ID from the QR their payment app gave them.
// Tula then puts the exact amount into a QR for every bill; the money goes straight to that UPI ID.
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  return new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = '/vendor/jsQR.js'; sc.onload = () => ok(window.jsQR); sc.onerror = no; document.head.appendChild(sc); });
}
export function upiFromQr(text) {
  const m = String(text || '').trim().match(/^upi:\/\/pay\?(.*)$/i);
  if (!m) return null;
  const q = new URLSearchParams(m[1]);
  const get = (k) => { for (const [key, v] of q) if (key.toLowerCase() === k) return v; return null; };
  const pa = get('pa');
  return pa && /^[\w.\-]{2,}@[\w.\-]{2,}$/.test(pa) ? { id: pa, name: get('pn') } : null;
}
async function scanShopQr(onFound) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*'; input.capture = 'environment';
  input.onchange = async () => {
    const f = input.files?.[0]; if (!f) return;
    try {
      const jsQR = await loadJsQR();
      const img = await createImageBitmap(f);
      const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
      const code = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
      const upi = code && upiFromQr(code.data);
      if (!upi) return toast(t('profile.qrBad'));
      onFound(upi);
    } catch { toast(t('profile.qrBad')); }
  };
  input.click();
}
async function saveUpi(upi) {
  await api('/api/shop', { method: 'PATCH', body: JSON.stringify({ upi_id: upi.id }) });
  toast(t('profile.qrFound', { id: upi.id })); refresh();
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-scanqr]')) scanShopQr(saveUpi); });

// Edit the shop.
$('#editShop').addEventListener('click', () => {
  const f = (id, label, v, mode = 'text') => `<label class="field"><span>${label}</span><input id="${id}" value="${esc(v || '')}" inputmode="${mode}"></label>`;
  openSheet(`<h2 class="disp" style="margin:0;font-size:22px">${t('profile.title')}</h2>${f('eName', t('profile.shopName'), S.shop.name)}${f('eOwner', t('profile.yourName'), S.shop.owner)}${f('eUpi', t('profile.upi'), S.shop.upi_id, 'email')}${f('ePhone', t('khata.phone'), S.shop.phone, 'tel')}
    <button class="pop ghost sm" id="scanInEdit" type="button">📷 ${t('profile.scanQr')}</button>
    <button class="pop sun" id="saveShop">${t('profile.save')}</button><button class="pop ghost" data-close>${t('khata.cancel')}</button>`);
  $('#scanInEdit').onclick = () => scanShopQr((upi) => { $('#eUpi').value = upi.id; if (upi.name && !$('#eName').value.trim()) $('#eName').value = upi.name; toast(t('profile.qrFound', { id: upi.id })); });
  $('#saveShop').onclick = async () => { await api('/api/shop', { method: 'PATCH', body: JSON.stringify({ name: $('#eName').value, owner: $('#eOwner').value, upi_id: $('#eUpi').value, phone: $('#ePhone').value }) }); $('#sheet').hidden = true; toast(t('toast.saved')); refresh(); };
});

// Bottom bar.
document.querySelectorAll('nav.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('nav.tabs button').forEach((x) => x.removeAttribute('aria-current'));
  b.setAttribute('aria-current', 'page');
  for (const t of ['counter', 'khata', 'posts', 'more']) $(`#tab-${t}`).hidden = t !== b.dataset.tab;
  window.scrollTo(0, 0);
}));
// First open: the three things you can say.
const seenIntro = (() => { try { return localStorage.getItem('tula-intro') === '1'; } catch { return false; } })();
if (!seenIntro && !location.search.includes('nointro')) $('#intro').hidden = false;
$('#introGo').addEventListener('click', () => { $('#intro').hidden = true; store.set('tula-intro', '1'); if (shopState) toast(`${shopState} · ${LANGS[lang()]}`); });
$('#replayIntro').addEventListener('click', () => { $('#intro').hidden = false; });

detectLang().finally(() => { if (!S) refresh(); });
