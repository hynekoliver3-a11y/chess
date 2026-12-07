// The coach: classifies every move and explains it in plain Czech.
import { Chess } from './vendor/chess.js';
import { scoreToCp } from './engine.js';
import { PIECE_NAMES, PIECE_NOM, PIECE_VAL, czSan, fmtEval } from './util.js';

export const CLASSES = {
  brilliant:  { label: 'Brilantní',   sym: '!!', color: '#1baaa6', order: 0 },
  great:      { label: 'Skvělý',      sym: '!',  color: '#5b8baf', order: 1 },
  best:       { label: 'Nejlepší',    sym: '★',  color: '#81b64c', order: 2 },
  excellent:  { label: 'Výborný',     sym: '✓',  color: '#81b64c', order: 3 },
  good:       { label: 'Dobrý',       sym: '✓',  color: '#95b776', order: 4 },
  book:       { label: 'Teorie',      sym: '📖', color: '#a88865', order: 5 },
  forced:     { label: 'Vynucený',    sym: '→',  color: '#8f8f8f', order: 6 },
  inaccuracy: { label: 'Nepřesnost',  sym: '?!', color: '#f7c631', order: 7 },
  mistake:    { label: 'Chyba',       sym: '?',  color: '#e58f2a', order: 8 },
  miss:       { label: 'Promarněno',  sym: '✕',  color: '#ee6b55', order: 9 },
  blunder:    { label: 'Hrubá chyba', sym: '??', color: '#ca3431', order: 10 },
};
export const CLASS_ORDER = Object.keys(CLASSES);

// Win probability (0..100) for the side with `cp` centipawns advantage.
export function winPct(cp) {
  cp = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
export function moveAccuracy(loss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669 + 1));
}
export function gameAccuracy(accs) {
  if (!accs.length) return null;
  const mean = accs.reduce((a, b) => a + b, 0) / accs.length;
  const harm = accs.length / accs.reduce((a, b) => a + 1 / Math.max(1, b), 0);
  return Math.round(((mean + harm) / 2) * 10) / 10;
}
// Very rough performance estimate from accuracy (it is only an estimate!).
export function estimateRating(acc, nMoves) {
  if (acc == null || nMoves < 8) return null;
  const pts = [[0, 100], [40, 250], [50, 450], [60, 750], [70, 1150], [78, 1500], [84, 1850], [89, 2200], [93, 2500], [97, 2850], [100, 3100]];
  for (let i = 1; i < pts.length; i++) {
    if (acc <= pts[i][0]) {
      const [a0, r0] = pts[i - 1], [a1, r1] = pts[i];
      return Math.round((r0 + (r1 - r0) * (acc - a0) / (a1 - a0)) / 25) * 25;
    }
  }
  return 3100;
}

// ---------- helpers ----------
export function uciToMove(chess, uci) {
  try { return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined }); } catch { return null; }
}
export function pvToSan(fen, pv, max = 6) {
  const c = new Chess(fen); const out = [];
  for (const u of pv.slice(0, max)) { const m = uciToMove(c, u); if (!m) break; out.push(m.san); }
  return out;
}
export function material(chess, color) {
  let t = 0;
  for (const row of chess.board()) for (const q of row) if (q) t += (q.color === color ? 1 : -1) * PIECE_VAL[q.type];
  return t;
}
function formatLine(fen, pv, max = 5) {
  const c = new Chess(fen); let s = ''; let n = c.moveNumber(); let white = c.turn() === 'w';
  const parts = [];
  for (const [i, u] of pv.slice(0, max).entries()) {
    const m = uciToMove(c, u); if (!m) break;
    if (white) parts.push(`${n}. ${czSan(m.san)}`); else parts.push(i === 0 ? `${n}... ${czSan(m.san)}` : czSan(m.san));
    if (!white) n++; white = !white;
  }
  s = parts.join(' ');
  return s;
}
export { formatLine };

