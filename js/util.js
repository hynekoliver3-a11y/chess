// Shared helpers: DOM, storage, sounds, formatting.

export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}

export const $ = (sel, root = document) => root.querySelector(sel);

// ---------- storage ----------
const PREFIX = 'sachy.';
export const store = {
  get(key, def) {
    try { const v = localStorage.getItem(PREFIX + key); return v === null ? def : JSON.parse(v); } catch { return def; }
  },
  set(key, val) { try { localStorage.setItem(PREFIX + key, JSON.stringify(val)); } catch (e) { console.warn('storage', e); } },
};

let _settings = null;
export function getSettings() {
  if (_settings) return _settings;
  return _settings = Object.assign({
    boardTheme: 'green', pieceSet: 'cardinal', sound: true, coords: true, animation: true,
    showEvalBar: true, coachVerbose: true, autoQueen: false, name: 'Hráč',
    premoves: true, showLegal: true, volume: 0.8,
  }, store.get('settings', {}));
}
export function saveSettings(s) { _settings = null; store.set('settings', s); applyTheme(); }
export function applyTheme() {
  const s = getSettings();
  document.documentElement.dataset.board = s.boardTheme;
  document.documentElement.dataset.anim = s.animation ? 'on' : 'off';
}

export function getProfile() {
  return Object.assign({
    rating: 800, ratingGames: 0, puzzleRating: 1000, puzzleGames: 0,
    wins: 0, losses: 0, draws: 0, puzzlesSolved: 0, puzzlesFailed: 0,
    rushBest: 0, classTotals: {}, accHistory: [], lessonsDone: {},
    puzzleSeen: {}, beatenBots: {},
  }, store.get('profile', {}));
}
export function saveProfile(p) { store.set('profile', p); }

export function getGames() { return store.get('games', []); }
export function saveGame(g) {
  const games = getGames();
  const i = games.findIndex(x => x.id === g.id);
  if (i >= 0) games[i] = g; else games.unshift(g);
  store.set('games', games.slice(0, 200));
}

export function elo(rA, rB, scoreA, k = 32) {
  const exp = 1 / (1 + Math.pow(10, (rB - rA) / 400));
  return Math.round(rA + k * (scoreA - exp));
}

// ---------- sounds ----------
// Synthesised once into AudioBuffers (wooden "clack" style), then played with zero latency.
let actx = null; const buffers = {};
function audio() {
  if (!actx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    actx = new C(); renderSounds();
  }
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}
function makeBuf(dur, fn) {
  const sr = actx.sampleRate, n = Math.floor(sr * dur);
  const b = actx.createBuffer(1, n, sr); const d = b.getChannelData(0);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1;
  fn(d, sr, rnd);
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i]));
  if (m) for (let i = 0; i < n; i++) d[i] /= m;
  return b;
}
// a short knock: damped resonances + filtered noise transient
function knock(d, sr, rnd, { freqs, decay, noise, offset = 0, gain = 1 }) {
  const o = Math.floor(offset * sr); let lp = 0;
  for (let i = 0; i + o < d.length; i++) {
    const t = i / sr; let v = 0;
    for (const [f, a] of freqs) v += a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * decay);
    const nz = rnd(); lp += (nz - lp) * 0.35;
    v += noise * lp * Math.exp(-t * 90);
    d[i + o] += v * gain * Math.min(1, i / 12);
  }
}
function renderSounds() {
  buffers.move = makeBuf(0.16, (d, sr, r) => knock(d, sr, r, { freqs: [[520, 1], [1180, 0.45], [2300, 0.18]], decay: 55, noise: 1.6 }));
  buffers.capture = makeBuf(0.24, (d, sr, r) => { knock(d, sr, r, { freqs: [[380, 1], [910, 0.5], [1900, 0.2]], decay: 40, noise: 2.2 }); knock(d, sr, r, { freqs: [[610, 0.7], [1400, 0.3]], decay: 60, noise: 1.2, offset: 0.035, gain: 0.8 }); });
  buffers.castle = makeBuf(0.3, (d, sr, r) => { knock(d, sr, r, { freqs: [[520, 1], [1180, 0.4]], decay: 55, noise: 1.5 }); knock(d, sr, r, { freqs: [[470, 1], [1080, 0.4]], decay: 55, noise: 1.5, offset: 0.11 }); });
  buffers.check = makeBuf(0.35, (d, sr, r) => { knock(d, sr, r, { freqs: [[520, 1], [1180, 0.45]], decay: 55, noise: 1.5 }); knock(d, sr, r, { freqs: [[1320, 0.5], [1980, 0.25]], decay: 14, noise: 0, offset: 0.02, gain: 0.5 }); });
  buffers.promote = makeBuf(0.45, (d, sr, r) => { knock(d, sr, r, { freqs: [[520, 1]], decay: 50, noise: 1.2 }); knock(d, sr, r, { freqs: [[880, 0.6], [1320, 0.4]], decay: 9, noise: 0, offset: 0.06, gain: 0.5 }); });
  buffers.start = makeBuf(0.7, (d, sr, r) => { knock(d, sr, r, { freqs: [[660, 0.6], [990, 0.3]], decay: 7, noise: 0 }); knock(d, sr, r, { freqs: [[880, 0.6], [1320, 0.3]], decay: 7, noise: 0, offset: 0.14 }); });
  buffers.end = makeBuf(1.1, (d, sr, r) => { knock(d, sr, r, { freqs: [[523, 0.6], [1046, 0.2]], decay: 5, noise: 0 }); knock(d, sr, r, { freqs: [[659, 0.6], [1318, 0.2]], decay: 5, noise: 0, offset: 0.16 }); knock(d, sr, r, { freqs: [[784, 0.7], [1568, 0.2]], decay: 4, noise: 0, offset: 0.32 }); });
  buffers.good = makeBuf(0.5, (d, sr, r) => { knock(d, sr, r, { freqs: [[880, 0.6], [1760, 0.2]], decay: 10, noise: 0 }); knock(d, sr, r, { freqs: [[1318, 0.6], [2636, 0.15]], decay: 9, noise: 0, offset: 0.09 }); });
  buffers.bad = makeBuf(0.45, (d, sr, r) => { knock(d, sr, r, { freqs: [[330, 0.6], [495, 0.3]], decay: 9, noise: 0 }); knock(d, sr, r, { freqs: [[247, 0.6], [370, 0.3]], decay: 8, noise: 0, offset: 0.12 }); });
  buffers.premove = makeBuf(0.08, (d, sr, r) => knock(d, sr, r, { freqs: [[1500, 0.6]], decay: 90, noise: 0.6 }));
  buffers.illegal = makeBuf(0.2, (d, sr, r) => knock(d, sr, r, { freqs: [[180, 1], [360, 0.3]], decay: 25, noise: 0.3 }));
  buffers.tick = makeBuf(0.05, (d, sr, r) => knock(d, sr, r, { freqs: [[2000, 0.6]], decay: 120, noise: 0.2 }));
}
const VOL = { move: 0.55, capture: 0.65, castle: 0.55, check: 0.6, promote: 0.6, start: 0.35, end: 0.4, good: 0.3, bad: 0.3, premove: 0.3, illegal: 0.4, tick: 0.25 };
export function sound(kind) {
  const s = getSettings(); if (!s.sound) return;
  try {
    const c = audio(); if (!c || !buffers[kind]) return;
    const src = c.createBufferSource(); src.buffer = buffers[kind];
    const g = c.createGain(); g.gain.value = (VOL[kind] || 0.5) * (s.volume ?? 0.8);
    src.connect(g).connect(c.destination); src.start();
  } catch { /* audio not available */ }
}
// unlock audio on first user gesture (mobile browsers)
window.addEventListener('pointerdown', () => { if (getSettings().sound) audio(); }, { once: true, capture: true });
export function moveSound(m, chess) {
  if (chess && chess.isCheck()) sound('check');
  else if (m.promotion) sound('promote');
  else if (m.flags && (m.flags.includes('k') || m.flags.includes('q'))) sound('castle');
  else if (m.captured) sound('capture');
  else sound('move');
}

