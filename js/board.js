// Interactive chessboard: drag & drop, click-to-move, arrows, highlights, badges.
import { el, getSettings } from './util.js';

const FILES = 'abcdefgh';
const PIECE_IMG = (color, type) => `img/pieces/${color}${type.toUpperCase()}.svg`;

export function parseFenBoard(fen) {
  const map = {};
  const rows = fen.split(' ')[0].split('/');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) f += +ch;
      else { map[FILES[f] + (8 - r)] = { color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() }; f++; }
    }
  }
  return map;
}

export class Board {
  constructor(container, opts = {}) {
    this.opts = Object.assign({ orientation: 'w', movable: () => null, legalDests: () => [], onMove: null, interactive: true }, opts);
    this.orientation = this.opts.orientation;
    this.pieces = {}; // square -> element
    this.position = {};
    this.selected = null;
    this.lastMove = null;
    this.checkSq = null;
    this.arrows = []; this.userArrows = []; this.userCircles = [];
    this.marks = {}; this.hintSq = null; this.squareColors = {};

    this.root = el('div', { class: 'board-wrap' });
    this.el = el('div', { class: 'board' });
    this.sqLayer = el('div', { class: 'sq-layer' });
    this.pieceLayer = el('div', { class: 'piece-layer' });
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '0 0 8 8'); this.svg.classList.add('arrow-layer');
    this.badgeLayer = el('div', { class: 'badge-layer' });
    this.el.append(this.sqLayer, this.pieceLayer, this.svg, this.badgeLayer);
    this.root.append(this.el);
    container.append(this.root);

