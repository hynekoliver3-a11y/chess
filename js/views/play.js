// Play vs bot: setup screen and the live game with the coach and premoves.
import { Chess } from '../vendor/chess.js';
import { Board, parseFenBoard, pieceUrl } from '../board.js';
import { analysisEngine, botEngine, scoreToCp } from '../engine.js';
import { BOTS, BOT_GROUPS, botById, botMove, botAcceptsDraw } from '../bots.js';
import { classifyMove, CLASSES, hintText, uciToMove, formatLine, gameAccuracy } from '../coach.js';
import { loadOpenings, openingAt, openingName } from '../openings.js';
import { EvalBar, MoveList, playerBar, renderCaptured, clsIcon, avatarEl } from '../ui.js';
import { el, store, getSettings, getProfile, saveProfile, saveGame, elo, uid, sound, moveSound, fmtClock, fmtEval, modal, toast, czSan, sleep, confirmBox } from '../util.js';
import { icon } from '../icons.js';

const TIME_CONTROLS = [
  { id: 'none', label: 'Bez času', ms: null, inc: 0, ic: 'infinity' },
  { id: '1_0', label: '1 min', ms: 60000, inc: 0, ic: 'zap' },
  { id: '3_2', label: '3 | 2', ms: 180000, inc: 2000, ic: 'zap' },
  { id: '5_0', label: '5 min', ms: 300000, inc: 0, ic: 'timer' },
  { id: '10_0', label: '10 min', ms: 600000, inc: 0, ic: 'clock' },
  { id: '15_10', label: '15 | 10', ms: 900000, inc: 10000, ic: 'clock' },
  { id: '30_0', label: '30 min', ms: 1800000, inc: 0, ic: 'clock' },
];
const btnI = (ic, label, attrs = {}) => el('button', { ...attrs, html: icon(ic, 18) + (label ? `<span>${label}</span>` : '') });