// ---------- formatting ----------
export function fmtEval(score) {
  // score: {type:'cp'|'mate', v} from white POV
  if (!score) return '0.0';
  if (score.type === 'cp' && Math.abs(score.v) >= 10000) return score.v > 0 ? '1-0' : '0-1';
  if (score.type === 'mate') return (score.v > 0 ? '' : '-') + 'M' + Math.abs(score.v);
  const p = score.v / 100;
  return (p > 0 ? '+' : '') + p.toFixed(1);
}
export function fmtClock(ms) {
  if (ms === null || ms === undefined) return '∞';
  ms = Math.max(0, ms);
  const s = Math.floor(ms / 1000);
  if (s < 20) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export const PIECE_NAMES = { p: 'pěšce', n: 'jezdce', b: 'střelce', r: 'věž', q: 'dámu', k: 'krále' };
export const PIECE_NOM = { p: 'pěšec', n: 'jezdec', b: 'střelec', r: 'věž', q: 'dáma', k: 'král' };
export const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Czech SAN (K D V S J) for display
const CZ = { K: 'K', Q: 'D', R: 'V', B: 'S', N: 'J' };
export function czSan(san) {
  if (!san) return '';
  return san.replace(/[KQRBN]/g, c => CZ[c]);
}

export function modal(content, { onClose, wide } = {}) {
  const bg = el('div', { class: 'modal-bg' });
  const box = el('div', { class: 'modal' + (wide ? ' wide' : '') }, content);
  const close = () => { bg.remove(); onClose && onClose(); };
  bg.addEventListener('click', e => { if (e.target === bg) close(); });
  bg.append(box); document.body.append(bg);
  return { close, box };
}

export function toast(msg, ms = 2200) {
  const t = el('div', { class: 'toast' }, msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

// In-page confirmation dialog (window.confirm is blocked in sandboxed frames).
export function confirmBox(text, okLabel = 'Ano', danger = false) {
  return new Promise(res => {
    let decided = false;
    const done = v => { if (decided) return; decided = true; m.close(); res(v); };
    const m = modal(el('div', {}, el('h2', {}, text),
      el('div', { class: 'btn-row', style: { marginTop: '14px', justifyContent: 'flex-end' } },
        el('button', { class: 'btn ghost', onclick: () => done(false) }, 'Zrušit'),
        el('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => done(true) }, okLabel))),
      { onClose: () => { if (!decided) { decided = true; res(false); } } });
  });
}
