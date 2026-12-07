// High-performance interactive chessboard.
// - pieces are positioned with GPU transforms (no layout during animation/drag)
// - drag runs in requestAnimationFrame with a cached board rect
// - overlays (highlights, dots, premoves) are drawn as a few absolutely positioned divs
// - supports click-to-move, drag & drop, premoves, arrows, circles, badges, promotion picker
import { el, getSettings } from './util.js';

const FILES = 'abcdefgh';
export const pieceUrl = (color, type, set) => `img/pieces/${set || getSettings().pieceSet}/${color}${type.toUpperCase()}.svg`;

export function parseFenBoard(fen) {
  const map = {};
  const rows = fen.split(' ')[0].split('/');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') f += +ch;
      else { map[FILES[f] + (8 - r)] = { color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() }; f++; }
    }
  }
  return map;
}

export class Board {
  constructor(container, opts = {}) {
    this.opts = Object.assign({
      orientation: 'w', interactive: true,
      movable: () => null, legalDests: () => [], onMove: null,
      premovable: () => null, premoveDests: () => [], onPremove: null, onCancelPremove: null,
    }, opts);
    this.orientation = this.opts.orientation;
    this.pieces = {}; this.position = {};
    this.selected = null; this.lastMove = null; this.checkSq = null;
    this.arrows = []; this.userArrows = []; this.userCircles = [];
    this.marks = {}; this.hintSq = null; this.squareColors = {}; this.premoves = [];
    this.set = getSettings().pieceSet;

    this.root = el('div', { class: 'board-wrap' });
    this.el = el('div', { class: 'board' });
    this.hlLayer = el('div', { class: 'hl-layer' });
    this.coordLayer = el('div', { class: 'coord-layer' });
    this.pieceLayer = el('div', { class: 'piece-layer' });
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '0 0 8 8'); this.svg.classList.add('arrow-layer');
    this.badgeLayer = el('div', { class: 'badge-layer' });
    this.hoverEl = el('div', { class: 'hl hover', style: { display: 'none' } });
    this.el.append(this.hlLayer, this.coordLayer, this.hoverEl, this.pieceLayer, this.svg, this.badgeLayer);
    this.root.append(this.el);
    container.append(this.root);
    this._renderCoords();
    this._bindEvents();
  }

  // ---------- geometry ----------
  _xy(sq) {
    const f = FILES.indexOf(sq[0]), r = sq.charCodeAt(1) - 49;
    return this.orientation === 'w' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
  }
  _sqAt(x, y) {
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return this.orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  }
  _eventSq(e, rect) {
    const r = rect || this.el.getBoundingClientRect();
    return this._sqAt(Math.floor((e.clientX - r.left) / r.width * 8), Math.floor((e.clientY - r.top) / r.height * 8));
  }
  _tr(sq) { const { x, y } = this._xy(sq); return `translate(${x * 100}%, ${y * 100}%)`; }

  _renderCoords() {
    this.coordLayer.innerHTML = '';
    if (!getSettings().coords) return;
    for (let i = 0; i < 8; i++) {
      const rank = this.orientation === 'w' ? 8 - i : i + 1;
      const file = this.orientation === 'w' ? FILES[i] : FILES[7 - i];
      this.coordLayer.append(el('span', { class: 'coord rank ' + (i % 2 ? 'on-dark' : 'on-light'), style: { top: `calc(${i * 12.5}% + 2px)` } }, rank));
      this.coordLayer.append(el('span', { class: 'coord file ' + (i % 2 ? 'on-light' : 'on-dark'), style: { left: `calc(${(i + 1) * 12.5}% - 2px)` } }, file));
    }
  }

  setOrientation(o) {
    if (o === this.orientation) return;
    this.orientation = o; this._renderCoords();
    for (const [sq, p] of Object.entries(this.pieces)) { p.classList.add('noanim'); p.style.transform = this._tr(sq); }
    requestAnimationFrame(() => { for (const p of Object.values(this.pieces)) p.classList.remove('noanim'); });
    this._renderHighlights(); this._renderArrows(); this._renderBadges();
  }
  flip() { this.setOrientation(this.orientation === 'w' ? 'b' : 'w'); }

  _newPiece(p, sq) {
    const e = document.createElement('div');
    e.className = 'piece noanim'; e.dataset.p = p.color + p.type;
    e.style.backgroundImage = `url(${pieceUrl(p.color, p.type, this.set)})`;
    e.style.transform = this._tr(sq);
    this.pieceLayer.append(e);
    requestAnimationFrame(() => e.classList.remove('noanim'));
    return e;
  }

  refreshPieceSet() {
    this.set = getSettings().pieceSet;
    for (const e of Object.values(this.pieces)) e.style.backgroundImage = `url(${pieceUrl(e.dataset.p[0], e.dataset.p[1], this.set)})`;
    this._renderCoords();
  }

  // ---------- position ----------
  setPosition(fen, { lastMove = null, check = null, animate = true } = {}) {
    const next = parseFenBoard(fen);
    const anim = animate && getSettings().animation;
    const newEls = {}; const unmatched = {};
    for (const [sq, e] of Object.entries(this.pieces)) {
      const np = next[sq];
      if (np && e.dataset.p === np.color + np.type) newEls[sq] = e; else unmatched[sq] = e;
    }
    for (const [sq, p] of Object.entries(next)) {
      if (newEls[sq]) continue;
      const key = p.color + p.type;
      let from = null;
      if (lastMove && unmatched[lastMove[0]] && unmatched[lastMove[0]].dataset.p === key) from = lastMove[0];
      else {
        let best = 99;
        for (const [osq, oe] of Object.entries(unmatched)) {
          if (oe.dataset.p !== key) continue;
          const d = Math.abs(osq.charCodeAt(0) - sq.charCodeAt(0)) + Math.abs(osq.charCodeAt(1) - sq.charCodeAt(1));
          if (d < best && (d <= 3 || lastMove)) { best = d; from = osq; }
        }
      }
      if (from) {
        const e = unmatched[from]; delete unmatched[from]; newEls[sq] = e;
        if (!anim) e.classList.add('noanim');
        e.style.transform = this._tr(sq);
        if (!anim) requestAnimationFrame(() => e.classList.remove('noanim'));
      } else newEls[sq] = this._newPiece(p, sq);
    }
    for (const e of Object.values(unmatched)) { e.classList.add('captured-out'); setTimeout(() => e.remove(), 180); }
    this.pieces = newEls; this.position = next;
    this.lastMove = lastMove; this.checkSq = check;
    this.selected = null;
    this._renderHighlights();
  }

  setArrows(a) { this.arrows = a || []; this._renderArrows(); }
  setMarks(m) { this.marks = m || {}; this._renderBadges(); }
  setHint(sq) { this.hintSq = sq; this._renderHighlights(); }
  setSquareColors(m) { this.squareColors = m || {}; this._renderHighlights(); }
  setPremoves(list) { this.premoves = list || []; this._renderHighlights(); }
  clearUserDrawings() { if (this.userArrows.length || this.userCircles.length) { this.userArrows = []; this.userCircles = []; this._renderArrows(); } }

  _hl(sq, cls) {
    const { x, y } = this._xy(sq);
    const d = document.createElement('div');
    d.className = 'hl ' + cls;
    d.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
    return d;
  }
  _renderHighlights() {
    const frag = document.createDocumentFragment();
    if (this.lastMove) for (const s of this.lastMove) frag.append(this._hl(s, 'last'));
    for (const [sq, c] of Object.entries(this.squareColors)) frag.append(this._hl(sq, c));
    for (const pm of this.premoves) { frag.append(this._hl(pm.from, 'premove')); frag.append(this._hl(pm.to, 'premove')); }
    if (this.checkSq) frag.append(this._hl(this.checkSq, 'check'));
    if (this.hintSq) frag.append(this._hl(this.hintSq, 'hint'));
    if (this.selected) {
      frag.append(this._hl(this.selected, 'sel'));
      const showDots = getSettings().showLegal;
      for (const d of this._dests(this.selected)) frag.append(this._hl(d, this.position[d] ? 'dest-cap' : 'dest' + (showDots ? '' : ' nodot')));
    }
    this.hlLayer.replaceChildren(frag);
  }

  _renderArrows() {
    const NS = 'http://www.w3.org/2000/svg';
    const all = [...this.arrows, ...this.userArrows.map(a => ({ ...a, color: a.color || '#ffaa00' }))];
    let html = '<defs>';
    const ids = {};
    for (const a of all) {
      const col = a.color || '#15781b';
      if (ids[col]) continue;
      ids[col] = 'm' + Object.keys(ids).length + Math.random().toString(36).slice(2, 6);
      html += `<marker id="${ids[col]}" orient="auto" markerWidth="4" markerHeight="4" refX="2.05" refY="2" markerUnits="strokeWidth"><path d="M0,0 V4 L3,2 Z" fill="${col}"/></marker>`;
    }
    html += '</defs>';
    for (const a of all) {
      const p1 = this._xy(a.from), p2 = this._xy(a.to);
      const x1 = p1.x + 0.5, y1 = p1.y + 0.5, x2 = p2.x + 0.5, y2 = p2.y + 0.5;
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const sx = x1 + dx / len * 0.2, sy = y1 + dy / len * 0.2;
      const ex = x2 - dx / len * 0.34, ey = y2 - dy / len * 0.34;
      html += `<line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${a.color || '#15781b'}" stroke-width="${a.width || 0.17}" stroke-linecap="round" marker-end="url(#${ids[a.color || '#15781b']})" opacity="${a.opacity || 0.85}"/>`;
    }
    for (const c of this.userCircles) {
      const p = this._xy(c.sq);
      html += `<circle cx="${p.x + 0.5}" cy="${p.y + 0.5}" r="0.46" fill="none" stroke="${c.color || '#ffaa00'}" stroke-width="0.07" opacity="0.9"/>`;
    }
    this.svg.innerHTML = html;
    void NS;
  }

  _renderBadges() {
    const frag = document.createDocumentFragment();
    for (const [sq, m] of Object.entries(this.marks)) {
      const { x, y } = this._xy(sq);
      const b = el('div', { class: 'sq-badge', style: { transform: `translate(${x * 100}%, ${y * 100}%)` }, title: m.title || '' });
      b.innerHTML = `<span style="background:${m.color}">${m.icon}</span>`;
      if (x === 7) b.classList.add('edge-r');
      if (y === 0) b.classList.add('edge-t');
      frag.append(b);
    }
    this.badgeLayer.replaceChildren(frag);
  }

  // ---------- interaction ----------
  _mode() {
    if (!this.opts.interactive) return null;
    const m = this.opts.movable(); if (m) return { color: m, pre: false };
    const p = this.opts.premovable(); if (p) return { color: p, pre: true };
    return null;
  }
  _dests(sq) {
    const mode = this._mode(); if (!mode) return [];
    return mode.pre ? this.opts.premoveDests(sq) : this.opts.legalDests(sq);
  }
  _canGrab(sq) {
    const mode = this._mode(); const p = this.position[sq];
    if (!mode || !p) return false;
    if (mode.pre) { const pm = this.premoves[this.premoves.length - 1]; if (pm && pm.to === sq) return true; }
    return mode.color === 'both' || p.color === mode.color;
  }

  _bindEvents() {
    this.el.addEventListener('contextmenu', e => e.preventDefault());
    this.el.addEventListener('pointerdown', e => this._down(e));
    this.el.addEventListener('pointermove', e => this._move(e));
    this.el.addEventListener('pointerup', e => this._up(e));
    this.el.addEventListener('pointercancel', () => this._cancelDrag());
  }

  _down(e) {
    const rect = this.el.getBoundingClientRect();
    const sq = this._eventSq(e, rect); if (!sq) return;
    if (e.button === 2) {
      if (this.premoves.length && this.opts.onCancelPremove) { this.opts.onCancelPremove(); }
      this.rightStart = sq; return;
    }
    if (e.button !== 0) return;
    this.clearUserDrawings();
    const mode = this._mode();
    if (this.selected && this.selected !== sq && this._dests(this.selected).includes(sq)) { this._finish(this.selected, sq, true); return; }
    if (this._canGrab(sq)) {
      e.preventDefault();
      try { this.el.setPointerCapture(e.pointerId); } catch {}
      const wasSelected = this.selected === sq;
      this.selected = sq; this._renderHighlights();
      const pe = this.pieces[sq];
      this.drag = { from: sq, el: pe, rect, size: rect.width / 8, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false, wasSelected };
      pe.classList.add('dragging');
      this._dragFrame();
    } else {
      if (mode && mode.pre && this.premoves.length && this.opts.onCancelPremove) this.opts.onCancelPremove();
      this.selected = null; this._renderHighlights();
    }
  }

  _dragFrame() {
    const d = this.drag; if (!d || d.raf) return;
    d.raf = requestAnimationFrame(() => {
      d.raf = 0; if (this.drag !== d) return;
      const px = d.x - d.rect.left - d.size / 2, py = d.y - d.rect.top - d.size / 2;
      d.el.style.transform = `translate(${px}px, ${py}px) scale(${d.moved ? 1.12 : 1})`;
      const sq = this._sqAt(Math.floor((d.x - d.rect.left) / d.size), Math.floor((d.y - d.rect.top) / d.size));
      if (sq && d.moved) { const { x, y } = this._xy(sq); this.hoverEl.style.display = ''; this.hoverEl.style.transform = `translate(${x * 100}%, ${y * 100}%)`; }
      else this.hoverEl.style.display = 'none';
    });
  }

  _move(e) {
    const d = this.drag; if (!d) return;
    d.x = e.clientX; d.y = e.clientY;
    if (!d.moved && Math.abs(d.x - d.startX) + Math.abs(d.y - d.startY) > 3) d.moved = true;
    this._dragFrame();
  }

  _cancelDrag() {
    const d = this.drag; if (!d) return;
    if (d.raf) cancelAnimationFrame(d.raf);
    this.drag = null; this.hoverEl.style.display = 'none';
    d.el.classList.remove('dragging');
    d.el.style.transform = this._tr(d.from);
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
    if (d.raf) cancelAnimationFrame(d.raf);
    this.drag = null; this.hoverEl.style.display = 'none';
    d.el.classList.remove('dragging');
    const to = this._sqAt(Math.floor((e.clientX - d.rect.left) / d.size), Math.floor((e.clientY - d.rect.top) / d.size));
    if (to && to !== d.from && this._dests(d.from).includes(to)) {
      // drop: place instantly on target (no slide-back glitch)
      d.el.classList.add('noanim'); d.el.style.transform = this._tr(to);
      requestAnimationFrame(() => requestAnimationFrame(() => d.el.classList.remove('noanim')));
      this._finish(d.from, to, false); return;
    }
    // back to origin
    if (!d.moved) { d.el.style.transform = this._tr(d.from); if (d.wasSelected) { this.selected = null; this._renderHighlights(); } return; }
    d.el.style.transform = this._tr(d.from);
  }

  async _finish(from, to, animate) {
    const mode = this._mode();
    const p = this.position[from];
    let promotion;
    if (p && p.type === 'p' && (to[1] === '8' || to[1] === '1')) {
      promotion = getSettings().autoQueen || (mode && mode.pre) ? 'q' : await this._askPromotion(to, p.color);
      if (!promotion) { this.selected = null; if (this.pieces[from]) this.pieces[from].style.transform = this._tr(from); this._renderHighlights(); return; }
    }
    this.selected = null;
    // optimistic local update so the following setPosition() matches without animation
    if (!animate && this.pieces[from]) {
      const e = this.pieces[from];
      if (this.pieces[to] && this.pieces[to] !== e) this.pieces[to].remove();
      delete this.pieces[from]; this.pieces[to] = e;
      this.position[to] = this.position[from]; delete this.position[from];
    }
    this._renderHighlights();
    if (mode && mode.pre) { this.opts.onPremove && this.opts.onPremove(from, to, promotion); return; }
    this.opts.onMove && this.opts.onMove(from, to, promotion, animate);
  }

  _askPromotion(sq, color) {
    return new Promise(res => {
      const { x, y } = this._xy(sq);
      const box = el('div', { class: 'promo', style: { left: x * 12.5 + '%', top: (y === 0 ? 0 : 50) + '%' } });
      const types = y === 0 ? ['q', 'n', 'r', 'b'] : ['b', 'r', 'n', 'q'];
      for (const t of types) {
        box.append(el('div', { class: 'promo-p', style: { backgroundImage: `url(${pieceUrl(color, t, this.set)})` }, onpointerdown: ev => { ev.stopPropagation(); cleanup(); res(t); } }));
      }
      const shade = el('div', { class: 'promo-shade', onpointerdown: ev => { ev.stopPropagation(); cleanup(); res(null); } });
      const cleanup = () => { box.remove(); shade.remove(); };
      this.el.append(shade, box);
    });
  }
}
