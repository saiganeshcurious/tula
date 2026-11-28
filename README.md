# Tula (तुला)

**Say the order. Tula counts.**

Tula is Sanskrit for the shopkeeper's weighing scale, the root of balance (hisaab barabar). Every Indian language knows it: tula, thulam, tulā.

Tula is a voice-first counter and khata for India's small sellers: food court stalls, tea stalls, tiffin services, canteens, milk rounds and kiranas. The owner says the order the way they already say it out loud, in any Indian language or a mix with English. Tula works out the bill, takes payment or puts it on the customer's khata, reads it back aloud, and keeps every regular's account.

Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon, theme: Livelihoods and small business.

## What it does

| The owner says | Tula does |
|---|---|
| "ek chicken biryani, ek coke" | Bill ₹210 from the menu, read back aloud, UPI QR on screen. Marked paid when the money arrives. |
| "Sai, oka habanero burrito, khata" | Adds ₹180 to Sai's khata, reads back the new total, gets a WhatsApp line ready for Sai with a pay link. |
| "Priya, Scaler, eradu coffee" | Goes on Priya's line inside the **Scaler** company account. One statement for Scaler at month end. |
| "2 chai, 1 samosa, cash, 100 diya" | ₹50 cash, says "give back 50". |
| "Ravi ne 500 UPI se diye" | Ravi's khata goes down by ₹500, receipt ready on WhatsApp. |
| "aaj kitna collection hua?" / "who owes the most?" | Answers aloud. |

Rules that never bend:
- **The AI only understands. Plain code decides.** Prices come from the menu; totals, change, balances and payment matching are code in `server/engine.js`.
- **Never marks a bill paid on a guess.** One clear match, else it asks the owner.
- **Credit only for known people** (in the phone's contacts).
- **No language to pick.** Read-back in the language the owner spoke.

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000. It starts with a demo shop and works **without any API key**: type an order or tap a sample line. Speaking needs a Sarvam AI key:

```bash
cp .env.example .env   # put your SARVAM_API_KEY in it
docker compose up --build
```

Screens: `/` owner counter, `/customer` customer-facing screen (bill, QR, turns green when paid), `/tested` accuracy results, `/pay/<token>` the pay page a khata customer opens from WhatsApp.

Without Docker: Node 22.13+, `npm install`, `npm start`.

## How it works

```
Phone browser (PWA)                      Tula server (Node 22, SQLite)
hold mic, record  ── audio ──▶  speech to text   Sarvam Saaras v4 (codemix, auto language)
confirm card      ◀─ draft ──   understanding    sarvam-105b returns structure only (JSON)
plays read-back                 rules            menu prices, totals, khata, company ledgers (plain code)
customer screen   ◀─ live ──    read-back        Sarvam Bulbul v3, in the owner's language
```

- `server/understand.js`: the model prompt, plus a rule parser so typed orders work with no key.
- `server/match.js`: dish and name matching across spellings (Lakshmi / Laxmi, chai / chaya / చాయ్) and number words (oka, rendu, ondu, eradu, ek, do, dedh).
- `server/engine.js`: bills, khata, company accounts, payment-alert matching, statements, WhatsApp texts, UPI links.
- `server/say.js`: read-back phrases in English, Hindi, Telugu, Kannada, Tamil, Bengali and Marathi.
- `web/`: owner app, customer screen, tested page. No build step.

## API

`POST /api/voice` (audio) · `POST /api/parse` (typed line) · `POST /api/drafts/:id/answer` · `POST /api/entries` · `DELETE /api/entries/:id` · `POST /api/payments/alert` · `POST /api/payments/choose` · `GET /api/events` (live) · `GET /api/khata` · `GET /api/statement/:person|company/:id` · `GET/POST /api/items` · `POST /api/speak` · `GET /api/health` · `POST /api/demo/simulate-payment` (demo mode only)

## Depends on

Sarvam AI for speech to text, understanding and the spoken read-back. If it becomes costly or unavailable: the browser's own speech recognition, open Indian speech models (AI4Bharat IndicConformer) self-hosted, any LLM for the small JSON step, and the phone's own voice for read-back. The ledger, prices and rules are our own code and depend on no vendor.

## Licence

MIT
