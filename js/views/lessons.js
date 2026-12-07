// Lessons: list + interactive lesson player.
import { icon } from '../icons.js';
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { botEngine } from '../engine.js';
import { uciToMove } from '../coach.js';
import { LESSONS } from '../lessons-data.js';
import { pieceUrl } from '../board.js';
const LICON = { pieces: 'wN', special: 'wR', mate: 'bK', kqk: 'wQ', krk: 'wR', fork: 'wN', pin: 'wB', discovered: 'wB', backrank: 'bK', smothered: 'wN', opening: 'wP', kpk: 'wP', lucena: 'wR' };
const LCOL = { 'Začátečník': '#81b64c', 'Pokročilý začátečník': '#4ea1e6', 'Pokročilý': '#9b6ad6' };
const lessonIcon = L => el('img', { src: pieceUrl(LICON[L.id][0], LICON[L.id][1]), alt: '', style: { width: '34px', height: '34px' } });
import { el, getProfile, saveProfile, sound, moveSound, sleep, czSan } from '../util.js';

export function lessonsList(root) {
  const done = getProfile().lessonsDone;
  root.append(el('h1', {}, 'Lekce'), el('p', { class: 'muted' }, 'Interaktivní lekce od úplných základů po pokročilé koncovky. Trenér tě provede krok za krokem.'));
  const list = el('div', { class: 'tiles' });
  for (const L of LESSONS) {
    list.append(el('a', { class: 'tile', href: '#/lesson/' + L.id },
      el('div', { class: 'ti', style: { background: LCOL[L.level] || 'var(--bg4)' } }, lessonIcon(L)),
      el('div', {}, el('h3', {}, L.title, done[L.id] ? el('span', { style: { color: 'var(--accent)', marginLeft: '6px', display: 'inline-block', verticalAlign: 'middle' }, html: icon('check', 18) }) : ''), el('p', {}, L.desc), el('span', { class: 'pill', style: { marginTop: '6px' } }, L.level))));
  }
  root.append(list);
}

