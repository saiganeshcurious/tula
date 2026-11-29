// Posters for offers, new arrivals and festival wishes. Drawn on a canvas, 1080 x 1350 (WhatsApp Status
// and feed friendly). Every poster carries the shop's name, its WhatsApp number and "Made with Tula".

const W = 1080, H = 1350;
const THEMES = {
  offer: { bg: ['#4C82FF', '#1F4FD6'], ink: '#FFFFFF', accent: '#FFE27A', accentInk: '#1B2A55', tag: 'OFFER' },
  new: { bg: ['#2FBF71', '#0E7A45'], ink: '#FFFFFF', accent: '#FFF3C4', accentInk: '#0B4A2B', tag: 'NEW' },
  diwali: { bg: '#130A30', ink: '#FFF4D6', accent: '#FFC84A', accentInk: '#2A1A00', tag: 'DIWALI', motif: 'diyas' },
  dasara: { bg: '#3B0A0F', ink: '#FFEEDC', accent: '#F6B43C', accentInk: '#2A1400', tag: 'DASARA', motif: 'arches' },
  rakhi: { bg: '#E8630A', ink: '#1F0A00', accent: '#7A0E0E', accentInk: '#FFF1E0', tag: 'RAKSHA BANDHAN', motif: 'thread' },
  christmas: { bg: '#08321F', ink: '#FFFFFF', accent: '#FF4D3D', accentInk: '#FFFFFF', tag: 'CHRISTMAS', motif: 'stars' },
  newyear: { bg: ['#2B2E83', '#141652'], ink: '#FFFFFF', accent: '#FFD21F', accentInk: '#1A1400', tag: 'NEW YEAR', motif: 'confetti' },
  sankranti: { bg: '#1679D8', ink: '#FFFFFF', accent: '#FFE14D', accentInk: '#1A1400', tag: 'SANKRANTI', motif: 'kites' },
  pongal: { bg: '#1679D8', ink: '#FFFFFF', accent: '#FFE14D', accentInk: '#1A1400', tag: 'PONGAL', motif: 'kites' },
  holi: { bg: ['#FFB000', '#F26B21'], ink: '#FFFFFF', accent: '#FFFFFF', accentInk: '#7A2A05', tag: 'HOLI', motif: 'confetti' },
};
const themeFor = (p) => THEMES[p.occasion] || THEMES[p.type === 'new' ? 'new' : 'offer'];

function font(ctx, size, weight = 800, stretch = 'normal', family = 'Plus Jakarta Sans') {
  ctx.font = `${weight} ${size}px "${family}", "Noto Sans", "Noto Sans Devanagari", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Tamil", sans-serif`;
  try { ctx.fontStretch = stretch; } catch { /* older browsers */ }
}
function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines;
}
// Largest size at which the text fits in maxLines.
function fit(ctx, text, maxW, maxLines, start, min, weight, stretch) {
  for (let s = start; s >= min; s -= 4) { font(ctx, s, weight, stretch); const l = wrap(ctx, text, maxW); if (l.length <= maxLines) return { size: s, lines: l }; }
  font(ctx, min, weight, stretch); return { size: min, lines: wrap(ctx, text, maxW).slice(0, maxLines) };
}

