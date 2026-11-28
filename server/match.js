// Matching what was said to the menu and to people. Plain code, no AI.

export function norm(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Roman spelling variants that Indian names and dishes swing between.
function fold(s) {
  return norm(s)
    .replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u')
    .replace(/x/g, 'ksh').replace(/ksh/g, 'ks').replace(/sh/g, 's')
    .replace(/th/g, 't').replace(/dh/g, 'd').replace(/bh/g, 'b').replace(/ph/g, 'f')
    .replace(/w/g, 'v').replace(/z/g, 'j').replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1');
}

export function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// 1 = same, 0 = nothing alike.
export function similarity(a, b) {
  const x = fold(a), y = fold(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (y.startsWith(x + ' ') || x.startsWith(y + ' ')) return 0.9;
  const d = editDistance(x, y);
  return 1 - d / Math.max(x.length, y.length);
}

// Best menu item for a spoken item name. Returns {item, score} or null.
export function matchItem(items, spoken) {
  let best = null;
  for (const it of items) {
    const names = [it.name, ...it.aliases];
    for (const n of names) {
      let s = similarity(spoken, n);
      // "burrito" alone should land on the house burrito, not fail.
      if (norm(n) === norm(spoken)) s = 1;
      if (!best || s > best.score) best = { item: it, score: s };
    }
  }
  return best && best.score >= 0.72 ? best : null;
}

// People: first name alone must work ("Ravi"), and spelling variants (Lakshmi / Laxmi).
// Returns all candidates at or above the bar, best first.
export function matchPeople(people, spoken, bar = 0.75) {
  const q = norm(spoken);
  if (!q) return [];
  const out = [];
  for (const p of people) {
    const full = norm(p.name);
    const first = full.split(' ')[0];
    let s = Math.max(similarity(q, full), similarity(q, first));
    if (full.includes(q) && q.length >= 3) s = Math.max(s, 0.92);
    if (s >= bar) out.push({ ...p, score: Number(s.toFixed(3)) });
  }
  return out.sort((a, b) => b.score - a.score);
}

// Number words people actually say at a counter, across languages, in Roman letters.
const NUM = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10,
  oka: 1, okati: 1, rendu: 2, moodu: 3, mudu: 3, nalugu: 4, aidu: 5, aaru: 6, edu: 7, enimidi: 8, tommidi: 9, padi: 10,
  ondu: 1, eradu: 2, mooru: 3, nalku: 4, aidhu: 5, aru: 6, elu: 7, entu: 8, ombattu: 9, hattu: 10,
  onnu: 1, rendu_ta: 2, moonu: 3, naalu: 4, anju: 5, aaru_ta: 6, ezhu: 7, ettu: 8, onbadhu: 9, pathu: 10,
  ekta: 1, duto: 2, tinte: 3,
  half: 0.5, aadha: 0.5, ardha: 0.5, dedh: 1.5, dhai: 2.5, arai: 0.5,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, sau: 100,
};
export function wordToNumber(w) {
  const k = norm(w);
  if (/^\d+(\.\d+)?$/.test(k)) return Number(k);
  return Object.hasOwn(NUM, k) ? NUM[k] : null;
}
