// Thin async wrapper around the Stockfish WASM web worker (UCI protocol).
// All scores returned are from WHITE's point of view unless noted.

const ENGINE_URL = 'engine/stockfish-19-lite-single.js';

export class Engine {
  constructor(name = 'engine') {
    this.name = name;
    this.worker = new Worker(ENGINE_URL);
    this.listeners = new Set();
    this.worker.onmessage = e => { const line = typeof e.data === 'string' ? e.data : String(e.data); for (const l of this.listeners) l(line); };
    this.chain = Promise.resolve();
    this.current = null;
    this.pending = new Set();
    this.ready = this._init();
  }

  send(cmd) { this.worker.postMessage(cmd); }

  waitFor(re) {
    return new Promise(res => {
      const lines = [];
      const f = line => { lines.push(line); if (re.test(line)) { this.listeners.delete(f); res(lines); } };
      this.listeners.add(f);
    });
  }

  async _init() {
    const p = this.waitFor(/^uciok/); this.send('uci'); await p;
    this.send('setoption name Hash value 32');
    await this.isReady();
  }

  async isReady() { const p = this.waitFor(/^readyok/); this.send('isready'); await p; }

  async setOptions(opts) {
    await this.ready;
    for (const [k, v] of Object.entries(opts)) this.send(`setoption name ${k} value ${v}`);
    await this.isReady();
  }

  // Stop whatever is running right now (result of that job is discarded by its caller).
  // Also cancels everything queued.
  stop() {
    for (const j of this.pending) j.cancelled = true;
    if (this.current) { this.current.cancelled = true; this.send('stop'); }
  }

  // Queue an analysis job. Jobs run one at a time.
  // opts: {depth, movetime, nodes, multipv, onInfo(lines), searchmoves}
  analyse(fen, opts = {}) {
    const job = { cancelled: false };
    this.pending.add(job);
    const run = async () => {
      this.pending.delete(job);
      if (job.cancelled) return { bestmove: null, lines: [], cancelled: true };
      await this.ready;
      this.current = job;
      const multipv = opts.multipv || 1;
      this.send(`setoption name MultiPV value ${multipv}`);
      this.send('position fen ' + fen);
      const whiteToMove = fen.split(' ')[1] === 'w';
      const lines = [];
      let lastEmit = 0;
      const onLine = line => {
        if (!line.startsWith('info') || !line.includes(' pv ')) return;
        const p = parseInfo(line, whiteToMove);
        if (!p) return;
        lines[p.multipv - 1] = p;
        if (opts.onInfo && !job.cancelled) {
          const now = performance.now();
          if (now - lastEmit > 120) { lastEmit = now; opts.onInfo(lines.filter(Boolean).slice()); }
        }
      };
      this.listeners.add(onLine);
      const done = this.waitFor(/^bestmove/);
      let go = 'go';
      if (opts.depth) go += ' depth ' + opts.depth;
      if (opts.movetime) go += ' movetime ' + opts.movetime;
      if (opts.nodes) go += ' nodes ' + opts.nodes;
      if (opts.infinite) go = 'go infinite';
      if (opts.searchmoves) go += ' searchmoves ' + opts.searchmoves.join(' ');
      this.send(go);
      const out = await done;
      this.listeners.delete(onLine);
      this.current = null;
      const bm = out[out.length - 1].match(/^bestmove (\S+)/);
      const result = { bestmove: bm ? bm[1] : null, lines: lines.filter(Boolean), cancelled: job.cancelled };
      if (opts.onInfo && !job.cancelled) opts.onInfo(result.lines);
      return result;
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => {});
    job.promise = p;
    p.job = job;
    return p;
  }

  terminate() { this.worker.terminate(); }
}

function parseInfo(line, whiteToMove) {
  const t = line.split(' ');
  const r = { multipv: 1 };
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth': r.depth = +t[++i]; break;
      case 'seldepth': r.seldepth = +t[++i]; break;
      case 'multipv': r.multipv = +t[++i]; break;
      case 'nodes': r.nodes = +t[++i]; break;
      case 'score': {
        const type = t[++i]; const v = +t[++i];
        r.score = { type, v: whiteToMove ? v : -v };
        if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') { r.bound = true; i++; }
        break;
      }
      case 'pv': r.pv = t.slice(i + 1); i = t.length; break;
    }
  }
  if (!r.pv || !r.score || r.bound) return null;
  return r;
}

// Convert a score {type, v} to centipawns (white POV) for math.
export function scoreToCp(s) {
  if (!s) return 0;
  if (s.type === 'mate') return s.v > 0 ? 10000 - s.v * 10 : -10000 - s.v * 10;
  return s.v;
}

// Shared engines (lazily created)
let _analysis = null, _bot = null;
export function analysisEngine() { if (!_analysis) _analysis = new Engine('analysis'); return _analysis; }
export function botEngine() { if (!_bot) _bot = new Engine('bot'); return _bot; }
