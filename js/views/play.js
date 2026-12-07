// Play vs bot: setup screen and the live game with the coach.
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { analysisEngine, botEngine, scoreToCp } from '../engine.js';
import { BOTS, botById, botMove, botAcceptsDraw } from '../bots.js';
import { classifyMove, CLASSES, evalSentence, hintText, uciToMove, formatLine } from '../coach.js';
import { loadOpenings, openingAt, openingName } from '../openings.js';
import { EvalBar, MoveList, playerBar, renderCaptured, clsIcon } from '../ui.js';
import { el, store, getSettings, getProfile, saveProfile, saveGame, elo, uid, sound, moveSound, fmtClock, modal, toast, czSan, sleep, confirmBox } from '../util.js';

const TIME_CONTROLS = [
  { id: 'none', label: 'Bez času', ms: null, inc: 0 },
  { id: '1_0', label: '1 min', ms: 60000, inc: 0 },
  { id: '3_2', label: '3 | 2', ms: 180000, inc: 2000 },
  { id: '5_0', label: '5 min', ms: 300000, inc: 0 },
  { id: '10_0', label: '10 min', ms: 600000, inc: 0 },
  { id: '15_10', label: '15 | 10', ms: 900000, inc: 10000 },
  { id: '30_0', label: '30 min', ms: 1800000, inc: 0 },
];

export function playSetup(root) {
  const last = store.get('lastSetup', { bot: 'klara', color: 'w', tc: 'none', coach: true, hints: true });
  const st = { ...last };
  const profile = getProfile();

  const grid = el('div', { class: 'bot-grid' });
  const detail = el('div', { class: 'card' });
  const renderBots = () => {
    grid.innerHTML = '';
    for (const b of BOTS) {
      grid.append(el('div', { class: 'bot-card' + (b.id === st.bot ? ' on' : ''), onclick: () => { st.bot = b.id; renderBots(); renderDetail(); } },
        profile.beatenBots[b.id] ? el('span', { class: 'beaten', title: 'Poraženo' }, '🏆') : null,
        el('div', { class: 'avatar', style: { background: b.color } }, b.avatar),
        el('div', { style: { fontWeight: 800 } }, b.name),
        el('div', { class: 'muted small' }, b.elo)));
    }
  };
  const renderDetail = () => {
    const b = botById(st.bot);
    detail.innerHTML = '';
    detail.append(el('div', { style: { display: 'flex', gap: '14px', alignItems: 'center' } },
      el('div', { class: 'avatar', style: { background: b.color, width: '64px', height: '64px', fontSize: '38px', borderRadius: '14px' } }, b.avatar),
      el('div', {}, el('h2', { style: { margin: 0 } }, b.name, ' ', el('span', { class: 'muted' }, b.elo)), el('div', { class: 'muted' }, b.bio))));
  };
  const seg = (key, options) => {
    const s = el('div', { class: 'seg' });
    const draw = () => { s.innerHTML = ''; for (const [v, label] of options) s.append(el('button', { class: st[key] === v ? 'on' : '', onclick: () => { st[key] = v; draw(); } }, label)); };
    draw(); return s;
  };
  const chk = (key, label, sub) => el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: st[key], onchange: e => { st[key] = e.target.checked; } }), el('div', {}, el('div', { style: { fontWeight: 700 } }, label), sub ? el('div', { class: 'muted small' }, sub) : null));

  root.append(el('h1', {}, 'Hrát proti botovi'),
    el('div', { class: 'setup' },
      el('div', {}, detail, el('div', { style: { height: '14px' } }), grid),
      el('div', { class: 'setup-side card' },
        el('div', { class: 'opt-group' }, el('h3', {}, 'Barva'), seg('color', [['w', '♔ Bílé'], ['r', '🎲 Náhodně'], ['b', '♚ Černé']])),
        el('div', { class: 'opt-group' }, el('h3', {}, 'Tempo'), seg('tc', TIME_CONTROLS.map(t => [t.id, t.label]))),
        el('div', { class: 'opt-group' }, el('h3', {}, 'Režim'),
          chk('coach', 'Trenér hodnotí každý tah', 'Po každém tahu uvidíš hodnocení, vysvětlení a lepší tah.'),
          chk('hints', 'Povolit nápovědy a vracení tahů', 'Vypni pro „ostrou“ partii, která se počítá do ratingu.')),
        el('div', { class: 'muted small' }, `Tvůj rating: ${profile.rating}. Partie bez nápověd a vracení tahů mění rating.`),
        el('button', { class: 'btn primary big', onclick: () => {
          store.set('lastSetup', st);
          const color = st.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : st.color;
          location.hash = `#/game?bot=${st.bot}&color=${color}&tc=${st.tc}&coach=${st.coach ? 1 : 0}&hints=${st.hints ? 1 : 0}`;
        } }, 'Hrát'))));
  renderBots(); renderDetail();
}

