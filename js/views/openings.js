// Opening explorer & trainer (3 800+ named openings).
import { icon } from '../icons.js';
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { uciToMove } from '../coach.js';
import { loadOpenings, allOpenings } from '../openings.js';
import { MoveList } from '../ui.js';
import { el, store, sound, moveSound, sleep, czSan } from '../util.js';

const FAMOUS = ['Italian Game', 'Ruy Lopez', 'Sicilian Defense', 'French Defense', 'Caro-Kann Defense', "Queen's Gambit Declined", "Queen's Gambit Accepted", "King's Indian Defense", 'Nimzo-Indian Defense', 'English Opening', 'Scandinavian Defense', 'London System', 'Slav Defense', 'Pirc Defense', "King's Gambit", 'Scotch Game', 'Dutch Defense', 'Grünfeld Defense', 'Vienna Game', 'Petrov\'s Defense'];

export function openingsView(root) {
  root.append(el('h1', {}, 'Zahájení'), el('p', { class: 'muted' }, 'Prozkoumej přes 3 800 pojmenovaných zahájení a natrénuj si je proti trenérovi.'));
  const q = el('input', { type: 'search', placeholder: 'Hledat (např. Sicilian, Italian, B20)…', value: store.get('opQuery', '') });
  const famous = el('div', { class: 'btn-row', style: { margin: '12px 0' } });
  const list = el('div', { class: 'list', style: { maxWidth: '900px' } });
  root.append(el('div', { style: { maxWidth: '900px' } }, q), famous, list);
  loadOpenings().then(() => {
    for (const f of FAMOUS) famous.append(el('button', { class: 'btn small', onclick: () => { q.value = f; draw(); } }, f));
    draw();
  });
  q.addEventListener('input', () => draw());
  function draw() {
    store.set('opQuery', q.value);
    const s = q.value.trim().toLowerCase();
    const all = allOpenings();
    const res = all.map((o, i) => ({ o, i })).filter(({ o }) => !s || o.name.toLowerCase().includes(s) || o.eco.toLowerCase() === s).slice(0, 120);
    list.innerHTML = '';
    for (const { o, i } of res) {
      const c = new Chess(); const sans = [];
      for (const u of o.uci) sans.push(uciToMove(c, u).san);
      list.append(el('a', { class: 'li', href: '#/opening/' + i },
        el('span', { class: 'eco' }, o.eco), el('div', {}, el('div', { style: { fontWeight: 700 } }, o.name), el('div', { class: 'muted small' }, numbered(sans)))));
    }
    if (!res.length) list.append(el('div', { class: 'muted' }, 'Nic nenalezeno.'));
  }
}

function numbered(sans) { return sans.map((s, i) => (i % 2 === 0 ? (i / 2 + 1) + '. ' : '') + czSan(s)).join(' '); }

