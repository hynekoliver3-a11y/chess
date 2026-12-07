// Bot opponents with different strength and personality.
import { Chess } from './vendor/chess.js';
import { scoreToCp } from './engine.js';
import { bookMoves } from './openings.js';

export const BOTS = [
  { id: 'pepik', name: 'Pepík', elo: 250, avatar: 'img/avatars/pepik.svg', color: '#f6d365', style: 'random', bio: 'Šachy hraje teprve týden. Figurky mu občas utečou samy.', temp: 500, blunder: 0.3, depth: 1, book: 2,
    lines: { hi: 'Ahoj! Já umím pohnout všema figurkama! 😄', good: 'Jů, to jsem netušil!', lost: 'Příště tě porazím!', won: 'Já vyhrál?! Jupí!' } },
  { id: 'bara', name: 'Bára', elo: 400, avatar: 'img/avatars/bara.svg', color: '#ff9a62', style: 'aggressive', bio: 'Miluje braní figur. Co se dá sebrat, to sebere.', temp: 300, blunder: 0.18, depth: 1, book: 4,
    lines: { hi: 'Doufám, že máš hodně figurek na sebrání!', good: 'Tu si beru!', lost: 'Dobrá hra, gratuluju!', won: 'Hehe, tak to vyšlo!' } },
  { id: 'honza', name: 'Honza', elo: 600, avatar: 'img/avatars/honza.svg', color: '#7fb3d5', style: 'normal', bio: 'Hraje s kamarády o přestávkách. Zná pár triků.', temp: 180, blunder: 0.1, depth: 2, book: 6,
    lines: { hi: 'Čau, dáme partičku?', good: 'Tohle jsem viděl na YouTube!', lost: 'Ty jo, jsi dobrý.', won: 'GG! Zkus to znovu.' } },
  { id: 'klara', name: 'Klára', elo: 800, avatar: 'img/avatars/klara.svg', color: '#f5a3c7', style: 'defensive', bio: 'Opatrná hráčka, nerada riskuje. Pozor na její pasti.', temp: 120, blunder: 0.06, depth: 3, book: 8,
    lines: { hi: 'Ahoj, hodně štěstí!', good: 'Tady jsi asi něco přehlédl…', lost: 'Zasloužená výhra.', won: 'Díky za hru!' } },
  { id: 'tomas', name: 'Tomáš', elo: 1000, avatar: 'img/avatars/tomas.svg', color: '#9b59b6', style: 'aggressive', bio: 'Útočný hráč z klubu. Rád obětuje pěšce za iniciativu.', temp: 80, blunder: 0.035, depth: 4, book: 10,
    lines: { hi: 'Jdeme na to! Útok je nejlepší obrana.', good: 'Teď jde do tuhého!', lost: 'Klobouk dolů.', won: 'Útok vyšel!' } },
  { id: 'eliska', name: 'Eliška', elo: 1200, avatar: 'img/avatars/eliska.svg', color: '#48c9b0', style: 'normal', bio: 'Studentka, která zná teorii zahájení lépe než ty.', temp: 55, blunder: 0.02, depth: 5, book: 14,
    lines: { hi: 'Uvidíme, jak znáš teorii.', good: 'Tohle je přesně podle knihy.', lost: 'Výborně zahráno.', won: 'Teorie se vyplácí!' } },
  { id: 'radek', name: 'Radek', elo: 1400, avatar: 'img/avatars/radek.svg', color: '#e67e22', style: 'normal', uciElo: 1400, bio: 'Klubový hráč s pevnými nervy. Chyby neodpouští.', movetime: 400, book: 14,
    lines: { hi: 'Dobrý den. Hraju na výhru.', good: 'Hm, zajímavé.', lost: 'Dobrá partie, gratuluji.', won: 'Možná příště.' } },
  { id: 'veronika', name: 'Veronika', elo: 1600, avatar: 'img/avatars/veronika.svg', color: '#5dade2', style: 'normal', uciElo: 1600, bio: 'Turnajová hráčka. Výborná v koncovkách.', movetime: 500, book: 16,
    lines: { hi: 'Ahoj, ať vyhraje lepší!', good: 'Koncovka bude moje.', lost: 'Skvělá hra!', won: 'Koncovky se vyplatí trénovat.' } },
  { id: 'ondrej', name: 'Ondřej', elo: 1800, avatar: 'img/avatars/ondrej.svg', color: '#2e86c1', style: 'normal', uciElo: 1800, bio: 'Kandidát mistra. Počítá varianty jako stroj.', movetime: 600, book: 18,
    lines: { hi: 'Připrav se na dlouhou partii.', good: 'To jsem propočítal.', lost: 'Působivé.', won: 'Dobrý pokus.' } },
  { id: 'karel', name: 'Mistr Karel', elo: 2000, avatar: 'img/avatars/karel.svg', color: '#34495e', style: 'normal', uciElo: 2000, bio: 'Mistr FIDE ve výslužbě. Hrál ještě proti legendám.', movetime: 700, book: 20,
    lines: { hi: 'Mladý příteli, ukažte, co umíte.', good: 'Klasický motiv.', lost: 'Výborně! To se mi dlouho nestalo.', won: 'Trpělivost je ctnost.' } },
  { id: 'petra', name: 'Velmistryně Petra', elo: 2300, avatar: 'img/avatars/petra.svg', color: '#c0392b', style: 'normal', uciElo: 2300, bio: 'Velmistryně. Hraje přesně a bez slitování.', movetime: 900, book: 22,
    lines: { hi: 'Hodně štěstí. Budeš ho potřebovat.', good: 'Přesně podle plánu.', lost: 'Zasloužená výhra. Respekt.', won: 'Dobrá snaha.' } },
  { id: 'doktor', name: 'Doktor Šach', elo: 2600, avatar: 'img/avatars/doktor.svg', color: '#6c3483', style: 'normal', uciElo: 2600, bio: 'Tajemný profesor. Nikdo ho ještě neviděl prohrát.', movetime: 1000, book: 24,
    lines: { hi: 'Diagnóza: brzy mat.', good: 'Zajímavý symptom…', lost: 'Nemožné!', won: 'Pacient nepřežil.' } },
  { id: 'turbo', name: 'Robot Turbo', elo: 2900, avatar: 'img/avatars/turbo.svg', color: '#7f8c8d', style: 'normal', uciElo: 2900, bio: 'Šachový robot. Bip bup. Nedělá chyby.', movetime: 1200, book: 24,
    lines: { hi: 'BIP. ZAHAJUJI PARTII.', good: 'VÝPOČET DOKONČEN.', lost: 'CHYBA SYSTÉMU…', won: 'VÍTĚZSTVÍ. BIP.' } },
  { id: 'max', name: 'Engine MAX', elo: 3200, avatar: 'img/avatars/max.svg', color: '#111', style: 'normal', full: true, bio: 'Plná síla enginu Stockfish. Prakticky neporazitelný.', movetime: 1500, book: 24,
    lines: { hi: '…', good: '…', lost: 'Gratuluji, to je zázrak.', won: '1-0.' } },
];

