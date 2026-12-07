// Hash router.
import { applyTheme } from './util.js';
import { icon } from './icons.js';
import { analysisEngine, botEngine } from './engine.js';
import { playSetup, playGame } from './views/play.js';
import { reviewView } from './views/review.js';
import { analysisView } from './views/analysis.js';
import { puzzlesView, rushView } from './views/puzzles.js';
import { lessonsList, lessonView } from './views/lessons.js';
import { openingsView, openingView } from './views/openings.js';
import { homeView, historyView, profileView, settingsView } from './views/misc.js';

const routes = [
  [/^$/, 'home', homeView],
  [/^play$/, 'play', playSetup],
  [/^game$/, 'play', playGame],
  [/^review\/([\w-]+)$/, 'history', reviewView, ['id']],
  [/^analysis$/, 'analysis', analysisView],
  [/^puzzles$/, 'puzzles', puzzlesView],
  [/^rush$/, 'rush', rushView],
  [/^lessons$/, 'lessons', lessonsList],
  [/^lesson\/([\w-]+)$/, 'lessons', lessonView, ['id']],
  [/^openings$/, 'openings', openingsView],
  [/^opening\/(\d+)$/, 'openings', openingView, ['id']],
  [/^history$/, 'history', historyView],
  [/^profile$/, 'profile', profileView],
  [/^settings$/, 'settings', settingsView],
];

let cleanup = null;
function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  const app = document.getElementById('app');
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  document.querySelectorAll('.modal-bg, .confetti').forEach(e => e.remove());
  app.innerHTML = '';
  app.className = 'route-' + (path.split('/')[0] || 'home');
  document.body.classList.toggle('in-game', path === 'game');
  for (const [re, nav, view, names] of routes) {
    const m = path.match(re);
    if (!m) continue;
    (names || []).forEach((n, i) => { params[n] = m[i + 1]; });
    document.body.classList.remove('more-open');
    document.querySelectorAll('#navlinks a, #tabbar a').forEach(a => a.classList.toggle('active', a.dataset.r === nav));
    const r = view(app, params);
    cleanup = typeof r === 'function' ? r : null;
    app.scrollTop = 0;
    return;
  }
  app.innerHTML = '<h1>Stránka nenalezena</h1>';
}

const NAV = [
  ['#/', 'home', 'house', 'Domů', true],
  ['#/play', 'play', 'swords', 'Hrát', true],
  ['#/puzzles', 'puzzles', 'puzzle', 'Úlohy', true],
  ['#/rush', 'rush', 'zap', 'Úlohový sprint'],
  ['#/lessons', 'lessons', 'graduation-cap', 'Lekce', true],
  ['#/openings', 'openings', 'book-open', 'Zahájení'],
  ['#/analysis', 'analysis', 'microscope', 'Analýza'],
  ['#/history', 'history', 'folder-clock', 'Moje partie'],
  ['#/profile', 'profile', 'chart-column', 'Statistiky', true],
  ['#/settings', 'settings', 'settings', 'Nastavení'],
];
const link = ([href, r, ic, label]) => `<a href="${href}" data-r="${r}">${icon(ic, 22)}<span>${label}</span></a>`;
document.getElementById('navlinks').innerHTML = NAV.map(link).join('');
document.getElementById('tabbar').innerHTML = NAV.filter(n => n[4]).map(link).join('') +
  `<a href="#/settings" data-r="more">${icon('ellipsis', 22)}<span>Další</span></a>`;
document.getElementById('tabbar').lastElementChild.addEventListener('click', e => { e.preventDefault(); document.body.classList.toggle('more-open'); });
document.getElementById('nav').addEventListener('click', e => { if (e.target.closest('a')) document.body.classList.remove('more-open'); });

applyTheme();
// warm up both engines in the background so the first move is instant
setTimeout(() => { try { analysisEngine().setOptions({}); botEngine().setOptions({}); } catch {} }, 300);
window.addEventListener('hashchange', route);
route();