// Decoration lives only in the free band between the words and the order box.
function motif(ctx, t, top, bottom) {
  if (bottom - top < 120) return;
  const mid = (top + bottom) / 2, span = bottom - top;
  ctx.save();
  if (t.motif === 'diyas') {
    for (let i = 0; i < 7; i++) {
      const x = 90 + i * 150, y = bottom - 30 - (i % 2) * 18;
      const g = ctx.createRadialGradient(x, y - 30, 4, x, y - 30, 90); g.addColorStop(0, 'rgba(255,200,74,.55)'); g.addColorStop(1, 'rgba(255,200,74,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 90, y - 120, 180, 180);
      ctx.fillStyle = t.accent; ctx.beginPath(); ctx.ellipse(x, y, 34, 14, 0, 0, Math.PI); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y - 46); ctx.quadraticCurveTo(x + 12, y - 22, x, y - 6); ctx.quadraticCurveTo(x - 12, y - 22, x, y - 46); ctx.fill();
    }
  } else if (t.motif === 'arches') {
    ctx.strokeStyle = t.accent; ctx.globalAlpha = .25; ctx.lineWidth = 6;
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(W / 2, H + 120, 380 + i * 90, Math.PI, 0); ctx.stroke(); }
  } else if (t.motif === 'thread') {
    ctx.strokeStyle = t.accent; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(0, mid + 10); ctx.bezierCurveTo(300, mid - 50, 780, mid + 60, W, mid - 10); ctx.stroke();
    ctx.fillStyle = t.accent; ctx.beginPath(); ctx.arc(W / 2, mid + 6, 54, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFD21F'; ctx.beginPath(); ctx.arc(W / 2, mid + 6, 26, 0, Math.PI * 2); ctx.fill();
  } else if (t.motif === 'stars') {
    ctx.fillStyle = '#FFFFFF'; ctx.globalAlpha = .5;
    for (let i = 0; i < 40; i++) { const x = (i * 263) % W, y = top + ((i * 151) % span); ctx.fillRect(x, y, 6, 6); }
  } else if (t.motif === 'confetti') {
    const cs = ['#FFD21F', '#00D26A', '#3DA9FC', '#FF7A1A']; ctx.globalAlpha = .9;
    for (let i = 0; i < 60; i++) { ctx.fillStyle = cs[i % 4]; ctx.save(); ctx.translate((i * 173) % W, top + ((i * 97) % span)); ctx.rotate(i); ctx.fillRect(-8, -4, 16, 8); ctx.restore(); }
  } else if (t.motif === 'kites') {
    const cs = ['#FFE14D', '#FF7A1A', '#00D26A', '#FFFFFF'];
    for (let i = 0; i < 5; i++) {
      const x = 140 + i * 210, y = top + 70 + (i % 2) * Math.min(120, span - 200); ctx.fillStyle = cs[i % 4]; ctx.globalAlpha = .85;
      if (span < 260) continue;
      ctx.beginPath(); ctx.moveTo(x, y - 60); ctx.lineTo(x + 44, y); ctx.lineTo(x, y + 60); ctx.lineTo(x - 44, y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y + 60); ctx.quadraticCurveTo(x + 40, y + 100, x - 10, Math.min(y + 180, bottom)); ctx.stroke();
    }
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

export async function drawPoster(canvas, p, url) {
  try { await Promise.all([document.fonts.load('800 100px "Plus Jakarta Sans"'), document.fonts.load('600 40px "Plus Jakarta Sans"')]); } catch { /* fallback fonts */ }
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d'); const t = themeFor(p);
  if (Array.isArray(t.bg)) { const g = ctx.createLinearGradient(0, 0, W * 0.4, H); g.addColorStop(0, t.bg[0]); g.addColorStop(1, t.bg[1]); ctx.fillStyle = g; } else ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);
  // A soft sun in the corner: warmth without clutter.
  const sun = ctx.createRadialGradient(W - 120, 140, 10, W - 120, 140, 420); sun.addColorStop(0, 'rgba(255,255,255,.22)'); sun.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);

  // Top: shop name and tag.
  ctx.fillStyle = t.ink; font(ctx, 40, 800, 'normal'); ctx.textBaseline = 'top';
  ctx.fillText(p.shop, 72, 72);
  font(ctx, 26, 800, 'normal', 'Plus Jakarta Sans'); const tag = t.tag; const tw = ctx.measureText(tag).width + 40;
  ctx.fillStyle = t.accent; roundRect(ctx, W - 72 - tw, 64, tw, 56, 28); ctx.fill(); ctx.fillStyle = t.accentInk; ctx.fillText(tag, W - 72 - tw + 20, 79);

  let y = 220;
  // The big number, if there is one.
  if (p.discount_pct) {
    ctx.fillStyle = t.accent; font(ctx, 300, 900, 'normal'); ctx.fillText(`${p.discount_pct}%`, 64, y - 20);
    font(ctx, 110, 900, 'normal'); ctx.fillText('OFF', 72, y + 270); y += 430;
  } else if (p.price_from) {
    ctx.fillStyle = t.ink; font(ctx, 54, 700, 'normal'); ctx.fillText('from', 72, y);
    ctx.fillStyle = t.accent; font(ctx, 240, 900, 'normal'); ctx.fillText(`₹${p.price_from}`, 64, y + 54); y += 330;
  } else if (p.type === 'greeting') {
    // Centre a wish in the upper two thirds.
    const hh = fit(ctx, p.headline, W - 144, 3, 128, 56, 900, 'normal'); font(ctx, 42, 600, 'normal', 'Plus Jakarta Sans');
    const block = hh.lines.length * hh.size * 1.08 + 24 + wrap(ctx, p.line, W - 144).slice(0, 3).length * 42 * 1.35;
    y = Math.max(220, (H - 250 - block) / 2 - 40);
  } else { y = 260; }

  // Headline and line.
  ctx.fillStyle = p.discount_pct || p.price_from ? t.ink : t.accent;
  const h = fit(ctx, p.headline, W - 144, p.discount_pct || p.price_from ? 2 : 3, p.discount_pct || p.price_from ? 92 : 128, 56, 900, 'normal');
  font(ctx, h.size, 900, 'normal');
  for (const l of h.lines) { ctx.fillText(l, 72, y); y += h.size * 1.08; }
  y += 24; ctx.fillStyle = t.ink; ctx.globalAlpha = .9;
  const b = fit(ctx, p.line, W - 144, 3, 46, 34, 600, 'normal');
  font(ctx, b.size, 600, 'normal', 'Plus Jakarta Sans');
  for (const l of wrap(ctx, p.line, W - 144).slice(0, 3)) { ctx.fillText(l, 72, y); y += b.size * 1.35; }
  ctx.globalAlpha = 1;

  // Order box.
  const by = H - 250;
  motif(ctx, t, y + 30, by - 30);
  ctx.fillStyle = t.accent; roundRect(ctx, 72, by, W - 144, 116, 28); ctx.fill();
  ctx.fillStyle = t.accentInk; font(ctx, 26, 700, 'normal', 'Plus Jakarta Sans'); ctx.fillText('Order on WhatsApp', 108, by + 20);
  font(ctx, 48, 800); ctx.fillText(p.shop_phone || p.shop, 108, by + 54);

  // Footer: the loop.
  ctx.fillStyle = t.ink; ctx.globalAlpha = .75; font(ctx, 24, 600, 'normal', 'Plus Jakarta Sans');
  ctx.fillText(`Made with Tula तुला  ·  ${url}`, 72, H - 92);
  ctx.globalAlpha = 1;
  return canvas;
}

