/* Ускорение загрузки рельсов без правки event-gis.js: маленькие плитки (как небольшая область в freegis/traffic.html), запрос GET,
   гонка серверов Overpass (если сервер молчит или отвечает 504, через 5 с параллельно пробуем следующий, побеждает первый ответивший),
   старт уже после 700 м пути, статус ошибок в подсказке. Если место правки не нашлось, пропускается. */
(function () {
  var me = document.currentScript, src = me && me.src || '', q = src.indexOf('?') >= 0 ? src.slice(src.indexOf('?')) : '';
  var dir = src.replace(/event-gis-patch\.js.*$/, '');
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
    // три плитки одновременно вместо двух, и догружаем окрестность только в радиусе 1600 м от конца маршрута (было 2400 м): нужная плитка не стоит в очереди за ненужными
    ['while (this.act >= 2) await sleep(150);', 'while (this.act >= 3) await sleep(100);'],
    ['G.around(X[X.length - 1], Y[Y.length - 1], 2400)', 'G.around(X[X.length - 1], Y[Y.length - 1], 1600)'],
    // положение камеры наружу: по нему event-boot ставит известные ориентиры
    ['get psi() { return psi; },', 'get psi() { return psi; }, get px() { return Px; }, get py() { return Py; },'],
    ["['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.openstreetmap.ru/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter']",
     "['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.ru/api/interpreter', 'https://overpass.osm.jp/api/interpreter']"],
    ['async overpass(q) {', RACE]
  ];
  fetch(dir + 'event-gis.js' + q).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (code) {
    P.forEach(function (p) { if (code.indexOf(p[0]) >= 0) code = code.replace(p[0], function () { return p[1]; }); else console.warn('event-gis-patch: не нашлось', p[0].slice(0, 40)); });
    new Function(code);
    var s = document.createElement('script'); s.textContent = code + '\n//# sourceURL=event-gis-patched.js'; document.head.appendChild(s);
  }).catch(function (e) { console.warn('event-gis-patch:', e && e.message || e); });
})();
