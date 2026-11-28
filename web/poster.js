// Posters for offers, new arrivals and festival wishes. Drawn on a canvas, 1080 x 1350 (WhatsApp Status
// and feed friendly). Every poster carries the shop's name, its WhatsApp number and "Made with Ganana".

const W = 1080, H = 1350;
const THEMES = {
  offer: { bg: '#0B0B0D', ink: '#FFFFFF', accent: '#FFD21F', accentInk: '#1A1400', tag: 'OFFER' },
  new: { bg: '#06352A', ink: '#FFFFFF', accent: '#5CF2A6', accentInk: '#02261A', tag: 'NEW' },
  diwali: { bg: '#130A30', ink: '#FFF4D6', accent: '#FFC84A', accentInk: '#2A1A00', tag: 'DIWALI', motif: 'diyas' },
  dasara: { bg: '#3B0A0F', ink: '#FFEEDC', accent: '#F6B43C', accentInk: '#2A1400', tag: 'DASARA', motif: 'arches' },
  rakhi: { bg: '#E8630A', ink: '#1F0A00', accent: '#7A0E0E', accentInk: '#FFF1E0', tag: 'RAKSHA BANDHAN', motif: 'thread' },
  christmas: { bg: '#08321F', ink: '#FFFFFF', accent: '#FF4D3D', accentInk: '#FFFFFF', tag: 'CHRISTMAS', motif: 'stars' },
  newyear: { bg: '#0B0B0D', ink: '#FFFFFF', accent: '#FFD21F', accentInk: '#1A1400', tag: 'NEW YEAR', motif: 'confetti' },
  sankranti: { bg: '#1679D8', ink: '#FFFFFF', accent: '#FFE14D', accentInk: '#1A1400', tag: 'SANKRANTI', motif: 'kites' },
  pongal: { bg: '#1679D8', ink: '#FFFFFF', accent: '#FFE14D', accentInk: '#1A1400', tag: 'PONGAL', motif: 'kites' },
  holi: { bg: '#141414', ink: '#FFFFFF', accent: '#FFB000', accentInk: '#1A1400', tag: 'HOLI', motif: 'confetti' },
};
const themeFor = (p) => THEMES[p.occasion] || THEMES[p.type === 'new' ? 'new' : 'offer'];

function font(ctx, size, weight = 800, stretch = 'expanded', family = 'Archivo') {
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

export async function drawPoster(canvas, p, url) {
  try { await Promise.all([document.fonts.load('800 100px Archivo'), document.fonts.load('600 40px Manrope')]); } catch { /* fallback fonts */ }
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d'); const t = themeFor(p);
  ctx.fillStyle = t.bg; ctx.fillRect(0, 0, W, H);

  // Top: shop name and tag.
  ctx.fillStyle = t.ink; font(ctx, 40, 800, 'expanded'); ctx.textBaseline = 'top';
  ctx.fillText(p.shop.toUpperCase(), 72, 72);
  font(ctx, 26, 700, 'normal', 'JetBrains Mono'); const tag = t.tag; const tw = ctx.measureText(tag).width + 36;
  ctx.fillStyle = t.accent; ctx.fillRect(W - 72 - tw, 66, tw, 52); ctx.fillStyle = t.accentInk; ctx.fillText(tag, W - 72 - tw + 18, 80);

  let y = 220;
  // The big number, if there is one.
  if (p.discount_pct) {
    ctx.fillStyle = t.accent; font(ctx, 300, 900, 'expanded'); ctx.fillText(`${p.discount_pct}%`, 64, y - 20);
    font(ctx, 110, 900, 'expanded'); ctx.fillText('OFF', 72, y + 270); y += 430;
  } else if (p.price_from) {
    ctx.fillStyle = t.ink; font(ctx, 54, 700, 'expanded'); ctx.fillText('from', 72, y);
    ctx.fillStyle = t.accent; font(ctx, 240, 900, 'expanded'); ctx.fillText(`₹${p.price_from}`, 64, y + 54); y += 330;
  } else if (p.type === 'greeting') {
    // Centre a wish in the upper two thirds.
    const hh = fit(ctx, p.headline, W - 144, 3, 128, 56, 900, 'expanded'); font(ctx, 42, 600, 'normal', 'Manrope');
    const block = hh.lines.length * hh.size * 1.08 + 24 + wrap(ctx, p.line, W - 144).slice(0, 3).length * 42 * 1.35;
    y = Math.max(220, (H - 250 - block) / 2 - 40);
  } else { y = 260; }

  // Headline and line.
  ctx.fillStyle = p.discount_pct || p.price_from ? t.ink : t.accent;
  const h = fit(ctx, p.headline, W - 144, p.discount_pct || p.price_from ? 2 : 3, p.discount_pct || p.price_from ? 92 : 128, 56, 900, 'expanded');
  font(ctx, h.size, 900, 'expanded');
  for (const l of h.lines) { ctx.fillText(l, 72, y); y += h.size * 1.08; }
  y += 24; ctx.fillStyle = t.ink; ctx.globalAlpha = .9;
  const b = fit(ctx, p.line, W - 144, 3, 46, 34, 600, 'normal');
  font(ctx, b.size, 600, 'normal', 'Manrope');
  for (const l of wrap(ctx, p.line, W - 144).slice(0, 3)) { ctx.fillText(l, 72, y); y += b.size * 1.35; }
  ctx.globalAlpha = 1;

  // Order box.
  const by = H - 250;
  motif(ctx, t, y + 30, by - 30);
  ctx.fillStyle = t.accent; ctx.fillRect(72, by, W - 144, 112);
  ctx.fillStyle = t.accentInk; font(ctx, 26, 700, 'normal', 'JetBrains Mono'); ctx.fillText('ORDER ON WHATSAPP', 104, by + 20);
  font(ctx, 46, 900, 'expanded'); ctx.fillText(p.shop_phone || p.shop, 104, by + 52);

  // Footer: the loop.
  ctx.fillStyle = t.ink; ctx.globalAlpha = .75; font(ctx, 24, 600, 'normal', 'Manrope');
  ctx.fillText(`Made with गणना Ganana · speak your shop's offers · ${url}`, 72, H - 92);
  ctx.globalAlpha = 1;
  return canvas;
}

export async function posterFile(canvas) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  return new File([blob], 'ganana-post.png', { type: 'image/png' });
}