    this.squares = {};
    for (let i = 0; i < 64; i++) {
      const s = el('div', { class: 'sq' });
      this.sqLayer.append(s);
    }
    this._layoutSquares();
    this._bindEvents();
  }

  // ---------- geometry ----------
  _xy(sq) {
    const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
    return this.orientation === 'w' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
  }
  _sqAt(x, y) {
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return this.orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  }
  _eventSq(e) {
    const r = this.el.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
    return this._sqAt(x, y);
  }

  _layoutSquares() {
    const coords = getSettings().coords;
    const kids = this.sqLayer.children;
    this.squares = {};
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const sq = this._sqAt(x, y); const d = kids[y * 8 + x];
      d.className = 'sq ' + (((x + y) % 2) ? 'dark' : 'light');
      d.dataset.sq = sq; d.innerHTML = '';
      if (coords) {
        if (x === 0) d.append(el('span', { class: 'coord rank' }, sq[1]));
        if (y === 7) d.append(el('span', { class: 'coord file' }, sq[0]));
      }
      this.squares[sq] = d;
    }
  }

  setOrientation(o) {
    if (o === this.orientation) return;
    this.orientation = o; this._layoutSquares();
    for (const [sq, p] of Object.entries(this.pieces)) this._place(p, sq, false);
    this._renderHighlights(); this._renderArrows(); this._renderBadges();
  }
  flip() { this.setOrientation(this.orientation === 'w' ? 'b' : 'w'); }

  _place(elm, sq, animate = true) {
    const { x, y } = this._xy(sq);
    if (!animate || !getSettings().animation) elm.classList.add('noanim'); else elm.classList.remove('noanim');
    elm.style.left = x * 12.5 + '%'; elm.style.top = y * 12.5 + '%';
    if (!animate) { void elm.offsetWidth; elm.classList.remove('noanim'); }
  }

  // ---------- position ----------
  setPosition(fen, { lastMove = null, check = null, animate = true } = {}) {
    const next = parseFenBoard(fen);
    const old = this.pieces; const newEls = {};
    const unmatchedOld = {};
    for (const [sq, elm] of Object.entries(old)) {
      const np = next[sq];
      if (np && elm.dataset.p === np.color + np.type) newEls[sq] = elm;
      else unmatchedOld[sq] = elm;
    }
    for (const [sq, p] of Object.entries(next)) {
      if (newEls[sq]) continue;
      const key = p.color + p.type;
      // find an old element of same piece to slide in (prefer lastMove.from)
      let fromSq = null;
      if (lastMove && unmatchedOld[lastMove[0]] && unmatchedOld[lastMove[0]].dataset.p === key) fromSq = lastMove[0];
      else if (animate) {
        let best = 99;
        for (const [osq, oel] of Object.entries(unmatchedOld)) {
          if (oel.dataset.p !== key) continue;
          const d = Math.abs(FILES.indexOf(osq[0]) - FILES.indexOf(sq[0])) + Math.abs(+osq[1] - +sq[1]);
          if (d < best && d <= 3) { best = d; fromSq = osq; }
        }
      }
      if (fromSq) {
        const e = unmatchedOld[fromSq]; delete unmatchedOld[fromSq];
        newEls[sq] = e; this._place(e, sq, animate);
      } else {
        const e = el('div', { class: 'piece', 'data-p': key, style: { backgroundImage: `url(${PIECE_IMG(p.color, p.type)})` } });
        this._place(e, sq, false); this.pieceLayer.append(e); newEls[sq] = e;
      }
    }
    for (const e of Object.values(unmatchedOld)) {
      e.classList.add('fade'); setTimeout(() => e.remove(), 150);
    }
    this.pieces = newEls; this.position = next;
    this.lastMove = lastMove; this.checkSq = check;
    this.selected = null;
    this._renderHighlights();
  }

  setArrows(arrows) { this.arrows = arrows || []; this._renderArrows(); }
  setMarks(marks) { this.marks = marks || {}; this._renderBadges(); }
  setHint(sq) { this.hintSq = sq; this._renderHighlights(); }
  setSquareColors(map) { this.squareColors = map || {}; this._renderHighlights(); }
  clearUserDrawings() { this.userArrows = []; this.userCircles = []; this._renderArrows(); }

  _renderHighlights() {
    for (const [sq, d] of Object.entries(this.squares)) {
      d.classList.remove('last', 'sel', 'check', 'hint', 'dest', 'dest-cap', 'ok', 'bad');
      const c = this.squareColors[sq]; if (c) d.classList.add(c);
    }
    if (this.lastMove) for (const s of this.lastMove) this.squares[s] && this.squares[s].classList.add('last');
    if (this.checkSq) this.squares[this.checkSq].classList.add('check');
    if (this.hintSq) this.squares[this.hintSq].classList.add('hint');
    if (this.selected) {
      this.squares[this.selected].classList.add('sel');
      for (const d of this.opts.legalDests(this.selected)) this.squares[d].classList.add(this.position[d] ? 'dest-cap' : 'dest');
    }
  }

  _renderArrows() {
    const NS = 'http://www.w3.org/2000/svg';
    this.svg.innerHTML = '';
    const defs = document.createElementNS(NS, 'defs'); this.svg.append(defs);
    const colors = {};
    const all = [...this.arrows, ...this.userArrows.map(a => ({ ...a, color: a.color || '#f0a020' }))];
    for (const a of all) {
      const col = a.color || '#15781b';
      if (!colors[col]) {
        const id = 'ah' + Object.keys(colors).length + Math.random().toString(36).slice(2, 6);
        colors[col] = id;
        const m = document.createElementNS(NS, 'marker');
        m.setAttribute('id', id); m.setAttribute('orient', 'auto'); m.setAttribute('markerWidth', '4'); m.setAttribute('markerHeight', '4');
        m.setAttribute('refX', '2.05'); m.setAttribute('refY', '2'); m.setAttribute('markerUnits', 'strokeWidth');
        const path = document.createElementNS(NS, 'path'); path.setAttribute('d', 'M0,0 V4 L3,2 Z'); path.setAttribute('fill', col);
        m.append(path); defs.append(m);
      }
      const p1 = this._xy(a.from), p2 = this._xy(a.to);
      const x1 = p1.x + 0.5, y1 = p1.y + 0.5, x2 = p2.x + 0.5, y2 = p2.y + 0.5;
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
      const ex = x2 - dx / len * 0.32, ey = y2 - dy / len * 0.32;
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', x1); line.setAttribute('y1', y1); line.setAttribute('x2', ex); line.setAttribute('y2', ey);
      line.setAttribute('stroke', col); line.setAttribute('stroke-width', a.width || 0.16); line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('marker-end', `url(#${colors[col]})`); line.setAttribute('opacity', a.opacity || 0.8);
      this.svg.append(line);
    }
    for (const c of this.userCircles) {
      const p = this._xy(c.sq);
      const circ = document.createElementNS(NS, 'circle');
      circ.setAttribute('cx', p.x + 0.5); circ.setAttribute('cy', p.y + 0.5); circ.setAttribute('r', 0.45);
      circ.setAttribute('fill', 'none'); circ.setAttribute('stroke', c.color || '#f0a020'); circ.setAttribute('stroke-width', 0.07); circ.setAttribute('opacity', 0.85);
      this.svg.append(circ);
    }
  }

  _renderBadges() {
    this.badgeLayer.innerHTML = '';
    for (const [sq, m] of Object.entries(this.marks)) {
      const { x, y } = this._xy(sq);
      const b = el('div', { class: 'sq-badge', style: { left: x === 7 ? `calc(${(x + 1) * 12.5}% - 5.4%)` : `calc(${(x + 1) * 12.5}% - 3.2%)`, top: y === 0 ? '0.3%' : `calc(${y * 12.5}% - 1.8%)`, background: m.color }, title: m.title || '' }, m.icon);
      this.badgeLayer.append(b);
    }
  }

  // ---------- interaction ----------
  _bindEvents() {
    this.el.addEventListener('contextmenu', e => e.preventDefault());
    this.el.addEventListener('pointerdown', e => this._down(e));
    window.addEventListener('pointermove', e => this._moveDrag(e));
    window.addEventListener('pointerup', e => this._up(e));
  }

  _canMove(sq) {
    const p = this.position[sq]; const col = this.opts.movable();
    return this.opts.interactive && p && col && (col === 'both' || p.color === col);
  }

  _down(e) {
    const sq = this._eventSq(e); if (!sq) return;
    if (e.button === 2) { this.rightStart = sq; return; }
    if (e.button !== 0) return;
    if (this.userArrows.length || this.userCircles.length) this.clearUserDrawings();
    // click-to-move onto destination
    if (this.selected && this.selected !== sq && this.opts.legalDests(this.selected).includes(sq)) {
      this._tryMove(this.selected, sq); return;
    }
    if (this._canMove(sq)) {
      e.preventDefault();
      const wasSelected = this.selected === sq;
      this.selected = sq; this._renderHighlights();
      const pe = this.pieces[sq];
      const r = this.el.getBoundingClientRect();
      this.drag = { from: sq, el: pe, size: r.width / 8, startX: e.clientX, startY: e.clientY, moved: false, wasSelected };
      pe.classList.add('dragging', 'noanim');
      this._dragTo(e);
    } else {
      this.selected = null; this._renderHighlights();
    }
  }

  _dragTo(e) {
    const d = this.drag; if (!d) return;
    const r = this.el.getBoundingClientRect();
    const { x, y } = this._xy(d.from);
    const px = e.clientX - r.left - (x + 0.5) * d.size, py = e.clientY - r.top - (y + 0.5) * d.size;
    d.el.style.transform = `translate(${px}px, ${py}px) scale(1.1)`;
    // hover highlight
    const sq = this._eventSq(e);
    if (this.hoverSq !== sq) {
      if (this.hoverSq && this.squares[this.hoverSq]) this.squares[this.hoverSq].classList.remove('hover');
      this.hoverSq = sq; if (sq && this.squares[sq]) this.squares[sq].classList.add('hover');
    }
  }

  _moveDrag(e) {
    if (!this.drag) return;
    if (Math.abs(e.clientX - this.drag.startX) + Math.abs(e.clientY - this.drag.startY) > 4) this.drag.moved = true;
    this._dragTo(e);
  }

  _endDrag() {
    const d = this.drag; if (!d) return;
    d.el.classList.remove('dragging'); d.el.style.transform = '';
    if (this.hoverSq && this.squares[this.hoverSq]) this.squares[this.hoverSq].classList.remove('hover');
    this.hoverSq = null; this.drag = null;
    requestAnimationFrame(() => d.el.classList.remove('noanim'));
  }

  _up(e) {
    if (e.button === 2 && this.rightStart) {
      const to = this._eventSq(e); const from = this.rightStart; this.rightStart = null;
      if (!to) return;
      if (to === from) {
        const i = this.userCircles.findIndex(c => c.sq === to);
        if (i >= 0) this.userCircles.splice(i, 1); else this.userCircles.push({ sq: to });
      } else {
        const i = this.userArrows.findIndex(a => a.from === from && a.to === to);
        if (i >= 0) this.userArrows.splice(i, 1); else this.userArrows.push({ from, to });
      }
      this._renderArrows(); return;
    }
    const d = this.drag; if (!d) return;
    const to = this._eventSq(e);
    this._endDrag();
    if (to && to !== d.from && this.opts.legalDests(d.from).includes(to)) { this._tryMove(d.from, to, false); return; }
    if (to === d.from && d.wasSelected && !d.moved) { this.selected = null; this._renderHighlights(); }
  }

  async _tryMove(from, to, animate = true) {
    const p = this.position[from];
    let promotion;
    if (p && p.type === 'p' && (to[1] === '8' || to[1] === '1')) {
      promotion = getSettings().autoQueen ? 'q' : await this._askPromotion(to, p.color);
      if (!promotion) { this.selected = null; this._renderHighlights(); return; }
    }
    this.selected = null; this._renderHighlights();
    if (this.opts.onMove) this.opts.onMove(from, to, promotion, animate);
  }

  _askPromotion(sq, color) {
    return new Promise(res => {
      const { x, y } = this._xy(sq);
      const box = el('div', { class: 'promo', style: { left: x * 12.5 + '%', top: (y === 0 ? 0 : 50) + '%' } });
      const types = y === 0 ? ['q', 'n', 'r', 'b'] : ['b', 'r', 'n', 'q'];
      for (const t of types) {
        box.append(el('div', { class: 'promo-p', style: { backgroundImage: `url(${PIECE_IMG(color, t)})` }, onclick: ev => { ev.stopPropagation(); cleanup(); res(t); } }));
      }
      const shade = el('div', { class: 'promo-shade', onpointerdown: ev => { ev.stopPropagation(); cleanup(); res(null); } });
      const cleanup = () => { box.remove(); shade.remove(); };
      this.el.append(shade, box);
    });
  }
}