// ------------------------------------------------------------------
export function playGame(root, params) {
  const bot = botById(params.bot);
  const playerColor = params.color === 'b' ? 'b' : 'w';
  const tc = TIME_CONTROLS.find(t => t.id === params.tc) || TIME_CONTROLS[0];
  const coachOn = params.coach !== '0';
  const hintsOn = params.hints !== '0';
  const startFen = params.fen || new Chess().fen();
  const settings = getSettings();
  const profile = getProfile();
  const eng = analysisEngine(), beng = botEngine();
  let destroyed = false;

  const chess = new Chess(startFen);
  const game = {
    id: uid(), date: Date.now(), bot: bot.id, botName: bot.name, botElo: bot.elo, playerColor, tc: tc.id, startFen,
    moves: [], result: null, reason: null, hintsUsed: 0, takebacks: 0, coach: coachOn, rated: !hintsOn && !params.fen,
    title: params.title || null,
  };
  const analyses = new Map(); // fen -> promise of analysis
  let viewIdx = -1; // -1 = live
  let clocks = { w: tc.ms, b: tc.ms }; let clockTimer = null; let turnStart = performance.now();
  let botThinking = false; let hintLevel = 0;
  let lastEval = { type: 'cp', v: 20 };

  // ---------- layout ----------
  const evalBar = new EvalBar(); evalBar.show(coachOn && settings.showEvalBar);
  const top = playerBar({ name: bot.name, elo: bot.elo, avatar: bot.avatar, color: bot.color });
  const bottom = playerBar({ name: settings.name, elo: profile.rating, avatar: '🙂', color: '#5d6d7e' });
  if (tc.ms) { top.clock.style.display = ''; bottom.clock.style.display = ''; }
  const boardCol = el('div', { class: 'board-col' }, top.el);
  const board = new Board(boardCol, {
    orientation: playerColor,
    movable: () => (!game.result && viewIdx === -1 && chess.turn() === playerColor && !botThinking) ? playerColor : null,
    legalDests: sq => chess.moves({ square: sq, verbose: true }).map(m => m.to),
    onMove: (from, to, promotion) => playerMove(from, to, promotion),
  });
  boardCol.append(bottom.el);
  const botChat = el('div', { class: 'bot-chat' });

  const coachHead = el('div', { class: 'cls-head' }, 'Trenér');
  const coachText = el('div', {}, coachOn ? 'Ahoj! Budu hodnotit každý tvůj tah. Hodně štěstí!' : 'Trenér je vypnutý. Po partii si můžeš udělat rozbor.');
  const coachBtns = el('div', { class: 'btn-row', style: { marginTop: '8px' } });
  const coachPanel = el('div', { class: 'panel' }, el('div', { class: 'panel-b' },
    el('div', { class: 'coach' }, el('div', { class: 'cav' }, '🧑‍🏫'), el('div', { class: 'bubble' }, coachHead, coachText, coachBtns))));

  const moveList = new MoveList(i => showIdx(i));
  moveList.setStart(startFen);
  const navBtns = el('div', { class: 'nav-btns' },
    el('button', { class: 'btn', title: 'Začátek', onclick: () => showIdx(-2) }, '⏮'),
    el('button', { class: 'btn', title: 'Zpět', onclick: () => step(-1) }, '◀'),
    el('button', { class: 'btn', title: 'Vpřed', onclick: () => step(1) }, '▶'),
    el('button', { class: 'btn', title: 'Aktuální pozice', onclick: () => showIdx(-1) }, '⏭'));
  const openingEl = el('div', { class: 'muted small', style: { padding: '6px 14px' } });
  const actions = el('div', { class: 'btn-row', style: { padding: '10px' } });
  const movesPanel = el('div', { class: 'panel', style: { display: 'flex', flexDirection: 'column', minHeight: 0 } },
    el('div', { class: 'panel-h' }, 'Tahy'), openingEl, moveList.el, navBtns, actions);

  const side = el('div', { class: 'side' },
    el('div', { class: 'panel' }, el('div', { class: 'panel-b', style: { display: 'flex', gap: '10px', alignItems: 'center' } },
      el('div', { class: 'avatar', style: { background: bot.color } }, bot.avatar), botChat)),
    coachPanel, movesPanel);
  root.append(el('div', { class: 'game' }, evalBar.el, boardCol, side));

  const sayBot = t => { botChat.textContent = `„${t}“`; };
  sayBot(bot.lines.hi);

  // action buttons
  const btnHint = el('button', { class: 'btn small', onclick: () => hint() }, '💡 Nápověda');
  const btnUndo = el('button', { class: 'btn small', onclick: () => takeback() }, '↶ Vrátit tah');
  const btnFlip = el('button', { class: 'btn small', onclick: () => { board.flip(); evalBar.set(lastEval, board.orientation); renderCaptured(currentFen(), top.capturedEl, bottom.capturedEl, board.orientation); } }, '⇅ Otočit');
  const btnDraw = el('button', { class: 'btn small', onclick: () => offerDraw() }, '½ Remíza');
  const btnResign = el('button', { class: 'btn small danger', onclick: async () => { if (await confirmBox('Opravdu se vzdát?', 'Vzdát se', true)) endGame(playerColor === 'w' ? '0-1' : '1-0', 'vzdání'); } }, '🏳 Vzdát');
  const renderActions = () => {
    actions.innerHTML = '';
    if (game.result) {
      actions.append(
        el('button', { class: 'btn primary small', onclick: () => location.hash = '#/review/' + game.id }, '📊 Rozbor partie'),
        el('button', { class: 'btn small', onclick: () => rematch() }, '↻ Odveta'),
        el('button', { class: 'btn small', onclick: () => location.hash = '#/play' }, 'Nový soupeř'));
    } else {
      if (hintsOn) actions.append(btnHint, btnUndo);
      actions.append(btnFlip, btnDraw, btnResign);
    }
  };
  renderActions();

  loadOpenings().then(() => updateOpening());

  // ---------- helpers ----------
  function currentFen() { return viewIdx === -1 ? chess.fen() : (viewIdx === -2 ? startFen : game.moves[viewIdx].fenAfter); }
  function analyse(fen) {
    if (!analyses.has(fen)) analyses.set(fen, eng.analyse(fen, { depth: 14, movetime: 2500, multipv: 2 }));
    return analyses.get(fen);
  }
  function updateOpening() {
    const o = openingName([startFen, ...game.moves.map(m => m.fenAfter)]);
    openingEl.textContent = o ? `${o.eco} · ${o.name}` : '';
  }
  function refreshBoard(animate = true) {
    const fen = currentFen();
    const idx = viewIdx === -1 ? game.moves.length - 1 : viewIdx;
    const m = idx >= 0 ? game.moves[idx] : null;
    const c = new Chess(fen);
    let check = null;
    if (c.isCheck()) for (const row of c.board()) for (const q of row) if (q && q.type === 'k' && q.color === c.turn()) check = q.square;
    board.setPosition(fen, { lastMove: m ? [m.uci.slice(0, 2), m.uci.slice(2, 4)] : null, check, animate });
    const marks = {};
    if (m && m.cls && (coachOn || game.result)) marks[m.uci.slice(2, 4)] = { icon: CLASSES[m.cls].sym, color: CLASSES[m.cls].color, title: CLASSES[m.cls].label };
    board.setMarks(marks);
    board.setArrows([]); board.setHint(null);
    renderCaptured(fen, top.capturedEl, bottom.capturedEl, board.orientation);
    moveList.set(game.moves.map(x => ({ san: x.san, cls: (coachOn || game.result) ? x.cls : null })), idx);
    if (m && m.evalAfter && coachOn) { lastEval = m.evalAfter; evalBar.set(m.evalAfter, board.orientation); }
  }
  function showIdx(i) {
    if (i >= game.moves.length - 1 && i !== -2) i = -1;
    viewIdx = i; refreshBoard();
    const m = i >= 0 ? game.moves[i] : (i === -1 ? game.moves[game.moves.length - 1] : null);
    if (m && m.coach && m.color === playerColor && coachOn) showCoach(m);
  }
  function step(d) {
    let cur = viewIdx === -1 ? game.moves.length - 1 : viewIdx === -2 ? -1 : viewIdx;
    cur += d;
    if (cur < 0) showIdx(-2); else showIdx(cur);
  }

  function showCoach(m) {
    const c = CLASSES[m.cls];
    coachHead.innerHTML = '';
    coachHead.append(clsIcon(m.cls), el('span', { style: { color: c.color } }, `${czSan(m.san)} – ${c.label}`));
    coachText.textContent = m.coach;
    coachBtns.innerHTML = '';
    if (m.bestUci && m.bestUci !== m.uci && !['book', 'forced'].includes(m.cls)) {
      coachBtns.append(el('button', { class: 'btn small', onclick: () => {
        board.setArrows([{ from: m.bestUci.slice(0, 2), to: m.bestUci.slice(2, 4), color: '#4caf50' }, { from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), color: c.color, opacity: 0.6 }]);
      } }, '👁 Ukázat nejlepší tah'));
      if (hintsOn && !game.result && ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(m.cls) && game.moves[game.moves.length - 1 - (chess.turn() === playerColor ? 1 : 0)] === m)
        coachBtns.append(el('button', { class: 'btn small primary', onclick: () => takeback() }, '↶ Zkusit znovu'));
    }
  }

  function coachSay(head, text) { coachHead.textContent = head; coachText.textContent = text; coachBtns.innerHTML = ''; }

  // ---------- clocks ----------
  function startClock() {
    if (!tc.ms || clockTimer) return;
    turnStart = performance.now();
    clockTimer = setInterval(tick, 100);
  }
  function tick() {
    if (game.result || destroyed) return;
    const t = chess.turn(); const now = performance.now();
    clocks[t] -= now - turnStart; turnStart = now;
    renderClocks();
    if (clocks[t] <= 0) {
      clocks[t] = 0; renderClocks();
      const oppHasMaterial = new Chess(chess.fen()).board().flat().some(q => q && q.color !== t && q.type !== 'k');
      endGame(oppHasMaterial ? (t === 'w' ? '0-1' : '1-0') : '1/2-1/2', 'čas');
    }
  }
  function renderClocks() {
    if (!tc.ms) return;
    const botC = playerColor === 'w' ? 'b' : 'w';
    top.clock.textContent = fmtClock(clocks[botC]); bottom.clock.textContent = fmtClock(clocks[playerColor]);
    const turn = game.result ? null : chess.turn();
    top.clock.classList.toggle('active', turn === botC); bottom.clock.classList.toggle('active', turn === playerColor);
    top.clock.classList.toggle('low', clocks[botC] < 20000 && turn === botC);
    bottom.clock.classList.toggle('low', clocks[playerColor] < 20000 && turn === playerColor);
  }
  function switchClock(color) {
    if (!tc.ms) return;
    const now = performance.now(); clocks[color] -= now - turnStart; turnStart = now;
    clocks[color] += tc.inc; renderClocks();
  }
  renderClocks();

  // ---------- moves ----------
  function applyMove(uci, by) {
    const fenBefore = chess.fen();
    const mv = uciToMove(chess, uci);
    if (!mv) return null;
    const rec = { uci: mv.from + mv.to + (mv.promotion || ''), san: mv.san, color: mv.color, fenBefore, fenAfter: chess.fen(), by, verbose: { from: mv.from, to: mv.to, piece: mv.piece, captured: mv.captured, flags: mv.flags } };
    game.moves.push(rec);
    switchClock(mv.color);
    startClock();
    viewIdx = -1;
    refreshBoard();
    moveSound(mv, chess);
    updateOpening();
    return rec;
  }

  async function playerMove(from, to, promotion) {
    if (chess.turn() !== playerColor || game.result) return;
    const legal = chess.moves({ verbose: true }).find(m => m.from === from && m.to === to && (!m.promotion || m.promotion === (promotion || 'q')));
    if (!legal) { refreshBoard(false); return; }
    hintLevel = 0;
    const rec = applyMove(from + to + (legal.promotion ? (promotion || 'q') : ''), 'player');
    if (!rec) return;
    if (coachOn) coachSay('Trenér', 'Přemýšlím o tvém tahu…');
    const coachP = coachMove(rec);
    if (checkEnd()) { await coachP; save(); return; }
    botTurn();
  }

  async function coachMove(rec) {
    const idx = game.moves.indexOf(rec);
    const [before, after] = await Promise.all([analyse(rec.fenBefore), analyse(rec.fenAfter)]);
    if (destroyed || !game.moves.includes(rec)) return;
    if (before.cancelled || after.cancelled) return;
    await loadOpenings();
    const book = openingAt(rec.fenAfter);
    const prev = game.moves[idx - 1];
    const res = classifyMove({
      fenBefore: rec.fenBefore, uci: rec.uci, before, after,
      bookName: book && idx < 30 ? `${book.eco} ${book.name}` : null,
      prevClass: prev ? prev.cls : null, prevMove: prev ? prev.verbose : null,
      ply: idx, history: game.moves.slice(0, idx).map(x => x.verbose),
    });
    if (!res) return;
    rec.cls = res.cls; rec.coach = res.text; rec.bestUci = res.bestUci; rec.bestSan = res.bestSan; rec.evalAfter = res.evalAfter; rec.loss = res.loss; rec.acc = res.acc;
    if (coachOn) {
      refreshBoardMarksOnly();
      if (rec.color === playerColor) {
        showCoach(rec);
        if (['blunder', 'mistake', 'miss'].includes(rec.cls)) { sound('bad'); if (Math.random() < 0.6) sayBot(bot.lines.good); }
        else if (['brilliant', 'great'].includes(rec.cls)) sound('good');
      } else if (['blunder', 'mistake'].includes(rec.cls) && !game.result && game.moves[game.moves.length - 1] === rec) {
        coachHead.innerHTML = ''; coachHead.append(clsIcon(rec.cls), el('span', {}, `Soupeř: ${czSan(rec.san)}`));
        coachText.textContent = `${bot.name} udělal${bot.name.endsWith('a') ? 'a' : ''} ${CLASSES[rec.cls].label.toLowerCase()}! Najdeš, jak to potrestat?`;
        coachBtns.innerHTML = '';
      }
      evalBar.set(rec.evalAfter, board.orientation); lastEval = rec.evalAfter;
    }
  }
  function refreshBoardMarksOnly() {
    if (viewIdx !== -1) return;
    const m = game.moves[game.moves.length - 1];
    const marks = {};
    if (m && m.cls) marks[m.uci.slice(2, 4)] = { icon: CLASSES[m.cls].sym, color: CLASSES[m.cls].color, title: CLASSES[m.cls].label };
    board.setMarks(marks);
    moveList.set(game.moves.map(x => ({ san: x.san, cls: x.cls })), moveList.cur);
  }

  async function botTurn() {
    if (game.result || destroyed) return;
    botThinking = true;
    const fen = chess.fen(); const ply = game.moves.length;
    const t0 = performance.now();
    let uci;
    try {
      const b = { ...bot };
      if (tc.ms && b.movetime) b.movetime = Math.max(80, Math.min(b.movetime, clocks[chess.turn()] / 40));
      uci = await botMove(beng, fen, b, ply);
    } catch (e) { console.error(e); }
    // small natural delay
    const minDelay = tc.ms ? Math.min(600, clocks[chess.turn()] / 60) : 450 + Math.random() * 400;
    const el2 = performance.now() - t0; if (el2 < minDelay) await sleep(minDelay - el2);
    botThinking = false;
    if (destroyed || game.result || chess.fen() !== fen) return;
    const rec = applyMove(uci, 'bot');
    coachMove(rec);
    if (checkEnd()) { save(); return; }
    // pre-analyse the position for the player (hints + coach)
    analyse(chess.fen()).then(r => { if (!coachOn || destroyed || r.cancelled) return; });
  }

  function checkEnd() {
    if (!chess.isGameOver()) return false;
    if (chess.isCheckmate()) endGame(chess.turn() === 'w' ? '0-1' : '1-0', 'mat');
    else if (chess.isStalemate()) endGame('1/2-1/2', 'pat');
    else if (chess.isThreefoldRepetition()) endGame('1/2-1/2', 'trojí opakování');
    else if (chess.isInsufficientMaterial()) endGame('1/2-1/2', 'nedostatek materiálu');
    else endGame('1/2-1/2', 'pravidlo 50 tahů');
    return true;
  }

  function endGame(result, reason) {
    if (game.result) return;
    game.result = result; game.reason = reason;
    clearInterval(clockTimer); clockTimer = null; renderClocks();
    beng.stop();
    const score = result === '1/2-1/2' ? 0.5 : ((result === '1-0') === (playerColor === 'w') ? 1 : 0);
    game.score = score;
    const p = getProfile();
    let delta = 0;
    if (game.rated) {
      const k = p.ratingGames < 10 ? 48 : 24;
      const nr = elo(p.rating, bot.elo, score, k); delta = nr - p.rating; p.rating = Math.max(100, nr); p.ratingGames++;
    }
    if (score === 1) { p.wins++; p.beatenBots[bot.id] = true; } else if (score === 0) p.losses++; else p.draws++;
    saveProfile(p);
    game.ratingDelta = delta;
    sound('end');
    sayBot(score === 1 ? bot.lines.lost : score === 0 ? bot.lines.won : 'Remíza. Dobrá hra!');
    save();
    renderActions(); refreshBoard(false);
    const title = score === 1 ? 'Vyhrál jsi! 🎉' : score === 0 ? 'Prohrál jsi' : 'Remíza';
    const done = game.moves.filter(m => m.color === playerColor && m.cls);
    const counts = {};
    for (const m of done) counts[m.cls] = (counts[m.cls] || 0) + 1;
    modal(el('div', {},
      el('div', { class: 'result-title' }, title),
      el('div', { class: 'muted', style: { textAlign: 'center', marginBottom: '14px' } }, `${result} · ${reason}` + (game.rated ? ` · rating ${delta >= 0 ? '+' : ''}${delta}` : ' · nehodnocená partie')),
      el('div', { style: { display: 'flex', gap: '6px', justifyContent: 'center', flexWrap: 'wrap', marginBottom: '16px' } },
        ...['brilliant', 'great', 'best', 'mistake', 'miss', 'blunder'].filter(k => counts[k]).map(k => el('span', { class: 'pill', style: { background: CLASSES[k].color, color: '#fff' } }, `${CLASSES[k].sym} ${counts[k]}× ${CLASSES[k].label}`))),
      el('div', { class: 'btn-row', style: { justifyContent: 'center' } },
        el('button', { class: 'btn primary', onclick: () => { document.querySelector('.modal-bg').remove(); location.hash = '#/review/' + game.id; } }, '📊 Rozbor partie'),
        el('button', { class: 'btn', onclick: () => { document.querySelector('.modal-bg').remove(); rematch(); } }, '↻ Odveta'))));
  }

  function save() {
    if (!game.moves.length) return;
    saveGame({
      ...game,
      moves: game.moves.map(m => ({ uci: m.uci, san: m.san, cls: m.cls || null, coach: m.coach || null, bestUci: m.bestUci || null, bestSan: m.bestSan || null, evalAfter: m.evalAfter || null, loss: m.loss, acc: m.acc })),
      opening: (openingName([startFen, ...game.moves.map(m => m.fenAfter)]) || {}).name || null,
    });
  }

  function rematch() {
    const c = playerColor === 'w' ? 'b' : 'w';
    location.hash = `#/game?bot=${bot.id}&color=${c}&tc=${tc.id}&coach=${coachOn ? 1 : 0}&hints=${hintsOn ? 1 : 0}&r=${Date.now()}` + (params.fen ? `&fen=${encodeURIComponent(params.fen)}` : '');
  }

  async function hint() {
    if (game.result || chess.turn() !== playerColor || botThinking) return;
    if (viewIdx !== -1) showIdx(-1);
    game.hintsUsed++; game.rated = false;
    coachSay('💡 Nápověda', 'Hledám nejlepší tah…');
    const r = await analyse(chess.fen());
    if (destroyed || r.cancelled) return;
    const best = r.lines[0]; if (!best) return;
    hintLevel++;
    if (hintLevel === 1) { board.setHint(best.pv[0].slice(0, 2)); coachSay('💡 Nápověda', hintText(chess.fen(), best) + ' (Klikni znovu pro celý tah.)'); }
    else { board.setArrows([{ from: best.pv[0].slice(0, 2), to: best.pv[0].slice(2, 4), color: '#4caf50' }]); coachSay('💡 Nejlepší tah', `${formatLine(chess.fen(), best.pv, 3)}`); }
  }

  function takeback() {
    if (game.result || !game.moves.length || botThinking && game.moves[game.moves.length - 1].by === 'player') {
      if (botThinking) { beng.stop(); botThinking = false; } else if (game.result) return;
    }
    beng.stop(); botThinking = false;
    // undo until it's player's turn with player's last move removed
    let undone = 0;
    while (game.moves.length) {
      const last = game.moves.pop(); chess.undo(); undone++;
      if (last.by === 'player') break;
    }
    if (!undone) return;
    game.takebacks++; game.rated = false; hintLevel = 0;
    viewIdx = -1; refreshBoard();
    if (chess.turn() !== playerColor) { botTurn(); return; }
    const prev = game.moves[game.moves.length - 1];
    if (prev && prev.evalAfter) evalBar.set(prev.evalAfter, board.orientation);
    coachSay('Trenér', 'Tah vrácen. Zkus najít lepší pokračování! 💪');
    analyse(chess.fen());
  }

  async function offerDraw() {
    if (game.result) return;
    const r = await analyse(chess.fen());
    const ev = r.lines[0] ? scoreToCp(r.lines[0].score) : 0;
    const botColor = playerColor === 'w' ? 'b' : 'w';
    if (botAcceptsDraw(botColor === 'w' ? ev : -ev, game.moves.length)) { sayBot('Dobře, remíza.'); endGame('1/2-1/2', 'dohoda'); }
    else { sayBot('Ne, díky. Hrajeme dál!'); toast('Bot odmítl remízu'); }
  }

  // keyboard navigation
  const onKey = e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'f') btnFlip.click();
  };
  window.addEventListener('keydown', onKey);

  // ---------- start ----------
  refreshBoard(false);
  if (chess.turn() !== playerColor) setTimeout(() => botTurn(), 500);
  else analyse(chess.fen());
  if (params.title) coachSay('Trenér', params.title);

  return () => {
    destroyed = true; clearInterval(clockTimer); window.removeEventListener('keydown', onKey);
    eng.stop(); beng.stop();
    if (!game.result && game.moves.length >= 2) save();
  };
}
