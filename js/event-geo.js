/* A51Geo — здания, леса, водоёмы и автоэстакады из OpenStreetMap для ивента «Деньги с неба».
   Здания — кубики (повёрнутый прямоугольник по контуру + высота из height / building:levels), вода — синие пятна на земле.
   Лес: зёленые пятна на земле + плотные деревья (спрайты из event.js) ТОЛЬКО внутри лесных контуров OSM; тип леса — из тегов leaf_type / wood.
   Автоэстакады: берутся дороги highway с bridge=* (мосты и эстакады), которые пересекают путь дрезины. Полотно повторяет геометрию
   дороги из OSM, с пандусами, опорами, чёрными линиями по краям и притемнением земли под пролётом.
   Обычные переезды (дорога без bridge) не трогаем. Старые вымышленные мостики event-rail выключаем, пока карта работает.
   Подарки: в лесу, если он есть рядом с дорогой, иначе — у края пути. Подключается через event-rail.js (правки делает event-gis-patch.js). */
(function (root) {
  'use strict';
  if (root.A51Geo) return;
  const TS = 1000, CELL = 100, PC = 200, HZ = [196, 202, 204];
  const SKIP = /^(train_station|roof|carport|canopy|service|kiosk|shed|hut|greenhouse|construction)$/;
  const NOROAD = /^(footway|path|pedestrian|steps|cycleway|bridleway|corridor|track|raceway|construction|proposed)$/;
  const DROP = new Set(['spruce', 'pine', 'birch', 'bush', 'house', 'block5', 'block9', 'fact', 'chim']);
  const TT = [['spruce', 8, 19, 4], ['pine', 16, 24, 2], ['birch', 9, 13, 2], ['bush', 1.3, 2.5, 2]];
  // доли ёлок / сосен / берёз / кустов по типу леса: n — хвойный, b — лиственный, m — смешанный
  const LW = { n: [.62, .30, .02, .06], b: [.05, .03, .82, .10], m: [.45, .15, .34, .06] };
  const PAL = [[186, 178, 166], [168, 163, 154], [196, 183, 160], [154, 163, 166], [184, 169, 154], [206, 198, 184]];
  const FC = { n: [34, 76, 52], b: [80, 120, 62], m: [52, 98, 58] }, WC = [58, 110, 176];
  const RW = [[/^(motorway|trunk)/, 7.5], [/^primary/, 7], [/^secondary/, 6.5], [/^tertiary/, 6], [/^(unclassified|residential)/, 5]];
  const H_BR = 6.8, RAMP = 70, THICK = 1.3, PARP = .9;
  const C_ROAD = [62, 64, 68], C_UNDER = [40, 41, 44], C_WALL = [132, 132, 128], C_PAR = [172, 172, 166];
  const clamp = (a, lo, hi) => a < lo ? lo : a > hi ? hi : a;
  const hash = n => { n = Math.imul(n ^ n >>> 16, 0x45d9f3b); n = Math.imul(n ^ n >>> 16, 0x45d9f3b); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const fogK = d => (1 - Math.exp(-d / 380)) * .95;
  const fog = (c, k) => 'rgb(' + ((c[0] + (HZ[0] - c[0]) * k) | 0) + ',' + ((c[1] + (HZ[1] - c[1]) * k) | 0) + ',' + ((c[2] + (HZ[2] - c[2]) * k) | 0) + ')';
  const ck = (ix, iy) => ix * 100003 + iy;
  const S = { key: '', G: null, tiles: new Map(), seen: new Set(), blds: [], bgrid: new Map(), polys: [], pgrid: new Map(), pbig: [], rds: [], cr: new Map(), rt: 0, act: 0, tick: 0, dead: false, oks: 0, fails: 0 };
  const TC = [new Map(), new Map()];

  function sync(E) {
    const GW = E.GW, G = GW && GW.graph;
    if (!G || typeof GW.px !== 'number') { S.dead = true; return false; }
    const key = G.lat0.toFixed(4) + ',' + G.lon0.toFixed(4);
    if (S.key !== key) { S.key = key; S.tiles.clear(); S.seen.clear(); S.blds = []; S.bgrid.clear(); S.polys = []; S.pgrid.clear(); S.pbig = []; S.rds = []; S.cr = new Map(); S.act = 0; S.oks = 0; S.fails = 0; TC[0].clear(); TC[1].clear(); }
    S.G = G; return true;
  }
  const on = () => !S.dead && !!S.G && !(S.fails >= 3 && !S.oks);
  /* нужно ли отбрасывать случайные деревья и дома event.js: да, пока карта работает (или ещё грузится) */
  function drop(o) { return on() && DROP.has(o.t); }

  /* ---- загрузка плиток (по 1 км) вокруг дороги и вперёди ---- */
  function load(ix, iy) {
    const k = ix + ',' + iy; let t = S.tiles.get(k);
    if (t && (t.s !== 'fail' || Date.now() - t.t < 20000)) return;
    if (S.act >= 2) return;
    t = { s: 'loading' }; S.tiles.set(k, t); S.act++;
    const G = S.G, x0 = ix * TS, y0 = iy * TS, bb = [G.lat0 + y0 / G.ky, G.lon0 + x0 / G.kx, G.lat0 + (y0 + TS) / G.ky, G.lon0 + (x0 + TS) / G.kx].map(v => v.toFixed(5)).join(',');
    const q = '[out:json][timeout:25];(way["building"](' + bb + ');way["natural"~"^(wood|water)$"](' + bb + ');way["landuse"~"^(forest|reservoir)$"](' + bb + ');way["waterway"="riverbank"](' + bb + ');way["highway"]["bridge"]["bridge"!="no"](' + bb + '););out tags geom qt;';
    G.overpass(q).then(j => { ingest(j); t.s = 'ok'; S.oks++; }, e => { t.s = 'fail'; t.t = Date.now(); S.fails++; console.warn('A51Geo:', e && e.message || e); }).then(() => { S.act--; });
  }
  function need(E) {
    if (++S.tick % 20 !== 1) return;
    const GW = E.GW, sn = Math.sin(GW.psi), cs = Math.cos(GW.psi);
    for (const f of [0, 350, 700, 1000]) {
      const x = GW.px + f * sn, y = GW.py + f * cs, tx = Math.floor(x / TS), ty = Math.floor(y / TS);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const x0 = (tx + dx) * TS, y0 = (ty + dy) * TS;
        if (Math.hypot(Math.max(x0 - x, 0, x - x0 - TS), Math.max(y0 - y, 0, y - y0 - TS)) <= 350) load(tx + dx, ty + dy);
      }
    }
  }
  /* тип леса из тегов OSM: leaf_type=needleleaved|broadleaved|mixed, wood=coniferous|deciduous|mixed */
  function leaf(tg) {
    const v = String(tg.leaf_type || tg.wood || '').toLowerCase();
    return /needle|conifer/.test(v) ? 'n' : /broad|decid/.test(v) ? 'b' : 'm';
  }
  function ingest(j) {
    const G = S.G;
    for (const e of j.elements || []) {
      const tg = e.tags || {}, gm = e.geometry;
      if (e.type !== 'way' || !gm || gm.length < 2 || S.seen.has(e.id) || gm.some(p => !p)) continue;
      const road = tg.highway && tg.bridge && tg.bridge !== 'no' && !tg.railway && !NOROAD.test(tg.highway);
      const kind = road ? 'r' : tg.building ? 'b' : (tg.natural === 'water' || tg.landuse === 'reservoir' || tg.waterway === 'riverbank') ? 'w' : (tg.natural === 'wood' || tg.landuse === 'forest') ? 'f' : null;
      if (!kind || (kind !== 'r' && gm.length < 4)) continue; S.seen.add(e.id);
      const P = gm.map(p => G.xy(p.lat, p.lon));
      if (kind === 'r') addRoad(P, tg); else if (kind === 'b') addBld(P, tg, e.id); else addPoly(kind, P, kind === 'f' ? leaf(tg) : '');
    }
  }
  function addRoad(P, tg) {
    let w = 4; for (const r of RW) if (r[0].test(tg.highway)) { w = r[1]; break; }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const cum = [0];
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; if (i) cum.push(cum[i - 1] + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1])); }
    if (cum[cum.length - 1] < 4) return;
    S.rds.push({ P, w, x0, x1, y0, y1, cum, B: null });
  }
  function addBld(P, tg, id) {
    if (SKIP.test(tg.building)) return;
    const n = P.length - 1; let cx = 0, cy = 0, bl = 0, ang = 0;
    for (let i = 0; i < n; i++) { cx += P[i][0]; cy += P[i][1]; } cx /= n; cy /= n;
    for (let i = 0; i < n; i++) { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], L = dx * dx + dy * dy; if (L > bl) { bl = L; ang = Math.atan2(dy, dx); } }
    const c = Math.cos(ang), s = Math.sin(ang); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (let i = 0; i < n; i++) { const u = (P[i][0] - cx) * c + (P[i][1] - cy) * s, v = -(P[i][0] - cx) * s + (P[i][1] - cy) * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const w = u1 - u0, d = v1 - v0; if (w * d < 14) return;
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    let h = parseFloat(tg.height); if (!(h > 0)) h = parseFloat(tg['building:levels']) * 3.1; if (!(h > 0)) h = 5 + hash(id) * 10;
    const b = { x: cx + um * c - vm * s, y: cy + um * s + vm * c, a: ang, w, d, h: clamp(h, 3, 120), col: Math.floor(hash(id * 7 + 1) * 6) };
    const i = S.blds.push(b) - 1, key = ck(Math.floor(b.x / CELL), Math.floor(b.y / CELL));
    (S.bgrid.get(key) || S.bgrid.set(key, []).get(key)).push(i);
  }
  function addPoly(k, P, lt) {
    const st = Math.max(1, Math.ceil(P.length / 80)), Q = []; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < P.length - 1; i += st) { const p = P[i]; Q.push(p); if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    if (Q.length < 3) return;
    const i = S.polys.push({ k, lt, P: Q, x0, x1, y0, y1 }) - 1, a = Math.floor(x0 / PC), b = Math.floor(x1 / PC), c = Math.floor(y0 / PC), d = Math.floor(y1 / PC);
    if ((b - a + 1) * (d - c + 1) > 400) { S.pbig.push(i); return; }
    for (let ix = a; ix <= b; ix++) for (let iy = c; iy <= d; iy++) { const key = ck(ix, iy); (S.pgrid.get(key) || S.pgrid.set(key, []).get(key)).push(i); }
  }
  function inside(x, y, P) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }
    return c;
  }
  function forestAt(x, y) {      // лесной контур, в котором лежит точка, или null
    const hit = i => { const p = S.polys[i]; return p.k === 'f' && x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1 && inside(x, y, p.P); };
    const a = S.pgrid.get(ck(Math.floor(x / PC), Math.floor(y / PC)));
    if (a) for (const i of a) if (hit(i)) return S.polys[i];
    for (const i of S.pbig) if (hit(i)) return S.polys[i];
    return null;
  }
  const inForest = (x, y) => !!forestAt(x, y);
  function clip(P, nr) {   // отсекаем точки ближе nr по глубине (первая координата)
    const o = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], ia = a[0] >= nr, ib = b[0] >= nr;
      if (ia) o.push(a);
      if (ia !== ib) { const t = (nr - a[0]) / (b[0] - a[0]), q = [nr]; for (let k = 1; k < a.length; k++) q.push(a[k] + (b[k] - a[k]) * t); o.push(q); }
    }
    return o;
  }

  /* ---- пятна на земле (рисуются перед путём): хвойный лес тёмно-зелёный, лиственный светлее, вода синяя ---- */
  function ground(E) {
    if (!sync(E)) return; S.dead = false; need(E);
    if (root.A51Rail && root.A51Rail.CFG) root.A51Rail.CFG.bridgeEvery = on() ? NaN : 700;     // вымышленные мостики нужны только без карты
    const GW = E.GW, g = E.g, F = E.F, cx = E.cx, hor = E.hor, ch = E.camH, px = GW.px, py = GW.py, sn = Math.sin(GW.psi), cs = Math.cos(GW.psi), L = [];
    for (const p of S.polys) {
      if (p.x1 < px - 1000 || p.x0 > px + 1000 || p.y1 < py - 1000 || p.y0 > py + 1000) continue;
      const pts = []; let mf = 1e9, any = false;
      for (const q of p.P) { const dx = q[0] - px, dy = q[1] - py, f = dx * sn + dy * cs; pts.push([f, dx * cs - dy * sn]); if (f > 0) { any = true; if (f < mf) mf = f; } }
      if (any) L.push({ p, pts, mf });
    }
    L.sort((a, b) => b.mf - a.mf);
    for (const o of L) {
      const pts = clip(o.pts, .8); if (pts.length < 3) continue;
      g.beginPath();
      for (let i = 0; i < pts.length; i++) { const k = F / pts[i][0], x = cx + pts[i][1] * k, y = hor + ch * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath(); const col = fog(o.p.k === 'f' ? FC[o.p.lt] : WC, fogK(Math.max(20, o.mf))); g.fillStyle = col; g.fill(); g.strokeStyle = col; g.lineWidth = .5; g.stroke();
    }
  }
  /* ---- плотный лес: деревья стоят в узлах мировой сетки (6 м близко, 12 м далеко), поэтому не мерцают ---- */
  function cellTree(L, ix, iy) {
    const M = TC[L], k = ck(ix, iy); let c = M.get(k); if (c !== undefined) return c;
    const cz = L ? 12 : 6, h0 = hash(ix * 374761 + iy * 668265 + L * 99991), h1 = hash(ix * 1274 + iy * 8887 + 5 + L), h2 = hash(ix * 31 + iy * 77 + 9 + L);
    const x = (ix + .15 + .7 * h0) * cz, y = (iy + .15 + .7 * h1) * cz, t = S.tiles.get(Math.floor(x / TS) + ',' + Math.floor(y / TS));
    if (!t || t.s !== 'ok') return null;      // карта здесь ещё не загружена: не запоминаем
    c = null;
    const fp = forestAt(x, y);
    if (fp) {
      const roll = hash(ix * 911 + iy * 131 + L * 7 + 3), w = LW[fp.lt] || LW.m; let a = 0, n = 3;
      for (let i = 0; i < 4; i++) { a += w[i]; if (roll < a) { n = i; break; } }
      const T = TT[n]; c = { x, y, t: T[0], v: Math.floor(h2 * T[3]), h: T[1] + h2 * (T[2] - T[1]) };
    }
    M.set(k, c); return c;
  }
  function clear(E, f, l) {
    if (Math.abs(l - E.lat(f)) < 3.4) return false;
    const r = E.GW.rows[Math.round(E.hor + E.camH * E.F / f)];
    if (r) for (const v of r) if (Math.abs(l - v) < 3.2) return false;
    return true;
  }
  function treeItems(list, E, px, py, sn, cs) {
    if (!S.polys.length) return;
    for (let L = 0; L < 2; L++) {
      const cz = L ? 12 : 6, f0 = L ? 115 : 12, f1 = L ? 300 : 115, w0 = L ? 20 : 12;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const f of [f0, f1]) for (const l of [-(w0 + f * .8), w0 + f * .8]) { const x = px + f * sn + l * cs, y = py + f * cs - l * sn; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      for (let ix = Math.floor(x0 / cz); ix <= Math.floor(x1 / cz); ix++) for (let iy = Math.floor(y0 / cz); iy <= Math.floor(y1 / cz); iy++) {
        const mx = (ix + .5) * cz - px, my = (iy + .5) * cz - py, mf = mx * sn + my * cs, ml = mx * cs - my * sn;
        if (mf < f0 - cz || mf > f1 + cz || Math.abs(ml) > w0 + mf * .8 + cz) continue;
        const t = cellTree(L, ix, iy); if (!t) continue;
        const dx = t.x - px, dy = t.y - py, f = dx * sn + dy * cs, l = dx * cs - dy * sn;
        if (f < f0 || f >= f1 || Math.abs(l) > w0 + f * .8 || !clear(E, f, l)) continue;
        list.push({ o: { t: t.t, ox: 0, h: t.h, v: t.v }, d: f, l });
      }
    }
  }
  /* ---- подарки ---- */
  function giftPlace(it, gf, E, sn, cs) {
    if (gf._go === undefined) {
      const side = gf.ox < 0 ? -1 : 1, d = it.d, lt = E.lat(d), GW = E.GW;
      const tx = GW.px + d * sn + lt * cs, ty = GW.py + d * cs - lt * sn, ux = side * cs, uy = -side * sn, t = S.tiles.get(Math.floor(tx / TS) + ',' + Math.floor(ty / TS));
      if (t && t.s === 'ok') {
        let best = 0;
        for (const o of [9, 14, 20, 28, 38]) { const x = tx + ux * o, y = ty + uy * o; if (inForest(x, y) && inForest(x + ux * 5, y + uy * 5)) { best = o; break; } }
        gf._go = side * (best || 5.5);      // леса рядом нет: подарок у края дороги
      } else if (d < 350 || (t && t.s === 'fail')) gf._go = side * 5.5;
      else return false;      // карта ещё не загружена: показывать подарок рано, иначе он перепрыгнёт
    }
    it.l += gf._go - gf.ox; return true;
  }

  /* ---- автоэстакады: пересечение дороги с bridge=* и пути дрезины ---- */
  function segX(a, b, c, d) {      // параметр t на отрезке a→b, если он пересекает отрезок c→d, иначе null
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx; if (!den) return null;
    const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
  }
  function buildRoad(r) {      // отсчёты по линии дороги через 5 м, с прямыми продолжениями-пандусами на концах
    const P = r.P, n = P.length;
    const dir = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
    const d0 = dir(P[0], P[1]), d1 = dir(P[n - 2], P[n - 1]);
    const Q = [[P[0][0] - d0[0] * RAMP, P[0][1] - d0[1] * RAMP]].concat(P, [[P[n - 1][0] + d1[0] * RAMP, P[n - 1][1] + d1[1] * RAMP]]);
    const cum = [0]; for (let i = 1; i < Q.length; i++) cum.push(cum[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
    const Lt = cum[cum.length - 1], out = []; let j = 0;
    for (let t = 0; t <= Lt; t += 5) {
      while (j < Q.length - 2 && cum[j + 1] < t) j++;
      const L = cum[j + 1] - cum[j] || 1, u = (t - cum[j]) / L;
      out.push({ t, x: Q[j][0] + (Q[j + 1][0] - Q[j][0]) * u, y: Q[j][1] + (Q[j + 1][1] - Q[j][1]) * u, h: H_BR * clamp(Math.min(t, Lt - t) / RAMP, 0, 1) });
    }
    for (let i = 0; i < out.length; i++) {
      const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], o = out[i], L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      o.tx = (b.x - a.x) / L; o.ty = (b.y - a.y) / L;
      o.xl = o.x - o.ty * r.w / 2; o.yl = o.y + o.tx * r.w / 2; o.xr = o.x + o.ty * r.w / 2; o.yr = o.y - o.tx * r.w / 2;
    }
    return out;
  }
  function roadItems(list, E, px, py, sn, cs) {
    if (!S.rds.length) { S.cr = new Map(); return; }
    if (++S.rt % 8 === 1) {      // поиск пересечений раз в 8 кадров: мировые точки пересечений не меняются
      const Q = []; let qx0 = 1e9, qx1 = -1e9, qy0 = 1e9, qy1 = -1e9;
      for (let s = E.pos - 6; s <= E.pos + 700; s += 10) {
        const p = E.place(s, 0); if (!p) continue; const x = px + p.d * sn + p.l * cs, y = py + p.d * cs - p.l * sn; Q.push([x, y]);
        if (x < qx0) qx0 = x; if (x > qx1) qx1 = x; if (y < qy0) qy0 = y; if (y > qy1) qy1 = y;
      }
      const now = new Map();
      for (const [k, v] of S.cr) { const f = (v.x - px) * sn + (v.y - py) * cs; if (f < 0 && f > -30) now.set(k, v); }
      if (Q.length > 1) for (let ri = 0; ri < S.rds.length; ri++) {
        const r = S.rds[ri]; if (r.x1 < qx0 - 5 || r.x0 > qx1 + 5 || r.y1 < qy0 - 5 || r.y0 > qy1 + 5) continue;
        let hit = null;
        for (let i = 0; i < r.P.length - 1 && !hit; i++) for (let k = 0; k < Q.length - 1; k++) {
          const a = r.P[i], b = r.P[i + 1], t = segX(a, b, Q[k], Q[k + 1]);
          if (t !== null) { hit = { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, tc: r.cum[i] + t * (r.cum[i + 1] - r.cum[i]) }; break; }
        }
        if (hit) now.set(ri, hit);
      }
      S.cr = now;
    }
    for (const [ri, c] of S.cr) {
      const f = (c.x - px) * sn + (c.y - py) * cs; if (f < -30 || f > 480) continue;
      const r = S.rds[ri]; if (!r.B) r.B = buildRoad(r);
      list.push({ o: { mesh: 1, geo: 1, rb: r, tc: c.tc }, d: Math.max(.9, f), l: (c.x - px) * cs - (c.y - py) * sn });
    }
  }
  function drawRoad(it, E) {
    const r = it.o.rb, B = r.B, tc = it.o.tc, g = E.g, F = E.F, cx = E.cx, hor = E.hor, ch = E.camH, GW = E.GW, px = GW.px, py = GW.py, sn = Math.sin(GW.psi), cs = Math.cos(GW.psi);
    const cam = (x, y) => { const dx = x - px, dy = y - py; return [dx * sn + dy * cs, dx * cs - dy * sn]; };
    const T = B.map(s => ({ h: s.h, c: cam(s.x, s.y), l: cam(s.xl, s.yl), r: cam(s.xr, s.yr), s }));
    const FA = [];
    const add = (P, c, a, md) => {
      let m = 0, okk = false; for (const p of P) { m += p[0]; if (p[0] > .6) okk = true; } if (!okk) return;
      FA.push({ P, c, a, md: md === undefined ? m / P.length : md });
    };
    const open = h => h > 5.2;
    for (let i = 0; i < T.length - 1; i++) {
      const a = T[i], b = T[i + 1]; if ((a.c[0] < -40 && b.c[0] < -40) || a.c[0] > 480) continue;
      const h = (a.h + b.h) / 2, ba = open(a.h) ? a.h - THICK : 0, bb = open(b.h) ? b.h - THICK : 0, V = (p, y) => [p[0], p[1], y];
      if (open(a.h) && open(b.h)) add([V(a.l, 0), V(a.r, 0), V(b.r, 0), V(b.l, 0)], [0, 0, 0], .3, 1e6);                    // притемнение земли под пролётом
      if (ch > h) add([V(a.l, a.h), V(a.r, a.h), V(b.r, b.h), V(b.l, b.h)], C_ROAD);                                       // полотно сверху (видно, пока камера выше)
      else if (open(a.h) || open(b.h)) add([V(a.l, ba), V(a.r, ba), V(b.r, bb), V(b.l, bb)], C_UNDER);                     // нижняя сторона пролёта
      const cc = [(a.c[0] + b.c[0]) / 2, (a.c[1] + b.c[1]) / 2];
      for (const sd of ['l', 'r']) {      // боковые стенки и парапеты, только лицевые стороны
        const ea = a[sd], eb = b[sd], mf = (ea[0] + eb[0]) / 2, ml = (ea[1] + eb[1]) / 2;
        if (-mf * (mf - cc[0]) - ml * (ml - cc[1]) <= 0) continue;
        add([V(ea, ba), V(eb, bb), V(eb, b.h), V(ea, a.h)], C_WALL, 1);
        add([V(ea, a.h), V(eb, b.h), V(eb, b.h + PARP), V(ea, a.h + PARP)], C_PAR, 1);
      }
    }
    for (const off of [-12, 12]) {      // опоры по обе стороны от пути: стена во всю ширину полотна
      const k = Math.round((RAMP + tc + off) / 5), s = B[k]; if (!s || !open(s.h)) continue;
      const nx = -s.ty, ny = s.tx, hw = r.w / 2 + .1, th = .7, C = [[-th, hw], [th, hw], [th, -hw], [-th, -hw]].map(q => cam(s.x + s.tx * q[0] + nx * q[1], s.y + s.ty * q[0] + ny * q[1]));
      const cc = [(C[0][0] + C[2][0]) / 2, (C[0][1] + C[2][1]) / 2];
      for (let j = 0; j < 4; j++) {
        const A = C[j], Bp = C[(j + 1) % 4], mf = (A[0] + Bp[0]) / 2, ml = (A[1] + Bp[1]) / 2; if (-mf * (mf - cc[0]) - ml * (ml - cc[1]) <= 0) continue;
        add([[A[0], A[1], 0], [Bp[0], Bp[1], 0], [Bp[0], Bp[1], s.h - THICK], [A[0], A[1], s.h - THICK]], C_WALL, 1);
      }
    }
    FA.sort((p, q) => q.md - p.md);
    for (const f of FA) {
      const P = clip(f.P, .6); if (P.length < 3) continue;
      g.beginPath(); for (let i = 0; i < P.length; i++) { const k = F / P[i][0], x = cx + P[i][1] * k, y = hor + (ch - P[i][2]) * k; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath();
      if (f.a !== undefined && f.a < 1) { g.fillStyle = 'rgba(0,0,0,' + f.a + ')'; g.fill(); continue; }
      const sh = f.c === C_PAR ? 1 : .86, col = fog([f.c[0] * sh, f.c[1] * sh, f.c[2] * sh], fogK(f.md));
      g.fillStyle = col; g.fill(); g.strokeStyle = col; g.lineWidth = .6; g.stroke();
    }
    g.strokeStyle = 'rgba(8,8,10,.9)';      // чёрные линии вдоль дороги: край полотна и верх парапета
    for (const sd of ['l', 'r']) for (const dy of [0, PARP]) {
      g.beginPath(); let pen = false;
      for (const t of T) { const p = t[sd]; if (p[0] < .6 || p[0] > 480) { pen = false; continue; } const k = F / p[0], x = cx + p[1] * k, y = hor + (ch - t.h - dy) * k; if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; }
      g.lineWidth = dy ? 1.2 : 1.8; g.stroke();
    }
  }

  /* ---- здания и общий список предметов ---- */
  function items(list, E) {
    if (!sync(E)) return;
    const GW = E.GW, px = GW.px, py = GW.py, sn = Math.sin(GW.psi), cs = Math.cos(GW.psi), R = 420, cand = [];
    for (let ix = Math.floor((px - R) / CELL); ix <= Math.floor((px + R) / CELL); ix++) for (let iy = Math.floor((py - R) / CELL); iy <= Math.floor((py + R) / CELL); iy++) {
      const a = S.bgrid.get(ck(ix, iy)); if (!a) continue;
      for (const i of a) {
        const b = S.blds[i], dx = b.x - px, dy = b.y - py, f = dx * sn + dy * cs, l = dx * cs - dy * sn;
        if (f < 8 || f > 400 || Math.abs(l) > 40 + f * 1.1 || Math.abs(l - E.lat(f)) < Math.min(b.w, b.d) / 2 + 4) continue;
        cand.push({ b, f, l });
      }
    }
    cand.sort((a, c) => a.f - c.f); if (cand.length > 150) cand.length = 150;
    for (const c of cand) list.push({ o: { mesh: 1, geo: 1, b: c.b }, d: c.f, l: c.l });
    roadItems(list, E, px, py, sn, cs);
    treeItems(list, E, px, py, sn, cs);
    for (let i = list.length - 1; i >= 0; i--) { const gf = list[i].o && list[i].o.t === 'gift' && list[i].o.gf; if (gf && !giftPlace(list[i], gf, E, sn, cs)) list.splice(i, 1); }
  }
  function draw(it, E) {
    if (it.o.rb) return drawRoad(it, E);
    const b = it.o.b, GW = E.GW, g = E.g, F = E.F, cx = E.cx, hor = E.hor, ch = E.camH, sn = Math.sin(GW.psi), cs = Math.cos(GW.psi), c = Math.cos(b.a), s = Math.sin(b.a), hw = b.w / 2, hd = b.d / 2;
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(q => { const wx = b.x + q[0] * hw * c - q[1] * hd * s, wy = b.y + q[0] * hw * s + q[1] * hd * c, dx = wx - GW.px, dy = wy - GW.py; return [dx * sn + dy * cs, dx * cs - dy * sn]; });
    const mf = (C[0][0] + C[1][0] + C[2][0] + C[3][0]) / 4, ml = (C[0][1] + C[1][1] + C[2][1] + C[3][1]) / 4, W = [];
    for (let i = 0; i < 4; i++) {
      const a = C[i], d = C[(i + 1) % 4], ef = d[0] - a[0], el = d[1] - a[1], len = Math.hypot(ef, el) || 1, mfi = (a[0] + d[0]) / 2, mli = (a[1] + d[1]) / 2;
      let nf = el / len, nl = -ef / len; if ((mfi - mf) * nf + (mli - ml) * nl < 0) { nf = -nf; nl = -nl; }
      if (mfi * nf + mli * nl >= 0) continue;      // стена смотрит от камеры
      W.push({ a, d, nl, md: Math.hypot(mfi, mli) });
    }
    W.sort((p, q) => q.md - p.md);
    const base = PAL[b.col % PAL.length], h = b.h;
    for (const w of W) {
      const P = clip([[w.a[0], w.a[1], 0], [w.d[0], w.d[1], 0], [w.d[0], w.d[1], h], [w.a[0], w.a[1], h]], .8); if (P.length < 3) continue;
      const sh = .64 + .36 * Math.abs(w.nl), col = fog([base[0] * sh, base[1] * sh, base[2] * sh], fogK(w.md));
      g.beginPath();
      for (let i = 0; i < P.length; i++) { const k = F / P[i][0], x = cx + P[i][1] * k, y = hor + (ch - P[i][2]) * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath(); g.fillStyle = col; g.fill(); g.strokeStyle = col; g.lineWidth = .6; g.stroke();
    }
  }
  root.A51Geo = { ground, items, draw, drop, on };
})(typeof window !== 'undefined' ? window : globalThis);
