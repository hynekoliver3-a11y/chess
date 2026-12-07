// Home, game history, statistics and settings.
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { CLASSES, CLASS_ORDER } from '../coach.js';
import { botById } from '../bots.js';
import { el, store, getProfile, saveProfile, getGames, getSettings, saveSettings, toast, modal, confirmBox } from '../util.js';
import { uciToMove } from '../coach.js';
import { avatarEl } from '../ui.js';
import { icon } from '../icons.js';
import { pieceUrl } from '../board.js';
import { sound } from '../util.js';

export function homeView(root) {
  const p = getProfile(); const s = getSettings();
  const games = getGames();
  const unfinished = games.find(g => !g.result && !g.imported);
  const boardBox = el('div', { class: 'hero-board' });
  root.append(el('div', { class: 'hero' },
    el('div', {},
      el('h1', {}, 'Hraj. Trénuj. ', el('span', { style: { color: 'var(--accent)' } }, 'Zlepšuj se.')),
      el('p', { class: 'muted', style: { fontSize: '17px' } }, 'Šachová aplikace zdarma a bez reklam: 14 botů od úplného začátečníka po velmistra, osobní trenér, který hodnotí každý tvůj tah, rozbor partií, úlohy, lekce a zahájení. Všechno běží přímo v tvém prohlížeči.'),
      el('div', { class: 'btn-row', style: { marginTop: '18px' } },
        el('a', { class: 'btn primary big', href: '#/play', html: icon('swords', 22) + '<span>Hrát s trenérem</span>' }),
        el('a', { class: 'btn big', href: '#/puzzles', html: icon('puzzle', 22) + '<span>Řešit úlohy</span>' })),
      el('div', { class: 'stat-row' },
        el('div', { class: 'stat' }, el('span', {}, 'Rating'), el('b', {}, p.rating)),
        el('div', { class: 'stat' }, el('span', {}, 'Úlohy'), el('b', {}, p.puzzleRating)),
        el('div', { class: 'stat' }, el('span', {}, 'Sprint'), el('b', {}, p.rushBest)),
        el('div', { class: 'stat' }, el('span', {}, 'V / R / P'), el('b', {}, `${p.wins}/${p.draws}/${p.losses}`)))),
    boardBox));
  const b = new Board(boardBox, { interactive: false });
  b.setPosition('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', { animate: false });
  b.setArrows([{ from: 'h5', to: 'f7', color: '#4caf50' }]);
  b.setMarks({ h5: { icon: '!!', color: CLASSES.brilliant.color } });

  if (unfinished) root.append(el('div', { class: 'card', style: { maxWidth: '1100px', marginTop: '20px', display: 'flex', alignItems: 'center', gap: '12px' } },
    el('span', {}, `Nedohraná partie proti ${unfinished.botName}.`), el('a', { class: 'btn small', href: '#/review/' + unfinished.id }, 'Rozbor')));

  const tile = (href, ic, bg, title, text) => el('a', { class: 'tile', href }, el('div', { class: 'ti', style: { background: bg }, html: icon(ic, 24) }), el('div', {}, el('h3', {}, title), el('p', {}, text)));
  root.append(el('div', { class: 'tiles' },
    tile('#/play', 'bot', '#81b64c', 'Hrát proti botům', '14 soupeřů s vlastní povahou, od 250 do 3200 Elo.'),
    tile('#/play', 'graduation-cap', '#2f7f8f', 'Trenér', 'Každý tah ohodnocen: brilantní, nejlepší, chyba… s vysvětlením proč.'),
    tile('#/history', 'chart-column', '#4ea1e6', 'Rozbor partie', 'Přesnost, graf hodnocení, klíčové momenty a oprava chyb.'),
    tile('#/puzzles', 'puzzle', '#e0833f', 'Úlohy', 'Taktické úlohy s ratingem a výběrem témat.'),
    tile('#/rush', 'zap', '#e0b03f', 'Úlohový sprint', '3 minuty, 3 chyby. Kolik jich vyřešíš?'),
    tile('#/puzzles?mode=mistakes', 'repeat', '#e0533f', 'Moje chyby', 'Tvoje chyby z partií se mění v úlohy na procvičení.'),
    tile('#/lessons', 'brain', '#9b6ad6', 'Lekce', 'Od pohybu figur po Lucenovu pozici.'),
    tile('#/openings', 'book-open', '#c47a4a', 'Zahájení', 'Přes 3 800 zahájení s trenažérem.'),
    tile('#/analysis', 'microscope', '#6b7a8f', 'Analýza', 'Engine Stockfish 19, import PGN/FEN.')));
}

