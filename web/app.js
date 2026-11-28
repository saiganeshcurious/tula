// Ganana owner app. Plain JS, no build step. Works on a Rs 10,000 Android in Chrome.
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

let S = null;           // server state
let draft = null;       // the bill being confirmed
let modeChoice = null;  // owner's mode override
let openBill = null;    // saved UPI bill waiting for money

// ---------------- state and lists ----------------
async function refresh() {
  S = await api('/api/state');
  $('#shopName').textContent = S.shop.name;
  $('#modeChip').textContent = S.demo ? 'demo shop' : 'live';
  $('#keyBanner').hidden = S.voice;
  $('#sCollected').textContent = '₹' + inr(S.summary.collected);
  $('#sDue').textContent = '₹' + inr(S.summary.khata_due);
  $('#sOpen').textContent = S.summary.open_count;
  renderRecent(); renderKhata(); renderMenu(); renderMessages();
}

function entryLine(e) {
  const its = (e.items || []).map((i) => `${i.qty} ${i.name}`).join(', ');
  if (e.kind === 'payment') return { title: `${e.customer} paid`, sub: `${e.paid_via || ''} · ${time(e.ts)}`, amt: `+₹${inr(e.total)}`, cls: 'in' };
  const who = e.customer ? `${e.customer}${e.company ? ' · ' + e.company : ''}` : 'Walk-in';
  const tag = e.mode === 'khata' ? 'khata' : e.status === 'open' ? 'waiting for UPI' : e.paid_via || e.mode;
  return { title: its || 'Bill', sub: `${who} · ${tag} · ${time(e.ts)}`, amt: `₹${inr(e.total)}`, cls: e.mode === 'khata' ? 'due' : e.status === 'paid' ? 'in' : '' };
}
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function renderRecent() {
  $('#recent').innerHTML = S.recent.map((e) => {
    const l = entryLine(e);
    return `<div class="row"><div><b>${esc(l.title)}</b><div class="sub">${esc(l.sub)}</div></div>
      <div style="display:flex;gap:8px;align-items:center"><span class="amt ${l.cls}">${l.amt}</span>${e.said ? `<button class="undo" data-void="${e.id}" aria-label="Undo this entry">Undo</button>` : ''}</div></div>`;
  }).join('') || '<p class="small">Nothing yet today. Say the first order.</p>';
}
function renderKhata() {
  $('#companies').innerHTML = S.companies.map((c) => `<button class="row" data-stmt="company/${c.id}"><div><b>${esc(c.name)}</b><div class="sub">${c.people.map((p) => esc(p.name.split(' ')[0])).join(', ')}</div></div><span class="amt due">₹${inr(c.balance)}</span></button>`).join('');
  $('#people').innerHTML = S.khata.map((a) => `<button class="row" data-stmt="person/${a.id}"><div><b>${esc(a.name)}</b><div class="sub">${a.company ? esc(a.company) + ' · ' : ''}${a.last ? 'last ' + new Date(a.last).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}</div></div><span class="amt ${a.balance > 0 ? 'due' : 'in'}">₹${inr(a.balance)}</span></button>`).join('');
}
function renderMenu() {
  $('#menu').innerHTML = S.items.map((i) => `<div class="row"><div><b>${esc(i.name)}</b><div class="sub">${esc((i.aliases || []).slice(0, 4).join(', '))}</div></div><span class="amt">₹${inr(i.price)}</span></div>`).join('');
}
function renderMessages() {
  $('#messages').innerHTML = S.messages.map((m) => `<div class="row"><div><div class="msg">${esc(m.text)}</div><div class="sub">${esc(m.phone)} · ${m.status === 'queued' ? 'ready to send' : 'opened in WhatsApp'}</div></div></div>`).join('') || '<p class="small">No messages yet.</p>';
}

