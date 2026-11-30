/* Панель отладки ивента «Деньги с неба»: открывается кнопкой «>_» в меню игры. Скорость, шансы выпадения, подарки, лимит дня.
   Работает через window.A51Dbg (его создаёт event-boot.js). Подгружается только при первом нажатии на «>_». */
(function () {
  if (window.A51Admin) return;
  var D = window.A51Dbg, ov = document.getElementById('a51ev');
  if (!D || !ov) return;
  var MAXKMH = 10000;
  var C = D.CFG, shown = false, timer = 0, base = C.speedKmh;
  var el = document.createElement('div'); el.id = 'a51adm'; el.style.display = 'none';
  var sty = document.createElement('style');
  sty.textContent = '#a51adm{position:absolute;left:8px;right:8px;bottom:8px;max-height:64%;overflow:auto;z-index:50;background:rgba(10,12,18,.94);color:#dfe6ea;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;border:1px solid rgba(155,92,255,.8);border-radius:12px;padding:10px;user-select:text;-webkit-user-select:text}' +
    '#a51adm button{margin:2px;padding:4px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.3);background:rgba(155,92,255,.35);color:#fff;font:inherit;cursor:pointer}' +
    '#a51adm input{background:#1b2030;color:#fff;border:1px solid rgba(255,255,255,.3);border-radius:6px;padding:3px 5px;font:inherit}' +
    '#a51adm td,#a51adm th{padding:2px 10px 2px 0;text-align:left}#a51adm pre{margin:6px 0;white-space:pre-wrap;font:inherit}';
  document.head.appendChild(sty); ov.appendChild(el);
  var num = function (x, d) { x = parseFloat(String(x).replace(',', '.')); return isFinite(x) ? x : d; };
  var rows = C.amounts.map(function (a, i) {
    return '<tr><td>' + D.fmt(a[0]) + ' ₽</td><td><input data-w="' + i + '" type="number" min="0" step="any" value="' + a[1] + '" style="width:70px"></td><td id="adP' + i + '"></td><td id="adV' + i + '"></td></tr>';
  }).join('');
  el.innerHTML =
    '<div style="display:flex;justify-content:space-between;align-items:center"><b>&gt;_ Отладка</b><button id="adX">✕</button></div>' +
    '<pre id="adLive"></pre>' +
    '<div>Скорость, км/ч: <input id="adSp" type="number" min="0" max="' + MAXKMH + '" step="any" value="' + C.speedKmh + '" style="width:72px"> ' + [20, 40, 80, 120, 200, 300, 1000, 5000, 10000].map(function (k) { return '<button data-sp="' + k + '">' + k + '</button>'; }).join('') + '<button data-sp="auto">авто</button></div>' +
    '<table><tr><th>Сумма</th><th>Вес</th><th>Шанс</th><th>Видно с</th></tr>' + rows + '</table><div id="adAvg"></div>' +
    '<div style="opacity:.7">Вес действует на новые подарки.</div>' +
    '<div>Подарок через 60 м: ' + C.amounts.map(function (a) { return '<button data-gift="' + a[0] + '">' + D.fmt(a[0]) + '</button>'; }).join('') + '</div>' +
    '<div>Лимит дня, ₽: <input id="adCap" type="number" min="0" step="any" value="' + C.dayCap + '" style="width:64px"> <button id="adReset">Сбросить день</button></div>' +
    '<div>Видимость подарка = число / сумма: <input id="adSee" type="number" min="1" step="any" value="' + C.seeK + '" style="width:64px"></div>';
  var $ = function (s) { return el.querySelector(s); };
  function setSpeed(k) {
    if (k === 'auto') { D.spd = null; C.speedKmh = base; $('#adSp').value = base; return; }
    k = Math.max(0, Math.min(MAXKMH, k)); D.spd = k; C.speedKmh = k; D.v = k / 3.6; $('#adSp').value = k;
  }
  function spawn(a) {
    var side = Math.random() < .5 ? -1 : 1, gs = D.gifts();
    gs.push({ s: D.pos + 60, amount: a, side: side, ox: side * 5, taken: false });
    gs.sort(function (x, y) { return x.s - y.s; });
  }
  function tick() {
    if (!shown || ov.style.display === 'none') return;
    var tot = 0, ev = 0, st = D.st, G = D.GW;
    C.amounts.forEach(function (a) { tot += a[1]; ev += a[0] * a[1]; });
    ev = tot ? ev / tot : 0;
    C.amounts.forEach(function (a, i) {
      $('#adP' + i).textContent = (tot ? a[1] / tot * 100 : 0).toFixed(2) + '%';
      $('#adV' + i).textContent = Math.round(Math.max(C.seeMin, C.seeK / a[0])) + ' м';
    });
    $('#adAvg').textContent = 'Среднее за подарок: ' + ev.toFixed(2) + ' ₽ · до лимита дня ≈ ' + (ev ? Math.round(D.left() / ev) : '—') + ' подарков';
    var gs = D.gifts().filter(function (g) { return !g.taken; }).slice(0, 5).map(function (g) { return D.fmt(g.amount) + '₽ через ' + Math.round(g.s - D.pos) + ' м'; });
    var last = st.found.slice(-5).map(function (f) { return D.fmt(f.a); });
    $('#adLive').textContent = 'Пройдено: ' + (D.pos / 1000).toFixed(2) + ' км · Скорость: ' + Math.round(D.v * 3.6) + ' км/ч (' + (D.spd != null ? 'ручная' : 'авто') + ')\n' +
      'Сегодня: ' + D.fmt(st.today) + ' / ' + C.dayCap + ' ₽ (осталось ' + D.fmt(D.left()) + ') · Всего: ' + D.fmt(st.total) + ' ₽\n' +
      'Ближайшие подарки: ' + (gs.join(', ') || 'нет') + '\n' +
      'Последние находки: ' + (last.join(', ') || 'нет') + '\n' +
      'Путь: ' + (G ? 'настоящие рельсы, загружено ' + Math.round(G.len) + ' м, развилок ' + G.juncs.length + (G.waiting ? ', жду карту' : '') : 'вымышленный');
  }
  function toggle() {
    shown = !shown; el.style.display = shown ? 'block' : 'none'; clearInterval(timer);
    if (shown) { tick(); timer = setInterval(tick, 400); }
  }
  el.addEventListener('click', function (e) {
    e.stopPropagation();
    var b = e.target.closest('button'); if (!b) return;
    if (b.id === 'adX') toggle();
    else if (b.dataset.sp) setSpeed(b.dataset.sp === 'auto' ? 'auto' : +b.dataset.sp);
    else if (b.dataset.gift) spawn(+b.dataset.gift);
    else if (b.id === 'adReset') { D.st.today = 0; D.save(); }
    tick();
  });
  el.addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset.w !== undefined) C.amounts[+t.dataset.w][1] = Math.max(0, num(t.value, 0));
    else if (t.id === 'adSp') setSpeed(num(t.value, C.speedKmh));
    else if (t.id === 'adCap') C.dayCap = Math.max(0, num(t.value, C.dayCap));
    else if (t.id === 'adSee') C.seeK = Math.max(1, num(t.value, C.seeK));
    tick();
  });
  window.A51Admin = { toggle: toggle };
})();
