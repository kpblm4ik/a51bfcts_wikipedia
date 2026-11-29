/* A51Rail — низкополигональная железная дорога для ивента «Деньги с неба».
   Что делает: рисует путь, станции, автоэстакады и контактную сеть плоскими многоугольниками (flat shading), показывает род тока,
   считает улучшения (токоприёмник, электромотор) и их магазин. Подключается через event-boot.js; event.js и event-gis*.js не правятся.
   Электрификация: по умолчанию тянется из OpenStreetMap (electrified / voltage / frequency) и приводится к классам легенды карты SIMCARGO (3000 В пост., 25000 В и 15000 В перем., 750/1560 В пост., без электрификации). Чтобы подставить карту SIMCARGO,
   достаточно определить до игры window.A51Electro = { load(bbox, graph) -> Promise<[{ t:'dc'|'ac'|'x', v:вольты, pts:[[lat,lon],...] }]> },
   bbox = [юг, запад, север, восток]. Ничего больше менять не нужно. */
(function (root) {
  'use strict';
  if (root.A51Rail) return;

  /* ================= настройки ================= */
  const CFG = {
    base: 40,                      // обычная скорость дрезины, км/ч
    pantKmh: 120,                  // токоприёмник: скорость на электрифицированных путях
    motorKmh: 80, motorMax: 120, spdStep: 10,   // электромотор: стартовая скорость, потолок, шаг улучшения
    rangeKm: 20, rangeStep: 10,    // электромотор: запас хода, шаг улучшения
    price: { pant: 20, motor: 5 },
    spdCost: [5, 8, 12, 16],       // цены улучшений скорости мотора (80→90→100→110→120)
    rngCost: [3, 5, 8, 12],        // цены улучшений запаса хода (20→30→40→50→60 км)
    tile: 2400, bridgeEvery: 700
  };
  const HZ = [196, 202, 204], SNOW = [238, 243, 247];
  const clamp = (a, lo, hi) => a < lo ? lo : a > hi ? hi : a;
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const lerp = (c, t, k) => [c[0] + (t[0] - c[0]) * k, c[1] + (t[1] - c[1]) * k, c[2] + (t[2] - c[2]) * k];
  const rgb = c => 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
  const hash = n => { n = Math.imul(n ^ n >>> 16, 0x45d9f3b); n = Math.imul(n ^ n >>> 16, 0x45d9f3b); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const fogK = d => (1 - Math.exp(-d / 380)) * .95;
  const A = { E: null };           // публичный объект; A.E — кадр камеры из event.js
  const S = { ov: null, bat: 0, el: undefined, dead: false, note: 0 };
  const fail = e => { S.dead = true; console.error('A51Rail:', e); };
  const ok = () => !S.dead && !!(A.E && A.E.GW);

  /* ================= состояние улучшений ================= */
  const up = () => { const c = root.A51Core; if (!c) return { pant: 0, motor: 0, spd: 0, rng: 0 }; const st = c.st; st.up = st.up || { pant: 0, motor: 0, spd: 0, rng: 0 }; return st.up; };
  const rangeM = () => (CFG.rangeKm + up().rng * CFG.rangeStep) * 1000;
  const motorKmh = () => Math.min(CFG.motorMax, CFG.motorKmh + up().spd * CFG.spdStep);
  function kmh() { const u = up(); let k = CFG.base; if (u.motor && S.bat > 0) k = Math.max(k, motorKmh()); if (u.pant && S.el) k = Math.max(k, CFG.pantKmh); return k; }
  const rate = dv => dv > .05 ? Math.min(.6, 1.1 / dv) : dv < -.05 ? Math.min(.6, 1.6 / -dv) : .6;   // плавный разгон ~1,1 м/с², торможение ~1,6 м/с²

  /* ================= электрификация ================= */
  const EL = { lat0: null, lon0: null, tiles: new Map(), seg: [], grid: new Map() };
  const ck = (ix, iy) => ix * 100003 + iy;
  function elReset(G) { EL.lat0 = G.lat0; EL.lon0 = G.lon0; EL.tiles.clear(); EL.seg.length = 0; EL.grid.clear(); }
  /* Классы по легенде карты SIMCARGO: постоянный ток 3000 В; переменный 25000 В; переменный 15000 В; постоянный 750 / 1560 В; без электрификации.
     Теги OSM приводятся к этим же классам: род тока по frequency (0 — постоянный) или по напряжению, напряжение подтягивается к ближайшему классу легенды. */
  const LEGEND = [
    { id: 'dc3000', t: 'dc', v: 3000, n: 'постоянный ток 3000 В' },
    { id: 'ac25', t: 'ac', v: 25000, n: 'переменный ток 25000 В' },
    { id: 'ac15', t: 'ac', v: 15000, n: 'переменный ток 15000 В' },
    { id: 'dcLow', t: 'dc', v: 1500, n: 'постоянный ток 750, 1560 В' }
  ];
  const nums = x => String(x == null ? '' : x).split(';').map(parseFloat).filter(isFinite);
  function kindOf(tg) {
    const v0 = nums(tg.voltage)[0] || 0, f = nums(tg.frequency)[0];
    let t = 'x', v = v0;
    if (f === 0 || (v0 && v0 <= 3300 && !(f > 0))) t = 'dc'; else if (f > 0 || v0 >= 10000) t = 'ac';
    if (t === 'ac' && v0) v = v0 >= 20000 ? 25000 : v0 >= 12000 ? 15000 : v0;
    else if (t === 'dc' && v0 >= 2500) v = 3000;
    return { t, v };
  }
  async function osmLoad(bb, G) {
    const q = '[out:json][timeout:25];way["railway"="rail"]["electrified"~"^(contact_line|yes|overhead)$"](' + bb.map(v => v.toFixed(5)).join(',') + ');out tags geom qt;';
    const j = G && G.overpass ? await G.overpass(q) : await (await root.fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q))).json();
    const out = [];
    for (const e of j.elements || []) { if (e.type !== 'way' || !e.geometry) continue; const k = kindOf(e.tags || {}); out.push({ t: k.t, v: k.v, pts: e.geometry.map(p => [p.lat, p.lon]) }); }
    return out;
  }
  function elAdd(G, w) {
    const P = w.pts.map(p => G.xy(p[0], p[1]));
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], id = EL.seg.length; EL.seg.push([a[0], a[1], b[0], b[1], w.t, w.v]);
      const x1 = Math.floor(Math.min(a[0], b[0]) / 50), x2 = Math.floor(Math.max(a[0], b[0]) / 50), y1 = Math.floor(Math.min(a[1], b[1]) / 50), y2 = Math.floor(Math.max(a[1], b[1]) / 50);
      for (let ix = x1; ix <= x2; ix++) for (let iy = y1; iy <= y2; iy++) { const k = ck(ix, iy); (EL.grid.get(k) || EL.grid.set(k, []).get(k)).push(id); }
    }
  }
  function elLoad(G, tx, ty) {
    const k = tx + ',' + ty, t = { s: 'loading', t: Date.now() }; EL.tiles.set(k, t);
    const x0 = tx * CFG.tile, y0 = ty * CFG.tile, pad = 120;
    const bb = [G.lat0 + (y0 - pad) / G.ky, G.lon0 + (x0 - pad) / G.kx, G.lat0 + (y0 + CFG.tile + pad) / G.ky, G.lon0 + (x0 + CFG.tile + pad) / G.kx];
    const src = root.A51Electro && typeof root.A51Electro.load === 'function' ? root.A51Electro.load.bind(root.A51Electro) : osmLoad;
    Promise.resolve().then(() => src(bb, G)).then(ws => { for (const w of ws || []) elAdd(G, w); t.s = 'ok'; }, e => { t.s = 'fail'; t.t = Date.now(); console.warn('A51Rail electro:', e && e.message || e); });
  }
  /* что за контактная сеть в точке графа: {t:'dc'|'ac'|'x', v} — есть; null — нет; undefined — данные ещё грузятся */
  function elAt(G, x, y) {
    if (EL.lat0 !== G.lat0 || EL.lon0 !== G.lon0) elReset(G);
    const tx = Math.floor(x / CFG.tile), ty = Math.floor(y / CFG.tile), k = tx + ',' + ty, t = EL.tiles.get(k);
    if (!t || (t.s === 'fail' && Date.now() - t.t > 20000)) { elLoad(G, tx, ty); return undefined; }
    if (t.s !== 'ok') return undefined;
    let best = null, bd = 81; const cx = Math.floor(x / 50), cy = Math.floor(y / 50);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = EL.grid.get(ck(cx + i, cy + j)); if (!a) continue;
      for (const id of a) {
        const s = EL.seg[id], dx = s[2] - s[0], dy = s[3] - s[1], L = dx * dx + dy * dy; let u = L ? ((x - s[0]) * dx + (y - s[1]) * dy) / L : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = s[0] + u * dx - x, ey = s[1] + u * dy - y, d2 = ex * ex + ey * ey; if (d2 < bd) { bd = d2; best = s; }
      }
    }
    return best ? { t: best[4], v: best[5] } : null;
  }
  function statusAt(E, s) {
    const G = E && E.GW; if (!G || !G.P || typeof G.px !== 'number') return null;
    const p = G.P(s, 0); if (!p) return undefined;
    const sn = Math.sin(G.psi), cs = Math.cos(G.psi);
    return elAt(G.graph, G.px + p.d * sn + p.l * cs, G.py + p.d * cs - p.l * sn);
  }
  const kv = v => { const k = v / 1000; return String(k >= 10 ? Math.round(k) : Math.round(k * 100) / 100).replace('.', ','); };
  const elLabel = e => e === undefined ? '' : !e ? 'без контактной сети' : (e.t === 'dc' ? '⚡ постоянный ток' : e.t === 'ac' ? '⚡ переменный ток' : '⚡ контактная сеть') + (e.v && e.t !== 'x' ? ' · ' + kv(e.v) + ' кВ' : '');
  const behind = new Map();        // уже пройденные опоры: P() позади камеры не работает, помним их статус
  const wired = s => { const st = statusAt(A.E, s); if (st) return true; if (st === undefined) { const r = behind.get(s); return !!(r && r.st); } return false; };

  /* ================= маленький 3D: плоские многоугольники ================= */
  class Mesh {
    constructor() { this.f = []; }
    q(p, c, n, o) { this.f.push({ p, c: hex(c), n, s: !!(o && o.s), l: o && o.l || 0 }); return this; }
    /* параллелепипед; nz режет длинные грани на куски (иначе сортировка по глубине ошибается); ax:'x' — резать вдоль x; nb — без дна; s — снег сверху; l — слой (1,2: наклейки поверх стен) */
    box(xa, ya, za, xb, yb, zb, c, o) {
      o = o || {};
      if (o.ax === 'x') {
        const i0 = this.f.length; this.box(za, ya, xa, zb, yb, xb, c, Object.assign({}, o, { ax: 0 }));
        for (let i = i0; i < this.f.length; i++) { const f = this.f[i]; f.p = f.p.map(q => [q[2], q[1], q[0]]); f.n = [f.n[2], f.n[1], f.n[0]]; }
        return this;
      }
      const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), y0 = Math.min(ya, yb), y1 = Math.max(ya, yb), z0 = Math.min(za, zb), z1 = Math.max(za, zb), nz = o.nz || 1, so = { l: o.l }, to = { s: o.s, l: o.l };
      for (let i = 0; i < nz; i++) {
        const a = z0 + (z1 - z0) * i / nz, b = z0 + (z1 - z0) * (i + 1) / nz;
        this.q([[x1, y0, a], [x1, y1, a], [x1, y1, b], [x1, y0, b]], c, [1, 0, 0], so);
        this.q([[x0, y0, a], [x0, y1, a], [x0, y1, b], [x0, y0, b]], c, [-1, 0, 0], so);
        this.q([[x0, y1, a], [x1, y1, a], [x1, y1, b], [x0, y1, b]], c, [0, 1, 0], to);
        if (!o.nb) this.q([[x0, y0, a], [x1, y0, a], [x1, y0, b], [x0, y0, b]], c, [0, -1, 0], so);
      }
      this.q([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c, [0, 0, 1], so);
      this.q([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], c, [0, 0, -1], so);
      return this;
    }
    /* двускатная крыша, конёк вдоль z; cg — цвет фронтонов */
    roof(xa, xb, y0, h, za, zb, c, cg) {
      const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), xm = (x0 + x1) / 2, hw = (x1 - x0) / 2, ln = Math.hypot(h, hw);
      this.q([[x0, y0, za], [xm, y0 + h, za], [xm, y0 + h, zb], [x0, y0, zb]], c, [-h / ln, hw / ln, 0], { s: 1 });
      this.q([[x1, y0, za], [xm, y0 + h, za], [xm, y0 + h, zb], [x1, y0, zb]], c, [h / ln, hw / ln, 0], { s: 1 });
      this.q([[x0, y0, zb], [xm, y0 + h, zb], [x1, y0, zb]], cg || c, [0, 0, 1]);
      this.q([[x0, y0, za], [xm, y0 + h, za], [x1, y0, za]], cg || c, [0, 0, -1]);
      return this;
    }
  }
  const mirror = m => { const r = new Mesh(); for (const f of m.f) r.f.push({ p: f.p.map(q => [-q[0], q[1], q[2]]), c: f.c, n: [-f.n[0], f.n[1], f.n[2]], s: f.s, l: f.l }); return r; };
  function clipNear(P, dm) {
    const o = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], ia = a[0] >= dm, ib = b[0] >= dm;
      if (ia) o.push(a);
      if (ia !== ib) { const t = (dm - a[0]) / (b[0] - a[0]); o.push([dm, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
    }
    return o;
  }
  /* точки в кадре камеры: [d вперёд, l вправо, y вверх]; объект стоит в (f.d, f.l) и повёрнут на f.phi вдоль пути */
  function drawMesh(g, M, f, E) {
    const cp = Math.cos(f.phi), sp = Math.sin(f.phi), F = E.F, cx = E.cx, hor = E.hor, ch = E.camH, list = [];
    for (const fc of M.f) {
      const n = fc.n, nD = n[2] * cp - n[0] * sp, nL = n[2] * sp + n[0] * cp; let pts = [];
      for (const q of fc.p) pts.push([f.d + q[2] * cp - q[0] * sp, f.l + q[2] * sp + q[0] * cp, q[1]]);
      const a = pts[0]; if (-nD * a[0] - nL * a[1] + n[1] * (ch - a[2]) <= 0) continue;   // обратная грань
      pts = clipNear(pts, .4); if (pts.length < 3) continue;
      let md = 0; for (const p of pts) md += p[0];
      list.push({ pts, md: md / pts.length, fc, nD, nL });
    }
    list.sort((a, b) => a.fc.l - b.fc.l || b.md - a.md);
    for (const o of list) {
      const fc = o.fc, n = fc.n, sh = .5 + .5 * clamp((-.3 * o.nL + .75 * n[1] - .45 * o.nD) / .93, 0, 1);
      let col = [fc.c[0] * sh, fc.c[1] * sh, fc.c[2] * sh];
      if (fc.s) col = lerp(col, [SNOW[0] * (.8 + .2 * sh), SNOW[1] * (.8 + .2 * sh), SNOW[2] * (.8 + .2 * sh)], .72 * clamp(n[1] * 1.15, 0, 1));
      const s = rgb(lerp(col, HZ, fogK(o.md)));
      g.beginPath();
      for (let i = 0; i < o.pts.length; i++) { const p = o.pts[i], k = F / p[0], x = cx + p[1] * k, y = hor + (ch - p[2]) * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath(); g.fillStyle = s; g.fill(); g.strokeStyle = s; g.lineWidth = .6; g.stroke();
    }
  }
  /* положение объекта у пути: s — метр пути. Позади камеры (где карта пути уже не хранится) экстраполируем по касательной */
  function frame(E, s) {
    const a = E.place(s, 0), a2 = a && E.place(s + 4, 0);
    if (a && a2) return { d: a.d, l: a.l, phi: Math.atan2(a2.l - a.l, a2.d - a.d) };
    const s0 = E.pos + 1, p0 = E.place(s0, 0), p1 = E.place(s0 + 4, 0); if (!p0 || !p1) return null;
    const phi = Math.atan2(p1.l - p0.l, p1.d - p0.d), k = s - s0;
    return { d: p0.d + k * Math.cos(phi), l: p0.l + k * Math.sin(phi), phi };
  }

  /* ================= модели ================= */
  const INS = { dc: '#4d7fe0', ac: '#e8743c', x: '#9aa0a4' };      // цвет изолятора: постоянный / переменный ток / неизвестно
  const MSG = { dc: 'rgba(80,125,225,.85)', ac: 'rgba(232,120,70,.85)', x: 'rgba(80,80,86,.85)' };
  const cache = {};
  const gm = (t, side) => {
    const k = 'g' + t + side; if (cache[k]) return cache[k];
    let m = new Mesh()
      .box(3.0, 0, -.3, 3.6, .55, .3, '#767b7e', { nb: 1 })
      .box(3.18, .55, -.13, 3.42, 7.6, .13, '#8b9093', { s: 1, nb: 1 })
      .box(-.5, 6.95, -.1, 3.42, 7.25, .1, '#7e8386', { s: 1, nb: 1 })
      .box(-.5, 6.5, -.12, -.15, 6.95, .12, INS[t], { nb: 1 });
    if (side < 0) m = mirror(m); return cache[k] = m;
  };
  function portal(xl, xr, rels, t) {
    const m = new Mesh();
    for (const x of [xl, xr]) m.box(x - .35, 0, -.3, x + .35, .55, .3, '#767b7e', { nb: 1 }).box(x - .16, .55, -.14, x + .16, 7.7, .14, '#8b9093', { s: 1, nb: 1 });
    m.box(xl, 7.1, -.1, xr, 7.45, .1, '#7e8386', { s: 1, nb: 1 }).box(xl, 6.75, -.05, xr, 6.85, .05, '#6c7175', { nb: 1 });
    for (const r of rels) m.box(r - .18, 6.45, -.1, r + .18, 7.1, .1, INS[t], { nb: 1 });
    return m;
  }
  const stationCache = {};
  function stationM(sd) {
    if (stationCache[sd]) return stationCache[sd];
    const m = new Mesh();
    m.box(1.8, 0, -45, 5.9, 1.05, 45, '#86867f', { s: 1, nz: 9, nb: 1 })                  // платформа
      .box(1.8, 1.05, -45, 2.15, 1.08, 45, '#c9ae4a', { nz: 9, nb: 1, l: 1 });             // жёлтая кромка
    for (const z of [-32, -16, 0, 16, 32]) m.box(5.0, 1.05, z - .13, 5.28, 4.35, z + .13, '#4e5a60', { nb: 1 });
    m.box(2.2, 4.35, -36, 6.3, 4.6, 36, '#5d6e77', { s: 1, nz: 8 })                        // навес
      .box(2.2, 4.1, -36, 2.35, 4.6, 36, '#9b3a32', { nz: 8, nb: 1, l: 1 })
      .box(8.6, 0, -19, 15.6, 4.5, 19, '#c9b06a', { nz: 4 })                               // здание
      .roof(8.2, 16.0, 4.5, 2.3, -19.5, 19.5, '#6a2e26', '#c9b06a');
    for (const z of [-15, -10, -5, 5, 10, 15]) m.box(8.55, 1.4, z - .8, 8.6, 3.4, z + .8, '#26323a', { nb: 1, l: 2 });   // окна
    m.box(8.55, 0, -1.4, 8.6, 2.6, 1.4, '#3a2c22', { nb: 1, l: 2 }).box(8.5, 3.55, -3, 8.6, 4.35, 3, '#1f4a3a', { nb: 1, l: 2 });   // дверь и вывеска
    return stationCache[sd] = sd < 0 ? mirror(m) : m;
  }
  let bridgeCache = null;
  function bridgeM() {
    if (bridgeCache) return bridgeCache;
    const m = new Mesh(), C = '#9d9d98', R = '#3b3e41', Y = 7.8, dx = 27, ln = Math.hypot(Y, dx);
    m.box(-17, 6.85, -4.8, 17, Y, 4.8, C, { ax: 'x', nz: 4 })                              // плита
      .box(-17, Y - .01, -4.4, 17, Y + .02, 4.4, R, { ax: 'x', nz: 4, nb: 1, l: 1 })       // проезжая часть
      .box(-17, Y, -4.8, 17, Y + .85, -4.4, '#b5b5b0', { ax: 'x', nz: 4, s: 1, nb: 1 })    // ограждения
      .box(-17, Y, 4.4, 17, Y + .85, 4.8, '#b5b5b0', { ax: 'x', nz: 4, s: 1, nb: 1 })
      .box(-17, 0, -4.8, -14.8, 6.85, 4.8, C, { nb: 1 }).box(14.8, 0, -4.8, 17, 6.85, 4.8, C, { nb: 1 });   // опоры
    for (let x = -15; x < 15; x += 4) m.box(x, Y + .02, -.12, x + 2, Y + .03, .12, '#d9d9d2', { nb: 1, l: 2 });
    for (const sg of [-1, 1]) {   // съезды: поверхность, боковые стенки, плоская дорога дальше
      m.q([[sg * 17, Y, -4.4], [sg * 17, Y, 4.4], [sg * 44, 0, 4.4], [sg * 44, 0, -4.4]], R, [sg * Y / ln, dx / ln, 0], { l: 1 });
      for (const z of [-4.8, 4.8]) m.q([[sg * 17, 0, z], [sg * 17, Y, z], [sg * 44, 0, z]], C, [0, 0, Math.sign(z)]);
      m.q([[sg * 44, .02, -4.4], [sg * 44, .02, 4.4], [sg * 90, .02, 4.4], [sg * 90, .02, -4.4]], R, [0, 1, 0], { l: 1 });
    }
    return bridgeCache = m;
  }
  const bridgeS = k => hash(k * 131 + 7) < .35 ? null : k * CFG.bridgeEvery + 150 + hash(k * 17 + 3) * 400;

  /* ================= путь: насыпь, шпалы, рельсы ================= */
  const SM = [1.2, 3, 5, 7.5, 10, 13, 16.5, 20, 25, 30, 36, 43, 51, 61, 73, 88, 106, 128, 155, 188, 228, 278, 338, 410, 490, 570];
  const SS = [2.5, 4, 6, 8.5, 11.5, 15, 19, 24, 30, 38, 48, 60, 76, 96, 122, 155, 195, 245, 305, 380, 470];
  const CT = hex('#b4bcc1'), CSL = hex('#8b949a'), CSR = hex('#7b848a'), CRL = hex('#a7aeb2'), CBS = hex('#3e4244'), CSLP = hex('#5d4e43');
  function frames(T) {
    for (let i = 0; i < T.length; i++) {
      const a = T[Math.max(0, i - 1)], b = T[Math.min(T.length - 1, i + 1)]; let td = b.d - a.d, tl = b.l - a.l; const n = Math.hypot(td, tl) || 1; td /= n; tl /= n;
      T[i].rd = -tl; T[i].rl = td;
    }
    return T;
  }
  function poly(g, E, P, col, fk) {
    P = clipNear(P, .5); if (P.length < 3) return;
    g.beginPath();
    for (let i = 0; i < P.length; i++) { const k = E.F / P[i][0], x = E.cx + P[i][1] * k, y = E.hor + (E.camH - P[i][2]) * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.closePath(); const s = rgb(lerp(col, HZ, fk)); g.fillStyle = s; g.fill(); g.strokeStyle = s; g.lineWidth = .5; g.stroke();
  }
  function seg(g, E, T, i, xa, ya, xb, yb, col, fk) {
    const a = T[i], b = T[i + 1]; if (b.d < .6) return;
    poly(g, E, [[a.d + xa * a.rd, a.l + xa * a.rl, ya], [a.d + xb * a.rd, a.l + xb * a.rl, yb], [b.d + xb * b.rd, b.l + xb * b.rl, yb], [b.d + xa * b.rd, b.l + xa * b.rl, ya]], col, fk);
  }
  function at(T, d) {
    for (let i = 0; i < T.length - 1; i++) if (d >= T[i].d && d <= T[i + 1].d) { const a = T[i], b = T[i + 1], u = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0; return { l: a.l + (b.l - a.l) * u, rd: a.rd + (b.rd - a.rd) * u, rl: a.rl + (b.rl - a.rl) * u }; }
    return null;
  }
  function drawTrack(g, E, T) {
    const n = T.length; if (n < 2) return;
    for (let i = n - 2; i >= 0; i--) {                         // насыпь
      const fk = fogK((T[i].d + T[i + 1].d) / 2);
      seg(g, E, T, i, -1.9, 0, -1.5, .3, CSL, fk); seg(g, E, T, i, 1.5, .3, 1.9, 0, CSR, fk); seg(g, E, T, i, -1.5, .3, 1.5, .3, CT, fk);
    }
    const off = ((-E.pos % .65) + .65) % .65;                   // шпалы близко к камере
    for (let d = 1.3 + off; d < 42 && d <= T[n - 1].d; d += .65) {
      if (d < T[0].d) continue; const c = at(T, d); if (!c) continue;
      const td = c.rl, tl = -c.rd, P = (x, e) => [d + x * c.rd + e * td, c.l + x * c.rl + e * tl, .335];
      poly(g, E, [P(-1.3, -.11), P(1.3, -.11), P(1.3, .11), P(-1.3, .11)], CSLP, fogK(d));
    }
    for (let i = n - 2; i >= 0; i--) {                         // рельсы: подошва-тень и головка
      const fk = fogK((T[i].d + T[i + 1].d) / 2);
      for (const c of [-.7175, .7175]) { seg(g, E, T, i, c - .12, .31, c + .12, .31, CBS, fk); seg(g, E, T, i, c - .055, .47, c + .055, .47, CRL, fk); }
    }
  }
  const mainTrack = E => frames(SM.map(d => ({ d, l: E.lat(d) })));
  /* соседние пути берём из строк экрана event-gis (rows[y] — боковые смещения путей на этой строке) и склеиваем в линии */
  function sideTracks(E) {
    const rows = E.GW.rows; if (!rows || !rows.length) return [];
    const act = [], out = [], k = E.camH * E.F; let mark = 0, lastY = -1;
    for (const d0 of SS) {
      const y = Math.round(E.hor + k / d0); if (y < 0 || y >= rows.length || y === lastY) continue; lastY = y;
      const r = rows[y]; if (!r || !r.length) continue; const d = k / (y - E.hor); if (!(d > .5)) continue;
      const m = E.lat(d); mark++;
      const u = r.filter(v => Math.abs(v - m) > 1.6).sort((a, b) => a - b), dd = [];
      for (const v of u) if (!dd.length || v - dd[dd.length - 1] > .7) dd.push(v);
      for (const v of dd) {
        let b = null, bq = 1e9; const lim = 2 + .03 * d;
        for (const t of act) { if (t.mark === mark) continue; const q = Math.abs(t.pts[t.pts.length - 1].l - v); if (q < lim && q < bq) { bq = q; b = t; } }
        if (b) { b.pts.push({ d, l: v }); b.mark = mark; } else { const t = { pts: [{ d, l: v }], mark }; act.push(t); out.push(t.pts); }
      }
    }
    return out.filter(p => p.length > 1).map(frames);
  }
  function tracks(E) {
    if (!ok()) return;
    try { const g = E.g; for (const T of sideTracks(E)) drawTrack(g, E, T); drawTrack(g, E, mainTrack(E)); } catch (e) { fail(e); }
  }

  /* ================= контактная сеть, станции, эстакады ================= */
  function relsAt(E, d, l0) {   // боковые смещения путей рядом (включая свой) на глубине d
    const rows = E.GW && E.GW.rows, arr = []; if (rows && rows.length) {
      const y = Math.round(E.hor + E.camH * E.F / d), r = y >= 0 && y < rows.length ? rows[y] : null;
      if (r) for (const v of r) { const x = v - l0; if (Math.abs(x) > 1.8 && Math.abs(x) < 15) arr.push(x); }
    }
    arr.sort((a, b) => a - b); const out = [0];
    for (let i = 0; i < arr.length; i++) if (!i || arr[i] - arr[i - 1] > 2) out.push(arr[i]);
    return out.sort((a, b) => a - b);
  }
  function mastInfo(E, s) {
    let st = statusAt(E, s); const rec = behind.get(s);
    if (st === undefined) { if (!rec) return null; st = rec.st; } else if (!st) { behind.delete(s); return null; }
    const f = frame(E, s); if (!f) return null;
    const rels = s < E.pos - 8 && rec ? rec.rels : relsAt(E, f.d, f.l); behind.set(s, { st, rels });
    return { st, f, rels };
  }
  function items(list, E) {
    if (S.dead) return;
    try {
      const stn = E.stations(), br = [];
      for (const t of stn) { const s = (t.s0 + t.s1) / 2, f = frame(E, s); if (f && f.d > -60 && f.d < 600) list.push({ o: { mesh: 1, k: 'st', f, sd: t.side || 1, name: t.name }, d: Math.max(.9, f.d), l: f.l }); }
      for (let k = Math.floor((E.pos - 40) / CFG.bridgeEvery), k1 = Math.floor((E.pos + 600) / CFG.bridgeEvery); k <= k1; k++) {
        const s = bridgeS(k); if (s === null || s < E.pos - 20 || s > E.pos + 580) continue;
        if (stn.some(t => s > t.s0 - 130 && s < t.s1 + 130) || (E.GW && E.GW.juncs.some(j => Math.abs(j.s - s) < 160))) continue;
        const f = frame(E, s); if (f) { br.push(s); list.push({ o: { mesh: 1, k: 'br', f }, d: Math.max(.9, f.d), l: f.l }); }
      }
      const ms = [];
      for (let s = Math.floor(E.pos / 50) * 50 - 50; s < E.pos + 520; s += 50) {
        if (br.some(b => Math.abs(b - s) < 9)) { ms.push(null); continue; }
        const m = mastInfo(E, s); if (m) { m.s = s; const sn = stn.find(t => s >= t.s0 - 8 && s <= t.s1 + 8); m.stn = sn ? (sn.side || 1) : 0; } ms.push(m);
      }
      for (let i = 0; i < ms.length; i++) {
        const m = ms[i]; if (!m) continue; const nx = ms[i + 1];
        list.push({ o: { mesh: 1, k: 'mast', f: m.f, m: { st: m.st, rels: m.rels, stn: m.stn, nx: nx ? { f: nx.f, rels: nx.rels } : null, odd: Math.abs(m.s / 50) & 1 } }, d: Math.max(.9, m.f.d), l: m.f.l });
      }
      for (const k of behind.keys()) if (k < E.pos - 300) behind.delete(k);
    } catch (e) { fail(e); }
  }
  function wire(g, E, Ap, Bp, yA, yB, sag, col) {
    let a = Ap, b = Bp; if (a[0] < .5 && b[0] < .5) return;
    if (a[0] < .5) { const t = (.5 - a[0]) / (b[0] - a[0]); a = [.5, a[1] + (b[1] - a[1]) * t]; } else if (b[0] < .5) { const t = (.5 - b[0]) / (a[0] - b[0]); b = [.5, b[1] + (a[1] - b[1]) * t]; }
    const F = E.F, p = (d, l, y) => [E.cx + l * F / d, E.hor + (E.camH - y) * F / d];
    const pa = p(a[0], a[1], yA), pb = p(b[0], b[1], yB), pm = p((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (yA + yB) / 2 - sag), dm = (a[0] + b[0]) / 2;
    g.globalAlpha = 1 - fogK(dm) * .85; g.strokeStyle = col; g.lineWidth = clamp(.025 * F / dm, .7, 2);
    g.beginPath(); g.moveTo(pa[0], pa[1]); g.quadraticCurveTo(2 * pm[0] - (pa[0] + pb[0]) / 2, 2 * pm[1] - (pa[1] + pb[1]) / 2, pb[0], pb[1]); g.stroke(); g.globalAlpha = 1;
  }
  function drawMast(g, E, o) {
    const m = o.m, t = m.st.t, f = o.f, multi = m.rels.length > 1 && !m.stn; let M;
    if (multi) {
      const xl = Math.min(-3.2, m.rels[0] - 2.8), xr = Math.max(3.2, m.rels[m.rels.length - 1] + 2.8), key = 'p' + t + (xl * 2 | 0) + '_' + (xr * 2 | 0) + '_' + m.rels.map(r => r * 2 | 0).join(',');
      if (Object.keys(cache).length > 300) for (const k of Object.keys(cache)) if (k[0] === 'p') delete cache[k];
      M = cache[key] || (cache[key] = portal(xl, xr, m.rels, t));    // П-образная опора: перекрывает все пути
    } else M = gm(t, m.stn ? -m.stn : 1);                           // Г-образная консоль: один путь (на станции — со стороны, противоположной платформе)
    if (f.d < 420) drawMesh(g, M, f, E);
    if (!m.nx) return;
    const n2 = m.nx, odd = m.odd ? 1 : -1;
    for (const r of m.rels) {
      let r2 = null, bd = 2.5; for (const q of n2.rels) if (Math.abs(q - r) < bd) { bd = Math.abs(q - r); r2 = q; }
      if (r2 === null) continue;
      const xa = r + .22 * odd, xb = r2 - .22 * odd, A1 = [f.d - xa * Math.sin(f.phi), f.l + xa * Math.cos(f.phi)], B1 = [n2.f.d - xb * Math.sin(n2.f.phi), n2.f.l + xb * Math.cos(n2.f.phi)];
      wire(g, E, A1, B1, 5.8, 5.8, 0, 'rgba(28,28,30,.9)');          // контактный провод
      wire(g, E, A1, B1, 7.0, 7.0, .9, MSG[t] || MSG.x);             // несущий трос (цвет — род тока)
      if (A1[0] > 1 && B1[0] > 1) {                                  // струны
        g.strokeStyle = 'rgba(40,40,44,.6)'; g.lineWidth = .7; g.beginPath();
        for (const u of [.25, .5, .75]) { const d = A1[0] + (B1[0] - A1[0]) * u, l = A1[1] + (B1[1] - A1[1]) * u, yt = 7.0 - .9 * 4 * u * (1 - u), k = E.F / d; g.moveTo(E.cx + l * k, E.hor + (E.camH - yt) * k); g.lineTo(E.cx + l * k, E.hor + (E.camH - 5.8) * k); }
        g.stroke();
      }
    }
  }
  function drawStation(g, E, o) {
    const f = o.f, sd = o.sd; drawMesh(g, stationM(sd), f, E);
    const cp = Math.cos(f.phi), sp = Math.sin(f.phi), x = 8.45 * sd, D = f.d - x * sp, L = f.l + x * cp, xc = f.d * sp - f.l * cp;
    if (D < 6 || D > 320 || (sd > 0 ? xc > 8.45 : xc < -8.45)) return;
    const px = .55 * E.F / D; if (px < 6) return;
    g.font = '700 ' + Math.min(26, px).toFixed(1) + 'px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(242,239,228,' + (1 - fogK(D)).toFixed(2) + ')';
    g.fillText(o.name, E.cx + L * E.F / D, E.hor + (E.camH - 3.95) * E.F / D); g.textBaseline = 'alphabetic';
  }
  function draw(it, E) {
    if (S.dead) return; const o = it.o, g = E.g;
    try { if (o.k === 'st') drawStation(g, E, o); else if (o.k === 'br') drawMesh(g, bridgeM(), o.f, E); else if (o.k === 'mast') drawMast(g, E, o); } catch (e) { fail(e); }
  }
  function reserved(o) { if (!ok()) return false; const b = bridgeS(Math.floor(o.s / CFG.bridgeEvery)); return b !== null && Math.abs(o.s - b) < 8; }   // под эстакадой деревья и дома не ставим

  /* ================= ход: запас хода, станции, HUD ================= */
  function note(txt) {
    const n = S.ov && S.ov.querySelector('#evNote'); if (!n) return; n.textContent = txt; n.style.opacity = 1; clearTimeout(S.note); S.note = setTimeout(() => { n.style.opacity = 0; }, 3500);
  }
  const fmtKm = m => String(Math.round(m / 100) / 10).replace('.', ',');
  function hud() {
    const o = S.ov; if (!o) return; const a = o.querySelector('#evEl'), b = o.querySelector('#evBat'); if (!a || !b) return; const u = up();
    const t = elLabel(S.el), bt = u.motor ? '🔋 ' + fmtKm(S.bat) + ' / ' + fmtKm(rangeM()) + ' км' + (u.pant && S.el ? ' · питание от сети' : '') : '';
    if (a.textContent !== t) a.textContent = t; if (b.textContent !== bt) b.textContent = bt;
  }
  function tick(dt, v, pos) {
    if (S.dead) return;
    try {
      const E = A.E;
      if (E && E.GW) { const e = statusAt(E, pos + 1); if (e !== undefined) S.el = e; statusAt(E, pos + 600); statusAt(E, pos + 1100); }   // заодно подгружаем карту вперёд
      const u = up(), on = !!(u.pant && S.el);
      if (u.motor) {
        if (on) S.bat = Math.min(rangeM(), S.bat + v * dt * .5);                       // под проводом мотор питается от сети и подзаряжается
        else if (S.bat > 0) { S.bat = Math.max(0, S.bat - v * dt); if (S.bat === 0) note('🔋 Запас хода кончился: едем на 40 км/ч до станции'); }
        if (E) for (const t of E.stations()) if (pos >= t.s0 && pos <= t.s1 && S.bat < rangeM() - 50) { S.bat = rangeM(); note('🔌 Заряд восполнен · ' + t.name); break; }
      }
      hud();
    } catch (e) { fail(e); }
  }

  /* ================= магазин ================= */
  const CSS = '#evShop{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(92vw,380px);max-height:80vh;overflow:auto;background:rgba(18,16,30,.95);border:1px solid rgba(255,255,255,.25);border-radius:16px;padding:14px;color:#fff;font:500 14px system-ui,sans-serif;display:none;z-index:5}' +
    '#evShop.on{display:block}#evShop .h{display:flex;align-items:center;gap:10px;margin-bottom:6px}#evShop .h b{font-size:17px;flex:1}' +
    '#evShop .h button{width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.4);color:#fff;cursor:pointer}' +
    '#evShop .it{border-top:1px solid rgba(255,255,255,.12);padding:10px 0;display:flex;gap:10px;align-items:center}#evShop .it div{flex:1}#evShop .it small{display:block;opacity:.75;margin-top:2px}' +
    '#evShop .it button{min-width:78px;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:rgba(155,92,255,.9);color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer}' +
    '#evShop .it button:disabled{background:rgba(255,255,255,.12);color:rgba(255,255,255,.55);cursor:default}' +
    '#evNote{position:absolute;left:50%;top:150px;transform:translateX(-50%);color:#fff;font:600 14px system-ui,sans-serif;background:rgba(0,0,0,.55);padding:8px 14px;border-radius:12px;text-align:center;max-width:86%;opacity:0;transition:opacity .4s;pointer-events:none}';
  function shop() {
    const c = root.A51Core; if (!S.ov || !c) return; const u = up(), L = S.ov.querySelector('#evShopList'), bal = S.ov.querySelector('#evBal'); if (!L || !bal) return;
    bal.textContent = c.fmt(c.st.total) + ' ₽';
    const sm = u.spd >= CFG.spdCost.length, rm = u.rng >= CFG.rngCost.length;
    const rows = [
      { k: 'pant', n: 'Токоприёмник', d: 'до ' + CFG.pantKmh + ' км/ч на электрифицированных путях', p: CFG.price.pant, own: u.pant },
      { k: 'motor', n: 'Электромотор', d: 'разгон до ' + CFG.motorKmh + ' км/ч, запас хода ' + CFG.rangeKm + ' км, подзарядка на станциях', p: CFG.price.motor, own: u.motor },
      { k: 'spd', n: 'Мотор: скорость', d: sm ? 'максимум ' + motorKmh() + ' км/ч' : motorKmh() + ' → ' + (motorKmh() + CFG.spdStep) + ' км/ч', p: CFG.spdCost[u.spd], own: sm, lim: 1, need: !u.motor },
      { k: 'rng', n: 'Мотор: запас хода', d: rm ? 'максимум ' + fmtKm(rangeM()) + ' км' : fmtKm(rangeM()) + ' → ' + fmtKm(rangeM() + CFG.rangeStep * 1000) + ' км', p: CFG.rngCost[u.rng], own: rm, lim: 1, need: !u.motor }
    ];
    L.innerHTML = rows.map(r => '<div class="it"><div><b>' + r.n + '</b><small>' + r.d + '</small></div><button data-k="' + r.k + '"' + (r.own || r.need ? ' disabled' : '') + '>' + (r.own ? (r.lim ? 'Максимум' : 'Куплено') : r.need ? 'Нужен мотор' : c.fmt(r.p) + ' ₽') + '</button></div>').join('');
  }
  function buy(k) {
    const c = root.A51Core; if (!c) return; const u = up(), st = c.st; let p = 0;
    if (k === 'pant' && !u.pant) p = CFG.price.pant; else if (k === 'motor' && !u.motor) p = CFG.price.motor;
    else if (k === 'spd' && u.motor && u.spd < CFG.spdCost.length) p = CFG.spdCost[u.spd]; else if (k === 'rng' && u.motor && u.rng < CFG.rngCost.length) p = CFG.rngCost[u.rng]; else return;
    if (st.total + 1e-9 < p) { note('Не хватает ₽: нужно ' + c.fmt(p)); return; }
    st.total = c.r1(st.total - p);
    if (k === 'pant') u.pant = 1; else if (k === 'motor') { u.motor = 1; S.bat = rangeM(); } else if (k === 'spd') u.spd++; else { u.rng++; S.bat += CFG.rangeStep * 1000; }
    c.save(); const t = S.ov.querySelector('#evTot'); if (t) t.textContent = c.fmt(st.total); shop(); note('Куплено');
  }
  function buildUI(ov) {
    if (!document.getElementById('a51rail-css')) { const s = document.createElement('style'); s.id = 'a51rail-css'; s.textContent = CSS; document.head.appendChild(s); }
    if (ov.querySelector('#evShop')) return;
    const hud0 = ov.querySelector('.hud'); if (hud0) hud0.insertAdjacentHTML('beforeend', '<br><span id="evEl"></span><br><span id="evBat"></span>');
    const bt = ov.querySelector('.btns'), mute = ov.querySelector('#evMute'), b = document.createElement('button'); b.id = 'evShopBtn'; b.title = 'Улучшения'; b.textContent = '🛒';
    if (bt) bt.insertBefore(b, mute);
    ov.insertAdjacentHTML('beforeend', '<div id="evNote"></div><div id="evShop"><div class="h"><b>Улучшения</b><span id="evBal"></span><button id="evShopX">✕</button></div><div id="evShopList"></div></div>');
    const panel = ov.querySelector('#evShop');
    panel.addEventListener('click', e => { e.stopPropagation(); const x = e.target.closest('button[data-k]'); if (x) buy(x.dataset.k); if (e.target.closest('#evShopX')) panel.classList.remove('on'); });
    b.addEventListener('click', () => { panel.classList.toggle('on'); shop(); });
  }
  function open(ov) {
    S.ov = ov; S.dead = false; S.el = undefined; A.E = null; behind.clear();
    try { S.bat = rangeM(); buildUI(ov); shop(); hud(); } catch (e) { console.warn('A51Rail.open:', e); }
  }

  Object.assign(A, { CFG, ok, kmh, rate, tick, items, draw, tracks, open, reserved, wired, electro: { at: elAt, status: statusAt, osmLoad, classify: kindOf, legend: LEGEND } });
  root.A51Rail = A;
})(typeof window !== 'undefined' ? window : globalThis);