// Follow a PV and report material change for `color` and whether it ends in mate.
function followPv(fen, pv, color, plies = 6) {
  const c = new Chess(fen); const start = material(c, color);
  let minMat = start, maxMat = start, mate = false, matAt = [];
  for (const u of pv.slice(0, plies)) {
    if (!uciToMove(c, u)) break;
    const m = material(c, color); matAt.push(m);
    if (c.isCheckmate()) { mate = true; break; }
  }
  // material after the sequence "settles": take the value after an even number of plies if possible
  const settled = matAt.length ? matAt[matAt.length - 1 - ((matAt.length % 2) === 0 ? 0 : 0)] : start;
  return { delta: settled - start, mate, matAt, start };
}

function pieceWord(delta) {
  delta = Math.abs(delta);
  if (delta >= 9) return 'dámu';
  if (delta >= 5) return 'věž';
  if (delta >= 3) return 'figuru';
  if (delta >= 2) return 'dva pěšce';
  return 'pěšce';
}

// Pieces of `color` that are attacked and insufficiently defended.
function hangingPieces(chess, color) {
  const opp = color === 'w' ? 'b' : 'w'; const out = [];
  for (const row of chess.board()) for (const q of row) {
    if (!q || q.color !== color || q.type === 'k') continue;
    const att = chess.attackers(q.square, opp);
    if (!att.length) continue;
    const def = chess.attackers(q.square, color);
    const minAtt = Math.min(...att.map(s => PIECE_VAL[chess.get(s).type] || 0));
    if (!def.length || minAtt < PIECE_VAL[q.type]) out.push(q);
  }
  return out;
}

// Squares attacked by a piece standing on `sq` (by temporarily asking who attacks each enemy piece).
function forkTargets(chess, sq, color) {
  const opp = color === 'w' ? 'b' : 'w'; const targets = [];
  const me = chess.get(sq); if (!me) return targets;
  for (const row of chess.board()) for (const q of row) {
    if (!q || q.color !== opp) continue;
    if (chess.attackers(q.square, color).includes(sq) && (q.type === 'k' || PIECE_VAL[q.type] > PIECE_VAL[me.type] || chess.attackers(q.square, opp).length === 0)) targets.push(q);
  }
  return targets;
}

// ---------- classification ----------
// input: { fenBefore, uci, before: {lines}, after: {lines}, bookName, prevClass, ply }
export function classifyMove(input) {
  const { fenBefore, uci, before, after, bookName, prevClass } = input;
  const c = new Chess(fenBefore);
  const color = c.turn(); const sign = color === 'w' ? 1 : -1;
  const legalCount = c.moves().length;
  const mv = uciToMove(c, uci);
  if (!mv) return null;
  const fenAfter = c.fen();

  const bLines = (before && before.lines) || [];
  const best = bLines[0];
  const bestUci = best ? best.pv[0] : null;
  const isBest = bestUci === uci;
  const bestCp = best ? sign * scoreToCp(best.score) : 0;
  const secondCp = bLines[1] ? sign * scoreToCp(bLines[1].score) : null;

  let afterCp;
  if (c.isCheckmate()) afterCp = 10000;
  else if (c.isDraw() || c.isStalemate()) afterCp = 0;
  else afterCp = after && after.lines && after.lines[0] ? sign * scoreToCp(after.lines[0].score) : bestCp;
  let playedCp = isBest ? Math.max(afterCp, bestCp) : Math.min(afterCp, bestCp);
  if (isBest) playedCp = bestCp;
  const wBefore = winPct(bestCp), wAfter = winPct(playedCp);
  let loss = Math.max(0, wBefore - wAfter);
  const acc = moveAccuracy(loss);

  let cls;
  if (bookName && loss <= 5) cls = 'book';
  else if (legalCount === 1) cls = 'forced';
  else if (isBest || loss <= 0.6) {
    cls = 'best';
    const sac = isSacrifice(fenAfter, after, color, fenBefore, mv);
    if (sac && playedCp > -80 && wBefore < 98 && legalCount > 2) cls = 'brilliant';
    else if (secondCp !== null && winPct(bestCp) - winPct(secondCp) >= 18 && wBefore > 8 && wBefore < 96 && isBest) {
      // only move — but not if it's a trivial recapture
      if (!isTrivialRecapture(fenBefore, mv, input.prevMove)) cls = 'great';
    }
  } else if (loss <= 2.5) cls = 'excellent';
  else if (loss <= 5.5) cls = 'good';
  else if (loss <= 11) cls = 'inaccuracy';
  else if (loss <= 22) cls = 'mistake';
  else cls = 'blunder';

  // Already totally winning/lost: don't nag about tiny things
  if (['inaccuracy', 'mistake'].includes(cls) && wAfter > 92) cls = 'good';
  if (['inaccuracy'].includes(cls) && wBefore < 5) cls = 'good';

  // Missed opportunity: opponent erred, we had a big chance and let it go without losing
  const missedMate = best && best.score.type === 'mate' && sign * best.score.v > 0 && !(after && after.lines[0] && after.lines[0].score.type === 'mate' && sign * after.lines[0].score.v > 0) && !c.isCheckmate();
  if (['inaccuracy', 'mistake', 'blunder'].includes(cls) && wAfter >= 40 && wBefore >= 70 && (missedMate || ['mistake', 'blunder', 'miss'].includes(prevClass))) cls = 'miss';

  const result = {
    cls, uci, san: mv.san, color, fenBefore, fenAfter,
    bestUci, bestSan: best ? pvToSan(fenBefore, best.pv, 1)[0] : null,
    bestCp, playedCp, loss: Math.round(loss * 10) / 10, acc,
    evalAfter: after && after.lines && after.lines[0] ? after.lines[0].score : (c.isCheckmate() ? { type: 'cp', v: color === 'w' ? 10000 : -10000 } : { type: 'cp', v: 0 }),
    bookName,
  };
  result.text = explain(result, { before, after, mv, c, legalCount, missedMate, ply: input.ply || 0, history: input.history || [] });
  return result;
}

