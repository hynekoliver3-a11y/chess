// Game review: full engine analysis, accuracy, classifications, key moments, retry mistakes.
import { icon } from '../icons.js';
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { analysisEngine } from '../engine.js';
import { classifyMove, CLASSES, CLASS_ORDER, gameAccuracy, estimateRating, uciToMove, formatLine, winPct } from '../coach.js';
import { loadOpenings, openingAt, openingName } from '../openings.js';
import { botById } from '../bots.js';
import { EvalBar, MoveList, playerBar, renderCaptured, evalGraph, clsIcon } from '../ui.js';
import { el, getGames, saveGame, store, getSettings, getProfile, saveProfile, moveSound, sound, czSan, fmtEval } from '../util.js';

const REVIEW_VERSION = 3;

export function reviewView(root, params) {
  let game = params.id === 'import' ? store.get('importGame', null) : getGames().find(g => g.id === params.id);
  if (!game) { root.append(el('h1', {}, 'Partie nenalezena'), el('a', { class: 'btn', href: '#/history' }, 'Moje partie')); return; }
  const eng = analysisEngine();
  let destroyed = false;
  const settings = getSettings();

  // rebuild positions
  const fens = [game.startFen]; const verbose = [];
  { const c = new Chess(game.startFen); for (const m of game.moves) { const mv = uciToMove(c, m.uci); verbose.push(mv); fens.push(c.fen()); } }
  const pc = game.playerColor || 'w';
  const bot = game.bot ? botById(game.bot) : null;
  const names = { w: pc === 'w' ? settings.name : (game.botName || game.white || 'Bílý'), b: pc === 'b' ? settings.name : (game.botName || game.black || 'Černý') };
  if (game.imported) { names.w = game.white || 'Bílý'; names.b = game.black || 'Černý'; }

  root.append(el('h1', {}, 'Rozbor partie'));
  const progWrap = el('div', { class: 'card', style: { maxWidth: '520px' } },
    el('h3', {}, 'Trenér analyzuje partii…'), el('div', { class: 'progress' }, el('div', { style: { width: '0%' } })), el('div', { class: 'muted small', style: { marginTop: '8px' } }, 'Každý tah prochází engine Stockfish. Trvá to chvilku.'));
  root.append(progWrap);
  const bar = progWrap.querySelector('.progress > div'); const progTxt = progWrap.querySelector('.muted');

  (async () => {
    await loadOpenings();
    if (!game.review || game.review.v !== REVIEW_VERSION) {
      const res = [];
      for (let i = 0; i < fens.length; i++) {
        const c = new Chess(fens[i]);
        if (c.isGameOver()) { res.push({ lines: [], over: true }); continue; }
        const r = await eng.analyse(fens[i], { depth: 15, movetime: 1800, multipv: 2 });
        if (destroyed) return;
        res.push({ lines: r.lines.map(l => ({ score: l.score, pv: l.pv.slice(0, 8), depth: l.depth })) });
        bar.style.width = Math.round((i + 1) / fens.length * 100) + '%';
        progTxt.textContent = `Pozice ${i + 1} / ${fens.length}`;
      }
      const moves = [];
      for (let i = 0; i < game.moves.length; i++) {
        const book = openingAt(fens[i + 1]);
        const cl = classifyMove({
          fenBefore: fens[i], uci: game.moves[i].uci, before: res[i], after: res[i + 1],
          bookName: book && i < 30 ? `${book.eco} ${book.name}` : null,
          prevClass: i > 0 ? moves[i - 1].cls : null, prevMove: verbose[i - 1], ply: i, history: verbose.slice(0, i),
        });
        moves.push({ cls: cl.cls, coach: cl.text, bestUci: cl.bestUci, bestSan: cl.bestSan, acc: cl.acc, loss: cl.loss, bestLine: res[i].lines[0] ? formatLine(fens[i], res[i].lines[0].pv, 5) : '' });
      }
      const evals = res.map((r, i) => {
        const c = new Chess(fens[i]);
        if (c.isCheckmate()) return { type: 'cp', v: c.turn() === 'w' ? -10000 : 10000 };
        if (c.isGameOver()) return { type: 'cp', v: 0 };
        return r.lines[0] ? r.lines[0].score : { type: 'cp', v: 0 };
      });
      game.review = { v: REVIEW_VERSION, moves, evals, bestLines: res.map(r => r.lines[0] ? r.lines[0].pv.slice(0, 6) : []) };
      // store accuracy
      const acc = { w: gameAccuracy(moves.filter((m, i) => fens[i].split(' ')[1] === 'w').map(m => m.acc)), b: gameAccuracy(moves.filter((m, i) => fens[i].split(' ')[1] === 'b').map(m => m.acc)) };
      game.review.acc = acc;
      if (!game.imported && !game.reviewCounted) {
        const p = getProfile();
        p.accHistory.push({ date: game.date, acc: acc[pc] }); p.accHistory = p.accHistory.slice(-100);
        for (let i = 0; i < moves.length; i++) if (fens[i].split(' ')[1] === pc) p.classTotals[moves[i].cls] = (p.classTotals[moves[i].cls] || 0) + 1;
        saveProfile(p); game.reviewCounted = true;
        // save my mistakes as personal puzzles
        const mist = store.get('mistakes', []);
        for (let i = 0; i < moves.length; i++) {
          if (fens[i].split(' ')[1] !== pc || !['mistake', 'blunder', 'miss'].includes(moves[i].cls) || !moves[i].bestUci) continue;
          if (mist.some(x => x.fen === fens[i])) continue;
          mist.unshift({ fen: fens[i], best: moves[i].bestUci, bestSan: moves[i].bestSan, played: game.moves[i].san, cls: moves[i].cls, gameId: game.id, date: game.date, line: game.review.bestLines[i] });
        }
        store.set('mistakes', mist.slice(0, 300));
      }
      if (game.imported) store.set('importGame', game); else saveGame(game);
    }
    if (destroyed) return;
    progWrap.remove();
    render();
  })();

  let cleanupKeys = null;
  function render() {
    const R = game.review;
    let idx = 0; // position index
    let retry = null;
    const evalBar = new EvalBar();
    const opp = pc === 'w' ? 'b' : 'w';
    const top = playerBar({ name: names[opp], elo: game.imported ? null : game.botElo, avatar: bot && !game.imported ? bot.avatar : 'img/avatars/player.svg', color: bot && !game.imported ? bot.color : '#555' });
    const bottom = playerBar({ name: names[pc], avatar: 'img/avatars/player.svg', color: '#5d6d7e' });
    const boardCol = el('div', { class: 'board-col' }, top.el);
    const board = new Board(boardCol, {
      orientation: pc,
      movable: () => retry ? retry.color : null,
      legalDests: sq => new Chess(fens[idx]).moves({ square: sq, verbose: true }).map(m => m.to),
      onMove: (f, t, p) => retryMove(f, t, p),
    });
    boardCol.append(bottom.el);

    const accW = R.acc.w, accB = R.acc.b;
    const nW = game.moves.filter((m, i) => fens[i].split(' ')[1] === 'w').length;
    const nB = game.moves.length - nW;
    const graph = evalGraph(R.evals, R.moves.map(m => m.cls), i => go(i));
    const counts = { w: {}, b: {} };
    R.moves.forEach((m, i) => { const c = fens[i].split(' ')[1]; counts[c][m.cls] = (counts[c][m.cls] || 0) + 1; });
    const clsTable = el('table', { class: 'cls-table' });
    for (const k of CLASS_ORDER) {
      if (!counts.w[k] && !counts.b[k] && ['forced'].includes(k)) continue;
      clsTable.append(el('tr', {}, el('td', { class: 'c', style: { color: CLASSES[k].color } }, counts.w[k] || 0),
        el('td', {}, el('span', { style: { display: 'flex', gap: '8px', alignItems: 'center', justifyContent: 'center' } }, clsIcon(k), CLASSES[k].label)),
        el('td', { class: 'c', style: { color: CLASSES[k].color } }, counts.b[k] || 0)));
    }
    const op = openingName(fens);
    const coachHead = el('div', { class: 'cls-head' });
    const coachText = el('div', {});
    const coachBtns = el('div', { class: 'btn-row', style: { marginTop: '8px' } });
    const moveList = new MoveList(i => go(i + 1));
    moveList.setStart(game.startFen);

    const summary = el('div', { class: 'panel' }, el('div', { class: 'panel-b' },
      graph,
      el('div', { class: 'acc-box', style: { marginTop: '10px' } },
        el('div', {}, el('div', { class: 'who' }, names.w), el('div', { class: 'acc' }, accW ?? '–'), el('div', { class: 'muted small' }, 'Přesnost' + (estimateRating(accW, nW) ? ` · výkon ≈ ${estimateRating(accW, nW)}` : ''))),
        el('div', {}, el('div', { class: 'who' }, names.b), el('div', { class: 'acc' }, accB ?? '–'), el('div', { class: 'muted small' }, 'Přesnost' + (estimateRating(accB, nB) ? ` · výkon ≈ ${estimateRating(accB, nB)}` : '')))),
      op ? el('div', { class: 'muted small', style: { textAlign: 'center', marginTop: '6px' } }, `${op.eco} · ${op.name}`) : null,
      el('details', { style: { marginTop: '8px' } }, el('summary', { style: { cursor: 'pointer', fontWeight: 700 } }, 'Hodnocení tahů'), clsTable)));

    const coachPanel = el('div', { class: 'panel' }, el('div', { class: 'panel-b' },
      el('div', { class: 'coach' }, el('div', { class: 'cav' }, el('img', { src: 'img/avatars/coach.svg', alt: '' })), el('div', { class: 'bubble' }, coachHead, coachText, coachBtns))));
    const navBtns = el('div', { class: 'nav-btns' },
      el('button', { class: 'btn', onclick: () => go(0), html: icon('chevrons-left', 18) }),
      el('button', { class: 'btn', onclick: () => go(idx - 1), html: icon('chevron-left', 18) }),
      el('button', { class: 'btn', onclick: () => go(idx + 1), html: icon('chevron-right', 18) }),
      el('button', { class: 'btn', onclick: () => go(fens.length - 1), html: icon('chevrons-right', 18) }));
    const keyBtns = el('div', { class: 'btn-row', style: { padding: '8px' } },
      el('button', { class: 'btn small', onclick: () => jumpKey(-1), html: icon('chevron-left', 16) + '<span>Předchozí chyba</span>' }),
      el('button', { class: 'btn small', onclick: () => jumpKey(1), html: '<span>Další chyba</span>' + icon('chevron-right', 16) }),
      el('button', { class: 'btn small', onclick: () => { store.set('analysisLoad', { fens, moves: game.moves.map(m => m.uci), start: game.startFen, idx }); location.hash = '#/analysis'; }, html: icon('microscope', 16) + '<span>Analyzovat</span>' }));
    const side = el('div', { class: 'side' }, coachPanel, summary,
      el('div', { class: 'panel', style: { display: 'flex', flexDirection: 'column', minHeight: 0 } }, moveList.el, navBtns, keyBtns));
    root.append(el('div', { class: 'game' }, evalBar.el, boardCol, side));

    function go(i) {
      i = Math.max(0, Math.min(fens.length - 1, i));
      const forward = i === idx + 1;
      idx = i; retry = null;
      const fen = fens[i]; const c = new Chess(fen);
      let check = null;
      if (c.isCheck()) for (const row of c.board()) for (const q of row) if (q && q.type === 'k' && q.color === c.turn()) check = q.square;
      const m = i > 0 ? game.moves[i - 1] : null; const rm = i > 0 ? R.moves[i - 1] : null;
      board.setPosition(fen, { lastMove: m ? [m.uci.slice(0, 2), m.uci.slice(2, 4)] : null, check });
      if (forward && verbose[i - 1]) moveSound(verbose[i - 1], c);
      board.setMarks(rm ? { [m.uci.slice(2, 4)]: { icon: CLASSES[rm.cls].sym, color: CLASSES[rm.cls].color } } : {});
      // show best move arrow for non-best moves
      const arrows = [];
      if (rm && rm.bestUci && rm.bestUci !== m.uci && !['book', 'forced', 'best', 'brilliant', 'great'].includes(rm.cls)) arrows.push({ from: rm.bestUci.slice(0, 2), to: rm.bestUci.slice(2, 4), color: '#4caf50', opacity: 0.75 });
      board.setArrows(arrows); board.setSquareColors({}); board.setHint(null);
      evalBar.set(R.evals[i], board.orientation);
      renderCaptured(fen, top.capturedEl, bottom.capturedEl, board.orientation);
      moveList.set(game.moves.map((x, k) => ({ san: x.san, cls: R.moves[k].cls })), i - 1);
      graph.setCursor(i);
      coachBtns.innerHTML = '';
      if (!rm) {
        coachHead.textContent = 'Trenér'; coachText.textContent = `Partie skončila ${game.result || ''}${game.reason ? ' (' + game.reason + ')' : ''}. Projdi si tahy šipkami nebo skoč na klíčové chyby.`;
        return;
      }
      const cl = CLASSES[rm.cls];
      coachHead.innerHTML = ''; coachHead.append(clsIcon(rm.cls), el('span', { style: { color: cl.color } }, `${czSan(m.san)} – ${cl.label}`), el('span', { class: 'muted small', style: { marginLeft: 'auto' } }, fmtEval(R.evals[i])));
      coachText.textContent = rm.coach;
      if (rm.bestLine && !['best', 'brilliant', 'great', 'book', 'forced'].includes(rm.cls)) coachText.append(el('div', { class: 'muted small', style: { marginTop: '4px' } }, 'Nejlepší varianta: ' + rm.bestLine));
      if (['inaccuracy', 'mistake', 'blunder', 'miss'].includes(rm.cls)) {
        coachBtns.append(el('button', { class: 'btn small primary', onclick: () => startRetry(i - 1) }, 'Zkusit znovu'));
      }
    }

    function jumpKey(dir) {
      const bad = ['mistake', 'blunder', 'miss', 'brilliant', 'great', 'inaccuracy'];
      let j = idx - 1 + dir;
      while (j >= 0 && j < R.moves.length) { if (bad.includes(R.moves[j].cls) && (game.imported || fens[j].split(' ')[1] === pc || ['brilliant', 'great'].includes(R.moves[j].cls) === false)) { go(j + 1); return; } j += dir; }
    }

    function startRetry(mi) {
      idx = mi; const fen = fens[mi];
      retry = { color: fen.split(' ')[1], mi, tries: 0 };
      board.setPosition(fen, { lastMove: mi > 0 ? [game.moves[mi - 1].uci.slice(0, 2), game.moves[mi - 1].uci.slice(2, 4)] : null });
      board.setMarks({}); board.setArrows([]);
      coachHead.textContent = 'Najdi lepší tah';
      coachText.textContent = `V partii se hrálo ${czSan(game.moves[mi].san)}. Najdeš lepší tah?`;
      coachBtns.innerHTML = '';
      coachBtns.append(el('button', { class: 'btn small', onclick: () => { board.setHint(R.moves[mi].bestUci.slice(0, 2)); } }, 'Nápověda'),
        el('button', { class: 'btn small', onclick: () => go(mi + 1) }, 'Zrušit'));
    }

    async function retryMove(from, to, promo) {
      if (!retry) return;
      const mi = retry.mi; const fen = fens[mi];
      const c = new Chess(fen); const mv = uciToMove(c, from + to + (promo || ''));
      if (!mv) return;
      const uci = mv.from + mv.to + (mv.promotion || '');
      board.setPosition(c.fen(), { lastMove: [from, to] }); moveSound(mv, c);
      const best = R.moves[mi].bestUci;
      let ok = uci === best;
      if (!ok) {
        coachText.textContent = 'Kontroluji…';
        const before = await eng.analyse(fen, { depth: 14, movetime: 1500, multipv: 2 });
        const after = await eng.analyse(c.fen(), { depth: 14, movetime: 1500, multipv: 1 });
        const cl = classifyMove({ fenBefore: fen, uci, before, after, bookName: null });
        ok = cl && ['best', 'excellent', 'brilliant', 'great', 'good'].includes(cl.cls) && cl.loss < 4;
      }
      if (ok) {
        sound('good');
        board.setSquareColors({ [to]: 'ok' });
        coachHead.textContent = 'Správně!';
        coachText.textContent = uci === best ? `Přesně tak, ${czSan(mv.san)} je nejlepší tah.` : `${czSan(mv.san)} je také výborný tah!`;
        retry = null;
        coachBtns.innerHTML = '';
        coachBtns.append(el('button', { class: 'btn small primary', onclick: () => jumpKey(1), html: '<span>Další chyba</span>' + icon('chevron-right', 16) }), el('button', { class: 'btn small', onclick: () => go(mi + 1) }, 'Zpět na partii'));
      } else {
        sound('bad'); retry.tries++;
        board.setSquareColors({ [to]: 'bad' });
        coachHead.textContent = 'To není ono';
        coachText.textContent = retry.tries >= 2 ? `Nejlepší byl ${czSan(R.moves[mi].bestSan)}. ${R.moves[mi].bestLine}` : 'Zkus to znovu.';
        setTimeout(() => { if (retry) { board.setPosition(fen, {}); board.setSquareColors({}); if (retry.tries >= 2) board.setArrows([{ from: best.slice(0, 2), to: best.slice(2, 4), color: '#4caf50' }]); } }, 700);
      }
    }

    const onKey = e => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') go(idx - 1); else if (e.key === 'ArrowRight') go(idx + 1);
      else if (e.key === 'Home') go(0); else if (e.key === 'End') go(fens.length - 1);
    };
    window.addEventListener('keydown', onKey);
    cleanupKeys = () => window.removeEventListener('keydown', onKey);
    go(0);
    // jump to first key moment for convenience
    coachText.textContent = `Přesnost: ${names.w} ${accW ?? '–'} %, ${names.b} ${accB ?? '–'} %. ` + summaryText(R, fens, pc, game);
  }

  return () => { destroyed = true; eng.stop(); cleanupKeys && cleanupKeys(); };
}

function summaryText(R, fens, pc, game) {
  if (game.imported) return 'Použij „Další chyba“ pro klíčové momenty.';
  const mine = R.moves.filter((m, i) => fens[i].split(' ')[1] === pc);
  const bl = mine.filter(m => m.cls === 'blunder').length, mi = mine.filter(m => m.cls === 'mistake').length, ms = mine.filter(m => m.cls === 'miss').length;
  const good = mine.filter(m => ['best', 'brilliant', 'great', 'excellent'].includes(m.cls)).length;
  let t = `Nejlepších a výborných tahů: ${good} z ${mine.length}. `;
  if (bl + mi + ms === 0) t += 'Žádná chyba – skvělý výkon!';
  else t += `Hrubé chyby: ${bl}, chyby: ${mi}, promarněné šance: ${ms}. Klikni „Další chyba“ a zkus je opravit.`;
  return t;
}