export function historyView(root) {
  const games = getGames();
  root.append(el('h1', {}, 'Moje partie'));
  if (!games.length) { root.append(el('p', { class: 'muted' }, 'Zatím žádné partie.'), el('a', { class: 'btn primary', href: '#/play' }, 'Zahrát první partii')); return; }
  const t = el('table', { class: 'hist' }, el('tr', {}, el('th', {}, 'Datum'), el('th', {}, 'Soupeř'), el('th', {}, 'Barva'), el('th', {}, 'Výsledek'), el('th', {}, 'Tahů'), el('th', {}, 'Přesnost'), el('th', {}, 'Zahájení'), el('th', {})));
  for (const g of games) {
    const bot = botById(g.bot);
    const res = !g.result ? el('span', { class: 'res-d' }, 'nedohráno') : g.score === 1 ? el('span', { class: 'res-w' }, 'Výhra') : g.score === 0 ? el('span', { class: 'res-l' }, 'Prohra') : el('span', { class: 'res-d' }, 'Remíza');
    const acc = g.review && g.review.acc ? g.review.acc[g.playerColor] : null;
    t.append(el('tr', { onclick: () => location.hash = '#/review/' + g.id },
      el('td', {}, new Date(g.date).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })),
      el('td', {}, el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, avatarEl(bot.avatar, bot.color, 'avatar sm'), `${g.botName} (${g.botElo})`)),
      el('td', {}, el('img', { src: pieceUrl(g.playerColor, 'k'), style: { width: '24px', height: '24px', display: 'block' } })),
      el('td', {}, res, g.ratingDelta ? el('span', { class: 'muted small' }, ` ${g.ratingDelta > 0 ? '+' : ''}${g.ratingDelta}`) : null),
      el('td', {}, Math.ceil(g.moves.length / 2)),
      el('td', {}, acc != null ? acc + ' %' : el('span', { class: 'muted' }, '–')),
      el('td', { class: 'muted small' }, g.opening || ''),
      el('td', {}, el('button', { class: 'btn small ghost', onclick: e => { e.stopPropagation(); exportPgn(g); } }, 'PGN'))));
  }
  root.append(t);
}

function exportPgn(g) {
  const c = new Chess(g.startFen);
  const me = getSettings().name; const bot = `${g.botName} (bot ${g.botElo})`;
  c.setHeader('Event', 'Šachový trenér'); c.setHeader('Date', new Date(g.date).toISOString().slice(0, 10).replace(/-/g, '.'));
  c.setHeader('White', g.playerColor === 'w' ? me : bot); c.setHeader('Black', g.playerColor === 'b' ? me : bot);
  c.setHeader('Result', g.result || '*');
  if (g.startFen !== new Chess().fen()) { c.setHeader('SetUp', '1'); c.setHeader('FEN', g.startFen); }
  for (const m of g.moves) uciToMove(c, m.uci);
  const pgn = c.pgn();
  const ta = el('textarea', { style: { minHeight: '220px' } }, pgn);
  const m = modal(el('div', {}, el('h2', {}, 'PGN'), ta, el('div', { class: 'btn-row', style: { marginTop: '10px' } },
    el('button', { class: 'btn primary', onclick: () => { navigator.clipboard.writeText(pgn); toast('Zkopírováno'); } }, 'Kopírovat'),
    el('button', { class: 'btn', onclick: () => m.close() }, 'Zavřít'))), { wide: true });
}