export const BOT_GROUPS = [
  { name: 'Začátečníci', ids: ['pepik', 'bara', 'honza', 'klara'] },
  { name: 'Mírně pokročilí', ids: ['tomas', 'eliska', 'radek'] },
  { name: 'Pokročilí', ids: ['veronika', 'ondrej', 'karel'] },
  { name: 'Mistři', ids: ['petra', 'doktor'] },
  { name: 'Enginy', ids: ['turbo', 'max'] },
];

export const botById = id => BOTS.find(b => b.id === id) || BOTS[3];

// Pick a move for the bot. Returns UCI string.
export async function botMove(engine, fen, bot, ply) {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (!legal.length) return null;
  const toUci = m => m.from + m.to + (m.promotion || '');

  // Opening book for variety
  if (ply < (bot.book || 0)) {
    const bm = bookMoves(fen);
    if (bm.length && Math.random() < 0.92) {
      const total = bm.reduce((a, b) => a + b.w, 0); let r = Math.random() * total;
      for (const m of bm) { r -= m.w; if (r <= 0) return m.uci; }
      return bm[0].uci;
    }
  }

  // Strong bots: Stockfish strength limiter
  if (bot.uciElo || bot.full) {
    await engine.setOptions(bot.full
      ? { UCI_LimitStrength: 'false', 'Skill Level': 20 }
      : { UCI_LimitStrength: 'true', UCI_Elo: Math.max(1320, Math.min(3190, bot.uciElo)) });
    const r = await engine.analyse(fen, { movetime: bot.movetime || 500, multipv: 1 });
    return r.bestmove && r.bestmove !== '(none)' ? r.bestmove : toUci(legal[0]);
  }

  // Weak bots: random blunder or softmax over multipv candidates
  if (Math.random() < bot.blunder) {
    // prefer "natural-looking" random moves: captures / center moves a bit more often
    const weighted = legal.map(m => ({ m, w: 1 + (m.captured ? 2 : 0) + (/[de][45]/.test(m.to) ? 1 : 0) }));
    const tot = weighted.reduce((a, b) => a + b.w, 0); let r = Math.random() * tot;
    for (const x of weighted) { r -= x.w; if (r <= 0) return toUci(x.m); }
  }
  await engine.setOptions({ UCI_LimitStrength: 'false', 'Skill Level': 20 });
  const multipv = Math.min(10, legal.length);
  const r = await engine.analyse(fen, { depth: bot.depth || 3, multipv });
  const lines = r.lines.filter(l => l && l.pv && l.pv.length);
  if (!lines.length) return r.bestmove || toUci(legal[0]);
  const sign = chess.turn() === 'w' ? 1 : -1;
  const best = Math.max(...lines.map(l => sign * scoreToCp(l.score)));
  const cands = lines.map(l => {
    const cp = sign * scoreToCp(l.score);
    let loss = Math.min(1500, best - cp);
    const mv = legal.find(m => toUci(m) === l.pv[0]);
    if (bot.style === 'aggressive' && mv && (mv.captured || mv.san.includes('+'))) loss -= 40;
    if (bot.style === 'defensive' && mv && mv.piece === 'p' && !mv.captured) loss -= 15;
    return { uci: l.pv[0], w: Math.exp(-Math.max(0, loss) / bot.temp) };
  });
  const tot = cands.reduce((a, b) => a + b.w, 0); let x = Math.random() * tot;
  for (const cnd of cands) { x -= cnd.w; if (x <= 0) return cnd.uci; }
  return cands[0].uci;
}

// Bot decides on a draw offer
export function botAcceptsDraw(evalCpForBot, ply) {
  return ply > 40 && Math.abs(evalCpForBot) < 60 || evalCpForBot < -250;
}