// ---------------- speaking back ----------------
const player = new Audio();
async function speak(text, lang) {
  if (!text || !S?.voice) return;
  try {
    const { audio } = await post('/api/speak', { text, lang });
    if (audio) { player.src = 'data:audio/wav;base64,' + audio; await player.play(); }
  } catch { /* the screen already shows the words */ }
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2600); }

// ---------------- the mic ----------------
let rec = null, chunks = [], downAt = 0, recording = false;
const mic = $('#mic');
function pickMime() {
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}
async function startRec() {
  if (recording) return;
  if (!S?.voice) { $('#hint').textContent = 'Voice key not set here. Type the order below.'; $('#typeIn').focus(); return; }
  player.pause();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    const mime = pickMime();
    rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); sendAudio(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })); };
    rec.start();
    recording = true; mic.classList.add('rec'); $('#hint').textContent = 'Listening… let go when done';
  } catch (e) {
    $('#hint').textContent = location.protocol === 'https:' || location.hostname === 'localhost' ? 'Microphone blocked. Allow it in the browser, or type below.' : 'Microphone needs https. Type the order below.';
  }
}
function stopRec() { if (!recording) return; recording = false; mic.classList.remove('rec'); rec?.stop(); }
mic.addEventListener('pointerdown', (e) => { e.preventDefault(); downAt = Date.now(); if (recording) return stopRec(); startRec(); });
mic.addEventListener('pointerup', () => { if (recording && Date.now() - downAt > 350) stopRec(); }); // hold-to-talk; a quick tap toggles
mic.addEventListener('pointerleave', () => { if (recording && Date.now() - downAt > 350) stopRec(); });
mic.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); recording ? stopRec() : startRec(); } });

async function sendAudio(blob) {
  mic.classList.add('busy'); $('#hint').textContent = 'Working…';
  try {
    const out = await api('/api/voice', { method: 'POST', body: blob, headers: { 'content-type': blob.type } });
    $('#heard').textContent = out.transcript ? `“${out.transcript}”` : '';
    showDraft(out.draft);
  } catch (e) {
    $('#hint').textContent = e.code === 'key_not_set' ? 'Voice key not set. Type the order below.' : 'Could not reach the server. Try again.';
  } finally { mic.classList.remove('busy'); }
}

async function sendText(text) {
  if (!text.trim()) return;
  $('#heard').textContent = `“${text}”`; $('#hint').textContent = 'Working…';
  try { const out = await post('/api/parse', { text }); showDraft(out.draft); }
  catch (e) { $('#hint').textContent = 'Could not reach the server.'; }
}
$('#typeForm').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#typeIn').value; $('#typeIn').value = ''; sendText(v); });
$('#tries').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) sendText(b.textContent); });

