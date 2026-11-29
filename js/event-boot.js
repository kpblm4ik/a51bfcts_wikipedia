/* Загрузчик ивента «Деньги с неба»: подключает настоящие рельсы (event-gis.js), ориентиры (event-landmarks.js) и железную дорогу с контактной сетью,
   станциями, эстакадами и улучшениями (event-rail.js), а также панель отладки «>_» (event-admin.js) к event.js, не меняя сам event.js.
   Берёт текст event.js, точечно подменяет несколько мест и запускает. Если хоть одно место не нашлось
   (event.js правили) или правка даёт синтаксическую ошибку, запускается обычный event.js без изменений.
   Правки event-rail.js (массив PR) применяются отдельно: если они не легли или event-rail.js не загрузился, ивент едет как раньше, только без контактной сети.
   Когда правки перенесём в event.js напрямую, этот файл можно удалить, а в _layouts/default.html вернуть event.js. */
(function () {
  var me = document.currentScript, src = me && me.src ? me.src : '', q = src.indexOf('?') >= 0 ? src.slice(src.indexOf('?')) : '', dir = src.replace(/event-boot\.js.*$/, '');
  var coreUrl = dir + 'event.js' + q, gisUrl = dir + 'event-gis.js' + q, lmUrl = dir + 'event-landmarks.js' + q, railUrl = dir + 'event-rail.js' + q, adminUrl = dir + 'event-admin.js' + q;

  var P = [
    ['const KEY = \'a51-evt-rain\';', 'const KEY = \'a51-evt-rain\'; const GIS_SRC = ' + JSON.stringify(gisUrl) + '; const LM_SRC = ' + JSON.stringify(lmUrl) + '; const ADMIN_SRC = ' + JSON.stringify(adminUrl) + ';'],
    ['let junctions = [], nextJ = 0, jid = 0, headBase = 0, baseSalt = 0, cur = null;', `let junctions = [], nextJ = 0, jid = 0, headBase = 0, baseSalt = 0, cur = null;
  let GW = null, openTok = 0, LMS = null; const seenJ = new Set(), lmCache = {}, START = [55.7766, 37.6558]; // старт: Площадь трёх вокзалов
  const place = (s, ox) => { if (GW) { const p = GW.P(s, ox); return p && { d: p.d, l: p.l }; } const d = s - pos; return { d, l: latF(pos, d) + ox }; };
  const stationsIn = (a, b) => GW ? GW.stations.filter(t => t.s > a - 60 && t.s < b + 60).map(t => ({ s0: t.s - 45, s1: t.s + 45, name: t.name, side: t.side })) : [];
  const gwStep = () => {
    GW.update(pos); GW.prune(pos - 700);
    for (const j of GW.juncs) if (j.sem && j.opts.length > 1 && !seenJ.has(j.key) && pos >= j.s - 500 && pos < j.s) { seenJ.add(j.key); showPick(j); }
    const el = $('#evStn'); if (!el) return;
    const t = GW.stations.find(t => t.s > pos - 40), dd = t ? t.s - pos : 0;
    el.textContent = GW.waiting && GW.len - pos < 250 ? '⏳ Подгружаю карту…' : t ? '🚉 ' + t.name + (dd > 40 ? ' · ' + (dd > 950 ? (dd / 1000).toFixed(1) + ' км' : Math.round(dd / 10) * 10 + ' м') : '') : '';
  };
  /* известные ориентиры: ставим по настоящим координатам как плоские силуэты, видны издалека */
  const lmItems = items => {
    if (!LMS || !GW) return;
    const gx = GW.px, gy = GW.py, th = GW.psi;
    for (const L of LMS.list) {
      if (L.x === undefined) { const p = GW.graph.xy(L.lat, L.lon); L.x = p[0]; L.y = p[1]; }
      const dx = L.x - gx, dy = L.y - gy, dist = Math.hypot(dx, dy); if (dist > 14000 || dist < 90) continue;
      let a = Math.atan2(dx, dy) - th; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
      const fd = dist * Math.cos(a); if (fd < 40 || Math.abs(a) > 1.2) continue;
      const spr = lmCache[L.k] || (lmCache[L.k] = LMS.sprite(L, mk, reg));
      items.push({ o: { t: 'lm', lm: L.name, spr, h: L.h, ox: 0, v: 0 }, d: fd, l: dist * Math.sin(a) });
    }
  };
  const lmLabel = (o, x, y, hp, d) => {
    if (hp < 18 || x < 20 || x > W - 20 || d > 9000) return;
    const yy = Math.max(16, y - 6); g.font = '600 12px system-ui,sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(o.lm, x, yy); g.fillStyle = '#fff'; g.fillText(o.lm, x, yy);
  };`],
    ['const head = s => { let h =', 'const head = s => { if (GW) return GW.psi; let h ='],
    ['const latF = (p, d) => { let y =', 'const latF = (p, d) => { if (GW) return GW.lat(d); let y ='],
    ["if (b > 3 && h > .92 && loc > 150 && loc < 360) return 'station';", "if (!GW && b > 3 && h > .92 && loc > 150 && loc < 360) return 'station';"],
    ['const salOf = s0 => { let sl = baseSalt;', 'const salOf = s0 => { if (GW) return GW.salt(s0); let sl = baseSalt;'],
    ['function blocked(o) {', 'function blocked(o) { if (GW) { const sp = o.spr || (SP[o.t] && SP[o.t][o.v % SP[o.t].length]); return GW.blocked(o.s, o.ox, sp ? sp.r * o.h / 2 : 1); }'],
    ['j.dir = d; j.salt = d ?', 'if (GW) { if (!GW.choose(j, d)) return; cur = GW.juncs.find(x => x.key === j.key) || null; } else j.dir = d; if (!GW) j.salt = d ?'],
    ['const chunk = i => { let c = chunks.get(i);', 'const chunk = i => { if (GW && (i + 1) * 40 + 80 > GW.len) return genChunk(i); let c = chunks.get(i);'],
    ["const stn = stationOf(b); if (stn) { const mid = (stn.s0 + stn.s1) / 2; if (mid >= s0 && mid < s0 + 40) add('station', mid, 12 + station(stn.name).r * 3.5, 7, 0, station(stn.name)); }",
     "const sl = GW ? (b === Math.floor(s0 / BL) ? stationsIn(s0 - 40, s0 + 40) : []) : [stationOf(b)]; for (const stn of sl) if (stn) { const mid = (stn.s0 + stn.s1) / 2; if (mid >= s0 && mid < s0 + 40) add('station', mid, (stn.side || 1) * (12 + station(stn.name).r * 3.5), 7, 0, station(stn.name)); }"],
    ['const camH = CFG.camH, ph = (pos % 12.5) / Math.max(v, 1);', 'if (GW) GW.cam(pos, { H, hor, camH: CFG.camH, F });\n    const camH = CFG.camH, ph = (pos % 12.5) / Math.max(v, 1);'],
    ['for (const j of junctions) { //', `if (GW) { const rw = GW.rows[y]; if (rw) for (let k = 0; k < rw.length; k++) { const xc = cx + rw[k] * sc; if (xc + 2 * sc < -4 || xc - 2 * sc > W + 4) continue; g.fillStyle = bp; g.fillRect(xc - 1.9 * sc, y, 3.8 * sc, 1); rail(xc, y, sc); } }
      for (const j of junctions) { //`],
    ['const stn = stationOf(b); if (!stn) continue; const d1 = Math.max(2.5, stn.s0 - pos), d2 = Math.min(520, stn.s1 - pos); if (d2 <= d1) continue;',
     'const stn = GW ? stationsIn(pos - 60, pos + 520)[b - Math.floor(pos / BL) + 1] : stationOf(b); if (!stn) continue; const sd = stn.side || 1; const d1 = Math.max(2.5, stn.s0 - pos), d2 = Math.min(520, stn.s1 - pos); if (d2 <= d1) continue;'],
    ['const a = proj(d1, 1.75, 0), bb = proj(d2, 1.75, 0), c = proj(d2, 1.75, 1), dd = proj(d1, 1.75, 1), e = proj(d2, 5.2, 1), f = proj(d1, 5.2, 1);',
     'const a = proj(d1, sd * 1.75, 0), bb = proj(d2, sd * 1.75, 0), c = proj(d2, sd * 1.75, 1), dd = proj(d1, sd * 1.75, 1), e = proj(d2, sd * 5.2, 1), f = proj(d1, sd * 5.2, 1);'],
    ['const l1 = proj(d1, 2.05, 1), l2 = proj(d2, 2.05, 1);', 'const l1 = proj(d1, sd * 2.05, 1), l2 = proj(d2, sd * 2.05, 1);'],
    ['{ const d = o.s - pos; if (d > .8 && d < 520) items.push({ o, d }); }', '{ const q = place(o.s, o.ox); if (q && q.d > .8 && q.d < 520) items.push({ o, d: q.d, l: q.l }); }'],
    ["{ const d = gf.s - pos; if (!gf.taken && d > .8 && d < 1100) items.push({ o: { t: 'gift', ox: gf.ox, h: 1.1, v: 0, gf }, d }); }",
     "{ const q = gf.taken ? null : place(gf.s, gf.ox); if (q && q.d > .8 && q.d < 1100) items.push({ o: { t: 'gift', ox: gf.ox, h: 1.1, v: 0, gf }, d: q.d, l: q.l }); }"],
    ["for (const j of junctions) for (const sd of j.opts) if (sd) { const d = j.s - 500 - pos; if (d > .8 && d < 560) items.push({ o: { t: sd < 0 ? 'semL' : 'semR', ox: sd * 3.2, h: 8, v: 0 }, d }); }",
     "for (const j of (GW ? GW.juncs : junctions)) for (const sd of j.opts) if (sd && (!GW || j.sem)) { const q = place(j.s - 500, sd * 3.2); if (q && q.d > .8 && q.d < 560) items.push({ o: { t: sd < 0 ? 'semL' : 'semR', ox: sd * 3.2, h: 8, v: 0 }, d: q.d, l: q.l }); }"],
    ['items.sort((a, b) => b.d - a.d);', 'if (GW) lmItems(items);\n    items.sort((a, b) => b.d - a.d);'],
    ['const sx = cx + (latF(pos, d) + o.ox) * sc, sy = hor + camH * sc;', 'const sx = cx + it.l * sc, sy = hor + camH * sc;'],
    ['const fa = (1 - Math.exp(-d / 380)) * (spr.fog === undefined ? .95 : spr.fog);', 'if (o.lm) lmLabel(o, sx, sy - hp, hp, d); const fa = (1 - Math.exp(-d / 380)) * (spr.fog === undefined ? .95 : spr.fog);'],
    // притормаживаем только у самого края загруженной карты: v не больше room/8 м/с, у края 0
    ['v += (tgt - v) * Math.min(1, dt * .6); pos += v * dt;', 'v += (tgt - v) * Math.min(1, dt * .6); if (GW && GW.waiting) { const room = GW.len - pos - 30; if (room < 150) v = Math.min(v, Math.max(0, room / 8)); } pos += v * dt;'],
    ['ensureGifts(pos + 1500); ensureJunctions(pos + 1700);', 'ensureGifts(pos + 1500); if (GW) gwStep(); else ensureJunctions(pos + 1700);'],
    ['ensureGifts(1500); ensureJunctions(1700);', 'ensureGifts(1500); if (!GW) ensureJunctions(1700);'],
    ['function close() {', 'function close() { openTok++;'],
    ['function open() {', `async function open() {
    const tok = ++openTok; GW = null; seenJ.clear();
    ov.style.display = 'block'; document.body.style.overflow = 'hidden';
    if (!$('#evStn')) $('.hud').insertAdjacentHTML('beforeend', '<br><span id="evStn"></span>'); $('#evStn').textContent = '';
    $('#evHint').textContent = 'Загружаю настоящие рельсы…'; $('#evHint').style.opacity = 1;
    const lmP = new Promise(ok => { if (window.A51Landmarks) return ok(); const s = document.createElement('script'); s.src = LM_SRC; s.onload = s.onerror = ok; document.head.appendChild(s); });
    try {
      await new Promise(ok => { if (window.A51Gis) return ok(); const s = document.createElement('script'); s.src = GIS_SRC; s.onload = s.onerror = ok; document.head.appendChild(s); });
      if (window.A51Gis) GW = await Promise.race([window.A51Gis.create({ start: START, onStatus: m => { if (tok === openTok) $('#evHint').textContent = m; } }), new Promise((_, no) => setTimeout(() => no(new Error('таймаут')), 45000))]);
    } catch (e) { GW = null; console.warn('A51Gis:', e); }
    await lmP; LMS = window.A51Landmarks || null;
    if (tok !== openTok) return;
    openCore();
    if (!GW && run) $('#evHint').innerHTML = 'Настоящие рельсы не загрузились, едем по вымышленной дороге.<br>' + $('#evHint').innerHTML;
  }
  function openCore() {`],
    // панель отладки «>_»: кнопка в меню игры и доступ к внутренностям ивента
    ['<div class="btns"><button id="evMute"', '<div class="btns"><button id="evDbg" title="Отладка" style="font:700 13px ui-monospace,monospace">&gt;_</button><button id="evMute"'],
    ['window.A51Event = { open, close, state: st, onReward: null };', `window.A51Event = { open, close, state: st, onReward: null };
  window.A51Dbg = { CFG, st, save, fmt, left, spd: null, gifts: () => gifts, get pos() { return pos; }, get v() { return v; }, set v(x) { v = x; }, get GW() { return GW; } };
  ov.querySelector('#evDbg').addEventListener('click', () => { if (window.A51Admin) return window.A51Admin.toggle(); const s = document.createElement('script'); s.src = ADMIN_SRC; s.onload = () => window.A51Admin && window.A51Admin.toggle(); document.head.appendChild(s); });`]
  ];

  /* Правки под event-rail.js (контактная сеть, станции, эстакады, улучшения). Идут после основных: часть якорей — уже подменённый текст. */
  var PR = [
    // ядро наружу: счёт, сохранение, форматирование (для магазина улучшений)
    ['const left = () => Math.max(0, r1(CFG.dayCap - st.today));', 'window.A51Core = { st, save, r1, fmt }; const left = () => Math.max(0, r1(CFG.dayCap - st.today));'],
    // кадр камеры для event-rail: путь, станции, холст
    ['let gifts = [], lastGift = 0;', `let gifts = [], lastGift = 0;
  const RL = window.A51Rail || null;
  const RLE = { get GW() { return GW; }, get g() { return g; }, get F() { return F; }, get cx() { return cx; }, get hor() { return hor; }, get camH() { return CFG.camH; }, get pos() { return pos; }, place, lat: d => GW.lat(d), stations: () => stationsIn(pos - 60, pos + 620) };`],
    // скорость: токоприёмник и электромотор (ручная скорость из панели «>_» важнее)
    ['const tgt = CFG.speedKmh / 3.6 *', 'const tgt = (window.A51Dbg && window.A51Dbg.spd != null ? window.A51Dbg.spd : RL ? RL.kmh() : CFG.speedKmh) / 3.6 *'],
    // плавный разгон и торможение; ход, заряд и род тока считает event-rail
    ['v += (tgt - v) * Math.min(1, dt * .6); if (GW && GW.waiting)', 'v += (tgt - v) * Math.min(1, dt * (RL ? RL.rate(tgt - v) : .6)); if (GW && GW.waiting)'],
    ['pos += v * dt;', 'pos += v * dt; if (RL) RL.tick(dt, v, pos);'],
    // под эстакадой деревья и дома не ставим
    ['function blocked(o) { if (GW) {', 'function blocked(o) { if (RL && RL.reserved(o)) return true; if (GW) {'],
    // путь с насыпью, шпалами и рельсами рисуем поверх земли, до предметов
    ['for (const gf of gifts) gf.rect = null;', 'for (const gf of gifts) gf.rect = null;\n    if (RL && GW) RL.tracks(RLE);'],
    // старая плоская платформа и спрайт станции не нужны, когда рисуются станции из event-rail
    ['stationOf(b); if (!stn) continue; const sd = stn.side || 1;', 'stationOf(b); if (!stn) continue; if (RL && RL.ok()) continue; const sd = stn.side || 1;'],
    // станции, эстакады и опоры контактной сети добавляются в общий список предметов
    ['if (GW) lmItems(items);', 'if (GW) lmItems(items);\n    if (RL && GW) RL.items(items, RLE);'],
    ['const o = it.o, d = it.d, sc = F / d, spr = o.spr || SP[o.t][o.v % SP[o.t].length]; if (!spr) continue;',
     "const o = it.o, d = it.d, sc = F / d; if (o.mesh) { if (RL) RL.draw(it, RLE); continue; } if (o.t === 'station' && RL && RL.ok()) continue; const spr = o.spr || SP[o.t][o.v % SP[o.t].length]; if (!spr) continue;"],
    // при открытии ивента event-rail получает окно и кадр камеры
    ['await lmP; LMS = window.A51Landmarks || null;', 'await lmP; LMS = window.A51Landmarks || null; if (RL) { try { RL.open(ov); RL.E = RLE; } catch (e) { console.warn(\'A51Rail:\', e); } }']
  ];

  function plain() { var s = document.createElement('script'); s.src = coreUrl; document.head.appendChild(s); }
  function loadRail() {
    return new Promise(function (ok) {
      if (window.A51Rail) return ok(true);
      var s = document.createElement('script'); s.src = railUrl; s.onload = function () { ok(!!window.A51Rail); }; s.onerror = function () { ok(false); }; document.head.appendChild(s);
    });
  }
  function apply(code, list) {
    list.forEach(function (p) {
      if (code.indexOf(p[0]) < 0) throw new Error('не нашлось место для правки: ' + p[0].slice(0, 50));
      code = code.replace(p[0], function () { return p[1]; });
    });
    new Function(code); // только проверка синтаксиса, ничего не запускает
    return code;
  }
  function run(code) { var s = document.createElement('script'); s.textContent = code + '\n//# sourceURL=event-patched.js'; document.head.appendChild(s); }
  Promise.all([fetch(coreUrl).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }), loadRail()]).then(function (res) {
    var code = res[0], rail = res[1], base = apply(code, P);
    if (rail) { try { run(apply(base, PR)); return; } catch (e) { console.warn('event-boot: без контактной сети —', e && e.message || e); } }
    run(base);
  }).catch(function (e) { console.warn('event-boot: запускаю обычный event.js —', e && e.message || e); plain(); });
})();
