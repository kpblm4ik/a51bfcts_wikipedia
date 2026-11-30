/* Правки на лету без переписывания файлов.
   event-gis.js: маленькие плитки, запрос GET, гонка серверов Overpass, старт после 700 м, статус ошибок, сглаживание поворотов пути.
   event-rail.js: провода висят между опорами; опоры и провода не пропадают (состояние запоминается, пробелы в данных закрываются, сеть строится на 1,1 км вперёд),
   подключение event-geo.js (здания, леса, вода, подарки).
   event-rail.js и event-geo.js грузятся здесь синхронно, чтобы event-boot.js увидел уже готовый window.A51Rail. Если место правки не нашлось, оно пропускается. */
(function () {
  var me = document.currentScript, src = me && me.src || '', q = src.indexOf('?') >= 0 ? src.slice(src.indexOf('?')) : '';
  var dir = src.replace(/event-gis-patch\.js.*$/, '');
  function sget(u) { try { var x = new XMLHttpRequest(); x.open('GET', u, false); x.send(); return x.status === 200 ? x.responseText : null; } catch (e) { return null; } }
  function inject(code, name) { var s = document.createElement('script'); s.textContent = code + '\n//# sourceURL=' + name; document.head.appendChild(s); }
  function patch(code, list, tag) {
    var out = code;
    list.forEach(function (p) { if (out.indexOf(p[0]) >= 0) out = out.replace(p[0], function () { return p[1]; }); else console.warn(tag + ': не нашлось', p[0].slice(0, 40)); });
    try { new Function(out); return out; } catch (e) { console.warn(tag + ': правки не легли, остаётся исходный файл', e && e.message); return code; }
  }

  /* ---- event-geo.js + event-rail.js (синхронно, до event-boot.js) ---- */
  var RP = [
    // опоры и провода не пропадают: статус контактной сети у опоры определяется один раз и запоминается; пока данные грузятся, сеть продолжается как у предыдущей опоры;
    // дыра в данных OSM до 150 м закрывается
    ['let st = statusAt(E, s); const rec = behind.get(s);', 'const rec = behind.get(s); const real = rec && rec.ok ? rec.st : statusAt(E, s); let st = real;'],
    ['if (st === undefined) { if (!rec) return null; st = rec.st; } else if (!st) { behind.delete(s); return null; }', 'if (st === undefined) { if (rec && rec.st) st = rec.st; else { const pr = behind.get(s - 50); if (!pr || !pr.st) return null; st = pr.st; } } else if (!st) { const pr = behind.get(s - 50); if (pr && pr.st && (pr.fills || 0) < 3) st = pr.st; else { behind.delete(s); return null; } }'],
    ['const rels = s < E.pos - 8 && rec ? rec.rels : relsAt(E, f.d, f.l); behind.set(s, { st, rels });', 'const rels = rec && rec.fix ? rec.rels : relsAt(E, f.d, f.l); behind.set(s, { st, rels, fix: !!(rec && rec.fix) || f.d < 400, ok: !!(rec && rec.ok) || !!real, fills: real ? 0 : ((behind.get(s - 50) || {}).fills || 0) + 1 });'],
    // сеть проводов строится заранее на 1100 м вперёд (было 520)
    ['for (let s = Math.floor(E.pos / 50) * 50 - 50; s < E.pos + 520; s += 50) {', 'for (let s = Math.floor(E.pos / 50) * 50 - 50; s < E.pos + 1100; s += 50) {'],
    // провода не рисуются вплотную к камере (там они дают вертикальную линию по центру экрана) и плавно проявляются
    ['let a = Ap, b = Bp; if (a[0] < .5 && b[0] < .5) return;', 'const NR = 7; let a = Ap, b = Bp; if (a[0] < NR && b[0] < NR) return;'],
    ['if (a[0] < .5) { const t = (.5 - a[0]) / (b[0] - a[0]); a = [.5, a[1] + (b[1] - a[1]) * t]; } else if (b[0] < .5) { const t = (.5 - b[0]) / (a[0] - b[0]); b = [.5, b[1] + (a[1] - b[1]) * t]; }',
     'if (a[0] < NR) { const t = (NR - a[0]) / (b[0] - a[0]); a = [NR, a[1] + (b[1] - a[1]) * t]; } else if (b[0] < NR) { const t = (NR - b[0]) / (a[0] - b[0]); b = [NR, b[1] + (a[1] - b[1]) * t]; }'],
    ['g.globalAlpha = 1 - fogK(dm) * .85;', 'g.globalAlpha = (1 - fogK(dm) * .85) * clamp((dm - 7) / 22, .2, 1);'],
    // контактный провод зигзагом пошире
    ['const xa = r + .22 * odd, xb = r2 - .22 * odd,', 'const xa = r + .4 * odd, xb = r2 - .4 * odd,'],
    // провод, провисающий между вершинами опор сбоку от пути
    ['const n2 = m.nx, odd = m.odd ? 1 : -1;', `const n2 = m.nx, odd = m.odd ? 1 : -1;
    { const xs1 = multi ? Math.max(3.2, m.rels[m.rels.length - 1] + 2.8) : (m.stn ? -m.stn : 1) * 3.3, xs2 = n2.rels.length > 1 && !m.stn ? Math.max(3.2, n2.rels[n2.rels.length - 1] + 2.8) : xs1;
      wire(g, E, [f.d - xs1 * Math.sin(f.phi), f.l + xs1 * Math.cos(f.phi)], [n2.f.d - xs2 * Math.sin(n2.f.phi), n2.f.l + xs2 * Math.cos(n2.f.phi)], 7.5, 7.5, 1.2, 'rgba(30,30,34,.9)'); }`],
    // здания, леса и пятна из event-geo.js; случайные деревья и дома event.js отбрасываются
    ["try { if (o.k === 'st') drawStation(g, E, o);", "try { if (o.geo) { if (root.A51Geo) root.A51Geo.draw(it, E); } else if (o.k === 'st') drawStation(g, E, o);"],
    ['const stn = E.stations(), br = [];', "if (root.A51Geo) { try { root.A51Geo.items(list, E); } catch (e) { console.warn('A51Geo:', e); } } const stn = E.stations(), br = [];"],
    ['try { const g = E.g; for (const T of sideTracks(E))', "try { const g = E.g; if (root.A51Geo) { try { root.A51Geo.ground(E); } catch (e) { console.warn('A51Geo:', e); } } for (const T of sideTracks(E))"],
    ['function reserved(o) { if (!ok()) return false;', 'function reserved(o) { if (!ok()) return false; if (root.A51Geo && root.A51Geo.drop(o)) return true;']
  ];
  if (!window.A51Rail) {
    var geo = sget(dir + 'event-geo.js' + q); if (geo) inject(geo, 'event-geo.js');
    var rail = sget(dir + 'event-rail.js' + q); if (rail) inject(patch(rail, RP, 'event-rail-patch'), 'event-rail.js');
  }

  /* ---- event-gis.js (подгружается при открытии ивента) ---- */
  var RACE = `async overpass(q) { return this.race(q); }
    race(q) {
      const n0 = this.eps.length, order = []; for (let r = 0; r < 2; r++) for (let i = 0; i < n0; i++) order.push((this.ep + i) % n0);
      return new Promise((ok, no) => {
        let k = 0, live = 0, done = false, last, timer; const ctls = [];
        const stop = () => { done = true; clearTimeout(timer); ctls.forEach(c => { try { c.abort(); } catch (e) {} }); };
        const next = () => {
          if (done) return;
          if (k >= order.length) { if (!live) { stop(); no(last || new Error('Overpass недоступен')); } return; }
          const n = order[k++], host = this.eps[n].split('/')[2], ctl = typeof AbortController === 'function' ? new AbortController() : null;
          if (ctl) ctls.push(ctl); live++;
          const to = setTimeout(() => ctl && ctl.abort(), 25000);
          this.doFetch(this.eps[n] + '?data=' + encodeURIComponent(q), { signal: ctl ? ctl.signal : undefined })
            .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
            .then(j => { if (!j || !Array.isArray(j.elements) || (j.remark && /error|timed out/i.test(j.remark))) throw new Error('плохой ответ'); if (!done) { this.ep = n; stop(); ok(j); } })
            .catch(e => { if (done) return; last = e; this.status('Сервер ' + host + ': ' + (e && e.name === 'AbortError' ? 'долго отвечает' : (e && e.message || e)) + ', пробую другой…'); })
            .finally(() => { clearTimeout(to); live--; if (!done) next(); });
          clearTimeout(timer); timer = setTimeout(next, 5000);
        };
        next();
      });
    }
    async overpassOld(q) {`;
  var P = [
    ['TILE = 4400', 'TILE = 1200'],
    ['ctl.abort(), 45000)', 'ctl.abort(), 30000)'],
    ['[timeout:60]', '[timeout:25]'],
    ["'v1:'", "'v3:'"],
    ['extend(1500); if (cs[cs.length - 1] >= 1500 || !wait) break;', 'extend(700); if (cs[cs.length - 1] >= 700 || !wait) break;'],
    // три плитки одновременно вместо двух, и догружаем окрестность только в радиусе 1600 м от конца маршрута
    ['while (this.act >= 2) await sleep(150);', 'while (this.act >= 3) await sleep(100);'],
    ['G.around(X[X.length - 1], Y[Y.length - 1], 2400)', 'G.around(X[X.length - 1], Y[Y.length - 1], 1600)'],
    // положение камеры наружу: по нему event-boot ставит известные ориентиры, event-geo — здания
    ['get psi() { return psi; },', 'get psi() { return psi; }, get px() { return Px; }, get py() { return Py; },'],
    ["['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.openstreetmap.ru/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter']",
     "['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.ru/api/interpreter', 'https://overpass.osm.jp/api/interpreter']"],
    ['async overpass(q) {', RACE],
    // сглаживание поворотов: больше проходов по координатам и плавный курс камеры (без резких дёрганий на стыках звеньев)
    ['for (let pass = 0; pass < 2; pass++) {', 'for (let pass = 0; pass < 10; pass++) {'],
    ['len = (m - 1) * DS; segSet = new Set(sg); stns = findStations(); ver++;', 'for (let r = 0; r < 3; r++) { const T2 = TH.slice(); for (let i = 0; i < m; i++) { let sm = 0, c = 0; for (let k = Math.max(0, i - 3); k <= Math.min(m - 1, i + 3); k++) { sm += T2[k]; c++; } TH[i] = sm / c; } } len = (m - 1) * DS; segSet = new Set(sg); stns = findStations(); ver++;']
  ];
  fetch(dir + 'event-gis.js' + q).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (code) {
    P.forEach(function (p) { if (code.indexOf(p[0]) >= 0) code = code.replace(p[0], function () { return p[1]; }); else console.warn('event-gis-patch: не нашлось', p[0].slice(0, 40)); });
    new Function(code);
    var s = document.createElement('script'); s.textContent = code + '\n//# sourceURL=event-gis-patched.js'; document.head.appendChild(s);
  }).catch(function (e) { console.warn('event-gis-patch:', e && e.message || e); });
})();