function isTrivialRecapture(fenBefore, mv, prevMove) {
  return !!(prevMove && mv.captured && prevMove.captured && prevMove.to === mv.to);
}

function isSacrifice(fenAfter, after, color, fenBefore, mv) {
  if (!after || !after.lines || !after.lines[0]) return false;
  const pv = after.lines[0].pv;
  const r = followPv(fenAfter, pv, color, 4);
  const before = material(new Chess(fenBefore), color);
  // after opponent reply (ply 1) and our follow-up (ply 2) we are still down >= 2 compared to before our move
  if (r.matAt.length < 2) return false;
  const afterOppReply = r.matAt[0], afterOurNext = r.matAt[1];
  const afterTheir2 = r.matAt[2] !== undefined ? r.matAt[2] : afterOurNext;
  return before - afterOppReply >= 2 && before - afterOurNext >= 2 && before - afterTheir2 >= 2 && mv.piece !== 'p';
}

// ---------- explanations ----------
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

function explain(r, ctx) {
  const { mv, c, before, after } = ctx;
  const parts = [];
  const best = before && before.lines && before.lines[0];
  const opp = r.color === 'w' ? 'b' : 'w';
  const bestSanCz = czSan(r.bestSan || '');
  const afterLine = after && after.lines && after.lines[0];

  // facts about the best move
  let bestGain = null;
  if (best && !['best', 'brilliant', 'great', 'book', 'forced'].includes(r.cls)) {
    bestGain = followPv(r.fenBefore, best.pv, r.color, 5);
  }
  // facts about opponent's punishment after our move
  let punish = null;
  if (afterLine && !c.isGameOver()) punish = followPv(r.fenAfter, afterLine.pv, opp, 5);

  switch (r.cls) {
    case 'book':
      parts.push(pick(['Teoretický tah.', 'Hraješ podle teorie.', 'Známý tah ze zahájení.']) + (r.bookName ? ` ${r.bookName}.` : ''));
      break;
    case 'forced':
      parts.push('Jediný možný tah.');
      break;
    case 'brilliant':
      parts.push(pick(['Brilantní!', 'Úžasný tah!', 'Fantastické!']) + ' ' + `Obětuješ materiál, ale soupeř na to doplatí.`);
      if (afterLine) parts.push(`Hlavní varianta: ${formatLine(r.fenAfter, afterLine.pv, 4)}.`);
      break;
    case 'great':
      parts.push(pick(['Skvělý tah!', 'Výborně nalezeno!', 'Tohle chtělo přesnost!']) + ' Jediný tah, který ' + (r.bestCp > 150 ? 'udrží výhodu.' : r.bestCp > -150 ? 'drží pozici v rovnováze.' : 'tě drží ve hře.'));
      break;
    case 'best':
      parts.push(pick(['Nejlepší tah.', 'Přesně tak!', 'Výborně, nejlepší tah.', 'Tohle by zahrál i velmistr.']));
      break;
    case 'excellent':
      parts.push(pick(['Výborný tah.', 'Velmi dobře.', 'Silný tah.']) + (bestSanCz ? ` Nejlepší byl ${bestSanCz}, ale rozdíl je malý.` : ''));
      break;
    case 'good':
      parts.push(pick(['Dobrý tah.', 'Solidní.', 'V pořádku.']) + (bestSanCz ? ` Trochu lepší bylo ${bestSanCz}.` : ''));
      break;
    case 'inaccuracy':
      parts.push(pick(['Nepřesnost.', 'Tohle není úplně přesné.', 'Šlo to lépe.']));
      break;
    case 'mistake':
      parts.push(pick(['Chyba.', 'Tohle je chyba.', 'Pozor, chyba!']));
      break;
    case 'miss':
      parts.push(pick(['Promarněná šance!', 'Tady jsi něco přehlédl!', 'Škoda, šance utekla!']));
      break;
    case 'blunder':
      parts.push(pick(['Hrubá chyba!', 'Au, to bolí!', 'Tohle je vážná chyba!']));
      break;
  }

  // tactical descriptions of the move itself (for good moves)
  if (['best', 'brilliant', 'great', 'excellent', 'good'].includes(r.cls)) {
    if (c.isCheckmate()) parts.push('Šach mat! 🎉');
    else {
      if (afterLine && afterLine.score.type === 'mate' && Math.sign(afterLine.score.v) === (r.color === 'w' ? 1 : -1)) parts.push(`Vede k matu v ${Math.abs(afterLine.score.v)}.`);
      const fork = forkTargets(c, mv.to, r.color);
      if (fork.length >= 2 && mv.piece !== 'k') parts.push(`Vidlička! ${cap(PIECE_NOM[mv.piece])} napadá ${fork.map(q => PIECE_NAMES[q.type] + ' na ' + q.square).join(' a ')}.`);
      else if (mv.captured) parts.push(`Bereš ${PIECE_NAMES[mv.captured]}.`);
      if (mv.flags.includes('k') || mv.flags.includes('q')) parts.push('Rošáda – král je v bezpečí a věž se zapojí do hry.');
      if (mv.promotion) parts.push(`Proměna pěšce v ${PIECE_NAMES[mv.promotion]}!`);
    }
  }

  // why it's bad
  if (['inaccuracy', 'mistake', 'blunder', 'miss'].includes(r.cls)) {
    let reason = false;
    if (afterLine && afterLine.score.type === 'mate' && Math.sign(afterLine.score.v) === (opp === 'w' ? 1 : -1)) {
      const reply = pvToSan(r.fenAfter, afterLine.pv, 1)[0];
      parts.push(`Umožňuješ soupeři mat v ${Math.abs(afterLine.score.v)} (začíná ${czSan(reply)}).`);
      reason = true;
    } else if (ctx.missedMate && best) {
      parts.push(`Měl jsi mat v ${Math.abs(best.score.v)}! Začínal tahem ${bestSanCz}: ${formatLine(r.fenBefore, best.pv, Math.min(7, Math.abs(best.score.v) * 2 - 1))}.`);
      reason = true;
    } else if (punish && punish.delta >= 2) {
      const reply = pvToSan(r.fenAfter, afterLine.pv, 1)[0];
      const hang = hangingPieces(c, r.color).filter(q => q.square === mv.to);
      if (hang.length && afterLine.pv[0].slice(2, 4) === mv.to) parts.push(`${cap(PIECE_NOM[mv.piece])} na ${mv.to} je nekrytý – soupeř ho vezme tahem ${czSan(reply)}.`);
      else parts.push(`Po ${czSan(reply)} ztratíš ${pieceWord(punish.delta)}.`);
      reason = true;
    }
    if (bestSanCz) {
      if (bestGain && bestGain.mate) parts.push(`Správně bylo ${bestSanCz} s matem.`);
      else if (bestGain && bestGain.delta >= 2 && !reason) parts.push(`${bestSanCz} by získal${bestSanCz.match(/^[a-h]/) ? '' : ''} ${pieceWord(bestGain.delta)}: ${formatLine(r.fenBefore, best.pv, 4)}.`);
      else parts.push(`Lepší bylo ${bestSanCz}` + (best ? ` (${formatLine(r.fenBefore, best.pv, 3)})` : '') + '.');
      reason = true;
    }
    const ev = (cp) => fmtEval({ type: 'cp', v: cp * (r.color === 'w' ? 1 : -1) });
    if (Math.abs(r.bestCp) < 5000 && Math.abs(r.playedCp) < 5000) parts.push(`Hodnocení: ${ev(r.bestCp)} → ${ev(r.playedCp)}.`);
    // opening principles
    parts.push(...principleTips(r, mv, ctx));
  }
  return parts.join(' ');
}