// ------------------------------------------------------------------
export function playSetup(root) {
  const st = { ...{ bot: 'klara', color: 'w', tc: 'none', coach: true, hints: true }, ...store.get('lastSetup', {}) };
  const profile = getProfile();

  const hero = el('div', { class: 'card bot-hero' });
  const groups = el('div');
  const renderHero = () => {
    const b = botById(st.bot);
    hero.replaceChildren(avatarEl(b.avatar, b.color),
      el('div', { style: { minWidth: 0 } },
        el('h2', {}, b.name, ' ', el('span', { class: 'muted', style: { fontWeight: 600 } }, b.elo)),
        el('div', { class: 'muted' }, b.bio),
        el('div', { class: 'say' }, b.lines.hi)));
  };
  const renderBots = () => {
    groups.replaceChildren(...BOT_GROUPS.map(g => el('div', { class: 'bot-group' },
      el('div', { class: 'section-title' }, g.name),
      el('div', { class: 'bot-grid' }, ...g.ids.map(id => {
        const b = botById(id);
        return el('div', { class: 'bot-card' + (b.id === st.bot ? ' on' : ''), onclick: () => { st.bot = b.id; renderBots(); renderHero(); } },
          profile.beatenBots[b.id] ? el('span', { class: 'beaten', title: 'Poraženo', html: icon('trophy', 13) }) : null,
          avatarEl(b.avatar, b.color),
          el('div', { class: 'bn' }, b.name),
          el('div', { class: 'be' }, b.elo));
      })))));
  };

  const colorPick = el('div', { class: 'color-pick' });
  const renderColor = () => {
    const opt = (v, label, img) => el('button', { class: st.color === v ? 'on' : '', onclick: () => { st.color = v; renderColor(); } }, img, label);
    colorPick.replaceChildren(
      opt('w', 'Bílé', el('img', { src: pieceUrl('w', 'k') })),
      opt('r', 'Náhodně', el('div', { class: 'rnd' }, el('div', { class: 'half' }, el('img', { src: pieceUrl('w', 'k') })), el('div', { class: 'half r' }, el('img', { src: pieceUrl('b', 'k') })))),
      opt('b', 'Černé', el('img', { src: pieceUrl('b', 'k') })));
  };
  const tcChips = el('div', { class: 'chips' });
  const renderTc = () => tcChips.replaceChildren(...TIME_CONTROLS.map(t => el('button', { class: 'chip' + (st.tc === t.id ? ' on' : ''), onclick: () => { st.tc = t.id; renderTc(); } }, t.label)));
  const tog = (key, label, sub) => el('label', { class: 'check' },
    el('input', { type: 'checkbox', checked: st[key], onchange: e => { st[key] = e.target.checked; } }),
    el('div', {}, el('div', { style: { fontWeight: 750 } }, label), sub ? el('div', { class: 'muted small' }, sub) : null));

  const start = () => {
    store.set('lastSetup', st);
    const color = st.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : st.color;
    location.hash = `#/game?bot=${st.bot}&color=${color}&tc=${st.tc}&coach=${st.coach ? 1 : 0}&hints=${st.hints ? 1 : 0}`;
  };
  root.append(el('div', { class: 'page-head' }, el('h1', {}, 'Hrát proti botovi')),
    el('div', { class: 'setup' },
      el('div', {}, hero, groups),
      el('div', { class: 'setup-side card' },
        el('div', { class: 'opt-group' }, el('h3', {}, 'Hraju za'), colorPick),
        el('div', { class: 'opt-group' }, el('h3', {}, 'Tempo'), tcChips),
        el('div', { class: 'opt-group' }, el('h3', {}, 'Režim'),
          tog('coach', 'Trenér hodnotí každý tah', 'Hodnocení, vysvětlení a lepší tah hned po tahu.'),
          tog('hints', 'Nápovědy a vracení tahů', 'Vypni pro ostrou partii, která mění rating.')),
        el('div', { class: 'muted small' }, `Tvůj rating: ${profile.rating}`),
        el('button', { class: 'btn primary big block play-cta', onclick: start, html: icon('play', 22) + '<span>Hrát</span>' }))));
  renderHero(); renderBots(); renderColor(); renderTc();
}