// ---------------- the bill card ----------------
const card = $('#card');
function showDraft(d) {
  draft = d; modeChoice = null; openBill = null;
  $('#hint').textContent = 'Hold and say the order, in any language';
  card.hidden = false; card.className = 'card';
  requestAnimationFrame(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  if (d.say) speak(d.say, d.lang);

  if (d.kind === 'unknown') { card.innerHTML = `<p>${esc(d.say)}</p>`; return; }
  if (d.kind === 'answer') { card.innerHTML = answerHtml(d); return; }
  if (d.kind === 'undo') { card.innerHTML = `<p>Remove the last entry?</p><div class="actions"><button class="btn ghost" data-act="cancel">Keep</button><button class="btn primary" data-act="save">Remove</button></div>`; return; }
  if (d.kind === 'payment') {
    card.classList.add('khata');
    card.innerHTML = d.needs ? needsHtml(d) : `<div class="who"><b>${esc(d.account.name)}</b><span class="chip">paid back · ${esc(d.method)}</span></div>
      <div class="total"><span class="small">Received</span><span class="v num">₹${inr(d.amount)}</span></div>
      <p class="small">Khata after this: ₹${inr(d.balance_after)}. ${esc(d.account.name.split(' ')[0])} gets a WhatsApp receipt.</p>
      <div class="actions"><button class="btn ghost" data-act="cancel">Cancel</button><button class="btn go" data-act="save">Save</button></div>`;
    return;
  }
  // sale
  const lines = (d.lines || []).map((l) => `<div class="line"><span class="q num">${l.qty}×</span><span>${esc(l.name)}</span><span class="num">₹${inr(l.amount)}</span></div>`).join('');
  const mode = d.mode;
  if (mode === 'khata') card.classList.add('khata');
  card.innerHTML = `
    ${d.account || d.company ? `<div class="who">${d.account ? `<b>${esc(d.account.name)}</b>` : ''}${d.company ? `<span class="chip warn">${esc(d.company.name)} account</span>` : ''}</div>` : ''}
    <div class="lines">${lines}</div>
    <div class="total"><span class="small">Total</span><span class="v num">₹${inr(d.total)}</span></div>
    ${d.change ? `<p><b>Give back ₹${inr(d.change)}</b> (₹${inr(d.cash_given)} given)</p>` : ''}
    ${d.needs ? needsHtml(d) : `
    <div class="modes" role="group" aria-label="How is it paid">
      <button data-mode="upi" aria-pressed="${mode === 'upi'}">Pay now UPI</button>
      <button data-mode="cash" aria-pressed="${mode === 'cash'}">Cash</button>
      <button data-mode="khata" aria-pressed="${mode === 'khata'}" ${d.account ? '' : 'disabled title="Say the customer name to use khata"'}>Khata</button>
    </div>
    <div class="actions"><button class="btn ghost" data-act="cancel">Cancel</button><button class="btn primary" data-act="save">Save</button></div>`}`;
}

function needsHtml(d) {
  const n = d.needs;
  if (n.type === 'price') return `<div class="ask"><b>${esc(d.say)}</b><form class="type" data-form="price"><input name="price" inputmode="numeric" placeholder="₹" aria-label="Price"><button class="btn primary">Set price</button></form></div>`;
  if (n.type === 'which' || n.type === 'which_contact') return `<div class="ask"><b>${esc(d.say)}</b><div class="opts">${n.options.map((o, i) => `<button class="btn" data-choice="${i}">${esc(o.name)}${o.company ? ' · ' + esc(o.company) : ''}</button>`).join('')}</div></div>`;
  if (n.type === 'new_khata') return `<div class="ask"><b>${esc(d.say)}</b><div class="opts"><button class="btn primary" data-act="start">Start khata for ${esc(n.contact.name)}</button><button class="btn ghost" data-act="paynow">Take payment now</button></div></div>`;
  if (n.type === 'no_contact') return `<div class="ask"><b>${esc(d.say)}</b><div class="opts"><button class="btn primary" data-act="paynow">Take payment now</button></div></div>`;
  return '';
}

function answerHtml(d) {
  let extra = '';
  if (Array.isArray(d.data)) extra = `<div class="list">${d.data.map((a) => `<div class="row"><b>${esc(a.name)}</b><span class="amt due">₹${inr(a.balance)}</span></div>`).join('')}</div>`;
  else if (d.data?.upi !== undefined) extra = `<div class="stats"><div class="stat in"><div class="eyebrow">UPI</div><div class="v num">₹${inr(d.data.upi)}</div></div><div class="stat in"><div class="eyebrow">Cash</div><div class="v num">₹${inr(d.data.cash)}</div></div><div class="stat due"><div class="eyebrow">Khata</div><div class="v num">₹${inr(d.data.khata)}</div></div></div>`;
  return `<p style="margin:0;font-size:20px">${esc(d.say)}</p>${extra}`;
}

card.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const act0 = b.dataset.act;
  if (act0 === 'simulate' && openBill) { await post('/api/demo/simulate-payment', { entry_id: openBill.id }); return; }
  if (act0 === 'cashpaid' && openBill) { await post(`/api/entries/${openBill.id}/paid`); return; }
  if (act0 === 'done') { card.hidden = true; return; }
  if (!draft) return;
  if (b.dataset.mode) { modeChoice = b.dataset.mode; card.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', x === b)); card.classList.toggle('khata', modeChoice === 'khata'); return; }
  if (b.dataset.choice !== undefined) { const o = draft.needs.options[Number(b.dataset.choice)]; return showDraft((await post(`/api/drafts/${draft.id}/answer`, { choice: o })).draft); }
  const act = b.dataset.act;
  if (act === 'cancel') { card.hidden = true; draft = null; return; }
  if (act === 'start') return showDraft((await post(`/api/drafts/${draft.id}/answer`, { start: true })).draft);
  if (act === 'paynow') return showDraft((await post(`/api/drafts/${draft.id}/answer`, { pay_now: true })).draft);
  if (act === 'save') return saveDraft();
  if (act === 'simulate') { await post('/api/demo/simulate-payment', { entry_id: openBill.id }); return; }
  if (act === 'cashpaid') { await post(`/api/entries/${openBill.id}/paid`); return; }
  if (act === 'done') { card.hidden = true; return; }
});
card.addEventListener('submit', async (e) => {
  e.preventDefault();
  const price = Number(new FormData(e.target).get('price'));
  if (price > 0) showDraft((await post(`/api/drafts/${draft.id}/answer`, { price })).draft);
});

