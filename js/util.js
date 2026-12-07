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

export function getSettings() {
  return Object.assign({
    boardTheme: 'green', sound: true, coords: true, animation: true,
    showEvalBar: true, coachVerbose: true, autoQueen: false, name: 'Hráč',
  }, store.get('settings', {}));
}
export function saveSettings(s) { store.set('settings', s); applyTheme(); }
export function applyTheme() {
  document.documentElement.dataset.board = getSettings().boardTheme;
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

// ---------- sounds (synthesised, no assets) ----------
let actx = null;
function ctx() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); return actx; }
function tone(freq, dur, type = 'sine', vol = 0.15, delay = 0) {
  const c = ctx(); const t = c.currentTime + delay;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur);
}
function noise(dur, vol = 0.25, hp = 1200) {
  const c = ctx(); const n = Math.floor(c.sampleRate * dur);
  const b = c.createBuffer(1, n, c.sampleRate); const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
  const s = c.createBufferSource(); s.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = c.createGain(); g.gain.value = vol;
  s.connect(f).connect(g).connect(c.destination); s.start();
}
export function sound(kind) {
  if (!getSettings().sound) return;
  try {
    switch (kind) {
      case 'move': noise(0.07, 0.35, 900); break;
      case 'capture': noise(0.12, 0.5, 500); tone(180, 0.08, 'triangle', 0.1); break;
      case 'check': noise(0.07, 0.35, 900); tone(880, 0.12, 'square', 0.05, 0.03); break;
      case 'castle': noise(0.06, 0.35, 900); setTimeout(() => noise(0.06, 0.35, 900), 90); break;
      case 'end': tone(523, 0.18, 'sine', 0.15); tone(659, 0.18, 'sine', 0.15, 0.15); tone(784, 0.3, 'sine', 0.15, 0.3); break;
      case 'good': tone(660, 0.1, 'sine', 0.12); tone(990, 0.15, 'sine', 0.12, 0.08); break;
      case 'bad': tone(300, 0.15, 'sawtooth', 0.06); tone(220, 0.25, 'sawtooth', 0.06, 0.12); break;
      case 'tick': tone(1200, 0.03, 'square', 0.03); break;
    }
  } catch { /* audio not available */ }
}
export function moveSound(m, chess) {
  if (chess && chess.isCheck()) sound('check');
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
