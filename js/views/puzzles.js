// Tactics puzzles: rated puzzles, puzzle sprint ("rush"), and puzzles made from your own mistakes.
import { icon } from '../icons.js';
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { analysisEngine } from '../engine.js';
import { uciToMove, classifyMove, formatLine } from '../coach.js';
import { el, store, getProfile, saveProfile, elo, sound, moveSound, sleep, czSan, toast } from '../util.js';

let PUZZLES = null;
export async function loadPuzzles() {
  if (!PUZZLES) PUZZLES = await fetch('data/puzzles.json').then(r => r.json()).then(a => a.map((p, i) => ({ ...p, id: p.id || 'p' + i, moves: p.moves.split(' ') })));
  return PUZZLES;
}

export const THEMES = {
  all: 'Všechna témata', mate: 'Mat', mateIn1: 'Mat 1 tahem', mateIn2: 'Mat 2 tahy', mateIn3: 'Mat 3 tahy',
  capture: 'Zisk materiálu', check: 'Začíná šachem', quiet: 'Tichý tah', promotion: 'Proměna',
  oneMove: 'Jednotahovky', short: 'Krátké (2 tahy)', long: 'Dlouhé (3+ tahy)',
  opening: 'Zahájení', middlegame: 'Střední hra', endgame: 'Koncovka',
};

// Generic puzzle runner on a board. Resolves when solved/failed via callbacks.
function runPuzzle(board, pz, { onState, autoNext = false, speed = 1 }) {
  const chess = new Chess(pz.fen);
  let step = 0; let failed = false; let done = false;
  const solver = chess.turn() === 'w' ? 'b' : 'w';
  board.opts.movable = () => (!done && step % 2 === 1 && chess.turn() === solver) ? solver : null;
  board.opts.legalDests = sq => chess.moves({ square: sq, verbose: true }).map(m => m.to);
  board.setOrientation(solver);
  board.setPosition(chess.fen(), {}); board.setMarks({}); board.setArrows([]); board.setSquareColors({}); board.setHint(null);
  const play = (uci) => {
    const mv = uciToMove(chess, uci);
    let check = null;
    if (chess.isCheck()) for (const row of chess.board()) for (const q of row) if (q && q.type === 'k' && q.color === chess.turn()) check = q.square;
    board.setPosition(chess.fen(), { lastMove: [mv.from, mv.to], check });
    moveSound(mv, chess); step++;
    return mv;
  };
  setTimeout(() => { play(pz.moves[0]); onState({ type: 'yourturn', solver }); }, 500 / speed);

  board.opts.onMove = async (from, to, promotion) => {
    if (done) return;
    const legal = chess.moves({ verbose: true }).find(m => m.from === from && m.to === to);
    if (!legal) return;
    const uci = from + to + (legal.promotion ? (promotion || 'q') : '');
    const expected = pz.moves[step];
    // accept alternative mate on the last move
    const test = new Chess(chess.fen()); uciToMove(test, uci);
    const altMate = test.isCheckmate();
    if (uci === expected || altMate) {
      play(uci);
      board.setSquareColors({ [to]: 'ok' });
      if (step >= pz.moves.length || altMate) {
        done = true; sound('good'); onState({ type: 'solved', failed }); return;
      }
      onState({ type: 'correct' });
      await sleep(350 / speed);
      board.setSquareColors({});
      play(pz.moves[step]);
      onState({ type: 'yourturn', solver });
    } else {
      // show the wrong move briefly then revert
      const fenBefore = chess.fen();
      const mv = uciToMove(chess, uci);
      board.setPosition(chess.fen(), { lastMove: [from, to] }); board.setSquareColors({ [to]: 'bad' }); sound('bad');
      chess.load(fenBefore);
      failed = true;
      onState({ type: 'wrong', san: mv.san });
      await sleep(600 / speed);
      board.setPosition(chess.fen(), {}); board.setSquareColors({});
    }
  };
  return {
    hint() { const e = pz.moves[step]; if (e) board.setHint(e.slice(0, 2)); failed = true; },
    async solution() {
      failed = true; done = true;
      while (step < pz.moves.length) { const u = pz.moves[step]; play(u); board.setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: '#4caf50' }]); await sleep(700); }
      onState({ type: 'shown' });
    },
    get failed() { return failed; }, chess,
  };
}