export function profileView(root) {
  const p = getProfile(); const games = getGames().filter(g => g.result);
  root.append(el('h1', {}, 'Statistiky'));
  const avgAcc = p.accHistory.length ? Math.round(p.accHistory.reduce((a, b) => a + (b.acc || 0), 0) / p.accHistory.length * 10) / 10 : null;
  root.append(el('div', { class: 'stat-row' },
    el('div', { class: 'stat' }, el('span', {}, 'Rating partií'), el('b', {}, p.rating), el('span', {}, `${p.ratingGames} hodnocených`)),
    el('div', { class: 'stat' }, el('span', {}, 'Rating úloh'), el('b', {}, p.puzzleRating), el('span', {}, `${p.puzzlesSolved} vyřešeno`)),
    el('div', { class: 'stat' }, el('span', {}, 'Rekord sprintu'), el('b', {}, p.rushBest)),
    el('div', { class: 'stat' }, el('span', {}, 'Výhry / Remízy / Prohry'), el('b', {}, `${p.wins} / ${p.draws} / ${p.losses}`)),
    el('div', { class: 'stat' }, el('span', {}, 'Průměrná přesnost'), el('b', {}, avgAcc != null ? avgAcc + ' %' : '–')),
    el('div', { class: 'stat' }, el('span', {}, 'Lekce'), el('b', {}, Object.keys(p.lessonsDone).length + ' / 13'))));

  // accuracy trend
  if (p.accHistory.length >= 2) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 600 160'); svg.style.width = '100%'; svg.style.maxWidth = '700px'; svg.style.background = 'var(--bg2)'; svg.style.borderRadius = '10px';
    const pts = p.accHistory.slice(-30); const n = pts.length - 1;
    const d = pts.map((x, i) => `${i ? 'L' : 'M'}${20 + i / n * 560},${150 - (x.acc || 0) * 1.4}`).join(' ');
    for (const v of [50, 75, 100]) { const l = document.createElementNS(NS, 'line'); l.setAttribute('x1', 20); l.setAttribute('x2', 580); l.setAttribute('y1', 150 - v * 1.4); l.setAttribute('y2', 150 - v * 1.4); l.setAttribute('stroke', '#3a3f48'); svg.append(l); const t = document.createElementNS(NS, 'text'); t.setAttribute('x', 2); t.setAttribute('y', 154 - v * 1.4); t.setAttribute('fill', '#888'); t.setAttribute('font-size', 10); t.textContent = v; svg.append(t); }
    const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); path.setAttribute('fill', 'none'); path.setAttribute('stroke', '#6fbf4a'); path.setAttribute('stroke-width', 3);
    svg.append(path);
    root.append(el('h2', { style: { marginTop: '24px' } }, 'Vývoj přesnosti'), svg);
  }
  // classification totals
  const tot = CLASS_ORDER.reduce((a, k) => a + (p.classTotals[k] || 0), 0);
  if (tot) {
    const chart = el('div', { class: 'bar-chart', style: { maxWidth: '700px' } });
    const max = Math.max(...CLASS_ORDER.map(k => p.classTotals[k] || 0));
    for (const k of CLASS_ORDER) {
      const v = p.classTotals[k] || 0;
      chart.append(el('div', { class: 'row' }, el('span', {}, CLASSES[k].label), el('div', {}, el('div', { class: 'bar', style: { width: (v / max * 100) + '%', background: CLASSES[k].color } })), el('span', {}, v)));
    }
    root.append(el('h2', { style: { marginTop: '24px' } }, 'Moje tahy podle hodnocení trenéra'), chart);
    const bad = (p.classTotals.blunder || 0) / tot * 100;
    root.append(el('p', { class: 'muted' }, bad > 5 ? `Hrubé chyby tvoří ${bad.toFixed(1)} % tvých tahů. Před každým tahem se zeptej: „Co mi soupeř hrozí? Není moje figura nekrytá?“ Pomůže i sekce Moje chyby.` : 'Málo hrubých chyb – výborně! Zkus silnější boty.'));
  }
  // bots beaten
  const beaten = Object.keys(p.beatenBots);
  root.append(el('h2', { style: { marginTop: '24px' } }, 'Poražení boti'), el('p', {}, beaten.length ? el('div', { class: 'chips' }, ...beaten.map(id => { const b = botById(id); return el('span', { class: 'chip' }, avatarEl(b.avatar, b.color, 'avatar xs'), b.name); })) : el('span', { class: 'muted' }, 'Zatím nikdo. Začni Pepíkem!')));
  if (!games.length && !tot) root.append(el('p', { class: 'muted' }, 'Zahraj pár partií a udělej rozbor – statistiky se začnou plnit.'));
}

