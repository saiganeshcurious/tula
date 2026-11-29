// Demo shop: a food stall in a tech park food court, two weeks of history.
// All people and numbers are made up. Phone numbers use the 90000 00xxx range.

const MENU = [
  ['chai', ['tea', 'cha', 'chaha', 'chaya', 'teh', 'tee', 'masala chai', 'टी', 'चाय', 'టీ', 'చాయ్', 'ಟೀ', 'டீ'], 15, 'cup'],
  ['filter coffee', ['coffee', 'kaapi', 'kapi', 'cofee', 'filter kaapi', 'filter kapi', 'कॉफी', 'కాఫీ', 'ಕಾಫಿ', 'காபி'], 25, 'cup'],
  ['samosa', ['samosas', 'samsa', 'समोसा', 'సమోసా', 'ಸಮೋಸ', 'சமோசா'], 20, 'piece'],
  ['egg puff', ['puff', 'egg puffs', 'anda puff'], 25, 'piece'],
  ['idli', ['idly', 'idlis', 'इडली', 'ఇడ్లీ', 'ಇಡ್ಲಿ', 'இட்லி'], 40, 'plate'],
  ['masala dosa', ['dosa', 'dosai', 'dose', 'डोसा', 'దోసె', 'ದೋಸೆ', 'தோசை'], 70, 'plate'],
  ['veg thali', ['thali', 'meals', 'veg meals', 'oota', 'saapadu', 'भोजन', 'థాలీ'], 120, 'plate'],
  ['veg biryani', ['veg biriyani', 'veg biriani'], 150, 'plate'],
  ['chicken biryani', ['biryani', 'biriyani', 'biriani', 'chicken biriyani', 'बिरयानी', 'బిర్యానీ', 'ಬಿರಿಯಾನಿ', 'பிரியாணி'], 170, 'plate'],
  ['habanero burrito', ['burrito', 'habanero', 'chicken burrito', 'buritto', 'बरिटो', 'బురిటో'], 180, 'piece'],
  ['paneer burrito', ['veg burrito', 'paneer buritto'], 160, 'piece'],
  ['coke', ['coca cola', 'cola', 'coke can', 'कोक', 'కోక్'], 40, 'can'],
  ['water bottle', ['water', 'paani', 'pani', 'neeru', 'neer', 'thanni', 'bisleri', 'पानी', 'నీళ్ళు', 'ನೀರು', 'தண்ணீர்'], 20, 'bottle'],
  ['lemon soda', ['soda', 'nimbu soda', 'lime soda'], 30, 'glass'],
  ['sweet lassi', ['lassi', 'लस्सी', 'లస్సీ'], 50, 'glass'],
];

const CONTACTS = [
  ['Sai Ganesh', '+919000000101'],
  ['Priya Sharma', '+919000000102'],
  ['Ravi Auto', '+919000000103'],
  ['Ravi Kumar', '+919000000104'],
  ['Lakshmi', '+919000000105'],
  ['Rahul Menon', '+919000000106'],
  ['Imran', '+919000000107'],
  ['Kavya', '+919000000108'],
  ['Deepa', '+919000000109'],
  ['Suresh Bhai', '+919000000110'],
  ['Meena Akka', '+919000000111'],
  ['Arjun', '+919000000112'],
];

// name, company, preferred language
const KHATA = [
  ['Sai Ganesh', 'Scaler', 'te'],
  ['Priya Sharma', 'Scaler', 'hi'],
  ['Rahul Menon', 'Swiggy', 'en'],
  ['Ravi Auto', null, 'te'],
  ['Lakshmi', null, 'kn'],
  ['Imran', null, 'hi'],
];