export function openingView(root, params) {
  let destroyed = false;
  loadOpenings().then(() => {
    if (destroyed) return;
    const o = allOpenings()[+params.id];
    if (!o) { root.append(el('h1', {}, 'Nenalezeno')); return; }
    const fens = [new Chess().fen()]; const sans = [];
    { const c = new Chess(); for (const u of o.uci) { sans.push(uciToMove(c, u).san); fens.push(c.fen()); } }
    let idx = fens.length - 1; let trainer = null;
    const lastColor = o.uci.length % 2 === 1 ? 'w' : 'b';
    const boardCol = el('div', { class: 'board-col' });
    let chess = new Chess(fens[idx]);
    const board = new Board(boardCol, {
      orientation: lastColor,
      movable: () => trainer && !trainer.busy && chess.turn() === trainer.color ? trainer.color : null,
      legalDests: sq => chess.moves({ square: sq, verbose: true }).map(m => m.to),
      onMove: (f, t, p) => trainMove(f, t, p),
    });
    const ml = new MoveList(i => go(i + 1));
    const status = el('div', { style: { fontWeight: 800, minHeight: '22px' } });
    const btns = el('div', { class: 'btn-row' });
    const side = el('div', { class: 'side' },
      el('div', { class: 'panel' }, el('div', { class: 'panel-b' },
        el('a', { href: '#/openings', class: 'muted small' }, '‹ Všechna zahájení'),
        el('h2', { style: { marginTop: '8px' } }, o.name), el('div', { class: 'pill' }, 'ECO ' + o.eco))),
      el('div', { class: 'panel' }, ml.el, el('div', { class: 'nav-btns' },
        el('button', { class: 'btn', onclick: () => go(0), html: icon('chevrons-left', 18) }), el('button', { class: 'btn', onclick: () => go(idx - 1), html: icon('chevron-left', 18) }),
        el('button', { class: 'btn', onclick: () => go(idx + 1), html: icon('chevron-right', 18) }), el('button', { class: 'btn', onclick: () => go(fens.length - 1), html: icon('chevrons-right', 18) }))),
      el('div', { class: 'panel' }, el('div', { class: 'panel-b', style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, status, btns)));
    root.append(el('div', { class: 'game noeval' }, boardCol, side));

    function go(i, sound_ = true) {
      i = Math.max(0, Math.min(fens.length - 1, i));
      if (sound_ && i === idx + 1) { const c = new Chess(fens[idx]); moveSound(uciToMove(c, o.uci[idx]), c); }
      idx = i; trainer = null; chess = new Chess(fens[i]);
      board.setPosition(fens[i], { lastMove: i ? [o.uci[i - 1].slice(0, 2), o.uci[i - 1].slice(2, 4)] : null }); board.setSquareColors({}); board.setArrows([]);
      ml.set(sans.map(s => ({ san: s })), i - 1);
      drawBtns();
    }
    function drawBtns() {
      btns.innerHTML = '';
      btns.append(
        el('button', { class: 'btn primary', onclick: () => startTrainer('w'), html: icon('target', 18) + '<span>Trénovat za bílé</span>' }),
        el('button', { class: 'btn primary', onclick: () => startTrainer('b'), html: icon('target', 18) + '<span>Trénovat za černé</span>' }),
        el('a', { class: 'btn', href: `#/game?bot=eliska&color=${fens[fens.length - 1].split(' ')[1]}&tc=none&coach=1&hints=1&fen=${encodeURIComponent(fens[fens.length - 1])}` }, '♟ Hrát odsud proti botovi'),
        el('button', { class: 'btn', onclick: () => { store.set('analysisLoad', { start: fens[0], moves: o.uci, idx: fens.length - 1 }); location.hash = '#/analysis'; } }, '🔍 Analýza'));
      if (!trainer) status.textContent = 'Projdi si tahy šipkami, nebo si zahájení natrénuj.';
    }
    async function startTrainer(color) {
      trainer = { color, busy: false, errors: 0 };
      idx = 0; chess = new Chess(); board.setOrientation(color);
      board.setPosition(chess.fen(), {}); board.setArrows([]); ml.set([], -1);
      status.textContent = `Zahraj tahy zahájení za ${color === 'w' ? 'bílé' : 'černé'}.`;
      if (color === 'b') await autoMove();
    }
    async function autoMove() {
      trainer.busy = true; await sleep(450);
      if (destroyed || !trainer) return;
      const u = o.uci[idx]; const mv = uciToMove(chess, u); idx++;
      board.setPosition(chess.fen(), { lastMove: [mv.from, mv.to] }); moveSound(mv, chess);
      ml.set(sans.slice(0, idx).map(s => ({ san: s })), idx - 1);
      trainer.busy = false;
      if (idx >= o.uci.length) done();
    }
    async function trainMove(f, t, p) {
      if (!trainer || trainer.busy) return;
      const legal = chess.moves({ verbose: true }).find(m => m.from === f && m.to === t); if (!legal) return;
      const uci = f + t + (legal.promotion ? (p || 'q') : '');
      if (uci !== o.uci[idx]) {
        trainer.errors++; sound('bad');
        const fen = chess.fen(); const mv = uciToMove(chess, uci);
        board.setPosition(chess.fen(), { lastMove: [f, t] }); board.setSquareColors({ [t]: 'bad' });
        status.textContent = `${czSan(mv.san)} není tah tohoto zahájení.` + (trainer.errors >= 2 ? ` Správně: ${czSan(sans[idx])}` : '');
        trainer.busy = true; await sleep(700); chess.load(fen); board.setPosition(fen, {}); board.setSquareColors({}); trainer.busy = false;
        if (trainer.errors >= 2) board.setArrows([{ from: o.uci[idx].slice(0, 2), to: o.uci[idx].slice(2, 4), color: '#4caf50' }]);
        return;
      }
      trainer.errors = 0;
      const mv = uciToMove(chess, uci); idx++;
      board.setPosition(chess.fen(), { lastMove: [f, t] }); board.setArrows([]); moveSound(mv, chess);
      ml.set(sans.slice(0, idx).map(s => ({ san: s })), idx - 1);
      status.textContent = 'Správně!';
      if (idx >= o.uci.length) { done(); return; }
      await autoMove();
    }
    function done() { sound('good'); status.textContent = `Hotovo! Zahájení „${o.name}“ umíš.`; trainer = null; }
    go(fens.length - 1, false);
  });
  return () => { destroyed = true; };
}
