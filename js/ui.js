// Reusable UI widgets: eval bar, move list, player bar, eval graph, engine lines.
import { el, fmtEval, czSan, PIECE_VAL } from './util.js';
import { CLASSES, winPct } from './coach.js';
import { scoreToCp } from './engine.js';
import { pvToSan } from './coach.js';
import { parseFenBoard, pieceUrl } from './board.js';

export class EvalBar {
  constructor() {
    this.el = el('div', { class: 'evalbar' });
    this.white = el('div', { class: 'white', style: { height: '50%' } });
    this.lblTop = el('div', { class: 'lbl', style: { top: '4px', color: '#eee' } });
    this.lblBot = el('div', { class: 'lbl', style: { bottom: '4px', color: '#222' } });
    this.el.append(this.white, this.lblTop, this.lblBot);
  }
  set(score, orientation = 'w') {
    this.el.classList.toggle('flipped', orientation === 'b');
    if (!score) return;
    let pct;
    if (score.type === 'mate') pct = score.v > 0 ? 100 : score.v < 0 ? 0 : 50;
    else pct = winPct(score.v);
    pct = Math.max(3, Math.min(97, pct));
    if (score.type === 'mate' && score.v === 0) pct = 50;
    this.white.style.height = pct + '%';
    const txt = fmtEval(score).replace('+', '');
    const whiteAhead = scoreToCp(score) >= 0;
    this.lblTop.textContent = whiteAhead ? '' : txt.replace('-', '');
    this.lblBot.textContent = whiteAhead ? txt : '';
  }
  show(v) { this.el.style.visibility = v ? 'visible' : 'hidden'; }
}

export function clsIcon(cls, size = 'cls-ic') {
  const c = CLASSES[cls]; if (!c) return el('span');
  return el('span', { class: size, style: { background: c.color }, title: c.label }, c.sym);
}

// list of moves; items: {san, cls}
export class MoveList {
  constructor(onSelect) {
    this.onSelect = onSelect;
    this.el = el('div', { class: 'moves' });
    this.items = []; this.cur = -1; this.startNumber = 1; this.startColor = 'w';
  }
  setStart(fen) { const p = fen.split(' '); this.startColor = p[1]; this.startNumber = +p[5] || 1; }
  set(items, cur) { this.items = items; this.cur = cur === undefined ? items.length - 1 : cur; this.render(); }
  setCur(i) { this.cur = i; this.render(); }
  render() {
    const t = el('table');
    let row = null; let n = this.startNumber;
    const offset = this.startColor === 'b' ? 1 : 0;
    for (let k = 0; k < this.items.length + offset; k++) {
      const i = k - offset;
      if (k % 2 === 0) { row = el('tr', {}, el('td', { class: 'n' }, n + '.')); t.append(row); n++; }
      if (i < 0) { row.append(el('td', {}, '…')); continue; }
      const it = this.items[i];
      const c = it.cls && CLASSES[it.cls];
      const span = el('span', { class: 'mv' + (i === this.cur ? ' cur' : ''), onclick: () => this.onSelect && this.onSelect(i) },
        c ? el('span', { class: 'ci', style: { background: c.color } }, c.sym) : null, czSan(it.san));
      row.append(el('td', {}, span));
    }
    this.el.innerHTML = ''; this.el.append(t);
    const cur = this.el.querySelector('.cur');
    if (cur) { const r = cur.getBoundingClientRect(), pr = this.el.getBoundingClientRect(); if (r.bottom > pr.bottom || r.top < pr.top) this.el.scrollTop += r.top - pr.top - 60; }
    else this.el.scrollTop = this.el.scrollHeight;
  }
}

export function avatarEl(avatar, color, cls = 'avatar') {
  const isImg = avatar && /\.(svg|png|jpg|webp)$/.test(avatar);
  return el('div', { class: cls, style: { background: color || 'var(--bg4)' } }, isImg ? el('img', { src: avatar, alt: '', draggable: 'false' }) : (avatar || ''));
}

export function playerBar({ name, elo, avatar, color }) {
  const capturedEl = el('div', { class: 'captured' });
  const clock = el('div', { class: 'clock', style: { display: 'none' } });
  const nameEl = el('span', { class: 'pname' }, name);
  const status = el('span', { class: 'pstatus' });
  const bar = el('div', { class: 'player-bar' },
    avatarEl(avatar || 'img/avatars/player.svg', color),
    el('div', { class: 'pinfo' }, el('div', {}, nameEl, elo ? el('span', { class: 'pelo' }, `(${elo})`) : null, status), capturedEl),
    clock);
  const setThinking = on => { status.innerHTML = on ? '<span class="thinking"><i></i><i></i><i></i></span>' : ''; };
  return { el: bar, capturedEl, clock, nameEl, setThinking };
}

