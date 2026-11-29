/* Ускорение загрузки рельсов без правки event-gis.js: маленькие плитки (как небольшая область в freegis/traffic.html), запрос GET,
   сервер kumi первым, старт уже после 700 м пути, статус ошибок в подсказке. Если место правки не нашлось, пропускается. */
(function () {
  var me = document.currentScript, src = me && me.src || '', q = src.indexOf('?') >= 0 ? src.slice(src.indexOf('?')) : '';
  var dir = src.replace(/event-gis-patch\.js.*$/, '');
  var P = [
    ['TILE = 4400', 'TILE = 1200'],
    ['ctl.abort(), 45000)', 'ctl.abort(), 30000)'],
    ['[timeout:60]', '[timeout:25]'],
    ["'v1:'", "'v3:'"],
    ['extend(1500); if (cs[cs.length - 1] >= 1500 || !wait) break;', 'extend(700); if (cs[cs.length - 1] >= 700 || !wait) break;'],
    ["this.eps[n], { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal:", "this.eps[n] + '?data=' + encodeURIComponent(q), { signal:"],
    ['last = e; await sleep(600);', "last = e; this.status('Повтор: ' + this.eps[n].split('/')[2] + ' — ' + (e && e.name === 'AbortError' ? 'долго отвечает' : (e && e.message || e))); await sleep(600);"],
    ["['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']", "['https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter']"]
  ];
  fetch(dir + 'event-gis.js' + q).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (code) {
    P.forEach(function (p) { if (code.indexOf(p[0]) >= 0) code = code.replace(p[0], function () { return p[1]; }); else console.warn('event-gis-patch: не нашлось', p[0].slice(0, 40)); });
    new Function(code);
    var s = document.createElement('script'); s.textContent = code + '\n//# sourceURL=event-gis-patched.js'; document.head.appendChild(s);
  }).catch(function (e) { console.warn('event-gis-patch:', e && e.message || e); });
})();
