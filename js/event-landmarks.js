/* Известные московские ориентиры для ивента «Деньги с неба»: рисуются кодом и ставятся по настоящим координатам.
   Подключается через event-boot.js. Спрайты рисуются как плоские силуэты; размер в игре задаёт h (метры), позиция lat/lon (примерно). */
(function (root) {
  var list = [
    { k: 'ost', name: 'Останкинская башня', lat: 55.8197, lon: 37.6117, h: 540, type: 'tv' },
    { k: 'len', name: 'Ленинградский вокзал', lat: 55.7767, lon: 37.6554, h: 48, type: 'len' },
    { k: 'yar', name: 'Ярославский вокзал', lat: 55.7776, lon: 37.6590, h: 55, type: 'yar' },
    { k: 'kaz', name: 'Казанский вокзал', lat: 55.7737, lon: 37.6563, h: 78, type: 'kaz' },
    { k: 'hot', name: 'Гостиница «Ленинградская»', lat: 55.7747, lon: 37.6532, h: 136, type: 'high' },
    { k: 'krv', name: 'Высотка у Красных ворот', lat: 55.7686, lon: 37.6482, h: 138, type: 'high' },
    { k: 'kot', name: 'Высотка на Котельнической', lat: 55.7480, lon: 37.6443, h: 176, type: 'high' },
    { k: 'mid', name: 'МИД', lat: 55.7469, lon: 37.5985, h: 172, type: 'high' },
    { k: 'kud', name: 'Высотка на Кудринской', lat: 55.7612, lon: 37.5934, h: 160, type: 'high' },
    { k: 'ukr', name: 'Гостиница «Украина»', lat: 55.7517, lon: 37.5656, h: 206, type: 'high' },
    { k: 'msu', name: 'МГУ', lat: 55.7032, lon: 37.5307, h: 240, type: 'high' },
    { k: 'kre', name: 'Кремль и собор Василия Блаженного', lat: 55.7525, lon: 37.6231, h: 72, type: 'kre' },
    { k: 'hhs', name: 'Храм Христа Спасителя', lat: 55.7448, lon: 37.6055, h: 103, type: 'hhs' },
    { k: 'city', name: 'Москва-Сити', lat: 55.7498, lon: 37.5372, h: 350, type: 'city' },
    { k: 'shu', name: 'Шуховская башня', lat: 55.7184, lon: 37.6106, h: 160, type: 'shu' }
  ];
  var SNOW = '#f0f3f5';
  function rect(g, c, x, y, w, h) { g.fillStyle = c; g.fillRect(x, y, w, h); }
  function poly(g, c, pts) { g.fillStyle = c; g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); g.fill(); }
  function grid(g, c, x, y, w, h, nx, ny, ww, wh) { g.fillStyle = c; for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) g.fillRect(x + (i + .5) * w / nx - ww / 2, y + (j + .5) * h / ny - wh / 2, ww, wh); }
  function dome(g, x, y, r, c1, c2) {
    g.fillStyle = c1; g.beginPath(); g.ellipse(x, y, r, r * 1.35, 0, 0, 7); g.fill();
    g.strokeStyle = c2; g.lineWidth = 1.3;
    for (var k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(x + k * r / 2.6, y - r * 1.15); g.lineTo(x + k * r / 2.6, y + r * 1.15); g.stroke(); }
  }
  var B = {
    tv: function (mk) { // Останкинская башня
      return mk(60, 540, function (g) {
        var cx = 30;
        poly(g, '#c9ced2', [[0, 540], [cx - 7, 215], [cx + 7, 215], [60, 540]]);
        poly(g, '#b3b9be', [[cx - 8, 215], [cx - 26, 196], [cx - 20, 176], [cx + 20, 176], [cx + 26, 196], [cx + 8, 215]]);
        rect(g, '#c9ced2', cx - 6, 90, 12, 90); poly(g, '#c9ced2', [[cx - 6, 90], [cx - 1, 0], [cx + 1, 0], [cx + 6, 90]]);
        rect(g, '#d84a3a', cx - 1, 20, 2, 12); rect(g, '#d84a3a', cx - 2, 50, 4, 12);
      });
    },
    high: function (mk) { // сталинская высотка
      return mk(170, 260, function (g) {
        var c = '#b8ab92', d = '#9c9076';
        rect(g, c, 0, 170, 170, 90); rect(g, d, 0, 154, 24, 24); rect(g, d, 146, 154, 24, 24);
        rect(g, c, 32, 110, 106, 70); rect(g, c, 58, 70, 54, 50); rect(g, c, 72, 42, 26, 32);
        poly(g, d, [[72, 42], [85, 14], [98, 42]]); rect(g, d, 84, 0, 2, 16);
        g.fillStyle = '#e0c060'; g.beginPath(); g.arc(85, 6, 3, 0, 7); g.fill();
        rect(g, SNOW, 0, 168, 170, 3); rect(g, SNOW, 32, 108, 106, 3); rect(g, SNOW, 58, 68, 54, 3);
        grid(g, 'rgba(40,46,58,.5)', 4, 178, 162, 76, 14, 5, 5, 7); grid(g, 'rgba(40,46,58,.5)', 36, 118, 98, 56, 10, 4, 5, 7); grid(g, 'rgba(40,46,58,.5)', 62, 78, 46, 36, 4, 3, 5, 7);
        g.globalCompositeOperation = 'source-atop'; rect(g, 'rgba(30,35,50,.2)', 85, 0, 85, 260);
      });
    },
    kaz: function (mk) { // Казанский вокзал с башней Сююмбике
      return mk(520, 160, function (g) {
        rect(g, '#cdbb9d', 0, 96, 420, 64); rect(g, '#8a7660', 0, 90, 420, 8); rect(g, SNOW, 0, 86, 420, 5);
        for (var i = 0; i < 14; i++) { rect(g, '#5e4f45', 14 + i * 29, 112, 14, 34); g.beginPath(); g.arc(21 + i * 29, 112, 7, Math.PI, 0); g.fill(); }
        rect(g, '#d9c9aa', 424, 60, 56, 100); rect(g, '#d9c9aa', 436, 34, 32, 30);
        poly(g, '#8a7660', [[430, 34], [452, 10], [474, 34]]); rect(g, '#8a7660', 451, 0, 2, 12); rect(g, SNOW, 424, 58, 56, 3); rect(g, SNOW, 434, 32, 36, 3);
        rect(g, '#6b5a48', 440, 70, 24, 40);
      });
    },
    len: function (mk) { // Ленинградский вокзал с часовой башней
      return mk(520, 130, function (g) {
        rect(g, '#cbbfa6', 0, 70, 520, 60); rect(g, SNOW, 0, 66, 520, 5); grid(g, '#5d5348', 8, 80, 500, 40, 24, 2, 10, 24);
        rect(g, '#d6cab0', 230, 30, 60, 100); poly(g, '#7e6f5c', [[226, 30], [260, 8], [294, 30]]); rect(g, SNOW, 236, 28, 48, 3); rect(g, '#7e6f5c', 259, 0, 2, 10);
        g.fillStyle = '#f2efe4'; g.beginPath(); g.arc(260, 52, 12, 0, 7); g.fill();
        g.strokeStyle = '#3d3a35'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(260, 52); g.lineTo(260, 44); g.moveTo(260, 52); g.lineTo(266, 54); g.stroke();
      });
    },
    yar: function (mk) { // Ярославский вокзал: «теремные» крыши
      return mk(520, 150, function (g) {
        rect(g, '#dcd3c2', 0, 96, 520, 54); rect(g, SNOW, 0, 92, 520, 5); grid(g, '#6b5a4a', 8, 104, 500, 40, 22, 2, 9, 20);
        var cols = ['#4d7a8c', '#a04a3a', '#5d8a70', '#4d7a8c', '#a04a3a', '#5d8a70'], t = [[10, 70, 50], [100, 80, 70], [200, 100, 90], [320, 80, 65], [410, 60, 45], [470, 45, 35]];
        t.forEach(function (r, i) { poly(g, cols[i], [[r[0], 96], [r[0] + r[1] / 2, 96 - r[2]], [r[0] + r[1], 96]]); poly(g, SNOW, [[r[0] + r[1] / 2 - 8, 96 - r[2] + 16], [r[0] + r[1] / 2, 96 - r[2]], [r[0] + r[1] / 2 + 8, 96 - r[2] + 16]]); });
      });
    },
    kre: function (mk) { // Спасская башня и собор Василия Блаженного
      return mk(300, 130, function (g) {
        rect(g, '#9a4a3c', 0, 100, 300, 30); for (var i = 0; i < 30; i++) rect(g, '#9a4a3c', i * 10, 94, 6, 8); rect(g, SNOW, 0, 98, 300, 3);
        rect(g, '#a8503f', 62, 36, 32, 94); rect(g, '#e8e0c8', 70, 56, 16, 16); poly(g, '#4d6a58', [[58, 36], [78, 8], [98, 36]]); rect(g, '#c9a34a', 77, 0, 2, 10);
        g.fillStyle = '#c33'; g.beginPath(); g.arc(78, 4, 3, 0, 7); g.fill();
        rect(g, '#cfc3a8', 150, 70, 110, 60); poly(g, '#cfc3a8', [[198, 70], [210, 22], [222, 70]]);
        dome(g, 210, 22, 9, '#d8b44a', '#a07820'); dome(g, 165, 58, 9, '#c0392b', '#e8d8a0'); dome(g, 188, 50, 8, '#2f7a52', '#e8d8a0');
        dome(g, 232, 50, 8, '#2b5fa8', '#e8d8a0'); dome(g, 255, 60, 9, '#d8b44a', '#a07820'); dome(g, 210, 48, 7, '#c0392b', '#e8d8a0');
      });
    },
    hhs: function (mk) { // Храм Христа Спасителя
      return mk(160, 140, function (g) {
        rect(g, '#dedbd0', 30, 74, 100, 66); rect(g, SNOW, 30, 72, 100, 4); rect(g, '#d4d0c4', 56, 44, 48, 32);
        g.fillStyle = '#c9a34a'; g.beginPath(); g.ellipse(80, 44, 26, 26, 0, Math.PI, 0); g.fill();
        [38, 122].forEach(function (x) { g.beginPath(); g.ellipse(x, 72, 8, 9, 0, Math.PI, 0); g.fill(); });
        rect(g, '#c9a34a', 79, 4, 2, 14); rect(g, '#c9a34a', 75, 9, 10, 2);
      });
    },
    city: function (mk) { // Москва-Сити
      return mk(300, 380, function (g) {
        var T = [[8, 36, 170], [44, 40, 235], [86, 34, 270], [124, 44, 340], [172, 38, 320], [214, 34, 250], [250, 30, 200], [276, 22, 150]];
        T.forEach(function (t, i) {
          var x = t[0], w = t[1], h = t[2], gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, '#a6b8c6'); gr.addColorStop(1, '#6f8396');
          g.fillStyle = gr; g.fillRect(x, 380 - h, w, h); rect(g, 'rgba(255,255,255,.25)', x + 3, 380 - h, 2, h); rect(g, SNOW, x, 380 - h, w, 2);
          grid(g, 'rgba(255,255,255,.14)', x + 3, 380 - h + 6, w - 6, h - 10, 3, Math.floor(h / 12), 6, 2);
        });
        rect(g, '#9fb0be', 144, 10, 3, 30); rect(g, '#9fb0be', 190, 40, 2, 20);
      });
    },
    shu: function (mk) { // Шуховская башня
      return mk(60, 160, function (g) {
        var cx = 30, hw = function (t) { return 5 + 21 * t * t; }; g.strokeStyle = '#59606a'; g.lineWidth = 1.4;
        for (var i = 0; i < 6; i++) {
          var t1 = i / 6, t2 = (i + 1) / 6, y1 = t1 * 160, y2 = t2 * 160, a = hw(t1), b = hw(t2);
          g.beginPath(); g.moveTo(cx - a, y1); g.lineTo(cx + b, y2); g.moveTo(cx + a, y1); g.lineTo(cx - b, y2); g.moveTo(cx - a, y1); g.lineTo(cx + a, y1); g.stroke();
        }
        g.beginPath(); g.moveTo(cx - 5, 0); g.lineTo(cx - 26, 160); g.moveTo(cx + 5, 0); g.lineTo(cx + 26, 160); g.stroke();
      });
    }
  };
  function sprite(L, mk, reg) { var s = reg(B[L.type](mk), L.h); s.fog = .4; return s; }
  root.A51Landmarks = { list: list, sprite: sprite };
})(window);