// ------------------------------------------------------------------
export function puzzlesView(root, params) {
  const profile = getProfile();
  let theme = params.theme || store.get('pzTheme', 'all');
  let mode = params.mode || 'rated';
  root.append(el('h1', {}, 'Úlohy'));
  const statusEl = el('div', { class: 'pz-status' });
  const infoEl = el('div', { class: 'muted small' });
  const ratingEl = el('div', { class: 'stat' });
  const btns = el('div', { class: 'btn-row' });
  const themeSel = el('select', { onchange: e => { theme = e.target.value; store.set('pzTheme', theme); next(); } },
    ...Object.entries(THEMES).map(([k, v]) => el('option', { value: k, selected: k === theme }, v)));
  const modeSeg = el('div', { class: 'seg' });
  const boardCol = el('div', { class: 'board-col' });
  const board = new Board(boardCol, { movable: () => null });
  const side = el('div', { class: 'side' },
    el('div', { class: 'panel' }, el('div', { class: 'panel-b', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      modeSeg, themeSel, ratingEl, statusEl, infoEl, btns)));
  root.append(el('div', { class: 'game noeval' }, boardCol, side));

  const drawMode = () => {
    modeSeg.innerHTML = '';
    for (const [k, v] of [['rated', 'Hodnocené'], ['mistakes', 'Moje chyby']])
      modeSeg.append(el('button', { class: mode === k ? 'on' : '', onclick: () => { mode = k; drawMode(); next(); } }, v));
    themeSel.style.display = mode === 'rated' ? '' : 'none';
  };
  drawMode();
  const status = (txt, color) => { statusEl.innerHTML = ''; statusEl.append(el('span', { class: 'dot', style: { background: color } }), txt); };
  const showRating = (delta) => {
    const p = getProfile();
    ratingEl.innerHTML = '';
    ratingEl.append(el('span', {}, 'Rating úloh'), el('b', {}, p.puzzleRating, delta ? el('span', { style: { fontSize: '15px', color: delta > 0 ? 'var(--accent)' : 'var(--red)', marginLeft: '8px' } }, (delta > 0 ? '+' : '') + delta) : null),
      el('span', {}, `Vyřešeno ${p.puzzlesSolved} · Nevyřešeno ${p.puzzlesFailed}`));
  };
  showRating();

  let runner = null; let cur = null;
  async function next() {
    btns.innerHTML = ''; infoEl.textContent = '';
    if (mode === 'mistakes') return nextMistake();
    const all = await loadPuzzles();
    const p = getProfile();
    let pool = all.filter(x => theme === 'all' || x.themes.includes(theme));
    if (!pool.length) { status('Žádné úlohy pro toto téma', '#888'); return; }
    let unseen = pool.filter(x => !p.puzzleSeen[x.id]);
    if (!unseen.length) unseen = pool;
    let near = unseen.filter(x => Math.abs(x.rating - p.puzzleRating) < 200);
    if (near.length < 3) near = unseen.slice().sort((a, b) => Math.abs(a.rating - p.puzzleRating) - Math.abs(b.rating - p.puzzleRating)).slice(0, 10);
    cur = near[Math.floor(Math.random() * near.length)];
    let rated = true;
    infoEl.textContent = `Úloha #${cur.id.replace('p', '')} · obtížnost ${cur.rating}`;
    runner = runPuzzle(board, cur, {
      onState: s => {
        if (s.type === 'yourturn') status(`${s.solver === 'w' ? 'Bílý' : 'Černý'} na tahu – najdi nejlepší tah`, s.solver === 'w' ? '#fff' : '#000');
        if (s.type === 'correct') status('Správně! Pokračuj…', 'var(--accent)');
        if (s.type === 'wrong') { status(`${czSan(s.san)} není správně. Zkus to znovu.`, 'var(--red)'); finishRating(false); }
        if (s.type === 'solved') { status(s.failed ? 'Vyřešeno (s chybou)' : 'Vyřešeno!', 'var(--accent)'); finishRating(!s.failed); afterDone(); }
        if (s.type === 'shown') { status('Řešení', '#5b9bd5'); finishRating(false); afterDone(); }
      },
    });
    function finishRating(win) {
      if (!rated) return; rated = false;
      const pr = getProfile();
      const nr = elo(pr.puzzleRating, cur.rating, win ? 1 : 0, pr.puzzleGames < 20 ? 40 : 20);
      const d = nr - pr.puzzleRating; pr.puzzleRating = Math.max(100, nr); pr.puzzleGames++;
      if (win) pr.puzzlesSolved++; else pr.puzzlesFailed++;
      pr.puzzleSeen[cur.id] = win ? 1 : -1;
      saveProfile(pr); showRating(d);
    }
    btns.append(el('button', { class: 'btn', onclick: () => runner.hint(), html: icon('lightbulb', 18) + '<span>Nápověda</span>' }), el('button', { class: 'btn', onclick: () => runner.solution(), html: icon('eye', 18) + '<span>Řešení</span>' }), el('button', { class: 'btn ghost', onclick: () => { finishRating(false); next(); } }, 'Přeskočit'));
  }
  function afterDone() {
    btns.innerHTML = '';
    btns.append(el('button', { class: 'btn primary', onclick: () => next() }, 'Další úloha ▶'),
      el('button', { class: 'btn', onclick: () => { const c = new Chess(cur.fen); uciToMove(c, cur.moves[0]); store.set('analysisLoad', { start: c.fen(), moves: [], fens: [c.fen()], idx: 0 }); location.hash = '#/analysis'; } }, '🔍 Analyzovat'),
      el('button', { class: 'btn ghost', onclick: () => { const c = cur; runPuzzleAgain(c); } }, 'Znovu'));
  }
  function runPuzzleAgain(pz) {
    btns.innerHTML = '';
    runner = runPuzzle(board, pz, { onState: s => {
      if (s.type === 'yourturn') status('Na tahu jsi ty', '#fff');
      if (s.type === 'wrong') status('Špatně, zkus to znovu', 'var(--red)');
      if (s.type === 'correct') status('Správně!', 'var(--accent)');
      if (s.type === 'solved' || s.type === 'shown') { status('Hotovo', 'var(--accent)'); afterDone(); }
    } });
  }

  // ---- puzzles from my own mistakes ----
  async function nextMistake() {
    const list = store.get('mistakes', []);
    if (!list.length) {
      status('Zatím žádné chyby', '#888');
      infoEl.textContent = 'Zahraj si partii s botem a udělej rozbor. Tvoje chyby se sem automaticky uloží jako úlohy.';
      board.setPosition(new Chess().fen(), {}); return;
    }
    const solvedMap = store.get('mistakesSolved', {});
    const pending = list.filter(m => !solvedMap[m.fen]);
    const pool = pending.length ? pending : list;
    const m = pool[Math.floor(Math.random() * Math.min(pool.length, 20))];
    infoEl.textContent = `V partii jsi zahrál ${czSan(m.played)} (${m.cls === 'blunder' ? 'hrubá chyba' : m.cls === 'miss' ? 'promarněná šance' : 'chyba'}). Zbývá ${pending.length} z ${list.length}.`;
    const chess = new Chess(m.fen); const me = chess.turn();
    board.setOrientation(me); board.setPosition(m.fen, {}); board.setMarks({}); board.setArrows([]); board.setSquareColors({}); board.setHint(null);
    status(`Najdi lepší tah než ${czSan(m.played)}`, me === 'w' ? '#fff' : '#000');
    let busy = false; let tries = 0;
    board.opts.movable = () => busy ? null : me;
    board.opts.legalDests = sq => chess.moves({ square: sq, verbose: true }).map(x => x.to);
    board.opts.onMove = async (from, to, promo) => {
      const legal = chess.moves({ verbose: true }).find(x => x.from === from && x.to === to); if (!legal) return;
      const uci = from + to + (legal.promotion ? (promo || 'q') : '');
      const c2 = new Chess(m.fen); const mv = uciToMove(c2, uci);
      board.setPosition(c2.fen(), { lastMove: [from, to] }); moveSound(mv, c2); busy = true;
      let ok = uci === m.best;
      if (!ok) {
        status('Kontroluji…', '#888');
        const eng = analysisEngine();
        const before = await eng.analyse(m.fen, { depth: 14, movetime: 1500, multipv: 2 });
        const after = await eng.analyse(c2.fen(), { depth: 14, movetime: 1500 });
        const cl = classifyMove({ fenBefore: m.fen, uci, before, after });
        ok = cl && cl.loss < 4;
      }
      if (ok) {
        sound('good'); board.setSquareColors({ [to]: 'ok' }); status('Správně! Tuhle chybu už neuděláš.', 'var(--accent)');
        const sm = store.get('mistakesSolved', {}); sm[m.fen] = Date.now(); store.set('mistakesSolved', sm);
        if (m.line && m.line.length) board.setArrows([{ from: m.best.slice(0, 2), to: m.best.slice(2, 4), color: '#4caf50' }]);
        btns.innerHTML = ''; btns.append(el('button', { class: 'btn primary', onclick: () => next() }, 'Další ▶'));
      } else {
        sound('bad'); tries++; board.setSquareColors({ [to]: 'bad' });
        status(tries >= 2 ? `Správně bylo ${czSan(m.bestSan)}` : 'To není ono, zkus jiný tah.', 'var(--red)');
        await sleep(700); board.setPosition(m.fen, {}); board.setSquareColors({});
        if (tries >= 2) board.setArrows([{ from: m.best.slice(0, 2), to: m.best.slice(2, 4), color: '#4caf50' }]);
        busy = false;
      }
    };
    btns.append(el('button', { class: 'btn', onclick: () => board.setHint(m.best.slice(0, 2)), html: icon('lightbulb', 18) + '<span>Nápověda</span>' }),
      el('button', { class: 'btn', onclick: () => board.setArrows([{ from: m.best.slice(0, 2), to: m.best.slice(2, 4), color: '#81b64c' }]), html: icon('eye', 18) + '<span>Řešení</span>' }),
      el('button', { class: 'btn ghost', onclick: () => next() }, 'Přeskočit'),
      el('button', { class: 'btn ghost', onclick: () => location.hash = '#/review/' + m.gameId }, 'Otevřít partii'));
  }

  next();
  return () => { analysisEngine().stop(); };
}

// ------------------------------------------------------------------
export function rushView(root) {
  const best = getProfile().rushBest;
  root.append(el('h1', {}, 'Úlohový sprint'));
  const boardCol = el('div', { class: 'board-col' });
  const board = new Board(boardCol, { movable: () => null });
  const timerEl = el('div', { style: { fontSize: '40px', fontWeight: 900, fontFamily: 'ui-monospace, monospace' } }, '3:00');
  const scoreEl = el('div', { style: { fontSize: '22px', fontWeight: 800 } });
  const strikesEl = el('div', { class: 'rush-strikes' });
  const listEl = el('div', { class: 'rush-list' });
  const statusEl = el('div', { class: 'muted' }, '3 minuty, 3 chyby a konec. Úlohy jsou stále těžší.');
  const startBtn = el('button', { class: 'btn primary big', onclick: () => start() }, 'Start');
  const side = el('div', { class: 'side' }, el('div', { class: 'panel' }, el('div', { class: 'panel-b', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
    el('div', { class: 'muted' }, `Tvůj rekord: ${best}`), timerEl, scoreEl, strikesEl, statusEl, listEl, startBtn)));
  root.append(el('div', { class: 'game noeval' }, boardCol, side));
  board.setPosition(new Chess().fen(), {});

  let timer = null, endAt = 0, score = 0, strikes = 0, level = 500, running = false, destroyed = false;
  const used = new Set();
  const render = () => { scoreEl.textContent = `Skóre: ${score}`; strikesEl.textContent = '✕ '.repeat(strikes) + '○ '.repeat(3 - strikes); };
  render();
  async function start() {
    const all = await loadPuzzles();
    score = 0; strikes = 0; level = 500; used.clear(); listEl.innerHTML = ''; running = true; render();
    startBtn.style.display = 'none';
    endAt = performance.now() + 180000;
    timer = setInterval(() => {
      const left = Math.max(0, endAt - performance.now());
      timerEl.textContent = `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
      if (left <= 0) finish('Čas vypršel!');
    }, 200);
    nextPz(all);
  }
  function nextPz(all) {
    if (!running || destroyed) return;
    const cand = all.filter(p => !used.has(p.id)).sort((a, b) => Math.abs(a.rating - level) - Math.abs(b.rating - level)).slice(0, 6);
    if (!cand.length) { finish('Došly úlohy!'); return; }
    const pz = cand[Math.floor(Math.random() * cand.length)]; used.add(pz.id);
    let counted = false;
    runPuzzle(board, pz, { speed: 1.6, onState: s => {
      if (!running) return;
      if (s.type === 'yourturn') statusEl.textContent = `${s.solver === 'w' ? 'Bílý' : 'Černý'} na tahu`;
      if (s.type === 'wrong' && !counted) {
        counted = true; strikes++; render();
        listEl.append(el('span', { style: { background: 'var(--red)' } }, '✕'));
        if (strikes >= 3) { finish('3 chyby – konec!'); return; }
        setTimeout(() => { level += 40; nextPz(all); }, 700);
      }
      if (s.type === 'solved' && !counted) {
        counted = true; score++; render(); level += 70;
        listEl.append(el('span', { style: { background: 'var(--accent)' } }, score));
        setTimeout(() => nextPz(all), 300);
      }
    } });
  }
  function finish(msg) {
    if (!running) return;
    running = false; clearInterval(timer); board.opts.movable = () => null;
    const p = getProfile(); const rec = score > p.rushBest; if (rec) { p.rushBest = score; saveProfile(p); }
    statusEl.textContent = `${msg} Skóre: ${score}${rec ? ' – nový rekord!' : ''}`;
    sound('end');
    startBtn.style.display = ''; startBtn.textContent = 'Hrát znovu';
  }
  return () => { destroyed = true; running = false; clearInterval(timer); };
}
