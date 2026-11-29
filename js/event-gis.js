/* A51Gis — настоящие железные дороги (OpenStreetMap) для ивента «Деньги с неба».
   Граф путей грузится плитками из Overpass (кэш в IndexedDB). Дрезина едет по графу: на реальных стрелках игрок выбирает путь.
   Камера, боковые пути и проекция объектов считаются здесь, event.js только рисует. Если Overpass недоступен, create({synthetic:true})
   строит вымышленную линию с обгонными путями. */
(function (root) {
  'use strict';
  const DS = 4, CELL = 100, TILE = 4400, NEED = 2500, MAXTURN = 70 * Math.PI / 180, D2R = Math.PI / 180;
  // Серверы Overpass в порядке попыток: сначала российские (VK Maps и openstreetmap.ru), потом мировые
  const OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.openstreetmap.ru/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'];
  const norm = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const brg = (ax, ay, bx, by) => Math.atan2(bx - ax, by - ay);
  const cellKey = (ix, iy) => ix * 100003 + iy;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const idb = {
    db: null,
    open() {
      if (!this.db) this.db = new Promise((ok, no) => { try { const r = indexedDB.open('a51-gis', 1); r.onupgradeneeded = () => r.result.createObjectStore('t'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); } catch (e) { no(e); } });
      return this.db;
    },
    get(k) { return this.open().then(db => new Promise(ok => { const q = db.transaction('t').objectStore('t').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); })).catch(() => null); },
    put(k, v) { return this.open().then(db => { db.transaction('t', 'readwrite').objectStore('t').put(v, k); }).catch(() => {}); }
  };

  /* ================= граф путей ================= */
  class Graph {
    constructor(o) {
      this.lat0 = o.lat0; this.lon0 = o.lon0; this.kx = 111320 * Math.cos(o.lat0 * D2R); this.ky = 110574;
      this.doFetch = o.fetch || ((u, i) => root.fetch(u, i)); this.eps = o.overpass || OVERPASS; this.ep = 0; this.synth = !!o.synth;
      this.status = o.onStatus || (() => {});
      this.nodes = new Map(); this.adj = new Map(); this.sx1 = []; this.sy1 = []; this.sx2 = []; this.sy2 = [];
      this.edges = new Set(); this.ways = new Set(); this.grid = new Map(); this.stations = []; this.stSeen = new Set();
      this.tiles = new Map(); this.lk = new Map(); this.act = 0;
    }
    xy(lat, lon) { return [(lon - this.lon0) * this.kx, (lat - this.lat0) * this.ky]; }
    d(a, b) { const p = this.nodes.get(a), q = this.nodes.get(b); return Math.hypot(p[0] - q[0], p[1] - q[1]); }
    tileOf(x, y) { return [Math.floor((x + TILE / 2) / TILE), Math.floor((y + TILE / 2) / TILE)]; }
    bbox(ix, iy) { const x0 = ix * TILE - TILE / 2, y0 = iy * TILE - TILE / 2; return [this.lat0 + y0 / this.ky, this.lon0 + x0 / this.kx, this.lat0 + (y0 + TILE) / this.ky, this.lon0 + (x0 + TILE) / this.kx]; }

    ingest(j) {
      const tmp = new Map(), ways = [];
      for (const e of j.elements || []) {
        if (e.type === 'node' && typeof e.lat === 'number') {
          const p = this.xy(e.lat, e.lon); tmp.set(e.id, p);
          if (e.tags && e.tags.name && /^(station|halt)$/.test(e.tags.railway || '') && !this.stSeen.has(e.id)) { this.stSeen.add(e.id); this.stations.push({ x: p[0], y: p[1], name: e.tags.name }); }
        } else if (e.type === 'way' && e.nodes && !this.ways.has(e.id)) { this.ways.add(e.id); ways.push(e); }
      }
      for (const [id, p] of tmp) if (!this.nodes.has(id)) this.nodes.set(id, p);
      for (const w of ways) for (let i = 1; i < w.nodes.length; i++) this.edge(w.nodes[i - 1], w.nodes[i]);
    }
    edge(a, b) {
      if (a === b) return;
      const pa = this.nodes.get(a), pb = this.nodes.get(b); if (!pa || !pb) return;
      const k = a < b ? a + '|' + b : b + '|' + a; if (this.edges.has(k)) return; this.edges.add(k);
      const s = this.sx1.length; this.sx1.push(pa[0]); this.sy1.push(pa[1]); this.sx2.push(pb[0]); this.sy2.push(pb[1]);
      (this.adj.get(a) || this.adj.set(a, []).get(a)).push({ to: b, seg: s });
      (this.adj.get(b) || this.adj.set(b, []).get(b)).push({ to: a, seg: s });
      const x1 = Math.floor(Math.min(pa[0], pb[0]) / CELL), x2 = Math.floor(Math.max(pa[0], pb[0]) / CELL), y1 = Math.floor(Math.min(pa[1], pb[1]) / CELL), y2 = Math.floor(Math.max(pa[1], pb[1]) / CELL);
      for (let ix = x1; ix <= x2; ix++) for (let iy = y1; iy <= y2; iy++) { const key = cellKey(ix, iy); (this.grid.get(key) || this.grid.set(key, []).get(key)).push(s); }
    }

    /* ---- загрузка плиток ---- */
    ready(id) {
      if (this.synth) return true;
      const p = this.nodes.get(id); if (!p) return false;
      const t = this.tiles.get(this.tileOf(p[0], p[1]).join(',')); return !!t && t.s === 'ok';
    }
    ensure(id) { if (this.synth) return; const p = this.nodes.get(id); if (p) this.load(...this.tileOf(p[0], p[1])).catch(() => {}); }
    load(ix, iy) {
      const k = ix + ',' + iy; let t = this.tiles.get(k);
      if (t && t.s === 'fail' && Date.now() - t.t > 15000) { this.tiles.delete(k); t = null; }
      if (t) return t.p;
      t = { s: 'loading', p: null }; this.tiles.set(k, t);
      t.p = this.fetchTile(ix, iy).then(j => { this.ingest(j); t.s = 'ok'; }, e => { t.s = 'fail'; t.t = Date.now(); throw e; });
      t.p.catch(() => {});
      return t.p;
    }
    pending() { const a = []; for (const t of this.tiles.values()) if (t.s === 'loading') a.push(t.p.catch(() => {})); return a; }
    around(x, y, r) { // подгружаем плитки, подошедшие к точке ближе чем на r метров
      if (this.synth) return;
      const c = this.tileOf(x, y);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const ix = c[0] + dx, iy = c[1] + dy, x0 = ix * TILE - TILE / 2, y0 = iy * TILE - TILE / 2;
        if (Math.hypot(Math.max(x0 - x, 0, x - x0 - TILE), Math.max(y0 - y, 0, y - y0 - TILE)) <= r) this.load(ix, iy).catch(() => {});
      }
    }
    async fetchTile(ix, iy) {
      const ck = 'v1:' + this.lat0.toFixed(4) + ',' + this.lon0.toFixed(4) + ':' + ix + ',' + iy, c = await idb.get(ck);
      if (c && c.j && Date.now() - c.t < 30 * 864e5) return c.j;
      const bb = this.bbox(ix, iy).map(v => v.toFixed(5)).join(',');
      // только основные пути (без депо, веток и подъездных), плюс станции и остановочные пункты с названиями
      const q = '[out:json][timeout:60];way["railway"="rail"]["service"!~"^(yard|siding|spur)$"](' + bb + ')->.w;(.w;>;);out skel qt;node["railway"~"^(station|halt)$"]["name"](' + bb + ');out body;';
      while (this.act >= 2) await sleep(150);
      this.act++;
      try { this.status('Загружаю настоящие рельсы…'); const j = await this.overpass(q); idb.put(ck, { t: Date.now(), j }); return j; } finally { this.act--; }
    }
    async overpass(q) {
      let last;
      for (let i = 0; i < this.eps.length * 2; i++) {
        const ctl = typeof AbortController === 'function' ? new AbortController() : null, to = setTimeout(() => ctl && ctl.abort(), 45000), n = (this.ep + i) % this.eps.length;
        try {
          const r = await this.doFetch(this.eps[n], { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: ctl ? ctl.signal : undefined });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const j = await r.json();
          if (!j || !Array.isArray(j.elements) || (j.remark && /error|timed out/i.test(j.remark))) throw new Error('Overpass: плохой ответ');
          this.ep = n; return j;
        } catch (e) { last = e; await sleep(600); } finally { clearTimeout(to); }
      }
      throw last || new Error('Overpass недоступен');
    }

    /* ---- звенья: цепочки узлов между стрелками и тупиками ---- */
    link(a, e) {
      const key = a + '>' + e.to; let L = this.lk.get(key); if (L) return L;
      const ids = [e.to], segs = [e.seg]; let prev = a, cur = e.to, len = this.d(a, cur);
      for (let i = 0; i < 4000 && cur !== a; i++) {
        if (!this.ready(cur)) { this.ensure(cur); return null; }
        const nb = this.adj.get(cur); if (!nb || nb.length !== 2) break;
        const o = nb[0].to === prev ? nb[1] : nb[0];
        len += this.d(cur, o.to); ids.push(o.to); segs.push(o.seg); prev = cur; cur = o.to;
      }
      if (!this.ready(cur)) { this.ensure(cur); return null; }
      const pts = [this.nodes.get(a)].concat(ids.map(i => this.nodes.get(i))), n = pts.length - 1;
      let k0 = 1; while (k0 < n && Math.hypot(pts[k0][0] - pts[0][0], pts[k0][1] - pts[0][1]) < 15) k0++;
      let k1 = n - 1; while (k1 > 0 && Math.hypot(pts[n][0] - pts[k1][0], pts[n][1] - pts[k1][1]) < 15) k1--;
      L = { a, b: cur, ids, segs, len, t0: brg(pts[0][0], pts[0][1], pts[k0][0], pts[k0][1]), t1: brg(pts[k1][0], pts[k1][1], pts[n][0], pts[n][1]) };
      this.lk.set(key, L); return L;
    }
    alive(L, need) { // можно ли ехать дальше за концом звена хотя бы need метров, не упёршись в тупик
      const seen = new Set(), st = [[L, L.len]]; let n = 0;
      while (st.length && n++ < 400) {
        const [l, acc] = st.pop(); if (acc >= need) return true;
        const key = l.a + '>' + l.ids[0]; if (seen.has(key)) continue; seen.add(key);
        const b = l.b, back = l.ids.length > 1 ? l.ids[l.ids.length - 2] : l.a;
        if (!this.ready(b)) { this.ensure(b); return true; } // за краем загруженного считаем, что путь есть
        for (const e of this.adj.get(b) || []) {
          if (e.to === back) continue;
          const m = this.link(b, e); if (!m) return true;
          if (Math.abs(norm(m.t0 - l.t1)) <= MAXTURN) st.push([m, acc + m.len]);
        }
      }
      return false;
    }
  }

  /* вымышленная линия на случай, когда карта недоступна: извилистый путь и обгонные пути (расходятся и снова сходятся) */
  function buildSynth(G) {
    const N = 2600, step = 20, main = [], hd = []; let x = 0, y = 0, id = 1;
    for (let i = 0; i <= N; i++) {
      const s = i * step, h = .00035 * (-1700 * Math.cos(s / 1700) - .6 * 730 * Math.cos(s / 730 + 1.3));
      G.nodes.set(id, [x, y]); main.push(id); hd.push(h); id++; x += Math.sin(h) * step; y += Math.cos(h) * step;
    }
    for (let i = 1; i <= N; i++) G.edge(main[i - 1], main[i]);
    let a = 70, side = 1, rnd = 7;
    while (a + 50 < N) {
      const L = 36, ch = [main[a]];
      for (let i = 1; i < L; i++) {
        const u = Math.min(1, i / 3, (L - i) / 3), w = side * 4.6 * u * u * (3 - 2 * u), p = G.nodes.get(main[a + i]);
        G.nodes.set(id, [p[0] + Math.cos(hd[a + i]) * w, p[1] - Math.sin(hd[a + i]) * w]); ch.push(id); id++;
      }
      ch.push(main[a + L]);
      for (let i = 1; i < ch.length; i++) G.edge(ch[i - 1], ch[i]);
      side = -side; rnd = (rnd * 16807) % 2147483647; a += L + 40 + (rnd % 60);
    }
  }

  /* ================= мир: маршрут, камера, боковые пути ================= */
  function makeWorld(G, o) {
    const sxy = G.synth ? [0, 0] : G.xy(o.start[0], o.start[1]), cxy = (!G.synth && o.center) ? G.xy(o.center[0], o.center[1]) : null;
    let ids, px, py, cs, sg, endPrev, juncs = [], choice = new Map(), baseSalt = 0, wait = false, curPos = 0, tick = 0;
    let X = [], Y = [], TH = [], len = 0, stns = [], segSet = new Set(), ver = 0;
    const CF = new Float64Array(440), CL = new Float64Array(440), CP = new Float64Array(440);
    let cn = 0, ca = 0, Px = 0, Py = 0, th = 0, psi = 0, cand = [], gPos = -1e9, gVer = -1, rows = [];

    const segDist = (q, x, y) => {
      const x1 = G.sx1[q], y1 = G.sy1[q], dx = G.sx2[q] - x1, dy = G.sy2[q] - y1, L = dx * dx + dy * dy;
      let t = L ? ((x - x1) * dx + (y - y1) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      return Math.hypot(x1 + t * dx - x, y1 + t * dy - y);
    };

    /* ---- старт: ближайший к площади тупик (упор пути вокзала), едем от него ---- */
    function pickStart() {
      if (G.synth) return 1;
      const c = []; let near = null, nd = 1e18;
      for (const [id, nb] of G.adj) {
        const p = G.nodes.get(id), d = Math.hypot(p[0] - sxy[0], p[1] - sxy[1]);
        if (d < nd) { nd = d; near = id; }
        if (nb.length === 1 && d < 700) c.push([d, id]);
      }
      c.sort((a, b) => a[0] - b[0]);
      for (const [, id] of c.slice(0, 12)) { const L = G.link(id, G.adj.get(id)[0]); if (L && G.alive(L, NEED)) return id; }
      return near;
    }
    function startRoute() {
      const n = pickStart(); if (n == null) throw new Error('рядом со стартом нет путей');
      const p = G.nodes.get(n); ids = [n]; px = [p[0]]; py = [p[1]]; cs = [0]; sg = [-1]; endPrev = null; juncs = []; wait = false;
    }
    const tailBrg = () => {
      const e = ids.length - 1; let k = e - 1;
      while (k > 0 && Math.hypot(px[e] - px[k], py[e] - py[k]) < 15) k--;
      return brg(px[k], py[k], px[e], py[e]);
    };
    function append(L, n) {
      for (let i = 0; i < L.ids.length; i++) {
        const p = G.nodes.get(L.ids[i]), lx = px[px.length - 1], ly = py[py.length - 1];
        ids.push(L.ids[i]); px.push(p[0]); py.push(p[1]); cs.push(cs[cs.length - 1] + Math.hypot(p[0] - lx, p[1] - ly)); sg.push(L.segs[i]);
      }
      endPrev = L.ids.length > 1 ? L.ids[L.ids.length - 2] : n;
    }
    /* стрелка: направления считаются по углу поворота относительно хода дрезины (−1 влево, 0 прямо, 1 вправо) */
    function junction(n, ok, din) {
      const arr = ok.map(L => ({ L, t: norm(L.t0 - din) })).sort((a, b) => a.t - b.t), edges = {};
      if (arr.length === 2) {
        const a = arr[0], b = arr[1];
        if (a.t < -.17 && b.t > .17) { edges[-1] = a; edges[1] = b; }
        else if (Math.abs(a.t) <= Math.abs(b.t)) { edges[0] = a; edges[1] = b; }
        else { edges[0] = b; edges[-1] = a; }
      } else {
        edges[-1] = arr[0]; edges[1] = arr[arr.length - 1];
        let mid = arr[1]; for (const q of arr.slice(1, -1)) if (Math.abs(q.t) < Math.abs(mid.t)) mid = q;
        edges[0] = mid;
      }
      const opts = Object.keys(edges).map(Number).sort((a, b) => a - b);
      let def = opts[0]; for (const d of opts) if (Math.abs(edges[d].t) < Math.abs(edges[def].t)) def = d;
      const key = n + '<' + endPrev, ch = choice.get(key), dir = ch !== undefined && edges[ch] ? ch : def, prevJ = juncs[juncs.length - 1], s = cs[cs.length - 1];
      juncs.push({ s, node: n, key, opts, edges, def, dir, sem: !prevJ || s - prevJ.s > 200,
        salt: dir === def ? 0 : (Math.imul(Number(n) % 1000003, 40503) ^ Math.imul(dir + 3, 2654435)) | 0 });
      return edges[dir].L;
    }
    function extend(target) {
      wait = false; let guard = 0, changed = false;
      while (cs[cs.length - 1] < target && guard++ < 800) {
        const n = ids[ids.length - 1];
        if (!G.ready(n)) { G.ensure(n); wait = true; break; }
        const nb = (G.adj.get(n) || []).filter(e => e.to !== endPrev), cand0 = []; let miss = false;
        for (const e of nb) { const L = G.link(n, e); if (!L) { miss = true; break; } cand0.push(L); }
        if (miss) { wait = true; break; }
        const din = ids.length > 1 ? tailBrg() : null;
        let ok = din === null ? cand0 : cand0.filter(L => Math.abs(norm(L.t0 - din)) <= MAXTURN);
        if (!ok.length && cand0.length) ok = [cand0.reduce((a, b) => Math.abs(norm(a.t0 - din)) <= Math.abs(norm(b.t0 - din)) ? a : b)];
        if (!ok.length) { // тупик: разворачиваемся
          const be = (G.adj.get(n) || []).find(e => e.to === endPrev), L = be && G.link(n, be);
          if (!L) { wait = !!be; break; }
          ok = [L];
        }
        if (ok.length > 1) { const al = ok.filter(L => G.alive(L, NEED)); if (al.length) ok = al; }
        const L = (ok.length > 1 && din !== null) ? junction(n, ok, din) : ok[0];
        append(L, n); changed = true;
      }
      return changed;
    }

    /* ---- плотный путь: точки каждые DS метров, слегка сглажены ---- */
    function resample() {
      const n = ids.length; if (n < 2) return;
      const m = Math.floor(cs[n - 1] / DS) + 1; X = []; Y = []; TH = []; let j = 0;
      for (let i = 0; i < m; i++) {
        const s = i * DS; while (j < n - 2 && cs[j + 1] < s) j++;
        const a = cs[j], b = cs[j + 1], t = b > a ? (s - a) / (b - a) : 0;
        X.push(px[j] + (px[j + 1] - px[j]) * t); Y.push(py[j] + (py[j + 1] - py[j]) * t);
      }
      for (let pass = 0; pass < 2; pass++) {
        let ax = X[0], ay = Y[0];
        for (let i = 1; i < m - 1; i++) { const bx = X[i], by = Y[i]; X[i] = (ax + 2 * bx + X[i + 1]) / 4; Y[i] = (ay + 2 * by + Y[i + 1]) / 4; ax = bx; ay = by; }
      }
      for (let i = 0; i < m; i++) {
        const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1); let t = Math.atan2(X[b] - X[a], Y[b] - Y[a]);
        if (i) t = TH[i - 1] + norm(t - TH[i - 1]);
        TH.push(t);
      }
      len = (m - 1) * DS; segSet = new Set(sg); stns = findStations(); ver++;
    }
    function findStations() {
      const out = [];
      for (const s of G.stations) {
        let bi = -1, bd = 8100;
        for (let i = 0; i < X.length; i += 2) { const d = (X[i] - s.x) * (X[i] - s.x) + (Y[i] - s.y) * (Y[i] - s.y); if (d < bd) { bd = d; bi = i; } }
        if (bi < 0) continue;
        const lat = (s.x - X[bi]) * Math.cos(TH[bi]) - (s.y - Y[bi]) * Math.sin(TH[bi]);
        out.push({ s: bi * DS, name: s.name, side: lat < -2 ? -1 : 1 });
      }
      out.sort((a, b) => a.s - b.s);
      return out.reduce((r, t) => { if (!r.length || t.s - r[r.length - 1].s > 300) r.push(t); return r; }, []);
    }

    /* ---- камера: поворот и положение пути относительно взгляда ---- */
    function gather(pos) { // соседние пути рядом с участком впереди
      const set = new Set(), a = Math.max(0, Math.floor((pos - 40) / DS)), b = Math.min(X.length - 1, Math.ceil((pos + 1300) / DS));
      for (let k = a; k <= b + 20; k += 20) {
        const kk = Math.min(k, X.length - 1), cx = Math.floor(X[kk] / CELL), cy = Math.floor(Y[kk] / CELL);
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const g = G.grid.get(cellKey(cx + i, cy + j)); if (g) for (const s of g) if (!segSet.has(s)) set.add(s); }
      }
      cand = Array.from(set); if (cand.length > 4000) cand.length = 4000;
    }
    function side(pos, v) { // раскладываем соседние пути по строкам экрана: rows[y] = боковые смещения путей на этой строке
      if (rows.length < v.H + 8) { rows = []; for (let y = 0; y < v.H + 8; y++) rows.push([]); }
      if (ver !== gVer || Math.abs(pos - gPos) > 25) { gather(pos); gPos = pos; gVer = ver; }
      for (let y = 0; y < rows.length; y++) rows[y].length = 0;
      const sn = Math.sin(th), cc = Math.cos(th), kk = v.camH * v.F, yMin = Math.ceil(v.hor) + 1, yMax = v.H + 4;
      for (const q of cand) {
        const dx1 = G.sx1[q] - Px, dy1 = G.sy1[q] - Py, dx2 = G.sx2[q] - Px, dy2 = G.sy2[q] - Py;
        let f1 = dx1 * sn + dy1 * cc, l1 = dx1 * cc - dy1 * sn, f2 = dx2 * sn + dy2 * cc, l2 = dx2 * cc - dy2 * sn;
        if (f1 > f2) { let t = f1; f1 = f2; f2 = t; t = l1; l1 = l2; l2 = t; }
        if (f2 < .8 || f1 > 1200 || f2 - f1 < .01) continue;
        if (l1 > 30 + .8 * f1 && l2 > 30 + .8 * f2) continue;
        if (l1 < -30 - .8 * f1 && l2 < -30 - .8 * f2) continue;
        if (f1 < .8) { l1 += (l2 - l1) * (.8 - f1) / (f2 - f1); f1 = .8; }
        if (f2 > 1200) { l2 = l1 + (l2 - l1) * (1200 - f1) / (f2 - f1); f2 = 1200; }
        const ya = Math.max(Math.ceil(v.hor + kk / f2), yMin), yb = Math.min(Math.floor(v.hor + kk / f1), yMax);
        for (let y = ya; y <= yb; y++) { const d = kk / (y - v.hor); rows[y].push(l1 + (l2 - l1) * (d - f1) / (f2 - f1)); }
      }
    }
    function cam(pos, v) {
      const m = X.length; if (m < 2) { cn = 0; return; }
      const u = Math.min(Math.max(pos / DS, 0), m - 1.001), k = Math.floor(u), t = u - k;
      Px = X[k] + (X[k + 1] - X[k]) * t; Py = Y[k] + (Y[k + 1] - Y[k]) * t; th = TH[k] + (TH[k + 1] - TH[k]) * t; psi = th;
      const sn = Math.sin(th), cc = Math.cos(th), kb = Math.min(m - 1, Math.ceil((pos + 1200) / DS));
      ca = Math.max(0, Math.floor((pos - 8) / DS)); cn = 0; let pf = -1e9;
      for (let q = ca; q <= kb && cn < 440; q++) {
        const dx = X[q] - Px, dy = Y[q] - Py, f = dx * sn + dy * cc;
        if (f < pf - .5) break; // путь развернулся назад: дальше не видно
        CF[cn] = f; CL[cn] = dx * cc - dy * sn; CP[cn] = TH[q] - th; cn++; pf = f;
      }
      if (v) side(pos, v);
    }
    function lat(d) { // боковое смещение пути на глубине d (м вперёд)
      if (cn < 2) return 0;
      if (d <= CF[0]) return CL[0];
      if (d >= CF[cn - 1]) return CL[cn - 1];
      let lo = 0, hi = cn - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (CF[m] <= d) lo = m; else hi = m; }
      return CL[lo] + (CL[hi] - CL[lo]) * (d - CF[lo]) / (CF[hi] - CF[lo]);
    }
    function P(s, ox) { // точка рядом с путём: s — метр пути, ox — смещение вправо; возвращает глубину d и боковое l в кадре камеры
      const u = s / DS - ca; if (!(u >= 0 && u <= cn - 1)) return null;
      const k = Math.floor(u), t = u - k, k2 = Math.min(cn - 1, k + 1);
      const f = CF[k] + (CF[k2] - CF[k]) * t, l = CL[k] + (CL[k2] - CL[k]) * t, ph = CP[k] + (CP[k2] - CP[k]) * t;
      return { d: f - ox * Math.sin(ph), l: l + ox * Math.cos(ph) };
    }
    function blocked(s, ox, hw) { // стоит ли предмет на чужих рельсах
      const m = X.length; if (m < 2 || s < 0 || s > len) return true;
      const k = s / DS, i = Math.min(m - 2, Math.floor(k)), t = k - i, h = TH[i] + (TH[i + 1] - TH[i]) * t;
      const wx = X[i] + (X[i + 1] - X[i]) * t + ox * Math.cos(h), wy = Y[i] + (Y[i + 1] - Y[i]) * t - ox * Math.sin(h), lim = 2.5 + hw * .5, cx = Math.floor(wx / CELL), cy = Math.floor(wy / CELL);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const g = G.grid.get(cellKey(cx + a, cy + b)); if (!g) continue;
        for (const q of g) if (!segSet.has(q) && segDist(q, wx, wy) < lim) return true;
      }
      return false;
    }
    function dist(s) { if (!cxy || X.length < 2) return 1e9; const i = Math.min(X.length - 1, Math.max(0, Math.round(s / DS))); return Math.hypot(X[i] - cxy[0], Y[i] - cxy[1]); }

    /* ---- управление ---- */
    function update(p) {
      curPos = p;
      if (extend(p + 2600)) resample();
      if (!G.synth && X.length && ++tick % 45 === 0) G.around(X[X.length - 1], Y[Y.length - 1], 2400);
    }
    function choose(j, d) {
      if (!j.edges[d] || d === j.dir) return false;
      let k = ids.length - 1; while (k > 0 && !(ids[k] === j.node && Math.abs(cs[k] - j.s) < .5)) k--;
      if (ids[k] !== j.node) return false;
      choice.set(j.key, d);
      ids.length = px.length = py.length = cs.length = sg.length = k + 1; endPrev = k > 0 ? ids[k - 1] : null;
      juncs = juncs.filter(x => x.s < j.s - .5); // стрелку пересоздаст extend уже с выбранным направлением
      extend(curPos + 2600); resample(); return true;
    }
    function prune(s) { while (juncs.length && juncs[0].s < s) baseSalt = juncs.shift().salt; }
    function salt(s) { let sl = baseSalt; for (const j of juncs) if (j.s <= s) sl = j.salt; return sl; }
    function reset() { choice.clear(); baseSalt = 0; curPos = 0; startRoute(); extend(1800); resample(); }
    async function boot() {
      if (!G.synth) await G.load(...G.tileOf(sxy[0], sxy[1]));
      startRoute();
      for (let i = 0; i < 40; i++) {
        extend(1500); if (cs[cs.length - 1] >= 1500 || !wait) break;
        await Promise.all(G.pending()); await sleep(250);
      }
      if (cs[cs.length - 1] < 300) throw new Error('рядом со стартом мало путей');
      resample();
    }
    return {
      synth: G.synth, graph: G, boot, reset, update, cam, lat, P, blocked, salt, dist, prune, choose,
      get len() { return len; }, get psi() { return psi; }, get juncs() { return juncs; }, get stations() { return stns; }, get rows() { return rows; }, get waiting() { return wait; }
    };
  }

  async function create(o) {
    o = o || {};
    const G = new Graph({ lat0: o.synthetic ? 0 : o.start[0], lon0: o.synthetic ? 0 : o.start[1], synth: !!o.synthetic, fetch: o.fetch, overpass: o.overpass, onStatus: o.onStatus });
    if (o.synthetic) buildSynth(G);
    const W = makeWorld(G, o); await W.boot(); return W;
  }
  root.A51Gis = { create, DS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.A51Gis;
})(typeof window !== 'undefined' ? window : globalThis);
