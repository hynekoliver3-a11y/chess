// Opening book built from the open-source lichess chess-openings dataset (CC0).
import { Chess } from './vendor/chess.js';

let data = null, byEpd = null, nextMoves = null, loading = null;

export const epdOf = fen => fen.split(' ').slice(0, 4).join(' ');

export function loadOpenings() {
  if (loading) return loading;
  loading = fetch('data/openings.json').then(r => r.json()).then(rows => {
    data = rows.map(([eco, name, uci, epd]) => ({ eco, name, uci: uci.split(' '), epd }));
    byEpd = new Map(); nextMoves = new Map();
    for (const o of data) {
      // keep the shortest / first name for an exact position
      if (!byEpd.has(o.epd) || byEpd.get(o.epd).uci.length > o.uci.length) byEpd.set(o.epd, o);
    }
    // build tree of book continuations
    for (const o of data) {
      const c = new Chess();
      for (const u of o.uci) {
        const e = epdOf(c.fen());
        if (!nextMoves.has(e)) nextMoves.set(e, new Map());
        const m = nextMoves.get(e); m.set(u, (m.get(u) || 0) + 1);
        c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      }
    }
    return data;
  });
  return loading;
}

export function openingAt(fen) { return byEpd ? byEpd.get(epdOf(fen)) || null : null; }

// name of the deepest known opening along a game's list of FENs
export function openingName(fens) {
  if (!byEpd) return null;
  let found = null;
  for (const f of fens) { const o = byEpd.get(epdOf(f)); if (o) found = o; }
  return found;
}

export function isBookPosition(fen) { return !!(byEpd && byEpd.has(epdOf(fen))); }

export function bookMoves(fen) {
  if (!nextMoves) return [];
  const m = nextMoves.get(epdOf(fen));
  return m ? [...m.entries()].map(([uci, w]) => ({ uci, w })) : [];
}

export function allOpenings() { return data || []; }