export function lessonView(root, params) {
  const L = LESSONS.find(x => x.id === params.id);
  if (!L) { root.append(el('h1', {}, 'Lekce nenalezena')); return; }
  let si = 0; let destroyed = false; let chess = null; let busy = false; let solIdx = 0; let drillMoves = 0;
  const eng = botEngine();

  const boardCol = el('div', { class: 'board-col' });
  const board = new Board(boardCol, {
    movable: () => (!busy && chess && cur().type !== 'info') ? chess.turn() === playerColor() ? playerColor() : null : null,
    legalDests: sq => chess ? chess.moves({ square: sq, verbose: true }).map(m => m.to) : [],
    onMove: (f, t, p) => onMove(f, t, p),
  });
  const titleEl = el('h2', {}, L.title);
  const prog = el('div', { class: 'progress' }, el('div'));
  const textEl = el('div', { class: 'lesson-text' });
  const feedback = el('div', { style: { fontWeight: 800, minHeight: '24px' } });
  const btns = el('div', { class: 'btn-row' });
  const side = el('div', { class: 'side' }, el('div', { class: 'panel' }, el('div', { class: 'panel-b', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
    el('a', { href: '#/lessons', class: 'muted small' }, '‹ Všechny lekce'), titleEl, prog,
    el('div', { class: 'coach' }, el('div', { class: 'cav' }, el('img', { src: 'img/avatars/coach.svg', alt: '' })), el('div', { class: 'bubble' }, textEl, feedback)), btns)));
  root.append(el('div', { class: 'game noeval' }, boardCol, side));

  const cur = () => L.steps[si];
  let pc = 'w';
  const playerColor = () => pc;

  function setFb(t, color) { feedback.textContent = t; feedback.style.color = color || 'inherit'; }
  function render() {
    const s = cur();
    prog.firstChild.style.width = (si / L.steps.length * 100) + '%';
    chess = new Chess(s.fen); pc = chess.turn(); solIdx = 0; drillMoves = 0; busy = false;
    board.setOrientation(s.type === 'info' ? 'w' : pc);
    board.setPosition(s.fen, { animate: false }); board.setMarks({}); board.setHint(null);
    board.setArrows((s.arrows || []).map(([a, b]) => ({ from: a, to: b, color: '#f0a020' })));
    const sc = {};
    if (s.show) for (const m of chess.moves({ square: s.show, verbose: true })) sc[m.to] = 'ok';
    board.setSquareColors(sc);
    textEl.innerHTML = s.text; setFb('');
    btns.innerHTML = '';
    if (si > 0) btns.append(el('button', { class: 'btn', onclick: () => { si--; render(); } }, '◀ Zpět'));
    if (s.type === 'info') btns.append(el('button', { class: 'btn primary', onclick: () => nextStep() }, 'Pokračovat ▶'));
    else {
      btns.append(el('button', { class: 'btn', onclick: () => render() }, '↻ Znovu'));
      if (s.type === 'move') btns.append(el('button', { class: 'btn', onclick: () => { const u = s.solution[solIdx]; board.setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: '#4caf50' }]); } }, '💡 Ukázat'));
      btns.append(el('button', { class: 'btn ghost', onclick: () => nextStep() }, 'Přeskočit'));
    }
  }
  function nextStep() {
    if (si < L.steps.length - 1) { si++; render(); return; }
    prog.firstChild.style.width = '100%';
    const p = getProfile(); p.lessonsDone[L.id] = Date.now(); saveProfile(p);
    sound('end');
    textEl.innerHTML = '<b>Lekce dokončena!</b><br>Skvělá práce. Pokračuj další lekcí nebo si to vyzkoušej v partii.';
    setFb('');
    btns.innerHTML = '';
    const i = LESSONS.indexOf(L);
    if (LESSONS[i + 1]) btns.append(el('a', { class: 'btn primary', href: '#/lesson/' + LESSONS[i + 1].id }, 'Další lekce: ' + LESSONS[i + 1].title));
    btns.append(el('a', { class: 'btn', href: '#/lessons' }, 'Seznam lekcí'));
  }
  function show(mv) {
    let check = null;
    if (chess.isCheck()) for (const row of chess.board()) for (const q of row) if (q && q.type === 'k' && q.color === chess.turn()) check = q.square;
    board.setPosition(chess.fen(), { lastMove: [mv.from, mv.to], check }); board.setSquareColors({}); board.setArrows([]);
    moveSound(mv, chess);
  }

  async function onMove(from, to, promo) {
    const s = cur(); if (busy) return;
    const legal = chess.moves({ verbose: true }).find(m => m.from === from && m.to === to); if (!legal) return;
    const uci = from + to + (legal.promotion ? (promo || 'q') : '');
    if (s.type === 'move') {
      const expected = s.solution[solIdx];
      const ok = uci === expected || (solIdx === 0 && s.accept && s.accept.includes(uci)) || (s.acceptMate && (() => { const t = new Chess(chess.fen()); uciToMove(t, uci); return t.isCheckmate(); })());
      if (!ok) {
        const fen = chess.fen(); const mv = uciToMove(chess, uci); show(mv); board.setSquareColors({ [to]: 'bad' }); sound('bad');
        setFb(`${czSan(mv.san)} není správně. Zkus to znovu.`, 'var(--red)');
        busy = true; await sleep(700); chess.load(fen); board.setPosition(fen, {}); board.setSquareColors({}); busy = false;
        return;
      }
      const mv = uciToMove(chess, uci); show(mv); board.setSquareColors({ [to]: 'ok' });
      solIdx++;
      if (solIdx >= s.solution.length || uci !== expected) {
        sound('good'); setFb(chess.isCheckmate() ? 'Mat! Výborně!' : 'Správně!', 'var(--accent)'); busy = true;
        btns.innerHTML = ''; btns.append(el('button', { class: 'btn primary', onclick: () => nextStep() }, 'Pokračovat ▶'));
        return;
      }
      setFb('Správně! Pokračuj…', 'var(--accent)');
      busy = true; await sleep(500);
      if (destroyed) return;
      const r = uciToMove(chess, s.solution[solIdx]); show(r); solIdx++; busy = false;
    } else if (s.type === 'drill') {
      const mv = uciToMove(chess, uci); show(mv); drillMoves++;
      if (chess.isCheckmate()) { win('Mat! Výborně!'); return; }
      if (chess.isDraw()) { lose(chess.isStalemate() ? 'Pat! To je remíza. Nech soupeřovu králi volné pole.' : 'Remíza.'); return; }
      busy = true;
      await eng.setOptions({ UCI_LimitStrength: 'false', 'Skill Level': 20 });
      const r = await eng.analyse(chess.fen(), { movetime: 300 });
      if (destroyed) return;
      if (!r.bestmove || r.bestmove === '(none)') { busy = false; return; }
      const promoted = mv.promotion;
      const rm = uciToMove(chess, r.bestmove); show(rm);
      if (promoted) {
        const stillHave = chess.board().flat().some(q => q && q.color === pc && q.type === mv.promotion);
        if (stillHave && s.goal === 'promote') { win('Pěšec proměněn a v bezpečí!'); return; }
        if (!stillHave) { lose('Soupeř ti novou figuru sebral. Zkus to znovu.'); return; }
      }
      if (!chess.board().flat().some(q => q && q.color === pc && q.type !== 'k')) { lose('Soupeř ti sebral figuru – teď už se mat dát nedá. Hlídej, aby tvoje figury byly kryté.'); return; }
      if (chess.isDraw()) { lose('Remíza. Zkus to znovu.'); return; }
      if (drillMoves >= s.maxMoves) { lose(`Nepodařilo se do ${s.maxMoves} tahů. Zkus to znovu.`); return; }
      setFb(`Tah ${drillMoves} / ${s.maxMoves}`); busy = false;
    }
  }
  function win(t) { sound('good'); setFb(t, 'var(--accent)'); busy = true; btns.innerHTML = ''; btns.append(el('button', { class: 'btn primary', onclick: () => nextStep() }, 'Pokračovat ▶'), el('button', { class: 'btn', onclick: () => render() }, '↻ Znovu')); }
  function lose(t) { sound('bad'); setFb(t, 'var(--red)'); busy = true; btns.innerHTML = ''; btns.append(el('button', { class: 'btn primary', onclick: () => render() }, '↻ Zkusit znovu'), el('button', { class: 'btn ghost', onclick: () => nextStep() }, 'Přeskočit')); }

  render();
  return () => { destroyed = true; eng.stop(); };
}