async function saveDraft() {
  try {
    const out = await post('/api/entries', { draft_id: draft.id, mode: modeChoice || undefined });
    const e = out.entry;
    if (draft.kind === 'undo' || draft.kind === 'payment') { toast(draft.kind === 'undo' ? 'Removed' : `₹${inr(draft.amount)} received`); card.hidden = true; if (out.message) showMessage(out.message); draft = null; return refresh(); }
    draft = null;
    if (e.mode === 'upi' && e.status === 'open') { openBill = e; showOpenBill(e, out.upi); }
    else if (e.mode === 'khata') { card.className = 'card khata'; card.innerHTML = `<div class="who"><b>${esc(e.customer)}</b>${e.company ? `<span class="chip warn">${esc(e.company)}</span>` : ''}</div><div class="total"><span class="small">On khata</span><span class="v num">₹${inr(e.total)}</span></div><p class="small">Khata total ₹${inr(out.balance)}</p>${msgHtml(out.message)}<button class="btn ghost" data-act="done">Done</button>`; }
    else { card.className = 'card paid'; card.innerHTML = `<div class="paidbig">₹${inr(e.total)} cash ✓</div><button class="btn ghost" data-act="done">Next order</button>`; }
    refresh();
  } catch (err) { toast(err.message); }
}

function showOpenBill(e, upi) {
  card.className = 'card';
  card.innerHTML = `<div class="total"><span class="small">Waiting for UPI</span><span class="v num">₹${inr(e.total)}</span></div>
    <div class="qr"><img alt="UPI QR for ₹${inr(e.total)}" src="/api/qr?d=${encodeURIComponent(upi)}" width="190" height="190" style="display:block;width:100%;height:auto"></div>
    <p class="small" style="text-align:center">Customer scans and pays any UPI app. Ganana marks it paid by itself when the payment alert arrives on this phone.</p>
    <div class="actions"><button class="btn ghost" data-act="cashpaid">Paid cash</button>${S.demo ? '<button class="btn go" data-act="simulate">Simulate UPI received</button>' : '<button class="btn ghost" data-act="done">Hide</button>'}</div>`;
}
function msgHtml(m) {
  if (!m) return '';
  return `<div class="eyebrow">WhatsApp to ${esc(m.phone)}</div><div class="msg">${esc(m.text)}</div><a class="btn go" href="${esc(m.wa)}" target="_blank" rel="noopener" data-msg="${m.id}">Send on WhatsApp</a>`;
}
function showMessage(m) { openSheet(`<h2 style="margin:0">Receipt</h2>${msgHtml(m)}<button class="btn ghost" data-close>Close</button>`); }