function principleTips(r, mv, ctx) {
  const tips = [];
  const ply = ctx.ply;
  if (ply > 24) return tips;
  if (mv.piece === 'q' && ply < 10) tips.push('💡 Tip: Dámu nevytahuj příliš brzy – soupeř ji bude honit a získá tempo.');
  else if (mv.piece === 'k' && !mv.flags.includes('k') && !mv.flags.includes('q')) tips.push('💡 Tip: Tah králem v zahájení ti bere rošádu. Král patří do bezpečí.');
  else if (mv.piece === 'n' && /^[ah]/.test(mv.to)) tips.push('💡 Tip: „Jezdec na kraji – hanba a ostuda.“ Ve středu kontroluje víc polí.');
  else if (mv.piece === 'p' && /^[afgh]/.test(mv.from) && ply < 12 && mv.piece === 'p' && !mv.captured) tips.push('💡 Tip: V zahájení se soustřeď na centrum (e4, d4, e5, d5) a vývin figur.');
  else {
    const h = ctx.history || [];
    const mine = h.filter((x, i) => (i % 2) === (ply % 2));
    if (mine.some(x => x.to === mv.from) && mv.piece !== 'p' && ply < 16) tips.push('💡 Tip: Netahej v zahájení jednou figurou dvakrát – vyviň nejdřív ostatní.');
  }
  return tips;
}