export function seedDemo(db) {
  db.prepare('INSERT INTO shop (id, name, owner, upi_id, upi_name, phone, lang) VALUES (1, ?, ?, ?, ?, ?, ?)')
    .run('Srinu Stores', 'Srinu', 'srinustores@upi', 'Srinu Stores', '+91 90000 00100', 'en');
  const addItem = db.prepare('INSERT INTO items (name, aliases, price, unit) VALUES (?, ?, ?, ?)');
  for (const [n, a, p, u] of MENU) addItem.run(n, JSON.stringify(a), p, u);
  const addContact = db.prepare('INSERT INTO contacts (name, phone) VALUES (?, ?)');
  for (const [n, p] of CONTACTS) addContact.run(n, p);
  const addCo = db.prepare('INSERT INTO companies (name, email) VALUES (?, ?)');
  const co = {};
  for (const [c, e] of [['Scaler', 'accounts@scaler.example'], ['Swiggy', 'canteen@swiggy.example']]) co[c] = Number(addCo.run(c, e).lastInsertRowid);

  const start = new Date(Date.now() - 14 * 864e5);
  const addAcct = db.prepare('INSERT INTO accounts (name, phone, company_id, email, lang, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const acct = {};
  for (const [name, company, lang] of KHATA) {
    const phone = CONTACTS.find((c) => c[0] === name)[1];
    const email = `${name.split(' ')[0].toLowerCase()}@mail.example`;
    acct[name] = Number(addAcct.run(name, phone, company ? co[company] : null, email, lang, start.toISOString()).lastInsertRowid);
  }

  const items = Object.fromEntries(db.prepare('SELECT name, price FROM items').all().map((r) => [r.name, r.price]));
  const addEntry = db.prepare(`INSERT INTO entries (ts, kind, mode, status, account_id, company_id, items, total, said, lang, paid_at, paid_via)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const line = (name, qty) => ({ name, qty, unit: null, price: items[name], amount: items[name] * qty });

  // A deterministic two weeks: regulars on khata at lunch, walk-ins paying by UPI or cash.
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const lunches = [['habanero burrito', 1], ['chicken biryani', 1], ['veg thali', 1], ['filter coffee', 2], ['masala dosa', 1], ['chai', 2], ['paneer burrito', 1]];
  for (let d = 0; d <= 14; d++) {
    const day = new Date(start.getTime() + d * 864e5);
    if (day.getDay() === 0) continue;
    for (const [name, company] of KHATA) {
      if (rnd() < 0.35) continue;
      const pick = lunches[Math.floor(rnd() * lunches.length)];
      const its = [line(pick[0], pick[1])];
      const ts = new Date(day); ts.setHours(12 + Math.floor(rnd() * 3), Math.floor(rnd() * 60));
      if (ts > new Date()) continue;
      const total = its.reduce((s, i) => s + i.amount, 0);
      addEntry.run(ts.toISOString(), 'sale', 'khata', 'done', acct[name], company ? co[company] : null, JSON.stringify(its), total, '', 'en', null, null);
    }
    for (let w = 0; w < 6; w++) {
      const pick = lunches[Math.floor(rnd() * lunches.length)];
      const its = [line(pick[0], pick[1])];
      if (rnd() < 0.4) its.push(line('coke', 1));
      const ts = new Date(day); ts.setHours(9 + Math.floor(rnd() * 9), Math.floor(rnd() * 60));
      if (ts > new Date()) continue;
      const total = its.reduce((s, i) => s + i.amount, 0);
      const mode = rnd() < 0.7 ? 'upi' : 'cash';
      addEntry.run(ts.toISOString(), 'sale', mode, 'paid', null, null, JSON.stringify(its), total, '', 'en', ts.toISOString(), mode);
    }
  }
  // Two repayments so balances look real.
  const pay = (name, amount, daysAgo) => {
    const ts = new Date(Date.now() - daysAgo * 864e5).toISOString();
    addEntry.run(ts, 'payment', 'upi', 'paid', acct[name], null, '[]', amount, '', 'en', ts, 'upi');
  };
  pay('Ravi Auto', 300, 5);
  pay('Sai Ganesh', 500, 3);
}