// ---------------- live updates ----------------
const es = new EventSource('/api/events');
es.onmessage = (ev) => {
  const e = JSON.parse(ev.data);
  if (e.type === 'bill_paid' && openBill && e.entry.id === openBill.id) {
    card.className = 'card paid';
    card.innerHTML = `<div class="paidbig">₹${inr(e.entry.total)} received ✓</div><p class="small" style="text-align:center">${e.entry.paid_via === 'cash' ? 'Cash' : 'UPI payment seen on the phone'}</p><button class="btn ghost" data-act="done">Next order</button>`;
    speak(receivedLine(e.entry.total, e.entry.lang), e.entry.lang);
    openBill = null;
  }
  if (e.type === 'khata_paid') toast(`${e.entry.customer} paid ₹${inr(e.entry.total)}`);
  refresh();
};
const RECEIVED = { en: '{a} rupees received.', hi: '{a} रुपये मिल गए।', te: '{a} రూపాయలు వచ్చాయి.', kn: '{a} ರೂಪಾಯಿ ಬಂತು.', ta: '{a} ரூபாய் வந்தது.', bn: '{a} টাকা পাওয়া গেছে।', mr: '{a} रुपये मिळाले.' };
const receivedLine = (a, l) => (RECEIVED[l] || RECEIVED.en).replace('{a}', inr(a));

// ---------------- khata sheet, undo, menu ----------------
document.addEventListener('click', async (e) => {
  const v = e.target.closest('[data-void]');
  if (v) { await api(`/api/entries/${v.dataset.void}`, { method: 'DELETE' }); toast('Removed'); return refresh(); }
  const s = e.target.closest('[data-stmt]');
  if (s) {
    const st = await api(`/api/statement/${s.dataset.stmt}`);
    openSheet(`<p class="eyebrow">Month-end statement</p><h2 style="margin:0">${esc(st.to)} · ₹${inr(st.total)}</h2><div class="msg">${esc(st.text)}</div>
      ${st.upi ? `<div class="qr"><img alt="UPI QR" src="/api/qr?d=${encodeURIComponent(st.upi)}" style="display:block;width:100%;height:auto"></div>` : ''}
      <a class="btn go" href="${esc(st.wa)}" target="_blank" rel="noopener">Send on WhatsApp</a><button class="btn ghost" data-close>Close</button>`);
  }
  const m = e.target.closest('[data-msg]');
  if (m) post(`/api/messages/${m.dataset.msg}/sent`).then(refresh);
  if (e.target.closest('[data-close]') || e.target.id === 'sheet') $('#sheet').hidden = true;
});
$('#sendAll').addEventListener('click', async () => {
  const r = await api('/api/statements');
  openSheet(`<p class="eyebrow">Month end</p><h2 style="margin:0">${r.count} statements · ₹${inr(r.total)} due</h2>
    ${r.statements.map((st) => `<div class="row" style="cursor:default"><div><b>${esc(st.to)}</b><div class="sub">${st.kind === 'company' ? 'company account' : 'khata'}</div></div>
      <div style="display:flex;gap:8px;align-items:center"><span class="amt due">₹${inr(st.total)}</span><a class="btn go" style="min-height:38px;padding:8px 12px" href="${esc(st.wa)}" target="_blank" rel="noopener">Send</a></div></div>`).join('')}
    <button class="btn ghost" data-close>Close</button>`);
});
function openSheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').hidden = false; }

$('#itemForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#itemName').value.trim(), price = Number($('#itemPrice').value);
  if (!name || !(price > 0)) return toast('Item and price needed');
  await post('/api/items', { name, price }); $('#itemName').value = ''; $('#itemPrice').value = ''; refresh();
});

document.querySelectorAll('nav.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('nav.tabs button').forEach((x) => x.removeAttribute('aria-current'));
  b.setAttribute('aria-current', 'page');
  for (const t of ['counter', 'khata', 'menu', 'more']) $(`#tab-${t}`).hidden = t !== b.dataset.tab;
  window.scrollTo(0, 0);
}));

refresh();
