/* Ускорение загрузки рельсов без правки event-gis.js: мельче плитки, короче таймаут на сервер, статус ошибок в подсказке,
   ещё один сервер Overpass. Если место правки не нашлось, пропускается; при ошибке грузится обычный event-gis.js. */
(function () {
  var me = document.currentScript, src = me && me.src || '', q = src.indexOf('?') >= 0 ? src.slice(src.indexOf('?')) : '';
  var dir = src.replace(/event-gis-patch\.js.*$/, '');
  var P = [
    ['TILE = 4400', 'TILE = 2500'],
    ['ctl.abort(), 45000)', 'ctl.abort(), 14000)'],
    ['[timeout:60]', '[timeout:20]'],
    ["'v1:'", "'v2:'"],
    ['last = e; await sleep(600);', "last = e; this.status('Повтор: ' + this.eps[n].split('/')[2] + ' — ' + (e && e.name === 'AbortError' ? 'долго отвечает' : (e && e.message || e))); await sleep(600);"],
    ["overpass.private.coffee/api/interpreter']", "overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']"]
  ];
  fetch(dir + 'event-gis.js' + q).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (code) {
    P.forEach(function (p) { if (code.indexOf(p[0]) >= 0) code = code.replace(p[0], function () { return p[1]; }); });
    new Function(code);
    var s = document.createElement('script'); s.textContent = code + '\n//# sourceURL=event-gis-patched.js'; document.head.appendChild(s);
  }).catch(function (e) { console.warn('event-gis-patch:', e && e.message || e); });
})();
