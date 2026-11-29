// Matching what was said to the menu and to people. Plain code, no AI.

export function norm(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/(\d),(?=\d{2,3}\b)/g, '$1')          // 1,500 and 1,24,000 -> 1500, 124000
    .replace(/(\d)\.(\d)/g, '$1\u2024$2')            // keep 2.5 as one number through the clean-up
    .replace(/[^\p{L}\p{M}\p{N}\s\u2024]/gu, ' ')     // \p{M}: vowel signs of Indian scripts are part of the word
    .replace(/\u2024/g, '.')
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
// Every word the owner said must match a word of the dish (spelling slips allowed inside a word),
// so "egg biryani" never becomes "veg biryani" and "chicken burrito" never becomes "chicken biryani".
const UNIT_WORDS = new Set(['plate', 'plates', 'glass', 'glasses', 'cup', 'cups', 'piece', 'pieces', 'pc', 'pcs', 'bottle', 'bottles', 'can', 'cans', 'packet', 'packets', 'kg', 'kilo', 'kilos', 'litre', 'liter', 'litres', 'ltr', 'full', 'one', 'a']);
const words = (s) => norm(s).split(' ').filter((w) => w && !UNIT_WORDS.has(w) && !/^\d+([.,]\d+)?$/.test(w) && !Object.hasOwn(NUM, w));
const singular = (w) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w);
function nameScore(spoken, name) {
  const sw = words(spoken), nw = words(name);
  if (!sw.length || !nw.length) return 0;
  if (sw.join(' ') === nw.join(' ')) return 1;
  if (sw.length === 1 && nw.length === 1) return similarity(sw[0], nw[0]);
  let worst = 1;
  for (const w of sw) {
    let best = 0;
    for (const n of nw) best = Math.max(best, w.length <= 3 || n.length <= 3 ? (fold(w) === fold(n) ? 1 : 0) : similarity(singular(w), singular(n)));
    worst = Math.min(worst, best);
  }
  if (worst < 0.8) return 0;
  // Words of the dish the owner did not say make it a weaker match (but "burrito" for "habanero burrito" is fine via aliases).
  const extra = nw.length - sw.length;
  return worst - (extra > 0 ? 0.3 * extra : 0);
}
export function matchItem(items, spoken) {
  let best = null;
  for (const it of items) {
    for (const n of [it.name, ...it.aliases]) {
      const s = nameScore(spoken, n);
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
  const qw = q.split(' ');
  const out = [];
  for (const p of people) {
    const full = norm(p.name);
    const fw = full.split(' ');
    const first = fw[0];
    let s;
    if (qw.length > 1) {
      // "Ravi Kumar" must match both words: it is never Ravi Auto.
      s = Math.min(...qw.map((w) => Math.max(...fw.map((f) => similarity(w, f)))));
      if (qw.length > fw.length) s *= 0.9;
    } else {
      s = Math.max(similarity(q, full), similarity(q, first));
      if (full.includes(q) && q.length >= 3) s = Math.max(s, 0.92);
    }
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
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'दोन': 2, 'डेढ़': 1.5, 'आधा': 0.5,
  'ఒక': 1, 'ఒకటి': 1, 'రెండు': 2, 'మూడు': 3, 'నాలుగు': 4, 'ఐదు': 5, 'ఆరు': 6, 'ఏడు': 7, 'ఎనిమిది': 8, 'తొమ్మిది': 9, 'పది': 10,
  'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5, 'ಆರು': 6, 'ಏಳು': 7, 'ಎಂಟು': 8, 'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10,
  'ஒரு': 1, 'ஒன்று': 1, 'இரண்டு': 2, 'ரெண்டு': 2, 'மூன்று': 3, 'நான்கு': 4, 'ஐந்து': 5, 'ஆறு': 6, 'ஏழு': 7, 'எட்டு': 8, 'பத்து': 10,
  'এক': 1, 'দুই': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5,
  half: 0.5, aadha: 0.5, ardha: 0.5, dedh: 1.5, dhai: 2.5, arai: 0.5,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, sau: 100,
};
export function wordToNumber(w) {
  const k = norm(w);
  if (/^\d+(\.\d+)?$/.test(k)) return Number(k);
  return Object.hasOwn(NUM, k) ? NUM[k] : null;
}
