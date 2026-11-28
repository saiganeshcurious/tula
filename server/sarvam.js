// Sarvam AI: speech to text, understanding, and the spoken read-back.
// Everything here needs SARVAM_API_KEY. Without it the app still runs (typed lines, demo data).

const BASE = 'https://api.sarvam.ai';
const key = () => (process.env.SARVAM_API_KEY || '').trim();
export const hasKey = () => key().length > 0;

async function call(path, init, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(BASE + path, { ...init, signal: ctrl.signal });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const err = new Error(`sarvam ${path} ${res.status}`);
      err.status = res.status; err.body = body.slice(0, 300);
      throw err;
    }
    return res.json();
  } finally {
    clearTimeout(t);
  }
}

// Speech to text. Mixed languages come back as spoken: Indian words in their script,
// English words in English letters. Language is detected, never picked by the owner.
export async function transcribe(audio, mime = 'audio/webm') {
  const ext = mime.includes('wav') ? 'wav' : mime.includes('ogg') ? 'ogg' : mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac') ? 'm4a' : 'webm';
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mime }), `order.${ext}`);
  form.append('model', 'saaras:v4');
  form.append('mode', 'codemix');
  form.append('language_code', 'unknown');
  const t0 = Date.now();
  const r = await call('/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': key() }, body: form }, 20000);
  return { text: (r.transcript || '').trim(), lang: (r.language_code || '').split('-')[0] || null, ms: Date.now() - t0 };
}

// Ask the model for structure only. It never computes money.
export async function chatJson(system, user) {
  const t0 = Date.now();
  const r = await call('/v1/chat/completions', {
    method: 'POST',
    headers: { 'api-subscription-key': key(), authorization: `Bearer ${key()}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'sarvam-105b',
      reasoning_effort: null,
      temperature: 0,
      max_tokens: 600,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
  }, 20000);
  const raw = r.choices?.[0]?.message?.content || '';
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('no json from model: ' + raw.slice(0, 120));
  return { data: JSON.parse(m[0]), ms: Date.now() - t0 };
}

const VOICE = { te: 'kavya', hi: 'ritu', kn: 'neha', ta: 'priya', bn: 'kavya', mr: 'ritu', gu: 'ritu', ml: 'priya', pa: 'ritu', od: 'kavya', en: 'kavya' };
const TTS_LANGS = new Set(['hi', 'bn', 'ta', 'te', 'kn', 'ml', 'mr', 'gu', 'pa', 'od', 'en']);

// Spoken read-back, as a WAV in base64.
export async function speak(text, lang = 'en') {
  const l = TTS_LANGS.has(lang) ? lang : 'en';
  const r = await call('/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': key(), 'content-type': 'application/json' },
    body: JSON.stringify({ text: text.slice(0, 480), target_language_code: `${l}-IN`, model: 'bulbul:v3', speaker: VOICE[l] || 'kavya', pace: 1.1 }),
  }, 20000);
  return r.audios?.[0] || null;
}
