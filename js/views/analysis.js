// Analysis board: free play, live multi-line engine, PGN/FEN import & export.
import { icon } from '../icons.js';
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { analysisEngine } from '../engine.js';
import { uciToMove } from '../coach.js';
import { loadOpenings, openingName } from '../openings.js';
import { EvalBar, MoveList, renderLines } from '../ui.js';
import { el, store, moveSound, toast, uid, modal } from '../util.js';
import { BOTS } from '../bots.js';

export function analysisView(root) {
  const eng = analysisEngine();
  let start = new Chess().fen();
  let moves = []; // {uci, san, fen}
  let idx = -1; // index of last applied move (-1 = start)
  let engineOn = true; let destroyed = false; let multipv = 3;

  const load = store.get('analysisLoad', null);
  if (load) {
    store.set('analysisLoad', null);
    start = load.start || start;
    const c = new Chess(start);
    for (const u of load.moves || []) { const m = uciToMove(c, u); if (!m) break; moves.push({ uci: u, san: m.san, fen: c.fen() }); }
    idx = Math.min(moves.length - 1, (load.idx ?? moves.length) - 1);
  }

  root.append(el('h1', {}, 'Analýza'));
  const evalBar = new EvalBar();
  const boardCol = el('div', { class: 'board-col' });
  const board = new Board(boardCol, {
    movable: () => 'both',
    legalDests: sq => new Chess(fen()).moves({ square: sq, verbose: true }).map(m => m.to),
    onMove: (f, t, p) => userMove(f + t + (p || '')),
  });
  const linesEl = el('div', { class: 'lines' });
  const openingEl = el('div', { class: 'muted small' });
  const moveList = new MoveList(i => go(i));
  const engToggle = el('label', { class: 'check', style: { padding: 0 } }, el('input', { type: 'checkbox', checked: true, onchange: e => { engineOn = e.target.checked; runEngine(); } }), 'Engine');
  const mpvSel = el('select', { style: { width: 'auto' }, onchange: e => { multipv = +e.target.value; runEngine(); } }, ...[1, 2, 3, 4, 5].map(n => el('option', { value: n, selected: n === 3 }, `${n} varianty`)));
  const fenIn = el('input', { type: 'text', spellcheck: 'false' });
  const side = el('div', { class: 'side' },
    el('div', { class: 'panel' }, el('div', { class: 'panel-h' }, engToggle, el('span', { style: { marginLeft: 'auto' } }, mpvSel)), el('div', { class: 'panel-b' }, linesEl)),
    el('div', { class: 'panel', style: { display: 'flex', flexDirection: 'column', minHeight: 0 } },
      el('div', { class: 'panel-h' }, 'Tahy', el('span', { style: { marginLeft: 'auto' } }, openingEl)), moveList.el,
      el('div', { class: 'nav-btns' },
        el('button', { class: 'btn', onclick: () => go(-1), html: icon('chevrons-left', 18) }), el('button', { class: 'btn', onclick: () => go(idx - 1), html: icon('chevron-left', 18) }),
        el('button', { class: 'btn', onclick: () => go(idx + 1), html: icon('chevron-right', 18) }), el('button', { class: 'btn', onclick: () => go(moves.length - 1), html: icon('chevrons-right', 18) }))),
    el('div', { class: 'panel' }, el('div', { class: 'panel-b', style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
      el('div', { class: 'small muted' }, 'FEN'), fenIn,
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn small', onclick: () => loadFen(fenIn.value.trim()) }, 'Načíst FEN'),
        el('button', { class: 'btn small', onclick: () => pgnDialog(), html: icon('copy', 18) + '<span>PGN / FEN</span>' }),
        el('button', { class: 'btn small', onclick: () => { board.flip(); refresh(); }, html: icon('arrow-up-down', 18) + '<span>Otočit</span>' }),
        el('button', { class: 'btn small', onclick: () => { start = new Chess().fen(); moves = []; idx = -1; refresh(); }, html: icon('rotate-ccw', 18) + '<span>Nová pozice</span>' })),
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn small primary', onclick: () => reviewThis(), html: icon('chart-column', 18) + '<span>Rozbor partie</span>' }),
        el('button', { class: 'btn small', onclick: () => playFromHere(), html: icon('swords', 18) + '<span>Dohrát proti botovi</span>' })))));
  root.append(el('div', { class: 'game' }, evalBar.el, boardCol, side));

  function fen() { return idx < 0 ? start : moves[idx].fen; }
  function userMove(uci) {
    const c = new Chess(fen()); const m = uciToMove(c, uci); if (!m) return;
    const real = m.from + m.to + (m.promotion || '');
    if (moves[idx + 1] && moves[idx + 1].uci === real) { go(idx + 1); return; }
    moves = moves.slice(0, idx + 1); moves.push({ uci: real, san: m.san, fen: c.fen() }); idx++;
    moveSound(m, c); refresh();
  }
  function go(i) {
    i = Math.max(-1, Math.min(moves.length - 1, i));
    if (i === idx + 1 && moves[i]) { const c = new Chess(fen()); const m = uciToMove(c, moves[i].uci); moveSound(m, c); }
    idx = i; refresh();
  }
  function refresh() {
    const f = fen(); const c = new Chess(f);
    let check = null;
    if (c.isCheck()) for (const row of c.board()) for (const q of row) if (q && q.type === 'k' && q.color === c.turn()) check = q.square;
    const lm = idx >= 0 ? [moves[idx].uci.slice(0, 2), moves[idx].uci.slice(2, 4)] : null;
    board.setPosition(f, { lastMove: lm, check }); board.setArrows([]);
    moveList.setStart(start); moveList.set(moves.map(m => ({ san: m.san })), idx);
    fenIn.value = f;
    const o = openingName([start, ...moves.slice(0, idx + 1).map(m => m.fen)]);
    openingEl.textContent = o ? `${o.eco} ${o.name}` : '';
    runEngine();
  }
  function runEngine() {
    eng.stop();
    const f = fen(); const c = new Chess(f);
    if (!engineOn) { linesEl.innerHTML = '<div class="muted small">Engine vypnutý</div>'; board.setArrows([]); return; }
    if (c.isGameOver()) {
      linesEl.textContent = c.isCheckmate() ? 'Mat.' : 'Remíza.';
      evalBar.set({ type: 'cp', v: c.isCheckmate() ? (c.turn() === 'w' ? -10000 : 10000) : 0 }, board.orientation); return;
    }
    renderLines(linesEl, f, []);
    eng.analyse(f, { depth: 22, multipv, onInfo: lines => {
      if (destroyed || f !== fen()) return;
      renderLines(linesEl, f, lines, l => { for (const u of l.pv.slice(0, 1)) userMove(u); });
      if (lines[0]) {
        evalBar.set(lines[0].score, board.orientation);
        board.setArrows(lines.slice(0, 2).map((l, i) => ({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: i === 0 ? '#2f8fd8' : '#7fb3e0', opacity: i === 0 ? 0.8 : 0.45 })));
      }
    } });
  }
  function loadFen(f) {
    try { new Chess(f); } catch { toast('Neplatný FEN'); return; }
    start = f; moves = []; idx = -1; refresh();
  }
  function loadPgn(text) {
    const c = new Chess();
    try { c.loadPgn(text); } catch (e) { toast('Neplatné PGN'); return false; }
    const hist = c.history({ verbose: true });
    const h = c.getHeaders();
    start = h.FEN || new Chess().fen();
    const c2 = new Chess(start); moves = [];
    for (const m of hist) { const mv = c2.move(m.san); moves.push({ uci: mv.from + mv.to + (mv.promotion || ''), san: mv.san, fen: c2.fen() }); }
    idx = moves.length - 1; refresh();
    pgnHeaders = h;
    return true;
  }
  let pgnHeaders = {};
  function toPgn() {
    const c = new Chess(start);
    if (start !== new Chess().fen()) { c.setHeader('SetUp', '1'); c.setHeader('FEN', start); }
    for (const m of moves) uciToMove(c, m.uci);
    return c.pgn();
  }
  function pgnDialog() {
    const ta = el('textarea', { style: { minHeight: '220px' }, placeholder: 'Vlož PGN partie…' }, toPgn());
    const m = modal(el('div', {}, el('h2', {}, 'PGN'), ta,
      el('div', { class: 'btn-row', style: { marginTop: '10px' } },
        el('button', { class: 'btn primary', onclick: () => { if (loadPgn(ta.value)) m.close(); } }, 'Načíst'),
        el('button', { class: 'btn', onclick: () => { navigator.clipboard.writeText(toPgn()); toast('Zkopírováno'); } }, 'Kopírovat'),
        el('button', { class: 'btn ghost', onclick: () => m.close() }, 'Zavřít'))), { wide: true });
  }
  function reviewThis() {
    if (!moves.length) { toast('Nejdřív zadej nebo načti tahy'); return; }
    store.set('importGame', {
      id: 'import', imported: true, date: Date.now(), startFen: start, playerColor: 'w',
      white: pgnHeaders.White || 'Bílý', black: pgnHeaders.Black || 'Černý', result: pgnHeaders.Result || '',
      moves: moves.map(m => ({ uci: m.uci, san: m.san })),
    });
    location.hash = '#/review/import?' + Date.now();
  }
  function playFromHere() {
    const f = fen(); const color = f.split(' ')[1];
    const sel = el('select', {}, ...BOTS.map(b => el('option', { value: b.id, selected: b.id === 'veronika' }, `${b.name} (${b.elo})`)));
    const m = modal(el('div', {}, el('h2', {}, 'Dohrát pozici'), el('p', { class: 'muted' }, `Budeš hrát za ${color === 'w' ? 'bílé' : 'černé'} (strana na tahu).`), sel,
      el('div', { class: 'btn-row', style: { marginTop: '12px' } }, el('button', { class: 'btn primary', onclick: () => { m.close(); location.hash = `#/game?bot=${sel.value}&color=${color}&tc=none&coach=1&hints=1&fen=${encodeURIComponent(f)}`; } }, 'Hrát'))));
  }

  loadOpenings().then(() => !destroyed && refresh());
  refresh();
  const onKey = e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
    if (e.key === 'ArrowLeft') go(idx - 1); else if (e.key === 'ArrowRight') go(idx + 1);
  };
  window.addEventListener('keydown', onKey);
  return () => { destroyed = true; eng.stop(); window.removeEventListener('keydown', onKey); };
}