// Show captured pieces for both sides; returns material diff.
export function renderCaptured(fen, topEl, botEl, orientation) {
  const pos = parseFenBoard(fen);
  const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const have = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  let mat = 0;
  for (const p of Object.values(pos)) { if (p.type !== 'k') { have[p.color][p.type]++; mat += (p.color === 'w' ? 1 : -1) * PIECE_VAL[p.type]; } }
  const fill = (elm, col) => {
    const opp = col === 'w' ? 'b' : 'w';
    const frag = document.createDocumentFragment();
    let prev = null;
    for (const t of ['p', 'n', 'b', 'r', 'q']) for (let i = have[opp][t]; i < start[t]; i++) {
      frag.append(el('img', { src: pieceUrl(opp, t), class: prev && prev !== t ? 'gap' : '', alt: '' })); prev = t;
    }
    const adv = col === 'w' ? mat : -mat;
    if (adv > 0) frag.append(el('span', { class: 'adv' }, '+' + adv));
    elm.replaceChildren(frag);
  };
  const bottomColor = orientation;
  fill(botEl, bottomColor); fill(topEl, bottomColor === 'w' ? 'b' : 'w');
}

// Eval graph (SVG). evals: array of score objects (white POV) per position index (0 = start)
export function evalGraph(evals, classes, onClick) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.classList.add('graph'); svg.setAttribute('viewBox', '0 0 1000 100'); svg.setAttribute('preserveAspectRatio', 'none');
  const n = Math.max(1, evals.length - 1);
  const y = s => 100 - (s ? (s.type === 'mate' ? (s.v > 0 ? 100 : 0) : winPct(s.v)) : 50);
  let d = 'M0,100 ';
  evals.forEach((s, i) => { d += `L${(i / n) * 1000},${y(s)} `; });
  d += 'L1000,100 Z';
  const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); path.setAttribute('fill', '#f2f2f2');
  svg.append(path);
  const mid = document.createElementNS(NS, 'line'); mid.setAttribute('x1', 0); mid.setAttribute('x2', 1000); mid.setAttribute('y1', 50); mid.setAttribute('y2', 50); mid.setAttribute('stroke', '#888'); mid.setAttribute('stroke-width', '1'); mid.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(mid);
  (classes || []).forEach((c, i) => {
    if (!['blunder', 'mistake', 'miss', 'brilliant', 'great'].includes(c)) return;
    const cx = ((i + 1) / n) * 1000; const cy = y(evals[i + 1]);
    const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('r', 7);
    dot.setAttribute('fill', CLASSES[c].color); dot.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(dot);
  });
  const cursor = document.createElementNS(NS, 'line'); cursor.setAttribute('y1', 0); cursor.setAttribute('y2', 100); cursor.setAttribute('stroke', '#5b9bd5'); cursor.setAttribute('stroke-width', 2); cursor.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(cursor);
  svg.setCursor = i => { const x = (i / n) * 1000; cursor.setAttribute('x1', x); cursor.setAttribute('x2', x); };
  svg.addEventListener('click', e => { const r = svg.getBoundingClientRect(); onClick && onClick(Math.round((e.clientX - r.left) / r.width * n)); });
  return svg;
}

// Engine lines widget
export function renderLines(container, fen, lines, onClick) {
  container.innerHTML = '';
  if (!lines || !lines.length) { container.append(el('div', { class: 'muted small' }, 'Počítám…')); return; }
  for (const l of lines) {
    const sans = pvToSan(fen, l.pv, 10);
    const cp = scoreToCp(l.score);
    const row = el('div', { class: 'line', onclick: () => onClick && onClick(l) },
      el('span', { class: 'ev ' + (cp >= 0 ? 'w' : 'b') }, fmtEval(l.score)),
      el('span', { class: 'pv' }, numberedLine(fen, sans)));
    container.append(row);
  }
  const d = lines[0].depth;
  container.append(el('div', { class: 'muted small', style: { marginTop: '4px' } }, `Hloubka ${d} · Stockfish 19`));
}

export function numberedLine(fen, sans) {
  const p = fen.split(' '); let n = +p[5] || 1; let white = p[1] === 'w';
  return sans.map((s, i) => { let t = ''; if (white) t = n + '. '; else if (i === 0) t = n + '… '; if (!white) n++; white = !white; return t + czSan(s); }).join(' ');
}