export function settingsView(root) {
  const s = getSettings();
  const save = () => saveSettings(s);
  root.append(el('h1', {}, 'Nastavení'));
  const themes = [['green', 'Zelená', '#ebecd0', '#739552'], ['brown', 'Hnědá', '#f0d9b5', '#b58863'], ['blue', 'Modrá', '#dee3e6', '#8ca2ad'], ['purple', 'Fialová', '#efe9f7', '#8877b7'], ['wood', 'Dřevo', '#ecd3a5', '#a87747'], ['ice', 'Led', '#e4eef3', '#7a9db2']];
  const sets = [['cardinal', 'Cardinal'], ['staunty', 'Staunty'], ['california', 'California'], ['merida', 'Merida'], ['chessnut', 'Chessnut'], ['fresca', 'Fresca'], ['cburnett', 'Klasické']];
  const preview = el('div', { style: { width: '100%', maxWidth: '340px' } });
  const sw = el('div', { class: 'swatches' });
  const drawSw = () => { sw.replaceChildren(...themes.map(([k, name, l, d]) => el('button', { class: 'swatch' + (s.boardTheme === k ? ' on' : ''), title: name, onclick: () => { s.boardTheme = k; save(); drawSw(); } },
    el('div', { style: { background: l } }), el('div', { style: { background: d } }), el('div', { style: { background: d } }), el('div', { style: { background: l } })))); };
  drawSw();
  const ps = el('div', { class: 'piece-sets' });
  const drawPs = () => { ps.replaceChildren(...sets.map(([k, name]) => el('button', { class: 'pset' + (s.pieceSet === k ? ' on' : ''), onclick: () => { s.pieceSet = k; save(); drawPs(); b.refreshPieceSet(); } },
    el('div', { class: 'pv' }, ...['wK', 'wN', 'bQ'].map(p => el('img', { src: pieceUrl(p[0], p[1], k), alt: '' }))), name))); };
  drawPs();
  const row = (label, sub, control) => el('div', { class: 'set-row' }, el('div', { class: 'lbl' }, label, sub ? el('small', {}, sub) : null), control);
  const tog = (key, onChange) => el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: s[key], onchange: e => { s[key] = e.target.checked; save(); onChange && onChange(); } }));
  root.append(el('div', { style: { display: 'grid', gap: '16px', maxWidth: '760px' } },
    el('div', { class: 'card' }, el('div', { class: 'section-title' }, 'Šachovnice a figury'),
      el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '18px', alignItems: 'start' } },
        preview,
        el('div', { style: { display: 'grid', gap: '14px' } }, el('div', {}, el('div', { class: 'muted small', style: { marginBottom: '8px' } }, 'Barva šachovnice'), sw), el('div', {}, el('div', { class: 'muted small', style: { marginBottom: '8px' } }, 'Sada figur'), ps))),
      row('Souřadnice', null, tog('coords', () => b.refreshPieceSet())),
      row('Animace tahů', null, tog('animation')),
      row('Ukazovat možné tahy', 'Tečky na polích, kam může vybraná figura táhnout', tog('showLegal'))),
    el('div', { class: 'card' }, el('div', { class: 'section-title' }, 'Hra'),
      row('Předtahy (premove)', 'Zahraj tah dopředu, zatímco soupeř přemýšlí. Pravým klikem nebo klikem mimo je zrušíš.', tog('premoves')),
      row('Automaticky proměňovat v dámu', null, tog('autoQueen')),
      row('Ukazatel hodnocení', 'Při hře s trenérem', tog('showEvalBar')),
      row('Zvuky', null, tog('sound')),
      row('Hlasitost', null, el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.volume, style: { maxWidth: '180px' }, onchange: e => { s.volume = +e.target.value; save(); sound('move'); } }))),
    el('div', { class: 'card' }, el('div', { class: 'section-title' }, 'Profil a data'),
      row('Tvoje jméno', null, el('input', { type: 'text', value: s.name, style: { maxWidth: '220px' }, onchange: e => { s.name = e.target.value || 'Hráč'; save(); } })),
      el('div', { class: 'btn-row', style: { marginTop: '12px' } },
        el('button', { class: 'btn', onclick: () => backup(), html: icon('download', 18) + '<span>Záloha dat</span>' }),
        el('button', { class: 'btn', onclick: () => restore(), html: icon('upload', 18) + '<span>Obnovit zálohu</span>' }),
        el('button', { class: 'btn danger', onclick: async () => { if (await confirmBox('Opravdu smazat všechna data (partie, ratingy, statistiky)?', 'Smazat', true)) { for (const k of Object.keys(localStorage)) if (k.startsWith('sachy.')) localStorage.removeItem(k); toast('Smazáno'); location.hash = '#/'; } }, html: icon('trash-2', 18) + '<span>Smazat data</span>' }))),
    el('p', { class: 'muted small' }, 'Data se ukládají jen v tvém prohlížeči. Žádný účet, žádný server, žádné reklamy. Engine Stockfish 19 (GPLv3). Licence figur, avatarů a ikon jsou v README.')));
  const b = new Board(preview, { interactive: false }); b.setPosition('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', { animate: false, lastMove: ['b8', 'c6'] });

  function backup() {
    const data = {}; for (const k of Object.keys(localStorage)) if (k.startsWith('sachy.')) data[k] = localStorage.getItem(k);
    const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })), download: 'sachovy-trener-zaloha.json' }); a.click();
  }
  function restore() {
    const inp = el('input', { type: 'file', accept: '.json', onchange: async () => {
      try { const d = JSON.parse(await inp.files[0].text()); for (const [k, v] of Object.entries(d)) if (k.startsWith('sachy.')) localStorage.setItem(k, v); toast('Obnoveno'); location.reload(); } catch { toast('Neplatný soubor'); }
    } }); inp.click();
  }
}