export async function posterFile(canvas, name = 'tula-post.png') {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  return new File([blob], name, { type: 'image/png' });
}

// The refer card: what Tula does, in three lines, with a QR to try it.
export async function drawInvite(canvas, shop, url, qrSrc) {
  try { await Promise.all([document.fonts.load('800 100px "Plus Jakarta Sans"'), document.fonts.load('600 40px "Plus Jakarta Sans"')]); } catch { /* fallback */ }
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#CFE2FF'); g.addColorStop(0.45, '#EEF5FF'); g.addColorStop(1, '#F6F8FB');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // the mic, as a sun
  const mx = W - 190, my = 210;
  ctx.fillStyle = 'rgba(47,107,255,.10)'; ctx.beginPath(); ctx.arc(mx, my, 150, 0, Math.PI * 2); ctx.fill();
  const mg = ctx.createRadialGradient(mx - 30, my - 34, 10, mx, my, 110); mg.addColorStop(0, '#7FA6FF'); mg.addColorStop(0.6, '#2F6BFF'); mg.addColorStop(1, '#1F4FD6');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 110, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.lineCap = 'round';
  roundRect(ctx, mx - 22, my - 62, 44, 80, 22); ctx.stroke();
  ctx.beginPath(); ctx.arc(mx, my - 6, 46, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mx, my + 40); ctx.lineTo(mx, my + 62); ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#17171A'; font(ctx, 60, 800); ctx.fillText('tula', 72, 80);
  ctx.fillStyle = '#2F6BFF'; font(ctx, 44, 700, 'normal', 'Noto Sans Devanagari'); ctx.fillText('तुला', 72 + 140, 92);
  ctx.fillStyle = '#17171A'; font(ctx, 92, 800);
  ctx.fillText('Run your shop', 72, 230); ctx.fillText('by voice.', 72, 335);
  ctx.fillStyle = '#4F5157'; font(ctx, 38, 600); ctx.fillText('Any Indian language. Any mix.', 72, 452);

  const rows = [
    ['Say the order', '“ek chai, ek samosa”', 'Bill and UPI QR. Paid shows green.'],
    ['Add the name + “khata”', '“Sai, one burrito, khata”', 'He gets it on WhatsApp.'],
    ['Say an offer', '“Diwali offer, share”', 'A poster like this, in your language.'],
  ];
  let y = 540;
  rows.forEach(([a, b, c], i) => {
    ctx.fillStyle = '#FFFFFF'; ctx.shadowColor = 'rgba(20,35,70,.10)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 8;
    roundRect(ctx, 72, y, W - 144, 150, 36); ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#2F6BFF'; ctx.beginPath(); ctx.arc(140, y + 75, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; font(ctx, 36, 800); ctx.fillText(String(i + 1), 129, y + 55);
    ctx.fillStyle = '#17171A'; font(ctx, 40, 800); ctx.fillText(a, 200, y + 26);
    ctx.fillStyle = '#2F6BFF'; font(ctx, 32, 700); ctx.fillText(b, 200, y + 78);
    ctx.fillStyle = '#7C8087'; font(ctx, 26, 600); ctx.fillText(c, 200, y + 116);
    y += 176;
  });

  // QR to try it, and who sent it
  const qy = H - 250;
  ctx.fillStyle = '#FFFFFF'; roundRect(ctx, 72, qy, 190, 190, 28); ctx.fill();
  try {
    const img = new Image(); img.src = qrSrc; await img.decode(); ctx.drawImage(img, 87, qy + 15, 160, 160);
  } catch { /* the link is still printed */ }
  ctx.fillStyle = '#17171A'; font(ctx, 40, 800); ctx.fillText('Scan to try it free', 296, qy + 36);
  ctx.fillStyle = '#4F5157'; font(ctx, 28, 600); ctx.fillText(url, 296, qy + 94);
  ctx.fillStyle = '#2F6BFF'; font(ctx, 28, 700); ctx.fillText(`${shop.name} uses Tula`, 296, qy + 140);
  return canvas;
}
