// Hash router.
import { applyTheme } from './util.js';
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
  app.innerHTML = '';
  for (const [re, nav, view, names] of routes) {
    const m = path.match(re);
    if (!m) continue;
    (names || []).forEach((n, i) => { params[n] = m[i + 1]; });
    document.querySelectorAll('#nav nav a').forEach(a => a.classList.toggle('active', a.dataset.r === nav));
    const r = view(app, params);
    cleanup = typeof r === 'function' ? r : null;
    app.scrollTop = 0;
    return;
  }
  app.innerHTML = '<h1>Stránka nenalezena</h1>';
}

applyTheme();
window.addEventListener('hashchange', route);
route();