// ------------------------------------------------------------------
export function playGame(root, params) {
  const bot = botById(params.bot);
  const playerColor = params.color === 'b' ? 'b' : 'w';
  const botColor = playerColor === 'w' ? 'b' : 'w';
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
  let viewIdx = -1; // -1 = live, -2 = start position, n = after move n
  const clocks = { w: tc.ms, b: tc.ms }; let clockTimer = null; let turnStart = performance.now();
  let botThinking = false; let hintLevel = 0;
  let lastEval = { type: 'cp', v: 20 };
  let premoves = []; // [{from,to,promotion}]

  // ---------- layout ----------
  const evalBar = new EvalBar(); evalBar.show(coachOn && settings.showEvalBar);
  const top = playerBar({ name: bot.name, elo: bot.elo, avatar: bot.avatar, color: bot.color });
  const bottom = playerBar({ name: settings.name, elo: profile.rating, avatar: 'img/avatars/player.svg', color: '#5d6d7e' });
  if (tc.ms) { top.clock.style.display = ''; bottom.clock.style.display = ''; }
  const boardCol = el('div', { class: 'board-col' }, top.el);
  const board = new Board(boardCol, {
    orientation: playerColor,
    movable: () => (!game.result && viewIdx === -1 && chess.turn() === playerColor && !botThinking) ? playerColor : null,
    legalDests: sq => chess.moves({ square: sq, verbose: true }).map(m => m.to),
    onMove: (from, to, promotion) => playerMove(from, to, promotion),
    premovable: () => (getSettings().premoves && !game.result && viewIdx === -1 && chess.turn() !== playerColor) ? playerColor : null,
    premoveDests: sq => premoveDests(sq),
    onPremove: (from, to, promotion) => addPremove(from, to, promotion),
    onCancelPremove: () => cancelPremoves(),
  });
  boardCol.append(bottom.el);

  const botChat = el('div', { class: 'bubble bot-chat' });
  const botPanel = el('div', { class: 'panel' }, el('div', { class: 'panel-b bot-strip' }, avatarEl(bot.avatar, bot.color), botChat));

  const coachHead = el('div', { class: 'cls-head' }, 'Trenér');
  const coachText = el('div', { class: 'ctext' }, coachOn ? 'Ahoj! Budu hodnotit každý tvůj tah. Hodně štěstí!' : 'Trenér je vypnutý. Po partii si můžeš udělat rozbor.');
  const coachBtns = el('div', { class: 'btn-row', style: { marginTop: '10px' } });
  const coachPanel = el('div', { class: 'panel' }, el('div', { class: 'panel-b' },
    el('div', { class: 'coach' }, el('div', { class: 'cav' }, el('img', { src: 'img/avatars/coach.svg', alt: '' })), el('div', { class: 'bubble' }, coachHead, coachText, coachBtns))));

  const moveList = new MoveList(i => showIdx(i));
  moveList.setStart(startFen);
  const navBtns = el('div', { class: 'nav-btns' },
    btnI('chevrons-left', '', { class: 'btn', title: 'Začátek', onclick: () => showIdx(-2) }),
    btnI('chevron-left', '', { class: 'btn', title: 'Zpět (←)', onclick: () => step(-1) }),
    btnI('chevron-right', '', { class: 'btn', title: 'Vpřed (→)', onclick: () => step(1) }),
    btnI('chevrons-right', '', { class: 'btn', title: 'Aktuální pozice', onclick: () => showIdx(-1) }));
  const openingEl = el('div', { class: 'opening-name' });
  const actions = el('div', { class: 'game-actions' });
  const movesPanel = el('div', { class: 'panel', style: { display: 'flex', flexDirection: 'column', minHeight: 0, flex: '1 1 auto' } },
    el('div', { class: 'panel-h', html: icon('list', 18) + '<span>Tahy</span>' }), openingEl, moveList.el, navBtns, actions);

  const side = el('div', { class: 'side' }, botPanel, coachPanel, movesPanel);
  root.append(el('div', { class: 'game' }, evalBar.el, boardCol, side));

  const sayBot = t => { botChat.textContent = t; };
  sayBot(bot.lines.hi);

  // ---------- action buttons ----------
  const doFlip = () => { board.flip(); evalBar.set(lastEval, board.orientation); swapBars(); };
  const renderActions = () => {
    actions.replaceChildren();
    if (game.result) {
      actions.append(
        btnI('chart-column', 'Rozbor', { class: 'btn primary', onclick: () => location.hash = '#/review/' + game.id }),
        btnI('repeat', 'Odveta', { class: 'btn', onclick: () => rematch() }),
        btnI('swords', 'Nový soupeř', { class: 'btn', onclick: () => location.hash = '#/play' }));
    } else {
      actions.append(btnI('menu', 'Menu', { class: 'btn mob-only', onclick: () => document.body.classList.toggle('more-open') }));
      if (hintsOn) actions.append(
        btnI('lightbulb', 'Nápověda', { class: 'btn', title: 'Nápověda', onclick: () => hint() }),
        btnI('undo-2', 'Vrátit', { class: 'btn', title: 'Vrátit tah', onclick: () => takeback() }));
      actions.append(
        btnI('arrow-up-down', 'Otočit', { class: 'btn', title: 'Otočit šachovnici (F)', onclick: doFlip }),
        btnI('handshake', 'Remíza', { class: 'btn', title: 'Nabídnout remízu', onclick: () => offerDraw() }),
        btnI('flag', 'Vzdát', { class: 'btn danger', title: 'Vzdát se', onclick: async () => { if (await confirmBox('Opravdu se vzdát?', 'Vzdát se', true)) endGame(playerColor === 'w' ? '0-1' : '1-0', 'vzdání'); } }));
    }
  };
  renderActions();
  function swapBars() {
    // keep the bar of the side shown at the bottom of the board below it
    const bottomIsPlayer = board.orientation === playerColor;
    const [a, b] = bottomIsPlayer ? [top.el, bottom.el] : [bottom.el, top.el];
    boardCol.prepend(a); boardCol.append(b);
    renderCaptured(currentFen(), (bottomIsPlayer ? top : bottom).capturedEl, (bottomIsPlayer ? bottom : top).capturedEl, board.orientation);
  }

  loadOpenings().then(() => updateOpening());

  // ---------- helpers ----------
  function currentFen() { return viewIdx === -1 ? chess.fen() : (viewIdx === -2 ? startFen : game.moves[viewIdx].fenAfter); }
  function analyse(fen) {
    if (!analyses.has(fen)) analyses.set(fen, eng.analyse(fen, { depth: 14, movetime: 1500, multipv: 2 }));
    return analyses.get(fen);
  }
  function updateOpening() {
    const o = openingName([startFen, ...game.moves.map(m => m.fenAfter)]);
    openingEl.textContent = o ? `${o.eco} · ${o.name}` : '';
  }
  function kingInCheck(c) {
    if (!c.isCheck()) return null;
    for (const row of c.board()) for (const q of row) if (q && q.type === 'k' && q.color === c.turn()) return q.square;
    return null;
  }
  function marksFor(m) {
    return m && m.cls && (coachOn || game.result) ? { [m.uci.slice(2, 4)]: { icon: CLASSES[m.cls].sym, color: CLASSES[m.cls].color, title: CLASSES[m.cls].label } } : {};
  }
  function refreshBoard(animate = true) {
    const fen = currentFen();
    const idx = viewIdx === -1 ? game.moves.length - 1 : viewIdx;
    const m = idx >= 0 ? game.moves[idx] : null;
    const live = viewIdx === -1;
    const shownFen = live && premoves.length ? virtualFen() : fen;
    board.setPosition(shownFen, { lastMove: m ? [m.uci.slice(0, 2), m.uci.slice(2, 4)] : null, check: kingInCheck(live ? chess : new Chess(fen)), animate });
    board.setPremoves(live ? premoves : []);
    board.setMarks(marksFor(m));
    board.setArrows([]); board.setHint(null);
    const bottomIsPlayer = board.orientation === playerColor;
    renderCaptured(fen, (bottomIsPlayer ? top : bottom).capturedEl, (bottomIsPlayer ? bottom : top).capturedEl, board.orientation);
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
    coachHead.replaceChildren(clsIcon(m.cls), el('span', { style: { color: c.color } }, `${czSan(m.san)} je ${c.label.toLowerCase()}`),
      m.evalAfter ? el('span', { class: 'ev-chip' }, fmtEval(m.evalAfter)) : null);
    coachText.textContent = m.coach;
    coachBtns.replaceChildren();
    if (m.bestUci && m.bestUci !== m.uci && !['book', 'forced'].includes(m.cls)) {
      coachBtns.append(btnI('eye', 'Nejlepší tah', { class: 'btn small', onclick: () => {
        board.setArrows([{ from: m.bestUci.slice(0, 2), to: m.bestUci.slice(2, 4), color: '#81b64c' }, { from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), color: c.color, opacity: 0.6 }]);
      } }));
      const isLastPlayerMove = game.moves[game.moves.length - 1 - (chess.turn() === playerColor ? 1 : 0)] === m;
      if (hintsOn && !game.result && ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(m.cls) && isLastPlayerMove)
        coachBtns.append(btnI('rotate-ccw', 'Zkusit znovu', { class: 'btn small primary', onclick: () => takeback() }));
    }
  }
  function coachSay(head, text) { coachHead.textContent = head; coachText.textContent = text; coachBtns.replaceChildren(); }

  // ---------- premoves ----------
  function virtualMap() {
    const map = parseFenBoard(chess.fen());
    for (const pm of premoves) {
      const p = map[pm.from]; if (!p) continue;
      delete map[pm.from];
      map[pm.to] = pm.promotion ? { color: p.color, type: pm.promotion } : p;
      if (p.type === 'k' && Math.abs(pm.from.charCodeAt(0) - pm.to.charCodeAt(0)) === 2) { // castling: move the rook too
        const r = pm.to[1]; const kside = pm.to[0] === 'g';
        const rf = (kside ? 'h' : 'a') + r, rt = (kside ? 'f' : 'd') + r;
        if (map[rf]) { map[rt] = map[rf]; delete map[rf]; }
      }
    }
    return map;
  }
  function mapToFen(map, turn, castling) {
    const rows = [];
    for (let r = 8; r >= 1; r--) {
      let row = '', empty = 0;
      for (const f of 'abcdefgh') {
        const p = map[f + r];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        row += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
      rows.push(row + (empty || ''));
    }
    return `${rows.join('/')} ${turn} ${castling} - 0 1`;
  }
  function virtualFen() { return mapToFen(virtualMap(), chess.turn(), chess.fen().split(' ')[2]); }
  function premoveDests(sq) {
    const map = virtualMap(); const p = map[sq];
    if (!p || p.color !== playerColor) return [];
    const castling = premoves.some(pm => map[pm.to] && map[pm.to].type === 'k') ? '-' : chess.fen().split(' ')[2];
    const dests = new Set();
    // treat all of our own pieces as capturable targets' blockers, but let pieces "pass" opponent pieces that may move away: use an empty-ish board for sliders
    for (const variant of [map, Object.fromEntries(Object.entries(map).filter(([, q]) => q.color === playerColor || q.type === 'k'))]) {
      try {
        const c = new Chess(mapToFen(variant, playerColor, castling), { skipValidation: true });
        for (const m of c.moves({ square: sq, verbose: true })) dests.add(m.to);
      } catch { /* invalid virtual position */ }
    }
    if (p.type === 'p') { // pawn captures may become possible after the opponent moves
      const dir = playerColor === 'w' ? 1 : -1; const f = sq.charCodeAt(0), r = +sq[1] + dir;
      for (const df of [-1, 1]) { const t = String.fromCharCode(f + df) + r; if (r >= 1 && r <= 8 && t[0] >= 'a' && t[0] <= 'h' && !(map[t] && map[t].color === playerColor)) dests.add(t); }
    }
    return [...dests].filter(t => !(map[t] && map[t].color === playerColor));
  }
  function addPremove(from, to, promotion) {
    premoves.push({ from, to, promotion: promotion || null });
    sound('premove');
    refreshBoard(false);
  }
  function cancelPremoves() {
    if (!premoves.length) return;
    premoves = [];
    refreshBoard(true);
  }
  // Try to play queued premove right after the bot moved. Returns true when played.
  function tryPremove() {
    if (!premoves.length || game.result || chess.turn() !== playerColor) return false;
    const pm = premoves.shift();
    const legal = chess.moves({ verbose: true }).find(m => m.from === pm.from && m.to === pm.to && (!m.promotion || m.promotion === (pm.promotion || 'q')));
    if (!legal) { premoves = []; return false; }
    playerMove(pm.from, pm.to, pm.promotion || 'q', true);
    return true;
  }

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
      const oppHasMaterial = chess.board().flat().some(q => q && q.color !== t && q.type !== 'k');
      endGame(oppHasMaterial ? (t === 'w' ? '0-1' : '1-0') : '1/2-1/2', 'čas');
    }
  }
  let lastClockTxt = '';
  function renderClocks() {
    if (!tc.ms) return;
    const a = fmtClock(clocks[botColor]), b = fmtClock(clocks[playerColor]);
    const turn = game.result ? null : chess.turn();
    const key = a + b + turn;
    if (key === lastClockTxt) return; lastClockTxt = key;
    top.clock.textContent = a; bottom.clock.textContent = b;
    top.clock.classList.toggle('active', turn === botColor); bottom.clock.classList.toggle('active', turn === playerColor);
    top.clock.classList.toggle('low', clocks[botColor] < 20000); bottom.clock.classList.toggle('low', clocks[playerColor] < 20000);
  }
  function switchClock(color) {
    if (!tc.ms) return;
    const now = performance.now(); clocks[color] -= now - turnStart; turnStart = now;
    clocks[color] += tc.inc; renderClocks();
  }
  renderClocks();

  // ---------- moves ----------
  function applyMove(uci, by, render = true) {
    const fenBefore = chess.fen();
    const mv = uciToMove(chess, uci);
    if (!mv) return null;
    const rec = { uci: mv.from + mv.to + (mv.promotion || ''), san: mv.san, color: mv.color, fenBefore, fenAfter: chess.fen(), by, verbose: { from: mv.from, to: mv.to, piece: mv.piece, captured: mv.captured, flags: mv.flags } };
    game.moves.push(rec);
    switchClock(mv.color);
    startClock();
    viewIdx = -1;
    if (render) refreshBoard();
    moveSound(mv, chess);
    updateOpening();
    return rec;
  }

  function playerMove(from, to, promotion, fromPremove = false) {
    if (chess.turn() !== playerColor || game.result) return;
    const legal = chess.moves({ verbose: true }).find(m => m.from === from && m.to === to && (!m.promotion || m.promotion === (promotion || 'q')));
    if (!legal) { refreshBoard(false); return; }
    hintLevel = 0;
    const rec = applyMove(from + to + (legal.promotion ? (promotion || 'q') : ''), 'player', true);
    if (!rec) return;
    if (coachOn && !fromPremove) coachSay('Trenér', 'Přemýšlím o tvém tahu…');
    const coachP = coachMove(rec);
    if (checkEnd()) { coachP.then(save); return; }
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
    Object.assign(rec, { cls: res.cls, coach: res.text, bestUci: res.bestUci, bestSan: res.bestSan, evalAfter: res.evalAfter, loss: res.loss, acc: res.acc });
    if (!coachOn) return;
    refreshMarksOnly();
    if (rec.color === playerColor) {
      // don't overwrite the coach bubble with an older move when a newer player move is already shown
      const lastPlayer = [...game.moves].reverse().find(x => x.color === playerColor);
      if (lastPlayer === rec) showCoach(rec);
      if (['blunder', 'mistake', 'miss'].includes(rec.cls)) { sound('bad'); if (Math.random() < 0.6) sayBot(bot.lines.good); }
      else if (['brilliant', 'great'].includes(rec.cls)) sound('good');
    } else if (['blunder', 'mistake'].includes(rec.cls) && !game.result && game.moves[game.moves.length - 1] === rec) {
      coachHead.replaceChildren(clsIcon(rec.cls), el('span', {}, `Soupeř: ${czSan(rec.san)}`));
      coachText.textContent = `${bot.name} udělal${bot.name.endsWith('a') ? 'a' : ''} ${CLASSES[rec.cls].label.toLowerCase()}! Najdeš, jak to potrestat?`;
      coachBtns.replaceChildren();
    }
    if (game.moves[game.moves.length - 1] === rec) { evalBar.set(rec.evalAfter, board.orientation); lastEval = rec.evalAfter; }
  }
  function refreshMarksOnly() {
    if (viewIdx !== -1) return;
    board.setMarks(marksFor(game.moves[game.moves.length - 1]));
    moveList.set(game.moves.map(x => ({ san: x.san, cls: x.cls })), moveList.cur);
  }

  async function botTurn() {
    if (game.result || destroyed) return;
    botThinking = true; top.setThinking(true);
    const fen = chess.fen(); const ply = game.moves.length;
    const t0 = performance.now();
    let uci;
    try {
      const b = { ...bot };
      if (tc.ms && b.movetime) b.movetime = Math.max(80, Math.min(b.movetime, clocks[chess.turn()] / 40));
      uci = await botMove(beng, fen, b, ply);
    } catch (e) { console.error(e); }
    // short natural delay (weak bots answer instantly otherwise)
    const minDelay = tc.ms ? Math.min(350, clocks[chess.turn()] / 80) : 250 + Math.random() * 300;
    const spent = performance.now() - t0; if (spent < minDelay) await sleep(minDelay - spent);
    botThinking = false; top.setThinking(false);
    if (destroyed || game.result || chess.fen() !== fen || !uci) return;
    const hasPremove = premoves.length > 0;
    // when a premove is queued, render once after both moves (no flicker)
    const rec = applyMove(uci, 'bot', !hasPremove);
    if (!rec) return;
    coachMove(rec);
    if (checkEnd()) { premoves = []; refreshBoard(); save(); return; }
    if (hasPremove) {
      if (!tryPremove()) { sound('illegal'); refreshBoard(); }
      return;
    }
    analyse(chess.fen()); // pre-analyse for the coach/hints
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
    premoves = [];
    clearInterval(clockTimer); clockTimer = null; lastClockTxt = ''; renderClocks();
    beng.stop(); botThinking = false; top.setThinking(false);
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
    setTimeout(() => { if (!destroyed) showResult(score, result, reason, delta); }, 450);
  }

  function showResult(score, result, reason, delta) {
    const title = score === 1 ? 'Vyhrál jsi!' : score === 0 ? 'Prohrál jsi' : 'Remíza';
    const mine = game.moves.filter(m => m.color === playerColor);
    const accs = mine.filter(m => typeof m.acc === 'number').map(m => m.acc);
    const acc = coachOn ? gameAccuracy(accs) : null;
    const counts = {};
    for (const m of mine) if (m.cls) counts[m.cls] = (counts[m.cls] || 0) + 1;
    const me = avatarEl('img/avatars/player.svg', '#5d6d7e'), them = avatarEl(bot.avatar, bot.color);
    if (score === 1) me.classList.add('winner'); if (score === 0) them.classList.add('winner');
    const myScore = score === 0.5 ? '½' : score, theirScore = score === 0.5 ? '½' : 1 - score;
    const m = modal(el('div', {},
      el('div', { class: 'result-head ' + (score === 1 ? 'win' : score === 0 ? 'loss' : 'draw') },
        el('div', { class: 'result-title' }, title),
        el('div', { class: 'muted' }, `${reasonText(reason, score)}`),
        el('div', { class: 'result-vs' }, me, el('div', { class: 'score' }, `${myScore} – ${theirScore}`), them)),
      el('div', { class: 'result-stats' },
        el('div', {}, el('b', {}, acc != null ? acc + ' %' : '–'), el('span', {}, 'Přesnost')),
        el('div', {}, el('b', { style: { color: delta > 0 ? 'var(--accent)' : delta < 0 ? 'var(--red)' : '' } }, game.rated ? `${delta >= 0 ? '+' : ''}${delta}` : '–'), el('span', {}, game.rated ? 'Rating' : 'Nehodnoceno')),
        el('div', {}, el('b', {}, Math.ceil(game.moves.length / 2)), el('span', {}, 'Tahů'))),
      el('div', { style: { display: 'flex', gap: '6px', justifyContent: 'center', flexWrap: 'wrap', marginBottom: '18px' } },
        ...['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'miss', 'blunder'].filter(k => counts[k]).map(k => el('span', { class: 'pill', style: { background: CLASSES[k].color, color: '#fff' } }, `${counts[k]}× ${CLASSES[k].label}`))),
      el('div', { style: { display: 'grid', gap: '10px' } },
        el('button', { class: 'btn primary big block', onclick: () => { m.close(); location.hash = '#/review/' + game.id; }, html: icon('chart-column', 22) + '<span>Rozbor partie</span>' }),
        el('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
          btnI('repeat', 'Odveta', { class: 'btn', onclick: () => { m.close(); rematch(); } }),
          btnI('swords', 'Nový soupeř', { class: 'btn', onclick: () => { m.close(); location.hash = '#/play'; } })))));
    if (score === 1) confetti();
  }
  function reasonText(reason, score) {
    const who = score === 1 ? 'Vyhráváš' : score === 0 ? `Vyhrává ${bot.name}` : 'Remíza';
    const map = { mat: 'matem', 'vzdání': 'vzdáním', 'čas': 'na čas', pat: 'patem', dohoda: 'dohodou' };
    return score === 0.5 ? `${who} – ${reason}` : `${who} ${map[reason] || reason}`;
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
    coachSay('Nápověda', 'Hledám nejlepší tah…');
    const r = await analyse(chess.fen());
    if (destroyed || r.cancelled) return;
    const best = r.lines[0]; if (!best) return;
    hintLevel++;
    if (hintLevel === 1) { board.setHint(best.pv[0].slice(0, 2)); coachSay('Nápověda', hintText(chess.fen(), best) + ' (Klikni znovu pro celý tah.)'); }
    else { board.setArrows([{ from: best.pv[0].slice(0, 2), to: best.pv[0].slice(2, 4), color: '#81b64c' }]); coachSay('Nejlepší tah', `${formatLine(chess.fen(), best.pv, 3)}`); }
  }

  function takeback() {
    if (game.result || !game.moves.length) return;
    beng.stop(); botThinking = false; top.setThinking(false);
    premoves = [];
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
    coachSay('Trenér', 'Tah vrácen. Zkus najít lepší pokračování!');
    analyse(chess.fen());
  }

  async function offerDraw() {
    if (game.result) return;
    const r = await analyse(chess.fen());
    if (destroyed || game.result) return;
    const ev = r.lines[0] ? scoreToCp(r.lines[0].score) : 0;
    if (botAcceptsDraw(botColor === 'w' ? ev : -ev, game.moves.length)) { sayBot('Dobře, remíza.'); endGame('1/2-1/2', 'dohoda'); }
    else { sayBot('Ne, díky. Hrajeme dál!'); toast('Soupeř odmítl remízu'); }
  }

  // keyboard
  const onKey = e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'f') doFlip(); else if (e.key === 'Escape') cancelPremoves();
  };
  window.addEventListener('keydown', onKey);

  // ---------- start ----------
  refreshBoard(false);
  sound('start');
  if (chess.turn() !== playerColor) setTimeout(() => botTurn(), 400);
  else analyse(chess.fen());
  if (params.title) coachSay('Trenér', params.title);

  return () => {
    destroyed = true; clearInterval(clockTimer); window.removeEventListener('keydown', onKey);
    eng.stop(); beng.stop();
    if (!game.result && game.moves.length >= 2) save();
  };
}

// lightweight confetti burst
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = el('canvas', { class: 'confetti' }); document.body.append(cv);
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
  const cols = ['#81b64c', '#f6c445', '#4ea1e6', '#e0533f', '#ffffff', '#9b6ad6'];
  const parts = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4, s: 5 + Math.random() * 6,
    r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: cols[(Math.random() * cols.length) | 0],
  }));
  const t0 = performance.now();
  const frame = t => {
    const dt = Math.min(2, (t - (frame.lt || t)) / 16.7); frame.lt = t;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.35 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
    }
    if (t - t0 < 2600) requestAnimationFrame(frame); else cv.remove();
  };
  requestAnimationFrame(frame);
}