const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

// Short sentence describing the eval for the coach header.
export function evalSentence(score, color) {
  const cp = scoreToCp(score) * (color === 'w' ? 1 : -1);
  if (score.type === 'mate') return (cp > 0 ? 'Máš vynucený mat!' : 'Soupeř má vynucený mat.');
  if (cp > 500) return 'Máš rozhodující výhodu.';
  if (cp > 200) return 'Máš jasnou výhodu.';
  if (cp > 70) return 'Stojíš o něco lépe.';
  if (cp > -70) return 'Pozice je vyrovnaná.';
  if (cp > -200) return 'Soupeř stojí o něco lépe.';
  if (cp > -500) return 'Soupeř má jasnou výhodu.';
  return 'Soupeř má rozhodující výhodu.';
}

// Hint text without giving away the move.
export function hintText(fen, best) {
  if (!best) return 'Přemýšlej o všech šachách, braních a hrozbách.';
  const c = new Chess(fen);
  const m = uciToMove(c, best.pv[0]);
  if (!m) return '';
  const opts = [];
  if (best.score.type === 'mate' && Math.sign(best.score.v) === (m.color === 'w' ? 1 : -1)) opts.push(`Je tu mat v ${Math.abs(best.score.v)}! Hledej šachy.`);
  if (c.isCheck()) opts.push('Nejlepší tah dává šach.');
  if (m.captured) opts.push(`Něco se dá vzít – podívej se na ${PIECE_NAMES[m.captured]}.`);
  opts.push(`Zkus zahrát ${PIECE_NAMES[m.piece]}.`);
  return opts[0];
}
