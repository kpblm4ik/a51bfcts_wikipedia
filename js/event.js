/* Ивент «Деньги падают с неба, да ещё как!» — поездка на дрезине от первого лица.
   Без библиотек: Canvas 2D (псевдо-3D), всё рисуется кодом. Кнопка добавляется в правый верхний угол. */
(function () {
  if (window.A51Event) return;
  const KEY = 'a51-evt-rain';
  const CFG = {
    speedKmh: 40,                 // скорость дрезины
    dayCap: 100,                  // максимум ₽ в сутки (сбрасывается в полночь по времени телефона)
    gapMin: 500, gapMax: 1000,    // подарок каждые 0,5–1 км
    firstMin: 200, firstMax: 450, // первый подарок
    amounts: [[0.1, 40], [0.2, 28], [0.5, 18], [1, 8], [2, 4], [5, 1.5], [10, 0.5], [20, 0.12], [50, 0.03]], // [сумма ₽, вес шанса]
    seeK: 100, seeMin: 6,         // дальность видимости подарка = seeK / сумма (0,1 ₽ — за 1000 м, 1 ₽ — 100 м, 50 ₽ — почти невидим)
    camH: 1.35, block: 500
  };
  let st; try { st = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { st = {}; }
  st.total = st.total || 0; st.found = st.found || []; st.today = st.today || 0;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  const r1 = n => Math.round(n * 10) / 10, fmt = n => String(r1(n)).replace('.', ',');
  const left = () => Math.max(0, r1(CFG.dayCap - st.today));
  function rollDay() { const d = new Date(), t = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); if (st.day !== t) { st.day = t; st.today = 0; save(); } }
  const rng = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const hash = n => { n = Math.imul(n ^ n >>> 16, 0x45d9f3b); n = Math.imul(n ^ n >>> 16, 0x45d9f3b); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const HZ = 'rgb(196,202,204)';

  /* ================= интерфейс ================= */
  const css = `
#a51evBtn{position:fixed;top:12px;right:12px;z-index:9990;padding:9px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.25);background:rgba(20,16,32,.82);color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;backdrop-filter:blur(6px)}
#a51evBtn:hover{background:rgba(155,92,255,.9)}
#a51ev{position:fixed;inset:0;z-index:99999;background:#000;display:none;touch-action:manipulation;user-select:none;-webkit-user-select:none}
#a51ev canvas{width:100%;height:100%;display:block}
#a51ev .hud{position:absolute;left:14px;top:12px;color:#e9eef0;font:600 13px/1.5 system-ui,sans-serif;text-shadow:0 1px 3px #000;pointer-events:none}
#a51ev .hud b{font-size:20px}
#a51ev .btns{position:absolute;right:12px;top:12px;display:flex;gap:8px}
#a51ev .btns button{width:38px;height:38px;border-radius:50%;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.45);color:#fff;font-size:16px;cursor:pointer}
#a51ev .pick{position:absolute;left:50%;top:98px;transform:translateX(-50%);display:none;gap:10px}
#a51ev .pick button{width:52px;height:52px;border-radius:50%;border:2px solid rgba(255,255,255,.4);background:rgba(0,0,0,.5);color:#fff;font-size:26px;line-height:1;cursor:pointer}
#a51ev .pick button.on{background:rgba(155,92,255,.9);border-color:#fff}
#a51ev .hint{position:absolute;left:50%;bottom:22%;transform:translateX(-50%);color:#fff;font:500 14px system-ui,sans-serif;background:rgba(0,0,0,.45);padding:8px 14px;border-radius:12px;text-align:center;max-width:86%;transition:opacity 1.2s;pointer-events:none}
#a51ev .toast{position:absolute;left:50%;top:34%;transform:translate(-50%,0);color:#fff;font:700 44px system-ui,sans-serif;text-shadow:0 2px 12px #000;opacity:0;pointer-events:none;text-align:center}
#a51ev .toast small{display:block;font:500 14px system-ui,sans-serif;opacity:.85}
#a51ev .toast.on{animation:a51t 2.6s ease-out forwards}
@keyframes a51t{0%{opacity:0;transform:translate(-50%,16px) scale(.8)}12%{opacity:1;transform:translate(-50%,0) scale(1.05)}70%{opacity:1}100%{opacity:0;transform:translate(-50%,-40px)}}`;
  const sty = document.createElement('style'); sty.textContent = css; document.head.appendChild(sty);
  const btn = document.createElement('button'); btn.id = 'a51evBtn'; btn.textContent = '🎄 Деньги с неба'; btn.title = 'Ивент «Деньги падают с неба, да ещё как!»';
  const HINT = 'Смотри под ёлками.<br>Заметил свёрток — нажми на него.<br>Чем неприметнее свёрток, тем он дороже.';
  const ov = document.createElement('div'); ov.id = 'a51ev';
  ov.innerHTML = '<canvas></canvas><div class="hud"><b id="evKmh">0</b> км/ч<br>Пройдено: <span id="evKm">0.00</span> км<br>Найдено: <b id="evTot">0</b> ₽</div><div class="btns"><button id="evMute" title="Звук">🔊</button><button id="evClose" title="Закрыть (Esc)">✕</button></div><div class="pick" id="evPick"><button data-d="-1">←</button><button data-d="0">↑</button><button data-d="1">→</button></div><div class="hint" id="evHint">' + HINT + '</div><div class="toast" id="evToast"></div>';
  const mount = () => { document.body.appendChild(btn); document.body.appendChild(ov); };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  const cv = () => ov.querySelector('canvas'), $ = s => ov.querySelector(s);

  /* ================= процедурные текстуры и спрайты ================= */
  const mk = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
  const fogOf = c => mk(c.width, c.height, (g, w, h) => { g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = HZ; g.fillRect(0, 0, w, h); });
  const reg = (c, mh) => ({ c, f: fogOf(c), r: c.width / c.height, mh });
  const SP = {}; let GT, BT, gp, bp; // спрайты, текстуры земли и балласта
  const wrapDot = (g, x, y, w, h, T) => { for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) g.fillRect(x + dx, y + dy, w, h); };

  function buildTextures(g0) {
    GT = mk(512, 512, (g, W) => { // снежный покров
      g.fillStyle = '#dfe6ea'; g.fillRect(0, 0, W, W); const r = rng(3);
      const cols = ['#e9eef1', '#d4dde3', '#c6d0d8', '#eef3f5', '#cdd6dc', '#e2e8ec', '#d9e1e6'];
      for (let i = 0; i < 9000; i++) { g.fillStyle = cols[(r() * cols.length) | 0]; wrapDot(g, r() * W, r() * W, 1 + r() * 4, 1 + r() * 3, W); }
      for (let i = 0; i < 260; i++) { g.fillStyle = r() < .5 ? '#8f9488' : '#a79d7c'; wrapDot(g, r() * W, r() * W, 1 + r() * 2, 1 + r() * 2, W); }
      g.lineWidth = 1;
      for (let i = 0; i < 900; i++) { const x = r() * W, y = r() * W; g.strokeStyle = r() < .55 ? 'rgba(130,125,100,.5)' : 'rgba(255,255,255,.7)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 8, y - 3 - r() * 8); g.stroke(); }
    });
    BT = mk(256, 256, (g, W) => { // балласт со снегом
      g.fillStyle = '#a3abb1'; g.fillRect(0, 0, W, W); const r = rng(8);
      for (let i = 0; i < 2600; i++) {
        const v = 120 + (r() * 100) | 0; g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
        const x = r() * W, y = r() * W, a = 2 + r() * 5, b = 1.5 + r() * 3.5;
        for (const dx of [-W, 0, W]) for (const dy of [-W, 0, W]) { g.beginPath(); g.ellipse(x + dx, y + dy, a, b, r() * 3, 0, 7); g.fill(); }
      }
      g.fillStyle = 'rgba(245,249,252,.45)'; for (let i = 0; i < 500; i++) wrapDot(g, r() * W, r() * W, 3, 2, W);
    });
    gp = g0.createPattern(GT, 'repeat'); bp = g0.createPattern(BT, 'repeat');
  }

  function spruce(seed, mh) {
    return reg(mk(160, 320, (g, W, H) => {
      const r = rng(seed); g.fillStyle = '#35271d'; g.fillRect(W / 2 - 3, H - 50, 6, 50);
      const T = 12;
      for (let i = 0; i < T; i++) {
        const t = i / (T - 1), yb = H - 34 - (H - 64) * Math.pow(t, .92) * .96, half = (W * .47) * (1 - t * .86) + 3, th = (H - 64) / T * 2.1;
        const gr = g.createLinearGradient(0, yb - th, 0, yb); gr.addColorStop(0, '#2d4733'); gr.addColorStop(1, '#12261a');
        g.fillStyle = gr; g.beginPath(); g.moveTo(W / 2, yb - th); const n = 14;
        for (let k = 0; k <= n; k++) { const u = k / n; g.lineTo(W / 2 + half * u + (r() - .5) * 3, yb + r() * 8 - 4 + u * u * 10); }
        for (let k = n; k >= 0; k--) { const u = k / n; g.lineTo(W / 2 - half * u + (r() - .5) * 3, yb + r() * 8 - 4 + u * u * 10); }
        g.closePath(); g.fill();
        for (let k = 0; k < 90; k++) {
          const y = yb - th + th * r(), hw = half * (y - (yb - th)) / th, x = W / 2 + (r() * 2 - 1) * hw;
          g.strokeStyle = r() < .5 ? 'rgba(80,110,78,.35)' : 'rgba(8,22,14,.45)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 8, y + 3 + r() * 5); g.stroke();
        }
        // снег на лапах: белая полоса вдоль верхнего края яруса и сугробики
        g.lineCap = 'round'; g.strokeStyle = 'rgba(244,249,252,.9)'; g.lineWidth = 3 + r() * 2;
        for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(W / 2 + sd * half * .1, yb - th * .9); g.lineTo(W / 2 + sd * half * .98, yb + 1); g.stroke(); }
        for (let k = 0; k < 26; k++) { const u = r(), sd = r() < .5 ? -1 : 1; g.fillStyle = `rgba(240,246,250,${.5 + r() * .45})`; g.beginPath(); g.ellipse(W / 2 + sd * half * u, yb - th + th * u + 2 + r() * 3, 3 + r() * 5, 1.6 + r() * 2, 0, 0, 7); g.fill(); }
      }
      g.globalCompositeOperation = 'source-atop'; const sh = g.createLinearGradient(0, 0, W, 0);
      sh.addColorStop(0, 'rgba(120,150,110,.1)'); sh.addColorStop(1, 'rgba(30,40,60,.22)'); g.fillStyle = sh; g.fillRect(0, 0, W, H);
    }), mh);
  }
  function pine(seed) {
    return reg(mk(140, 360, (g, W, H) => {
      const r = rng(seed); g.fillStyle = '#7c5538'; g.beginPath(); g.moveTo(W / 2 - 5, H); g.lineTo(W / 2 - 3, 100); g.lineTo(W / 2 + 3, 100); g.lineTo(W / 2 + 5, H); g.fill();
      g.strokeStyle = 'rgba(40,25,15,.5)'; for (let i = 0; i < 40; i++) { const y = 110 + r() * 240; g.beginPath(); g.moveTo(W / 2 - 4, y); g.lineTo(W / 2 - 1, y + 6); g.stroke(); }
      for (let i = 0; i < 26; i++) {
        const x = W / 2 + (r() - .5) * 90, y = 30 + r() * 90, rad = 14 + r() * 16; const c = (22 + r() * 18) | 0;
        g.fillStyle = `rgba(${c},${c + 38},${c + 12},.92)`; g.beginPath(); g.ellipse(x, y, rad * 1.3, rad * .7, 0, 0, 7); g.fill();
        g.fillStyle = 'rgba(240,246,250,.88)'; g.beginPath(); g.ellipse(x, y - rad * .32, rad * 1.1, rad * .36, 0, 0, 7); g.fill();
      }
    }), 24);
  }
  function birch(seed) {
    return reg(mk(140, 300, (g, W, H) => {
      const r = rng(seed); g.fillStyle = '#d8d6cc'; g.fillRect(W / 2 - 4, 70, 8, H - 70);
      g.fillStyle = '#25231f'; for (let i = 0; i < 30; i++) g.fillRect(W / 2 - 4, 80 + r() * (H - 90), 3 + r() * 5, 2 + r() * 2);
      g.strokeStyle = '#c9c6bb'; g.lineWidth = 2; for (let i = 0; i < 14; i++) { const y = 70 + r() * 90, dx = (r() - .5) * 90; g.beginPath(); g.moveTo(W / 2, y + 40); g.lineTo(W / 2 + dx, y - 20); g.stroke(); }
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${225 + r() * 20 | 0},${232 + r() * 15 | 0},${238 + r() * 12 | 0},${.4 + r() * .35})`; g.beginPath(); g.ellipse(W / 2 + (r() - .5) * 100, 25 + r() * 100, 6 + r() * 8, 4 + r() * 6, 0, 0, 7); g.fill(); }
    }), 12);
  }
  function bush(seed) {
    return reg(mk(120, 80, (g, W, H) => {
      const r = rng(seed);
      for (let i = 0; i < 40; i++) {
        const c = (35 + r() * 35) | 0, x = 20 + r() * 80, y = 35 + r() * 38, rx = 8 + r() * 12, ry = 6 + r() * 9;
        g.fillStyle = `rgb(${c + 12},${c + 14},${c - 8})`; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
        g.fillStyle = 'rgba(240,246,250,.85)'; g.beginPath(); g.ellipse(x, y - ry * .45, rx * .9, ry * .5, 0, 0, 7); g.fill();
      }
    }), 1.8);
  }
  function house(seed) {
    return reg(mk(220, 170, (g, W, H) => {
      const r = rng(seed), walls = ['#6b5a48', '#8a7a5a', '#4d5a62', '#7a4e3c'], roofs = ['#4a4f52', '#6a3a2a', '#3d4a3f'];
      const wc = walls[seed % 4], rc = roofs[seed % 3];
      g.fillStyle = wc; g.fillRect(20, 70, 180, 92);
      g.strokeStyle = 'rgba(0,0,0,.22)'; for (let y = 74; y < 160; y += 8) { g.beginPath(); g.moveTo(20, y); g.lineTo(200, y); g.stroke(); }
      g.fillStyle = rc; g.beginPath(); g.moveTo(8, 74); g.lineTo(110, 14); g.lineTo(212, 74); g.fill();
      g.fillStyle = 'rgba(241,246,249,.93)'; g.beginPath(); g.moveTo(8, 74); g.lineTo(110, 14); g.lineTo(212, 74); g.lineTo(204, 77); g.lineTo(110, 24); g.lineTo(16, 77); g.fill(); // снег на крыше
      g.fillStyle = 'rgba(235,241,245,.9)'; g.beginPath(); g.moveTo(14, 74); g.lineTo(110, 18); g.lineTo(206, 74); g.lineTo(200, 74); g.lineTo(110, 26); g.lineTo(20, 74); g.fill();
      g.strokeStyle = 'rgba(120,135,150,.28)'; for (let x = 24; x < 200; x += 12) { g.beginPath(); g.moveTo(110, 22); g.lineTo(x, 72); g.stroke(); }
      g.fillStyle = '#5a2c22'; g.fillRect(150, 18, 14, 34); g.fillStyle = '#f2f6f8'; g.fillRect(148, 16, 18, 6);
      for (const x of [44, 140]) { g.fillStyle = '#d8d4c6'; g.fillRect(x - 3, 92, 36, 40); g.fillStyle = '#1d262b'; g.fillRect(x, 95, 30, 34); g.fillStyle = 'rgba(160,185,200,.25)'; g.fillRect(x, 95, 30, 12); g.fillStyle = '#d8d4c6'; g.fillRect(x + 14, 95, 2, 34); g.fillStyle = '#f2f6f8'; g.fillRect(x - 4, 90, 38, 3); }
      g.fillStyle = '#3a2c22'; g.fillRect(92, 108, 30, 54);
      g.fillStyle = 'rgba(240,246,250,.95)'; g.beginPath(); g.ellipse(110, 162, 100, 9, 0, 0, 7); g.fill();
      g.globalCompositeOperation = 'source-atop'; const sh = g.createLinearGradient(0, 0, W, 0); sh.addColorStop(0, 'rgba(255,240,210,.06)'); sh.addColorStop(1, 'rgba(20,30,50,.2)'); g.fillStyle = sh; g.fillRect(0, 0, W, H);
    }), 6);
  }
  function block(floors) {
    const cols = floors > 6 ? 8 : 14, W = cols * 26 + 20, H = floors * 30 + 20;
    return reg(mk(W, H, (g) => {
      const r = rng(floors * 13); g.fillStyle = '#9b9b94'; g.fillRect(0, 0, W, H); g.fillStyle = '#eef3f6'; g.fillRect(0, 0, W, 9);
      g.fillStyle = 'rgba(0,0,0,.1)'; for (let x = 0; x < W; x += 52) g.fillRect(x, 9, 2, H);
      for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
        const x = 12 + c * 26, y = 14 + f * 30; g.fillStyle = '#d6d6cf'; g.fillRect(x - 1, y - 1, 18, 22);
        const lit = r() < .18; g.fillStyle = lit ? '#c9a964' : (r() < .3 ? '#6d6458' : '#2b3338'); g.fillRect(x, y, 16, 20);
        g.fillStyle = 'rgba(242,246,249,.9)'; g.fillRect(x - 2, y - 3, 20, 3);
        if (c % 2 === 0) { g.fillStyle = 'rgba(240,246,250,.85)'; g.fillRect(x - 4, y + 22, 24, 3); }
      }
      g.fillStyle = '#44443f'; g.fillRect(0, H - 14, W, 14); g.fillStyle = '#e4ebef'; g.fillRect(0, H - 16, W, 5);
    }), floors * 3 + 2);
  }
  function factory() {
    return reg(mk(300, 140, (g, W, H) => {
      g.fillStyle = '#7a4a3b'; g.fillRect(0, 40, W, 100); const r = rng(5);
      for (let i = 0; i < 6; i++) { g.fillStyle = '#e8eef1'; g.beginPath(); g.moveTo(i * 50, 40); g.lineTo(i * 50 + 50, 10); g.lineTo(i * 50 + 50, 40); g.fill(); g.fillStyle = '#9aa4a8'; g.fillRect(i * 50 + 46, 12, 4, 28); }
      for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${r() < .5 ? 0 : 255},${r() < .5 ? 0 : 255},${r() < .5 ? 0 : 255},.05)`; g.fillRect(r() * W, 40 + r() * 100, 5, 3); }
      g.fillStyle = '#2b3236'; for (let i = 0; i < 7; i++) g.fillRect(14 + i * 40, 70, 24, 30);
    }), 12);
  }
  function chimney() {
    return reg(mk(60, 420, (g, W, H) => {
      for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#a33b32' : '#d8d6cf'; g.beginPath(); g.moveTo(24 - i * 0.4, 420 - i * 40); g.lineTo(36 + i * 0.4, 420 - i * 40); g.lineTo(36 + (i + 1) * .4, 420 - (i + 1) * 40); g.lineTo(24 - (i + 1) * .4, 420 - (i + 1) * 40); g.fill(); }
      for (let i = 0; i < 9; i++) { const gr = g.createRadialGradient(30 + i * 3, 50 - i * 6, 2, 30 + i * 3, 50 - i * 6, 26); gr.addColorStop(0, 'rgba(210,210,210,.35)'); gr.addColorStop(1, 'rgba(210,210,210,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, 90); }
    }), 50);
  }
  function pole() {
    return reg(mk(70, 300, (g, W, H) => {
      g.fillStyle = '#4b3a2c'; g.fillRect(W / 2 - 3, 20, 6, H - 20); g.fillRect(W / 2 - 30, 34, 60, 4); g.fillRect(W / 2 - 22, 62, 44, 3);
      g.fillStyle = '#f2f6f8'; g.fillRect(W / 2 - 30, 32, 60, 3); g.fillRect(W / 2 - 22, 60, 44, 3); g.fillRect(W / 2 - 3, 18, 6, 3);
      g.fillStyle = '#9aa7a4'; for (const x of [W / 2 - 28, W / 2 - 12, W / 2 + 12, W / 2 + 28]) g.fillRect(x - 2, 26, 4, 8);
      g.strokeStyle = '#3a2d22'; g.beginPath(); g.moveTo(W / 2, 50); g.lineTo(W / 2 - 14, 36); g.moveTo(W / 2, 50); g.lineTo(W / 2 + 14, 36); g.stroke();
    }), 8.5);
  }
  function lamp() {
    return reg(mk(50, 200, (g, W, H) => { g.fillStyle = '#2c3033'; g.fillRect(W / 2 - 2, 14, 4, H - 14); g.fillRect(W / 2 - 14, 10, 28, 6); g.fillStyle = '#d8d3b4'; g.fillRect(W / 2 - 10, 16, 20, 5); g.fillStyle = '#f2f6f8'; g.fillRect(W / 2 - 14, 7, 28, 4); }), 6);
  }
  const stationCache = {};
  function station(name) {
    if (stationCache[name]) return stationCache[name];
    return stationCache[name] = reg(mk(360, 150, (g, W, H) => {
      g.fillStyle = '#c9b06a'; g.fillRect(20, 55, 320, 90);
      g.fillStyle = '#6a2e26'; g.beginPath(); g.moveTo(8, 60); g.lineTo(60, 14); g.lineTo(300, 14); g.lineTo(352, 60); g.fill();
      g.fillStyle = '#eef3f6'; g.beginPath(); g.moveTo(8, 60); g.lineTo(60, 14); g.lineTo(300, 14); g.lineTo(352, 60); g.lineTo(340, 62); g.lineTo(296, 24); g.lineTo(64, 24); g.lineTo(20, 62); g.fill();
      g.fillStyle = '#e7e3d6'; g.fillRect(20, 120, 320, 6); g.fillRect(20, 55, 320, 4);
      for (let i = 0; i < 6; i++) { const x = 40 + i * 50; g.fillStyle = '#e7e3d6'; g.fillRect(x - 2, 70, 28, 44); g.fillStyle = '#26323a'; g.fillRect(x, 72, 24, 40); }
      g.fillStyle = '#1f4a3a'; g.fillRect(110, 26, 140, 24); g.strokeStyle = '#e7e3d6'; g.strokeRect(110, 26, 140, 24);
      g.fillStyle = '#f2efe4'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillText(name, 180, 43);
      g.globalCompositeOperation = 'source-atop'; const sh = g.createLinearGradient(0, 0, W, 0); sh.addColorStop(0, 'rgba(255,240,210,.06)'); sh.addColorStop(1, 'rgba(20,30,50,.18)'); g.fillStyle = sh; g.fillRect(0, 0, W, H);
    }), 7);
  }
  function giftSpr() { // яркий подарок: красная коробка, золотая лента, свечение
    return reg(mk(100, 80, (g) => {
      const gl = g.createRadialGradient(50, 46, 4, 50, 46, 46); gl.addColorStop(0, 'rgba(255,200,80,.55)'); gl.addColorStop(1, 'rgba(255,200,80,0)'); g.fillStyle = gl; g.fillRect(0, 0, 100, 80);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(50, 66, 30, 6, 0, 0, 7); g.fill();
      g.fillStyle = '#ff2f45'; g.fillRect(24, 32, 52, 32); g.fillStyle = '#ff7b88'; g.fillRect(24, 32, 52, 7);
      g.fillStyle = '#ffd23c'; g.fillRect(47, 32, 6, 32); g.fillRect(24, 45, 52, 6);
      g.beginPath(); g.ellipse(41, 28, 10, 6, -.4, 0, 7); g.fill(); g.beginPath(); g.ellipse(59, 28, 10, 6, .4, 0, 7); g.fill();
      g.fillStyle = '#e0a800'; g.beginPath(); g.arc(50, 30, 4, 0, 7); g.fill();
    }), 1.1);
  }
  function sem(dir) { // семафор со стрелкой
    const s = reg(mk(40, 120, (g) => {
      g.fillStyle = '#3a3f44'; g.fillRect(18, 34, 4, 86);
      g.fillStyle = '#14171a'; g.fillRect(4, 2, 32, 34); g.strokeStyle = '#4a5056'; g.lineWidth = 1.5; g.strokeRect(4, 2, 32, 34);
      g.fillStyle = '#f4f8fa'; g.fillRect(3, 0, 34, 4);
      const gl = g.createRadialGradient(20, 19, 2, 20, 19, 17); gl.addColorStop(0, 'rgba(255,230,140,.7)'); gl.addColorStop(1, 'rgba(255,230,140,0)'); g.fillStyle = gl; g.fillRect(0, 0, 40, 40);
      g.fillStyle = '#ffe9a0'; g.beginPath();
      const p = dir < 0 ? [[8, 19], [18, 10], [18, 15], [31, 15], [31, 23], [18, 23], [18, 28]] : [[32, 19], [22, 10], [22, 15], [9, 15], [9, 23], [22, 23], [22, 28]];
      p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill();
      g.fillStyle = '#eef3f6'; g.beginPath(); g.ellipse(20, 119, 9, 3, 0, 0, 7); g.fill();
    }), 8);
    s.fog = .25; return s;
  }
  function buildSprites() {
    SP.spruce = [1, 2, 3, 4].map(i => spruce(i * 11, 14)); SP.pine = [1, 2].map(pine); SP.birch = [1, 2].map(birch); SP.bush = [1, 2].map(bush);
    SP.house = [0, 1, 2, 3].map(house); SP.block5 = [block(5)]; SP.block9 = [block(9)]; SP.fact = [factory()]; SP.chim = [chimney()];
    SP.pole = [pole()]; SP.lamp = [lamp()]; SP.gift = [giftSpr()]; SP.semL = [sem(-1)]; SP.semR = [sem(1)];
  }

  /* ================= мир ================= */
  const TH = .4, BEND_L = 240; // поворот на развилке: угол (рад) и длина дуги (м)
  const psiN = x => { if (x <= 0) return 0; if (x >= BEND_L) return 1; const u = x / BEND_L; return u - Math.sin(6.2832 * u) / 6.2832; };
  const yN = x => { if (x <= 0) return 0; if (x >= BEND_L) return BEND_L / 2 + (x - BEND_L); const u = x / BEND_L; return BEND_L * (u * u / 2 + (Math.cos(6.2832 * u) - 1) / 39.478); };
  let junctions = [], nextJ = 0, jid = 0, headBase = 0, baseSalt = 0, cur = null;
  const curv = s => .00035 * (Math.sin(s / 1700) + .6 * Math.sin(s / 730 + 1.3));
  const head = s => { let h = .00035 * (-1700 * Math.cos(s / 1700) - .6 * 730 * Math.cos(s / 730 + 1.3)) + headBase; for (const j of junctions) if (j.dir && !j.done) h += j.dir * TH * psiN(s - j.s); return h; };
  const latF = (p, d) => { let y = curv(p + d / 3) * d * d / 2; for (const j of junctions) if (j.dir && !j.done) { const x0 = p - j.s; y += j.dir * TH * (yN(x0 + d) - yN(x0) - psiN(x0) * d); } return y; };
  const NAMES = ['Берёзовая', 'Сосновка', 'Луговая', 'Заречье', 'Ельники', 'Красный Бор', 'Озёрная', 'Поляна', 'Липки', 'Рябиновка'];
  const BL = CFG.block;
  function zoneAt(s) {
    const b = Math.floor(s / BL), h = hash(b * 97 + 11), loc = s % BL;
    if (b > 2 && b % 10 === 9) return 'city';
    if (b > 3 && h > .92 && loc > 150 && loc < 360) return 'station';
    if (b === 2 || (h > .6 && loc > 50 && loc < 450)) return 'village';
    if (h > .42 && h <= .6) return 'field';
    return 'forest';
  }
  const stationOf = b => (b > 3 && hash(b * 97 + 11) > .92) ? { s0: b * BL + 200, s1: b * BL + 290, name: NAMES[Math.floor(hash(b * 5 + 1) * NAMES.length)] } : null;

  /* развилки: семафор за 500 м, после него выбор стрелки; по умолчанию едем прямо */
  function ensureJunctions(limit) {
    while (nextJ < limit) {
      nextJ += jid ? 1400 + Math.random() * 1200 : 1000 + Math.random() * 600; const r = Math.random();
      junctions.push({ id: ++jid, s: nextJ, opts: r < .3 ? [-1, 0] : r < .6 ? [0, 1] : [-1, 0, 1], dir: 0, salt: 0, shown: false, done: false });
    }
  }
  function showPick(j) {
    cur = j; const p = $('#evPick'); p.style.display = j ? 'flex' : 'none';
    if (j) { for (const b of p.children) b.style.display = j.opts.includes(+b.dataset.d) ? '' : 'none'; markPick(); }
  }
  function markPick() { for (const b of $('#evPick').children) b.classList.toggle('on', !!cur && +b.dataset.d === cur.dir); }
  function setDir(j, d) {
    if (!j || pos > j.s || !j.opts.includes(d)) return;
    j.dir = d; j.salt = d ? (Math.imul(j.id + 7, 2654435761) ^ Math.imul(d + 3, 40503)) | 0 : 0;
    for (const k of [...chunks.keys()]) if (k >= Math.floor((j.s - 5) / 40)) chunks.delete(k);
    markPick();
  }
  const salOf = s0 => { let sl = baseSalt; for (const j of junctions) if (j.s <= s0) sl = j.salt; return sl; };
  function blocked(o) { // не ставим деревья и дома на ветки пути
    for (const j of junctions) {
      const x = o.s - j.s; if (x < -5 || x > 700) continue;
      for (const b of j.opts) if (b !== j.dir) {
        const off = (b - j.dir) * TH * yN(x), spr = o.spr || (SP[o.t] && SP[o.t][o.v % SP[o.t].length]), hw = spr ? spr.r * o.h / 2 : 1;
        if (Math.abs(o.ox - off) < 5 + hw) return true;
      }
    }
    return false;
  }

  let gifts = [], lastGift = 0;
  function pickAmount(r) { const tot = CFG.amounts.reduce((a, x) => a + x[1], 0); let v = r * tot; for (const [a, w] of CFG.amounts) { if ((v -= w) <= 0) return a; } return CFG.amounts[0][0]; }
  function ensureGifts(limit) {
    if (left() <= 0) return; // дневной лимит выбран: новых подарков нет
    while (lastGift < limit) {
      lastGift += gifts.length ? CFG.gapMin + Math.random() * (CFG.gapMax - CFG.gapMin) : CFG.firstMin + Math.random() * (CFG.firstMax - CFG.firstMin);
      const side = Math.random() < .5 ? -1 : 1;
      gifts.push({ s: lastGift, amount: pickAmount(Math.random()), side, ox: side * (4.5 + Math.random() * 4), taken: false });
    }
  }
  const giftNear = s => gifts.some(g => Math.abs(g.s - s) < 150);

  const chunks = new Map();
  function genChunk(i) {
    const s0 = i * 40, r = rng(i * 7919 + 31 + salOf(s0)), out = [], zone = giftNear(s0 + 20) ? 'forest' : zoneAt(s0 + 20);
    const add = (t, s, ox, h, v, spr) => out.push({ t, s, ox, h, v: v || 0, spr });
    const addW = (t, v, s, side, base, h) => { const spr = SP[t][v % SP[t].length]; add(t, s, side * (base + spr.r * h / 2), h, v); };
    for (let s = Math.ceil(s0 / 50) * 50; s < s0 + 40; s += 50) add('pole', s, -3.4, 8.5);
    for (const side of [-1, 1]) {
      const tree = (ox, hmin, hmax) => {
        const roll = r(), s = s0 + r() * 40, h = hmin + r() * (hmax - hmin);
        if (roll < .7) add('spruce', s, side * ox, h, Math.floor(r() * 4)); else if (roll < .84) add('pine', s, side * ox, 16 + r() * 8, Math.floor(r() * 2));
        else if (roll < .94) add('birch', s, side * ox, 9 + r() * 4, Math.floor(r() * 2)); else add('bush', s, side * ox, 1.3 + r() * 1.2, Math.floor(r() * 2));
      };
      if (zone === 'forest') {
        const n = 3 + Math.floor(r() * 4); for (let k = 0; k < n; k++) tree(2.9 + Math.pow(r(), 1.7) * 42, 8, 19);
        for (let k = 0; k < 2; k++) add('spruce', s0 + r() * 40, side * (2.8 + r() * 2.5), 2 + r() * 2.5, Math.floor(r() * 4));
        add('bush', s0 + r() * 40, side * (2.7 + r() * 5), 1.2 + r() * 1.2, Math.floor(r() * 2));
      } else if (zone === 'field') {
        if (r() < .5) tree(15 + r() * 55, 8, 14); add('bush', s0 + r() * 40, side * (4 + r() * 16), 1.2 + r(), Math.floor(r() * 2)); if (r() < .6) add('bush', s0 + r() * 40, side * (3 + r() * 6), 1 + r() * .8, 1);
      } else if (zone === 'village') {
        if (r() < .6) addW('house', Math.floor(r() * 4), s0 + r() * 40, side, 9 + r() * 14, 5.5 + r() * 1.5);
        tree(14 + r() * 25, 9, 15); add('bush', s0 + r() * 40, side * (3 + r() * 3), 1.2 + r() * .8, Math.floor(r() * 2));
      } else if (zone === 'station') {
        if (side === 1) { for (let s = Math.ceil(s0 / 15) * 15; s < s0 + 40; s += 15) add('lamp', s, 4.7, 6); }
        tree(18 + r() * 25, 9, 16);
      } else if (zone === 'city') {
        if (r() < .85) { const t = r() < .5 ? 'block5' : 'block9'; addW(t, 0, s0 + r() * 40, side, 7 + r() * 30, SP[t][0].mh); }
        if (r() < .12) addW('fact', 0, s0 + r() * 40, side, 14 + r() * 20, 12); if (r() < .06) add('chim', s0 + r() * 40, side * (45 + r() * 25), 50);
        if (r() < .5) tree(30 + r() * 30, 8, 14);
      }
    }
    for (let b = Math.floor(s0 / BL) - 1; b <= Math.floor(s0 / BL) + 1; b++) {
      const stn = stationOf(b); if (stn) { const mid = (stn.s0 + stn.s1) / 2; if (mid >= s0 && mid < s0 + 40) add('station', mid, 12 + station(stn.name).r * 3.5, 7, 0, station(stn.name)); }
    }
    for (const g of gifts) if (g.s >= s0 && g.s < s0 + 40) add('spruce', g.s + .5, g.ox + g.side * .55, 11 + r() * 3, Math.floor(r() * 4));
    return out.filter(o => !blocked(o));
  }
  const chunk = i => { let c = chunks.get(i); if (!c) { c = genChunk(i); chunks.set(i, c); } return c; };

  /* ================= звук: только стук колёс на стыках и звон подарка ================= */
  let ac, master, nbuf, muted = false;
  function audioInit() {
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = muted ? 0 : .75; master.connect(ac.destination);
      nbuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ac = null; }
  }
  function clack() {
    if (!ac || muted) return; const t = ac.currentTime;
    [0, .12].forEach((o, i) => {
      const s = ac.createBufferSource(); s.buffer = nbuf; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700 + i * 200; f.Q.value = 1.2;
      const gn = ac.createGain(); gn.gain.setValueAtTime(.0001, t + o); gn.gain.exponentialRampToValueAtTime(.5 - i * .15, t + o + .004); gn.gain.exponentialRampToValueAtTime(.0001, t + o + .09);
      s.connect(f); f.connect(gn); gn.connect(master); s.start(t + o, Math.random(), .15);
      const os = ac.createOscillator(); os.frequency.value = 85; const og = ac.createGain(); og.gain.setValueAtTime(.0001, t + o); og.gain.exponentialRampToValueAtTime(.3, t + o + .005); og.gain.exponentialRampToValueAtTime(.0001, t + o + .12);
      os.connect(og); og.connect(master); os.start(t + o); os.stop(t + o + .15);
    });
  }
  function ping() {
    if (!ac || muted) return; const t = ac.currentTime;
    [880, 1320].forEach((fr, i) => { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = fr; const gn = ac.createGain(); gn.gain.setValueAtTime(.0001, t + i * .09); gn.gain.exponentialRampToValueAtTime(.25, t + i * .09 + .01); gn.gain.exponentialRampToValueAtTime(.0001, t + i * .09 + .6); o.connect(gn); gn.connect(master); o.start(t + i * .09); o.stop(t + i * .09 + .7); });
  }

  /* ================= рендер ================= */
  let g, W, H, F, hor, cx, pano, clouds, skyG, run = false, raf = 0, last = 0;
  let pos = 0, v = 0, time = 0, jointIdx = 0, dtv = .016;
  const gm = new DOMMatrix(), bm = new DOMMatrix();
  function resize() {
    const c = cv(); W = Math.round(Math.min(innerWidth, 1000)); H = Math.round(innerHeight * W / innerWidth); c.width = W; c.height = H;
    g = c.getContext('2d'); F = Math.max(W * .85, H * .55); hor = H * .44; cx = W / 2;
    buildTextures(g); buildPano();
    skyG = g.createLinearGradient(0, 0, 0, hor); skyG.addColorStop(0, '#7f8b95'); skyG.addColorStop(.6, '#aab3b9'); skyG.addColorStop(1, '#c6cccd');
  }
  function buildPano() {
    const PW = Math.round(2 * Math.PI * F), PH = Math.round(hor);
    pano = mk(PW, PH, q => {
      const layer = (base, amp, col, al, spike, seed) => {
        q.globalAlpha = al; q.fillStyle = col; q.beginPath(); q.moveTo(0, PH);
        for (let x = 0; x <= PW; x += 3) { const a = x / PW * Math.PI * 2; const y = PH - base - amp * (.5 + .3 * Math.sin(a * 3 + seed) + .2 * Math.sin(a * 7 + seed * 2) + .1 * Math.sin(a * 13)) - spike * hash((x / 3 | 0) % (PW / 3 | 0) + seed * 1000); q.lineTo(x, y); }
        q.lineTo(PW, PH); q.fill(); q.globalAlpha = 1;
      };
      layer(PH * .06, PH * .1, '#c3ccd2', 1, 0, 1); layer(PH * .035, PH * .05, '#b0bdc3', 1, 5, 2); layer(PH * .012, PH * .03, '#9aaaaa', 1, 9, 3);
      const hz = q.createLinearGradient(0, PH - 34, 0, PH); hz.addColorStop(0, 'rgba(196,202,204,0)'); hz.addColorStop(1, 'rgba(196,202,204,.9)'); q.fillStyle = hz; q.fillRect(0, PH - 34, PW, 34);
    });
    clouds = mk(PW, PH, q => {
      const r = rng(9);
      for (let i = 0; i < 70; i++) { const x = r() * PW, y = r() * PH * .8, rad = 60 + r() * 140, gr = q.createRadialGradient(x, y, 0, x, y, rad); const l = 200 + r() * 40 | 0; gr.addColorStop(0, `rgba(${l},${l + 4},${l + 6},.22)`); gr.addColorStop(1, 'rgba(200,205,208,0)'); q.fillStyle = gr; q.fillRect(x - rad, y - rad * .5, rad * 2, rad); }
      for (let i = 0; i < 30; i++) { const x = r() * PW, y = r() * PH * .6, rad = 50 + r() * 100, gr = q.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(110,120,128,.16)'); gr.addColorStop(1, 'rgba(110,120,128,0)'); q.fillStyle = gr; q.fillRect(x - rad, y - rad * .5, rad * 2, rad); }
    });
  }
  function drawWrap(img, off, y) { const PW = img.width; let p = ((off % PW) + PW) % PW; const w1 = Math.min(W, PW - p); g.drawImage(img, p, 0, w1, img.height, 0, y, w1, img.height); if (w1 < W) g.drawImage(img, 0, 0, W - w1, img.height, w1, y, W - w1, img.height); }

  /* снег: хлопья падают и разлетаются к краям, когда дрезина едет быстрее */
  const snow = [];
  const flake = top => ({ x: Math.random() * W, y: top ? -6 : Math.random() * H, z: .3 + Math.random() * .7, p: Math.random() * 6.3 });
  function drawSnow() {
    g.fillStyle = 'rgba(255,255,255,.82)'; g.beginPath();
    for (let i = 0; i < snow.length; i++) {
      const f = snow[i]; f.p += dtv;
      f.y += (22 + 38 * f.z) * (1 + v * .03) * dtv; f.x += Math.sin(f.p * 1.4) * 10 * dtv + (f.x - cx) * v * .02 * f.z * dtv;
      if (f.x < -6 || f.x > W + 6 || f.y > H + 6) { snow[i] = flake(true); continue; }
      const r = .7 + 1.9 * f.z; g.moveTo(f.x + r, f.y); g.arc(f.x, f.y, r, 0, 6.3);
    }
    g.fill();
  }

  function render() {
    const camH = CFG.camH, ph = (pos % 12.5) / Math.max(v, 1);
    const jolt = v > 1 ? 2.4 * Math.exp(-ph * 14) * Math.sin(ph * 70) + (Math.sin(time * 41) * .35 + Math.sin(time * 17.3) * .25) * Math.min(1, v / 8) : 0;
    g.save(); g.translate(Math.sin(time * 23) * .25 * Math.min(1, v / 8), jolt);
    g.fillStyle = skyG; g.fillRect(-4, -6, W + 8, hor + 8);
    const psi = head(pos);
    drawWrap(clouds, psi * F + time * 2 - cx, 0); drawWrap(pano, psi * F - cx, 0);
    const rail = (xc, y, sc) => {
      const rw = Math.max(1, .075 * sc), rf = Math.max(1.5, .15 * sc);
      for (const sd of [-1, 1]) { const x = xc + sd * .7175 * sc; g.fillStyle = 'rgba(28,28,30,.9)'; g.fillRect(x - rf / 2, y, rf, 1); g.fillStyle = '#9ea3a6'; g.fillRect(x - rw / 2, y, rw, 1); if (rw > 3) { g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x - rw / 2 + (sd < 0 ? rw * .6 : 0), y, rw * .35, 1); } }
    };
    // земля: построчная перспектива
    for (let y = Math.ceil(hor) + 1; y < H + 5; y++) {
      const dy = y - hor, d = camH * F / dy, sc = dy / camH, s = pos + d, lat = latF(pos, d), cxr = cx + lat * sc, fog = 1 - Math.exp(-d / 360);
      gm.a = sc / 128; gm.d = 1; gm.e = cxr; gm.f = y - ((s * 128) % 512); gp.setTransform(gm); g.fillStyle = gp; g.fillRect(-4, y, W + 8, 1);
      const x1 = cxr - 1.9 * sc, x2 = cxr + 1.9 * sc;
      bm.a = sc / 170; bm.d = 1; bm.e = cxr; bm.f = y - ((s * 170) % 256); bp.setTransform(bm); g.fillStyle = bp; g.fillRect(x1, y, x2 - x1, 1);
      g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x1, y, .3 * sc, 1); g.fillRect(x2 - .3 * sc, y, .3 * sc, 1);
      if (d < 28 && (s / .6) % 1 < .4) { g.fillStyle = `rgba(44,35,28,${.88 * (1 - d / 28)})`; g.fillRect(cxr - 1.3 * sc, y, 2.6 * sc, 1); }
      rail(cxr, y, sc);
      for (const j of junctions) { // ветки развилки: невыбранные пути расходятся в стороны
        const x = s - j.s; if (x < 0 || x > 700) continue;
        for (const b of j.opts) {
          if (b === j.dir) continue;
          const xc = cxr + (b - j.dir) * TH * yN(x) * sc; if (xc + 2 * sc < -4 || xc - 2 * sc > W + 4) continue;
          g.fillStyle = bp; g.fillRect(xc - 1.9 * sc, y, 3.8 * sc, 1); rail(xc, y, sc);
        }
      }
      g.fillStyle = 'rgba(196,202,204,' + fog.toFixed(3) + ')'; g.fillRect(-4, y, W + 8, 1);
    }
    for (const gf of gifts) gf.rect = null;
    const proj = (d, ox, h) => { const sc = F / d; return [cx + (latF(pos, d) + ox) * sc, hor + (camH - h) * sc]; };
    // платформа станции
    for (let b = Math.floor(pos / BL) - 1; b <= Math.floor((pos + 500) / BL); b++) {
      const stn = stationOf(b); if (!stn) continue; const d1 = Math.max(2.5, stn.s0 - pos), d2 = Math.min(520, stn.s1 - pos); if (d2 <= d1) continue;
      const a = proj(d1, 1.75, 0), bb = proj(d2, 1.75, 0), c = proj(d2, 1.75, 1), dd = proj(d1, 1.75, 1), e = proj(d2, 5.2, 1), f = proj(d1, 5.2, 1);
      const al = Math.exp(-d1 / 380);
      g.fillStyle = '#85857f'; g.beginPath(); g.moveTo(...a); g.lineTo(...bb); g.lineTo(...c); g.lineTo(...dd); g.fill();
      g.fillStyle = '#d9e1e6'; g.beginPath(); g.moveTo(...dd); g.lineTo(...c); g.lineTo(...e); g.lineTo(...f); g.fill();
      const l1 = proj(d1, 2.05, 1), l2 = proj(d2, 2.05, 1); g.strokeStyle = 'rgba(210,190,80,.8)'; g.lineWidth = Math.max(1, 3 * F / ((d1 + d2) / 2) / 20); g.beginPath(); g.moveTo(...l1); g.lineTo(...l2); g.stroke();
      g.fillStyle = 'rgba(196,202,204,' + (1 - al).toFixed(2) + ')'; g.beginPath(); g.moveTo(...a); g.lineTo(...bb); g.lineTo(...e); g.lineTo(...f); g.fill();
    }
    // видимые объекты
    const items = [], i0 = Math.floor(pos / 40) - 1, i1 = Math.floor((pos + 520) / 40);
    for (let i = i0; i <= i1; i++) for (const o of chunk(i)) { const d = o.s - pos; if (d > .8 && d < 520) items.push({ o, d }); }
    for (const gf of gifts) { const d = gf.s - pos; if (!gf.taken && d > .8 && d < 1100) items.push({ o: { t: 'gift', ox: gf.ox, h: 1.1, v: 0, gf }, d }); }
    for (const j of junctions) for (const sd of j.opts) if (sd) { const d = j.s - 500 - pos; if (d > .8 && d < 560) items.push({ o: { t: sd < 0 ? 'semL' : 'semR', ox: sd * 3.2, h: 8, v: 0 }, d }); }
    items.sort((a, b) => b.d - a.d);
    let prev = null;
    for (const it of items) {
      const o = it.o, d = it.d, sc = F / d, spr = o.spr || SP[o.t][o.v % SP[o.t].length]; if (!spr) continue;
      const hp = o.h * sc, wp = hp * spr.r;
      const sx = cx + (latF(pos, d) + o.ox) * sc, sy = hor + camH * sc;
      if (o.gf) { // подарок: чем больше сумма, тем ближе нужно подойти, чтобы его увидеть
        const gf = o.gf, dist = Math.hypot(d, o.ox), vis = Math.max(CFG.seeMin, CFG.seeK / gf.amount), a = Math.min(1, (vis - dist) / (vis * .4));
        if (a <= 0 || sx < -20 || sx > W + 20) continue;
        g.globalAlpha = a * (.8 + .2 * Math.sin(time * 6 + gf.s));
        if (hp < 9) { const r = Math.max(2.2, hp * .6), cy = sy - hp / 2; g.fillStyle = 'rgba(255,60,70,.35)'; g.beginPath(); g.arc(sx, cy, r * 2.2, 0, 6.3); g.fill(); g.fillStyle = '#ff3b4a'; g.beginPath(); g.arc(sx, cy, r, 0, 6.3); g.fill(); g.fillStyle = '#ffe27a'; g.beginPath(); g.arc(sx, cy, r * .45, 0, 6.3); g.fill(); gf.rect = [sx - r, cy - r, 2 * r, 2 * r, d]; }
        else { g.drawImage(spr.c, sx - wp / 2, sy - hp, wp, hp); gf.rect = [sx - wp / 2, sy - hp, wp, hp, d]; }
        g.globalAlpha = 1; continue;
      }
      if (hp < 2.5) continue;
      if (sx < -wp || sx > W + wp) { if (o.t === 'pole') prev = null; continue; }
      g.drawImage(spr.c, sx - wp / 2, sy - hp, wp, hp);
      const fa = (1 - Math.exp(-d / 380)) * (spr.fog === undefined ? .95 : spr.fog); if (fa > .02) { g.globalAlpha = fa; g.drawImage(spr.f, sx - wp / 2, sy - hp, wp, hp); g.globalAlpha = 1; }
      if (o.t === 'pole') {
        const tx = sx, ty = sy - hp * .9;
        if (prev) { g.strokeStyle = 'rgba(20,20,22,.7)'; g.lineWidth = Math.max(.6, .012 * sc); for (const k of [-.45, -.15, .15, .45]) { const ax = prev.x + k * prev.w * .35, bx = tx + k * wp * .35; g.beginPath(); g.moveTo(ax, prev.y); g.quadraticCurveTo((ax + bx) / 2, Math.max(prev.y, ty) + .35 * sc, bx, ty); g.stroke(); } }
        prev = { x: tx, y: ty, w: wp };
      }
    }
    // дымка у горизонта
    const hg = g.createLinearGradient(0, hor - 6, 0, hor + 40); hg.addColorStop(0, 'rgba(196,202,204,.55)'); hg.addColorStop(1, 'rgba(196,202,204,0)'); g.fillStyle = hg; g.fillRect(-4, hor - 6, W + 8, 46);
    g.restore();
    drawSnow(); deck(); post();
  }
  function deck() {
    const y0 = H * .85, sh = Math.sin(time * 41) * .6;
    const gr = g.createLinearGradient(0, y0, 0, H); gr.addColorStop(0, '#2f3234'); gr.addColorStop(1, '#101112');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, H); g.lineTo(0, y0 + H * .035 + sh); g.lineTo(W * .44, y0 + sh); g.lineTo(W * .56, y0 + sh); g.lineTo(W, y0 + H * .035 + sh); g.lineTo(W, H); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y0 + H * .035 + sh); g.lineTo(W * .44, y0 + sh); g.lineTo(W * .56, y0 + sh); g.lineTo(W, y0 + H * .035 + sh); g.stroke();
    g.fillStyle = 'rgba(140,145,148,.35)'; for (let i = 0; i < 18; i++) { const x = W * (.04 + i * .0545); g.beginPath(); g.arc(x, y0 + H * .05 + sh + Math.abs(x - W / 2) * .02, 2, 0, 7); g.fill(); }
    g.fillStyle = '#1b1d1e'; g.fillRect(W * .06, y0 - H * .1 + sh, 7, H * .15); g.fillRect(W * .94 - 7, y0 - H * .1 + sh, 7, H * .15); g.fillRect(W * .06, y0 - H * .1 + sh, W * .88, 6);
    g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(W * .06, y0 - H * .1 + sh, W * .88, 1.5);
  }
  function post() {
    const vg = g.createRadialGradient(cx, H * .5, Math.min(W, H) * .35, cx, H * .5, Math.max(W, H) * .75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.4)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(34,48,60,.05)'; g.fillRect(0, 0, W, H);
    const fade = 1 - time / 2.2; if (fade > 0) { g.fillStyle = `rgba(0,0,0,${fade})`; g.fillRect(0, 0, W, H); }
  }

  /* ================= логика ================= */
  function update(dt) {
    time += dt; dtv = dt;
    const tgt = CFG.speedKmh / 3.6 * (1 + .035 * Math.sin(time * .37) + .02 * Math.sin(time * 1.3)) * Math.min(1, Math.pow(time / 9, .8));
    v += (tgt - v) * Math.min(1, dt * .6); pos += v * dt;
    const j0 = Math.floor(pos / 12.5); if (j0 !== jointIdx) { jointIdx = j0; clack(); }
    ensureGifts(pos + 1500); ensureJunctions(pos + 1700);
    for (const j of junctions) {
      if (!j.shown && pos >= j.s - 500) { j.shown = true; showPick(j); }
      if (!j.done && pos > j.s + BEND_L) { j.done = true; headBase += j.dir * TH; }
    }
    if (cur && pos > cur.s) showPick(null);
    while (junctions.length && pos > junctions[0].s + 700) { baseSalt = junctions[0].salt; junctions.shift(); }
    for (const k of chunks.keys()) if (k < Math.floor(pos / 40) - 4) chunks.delete(k);
    while (gifts.length && gifts[0].s < pos - 100) gifts.shift();
    $('#evKmh').textContent = Math.round(v * 3.6); $('#evKm').textContent = (pos / 1000).toFixed(2); $('#evTot').textContent = fmt(st.total);
    if (time > 9) $('#evHint').style.opacity = 0;
  }
  /* Если что-то сломалось, причина пишется на экране вместо чёрного экрана */
  function fail(e) { run = false; cancelAnimationFrame(raf); $('#evHint').style.opacity = 1; $('#evHint').textContent = 'Ошибка: ' + (e && e.message || e); console.error(e); }
  function loop(t) { if (!run) return; try { const dt = Math.max(0, Math.min(.05, (t - last) / 1000 || .016)); last = t; update(dt); render(); } catch (e) { return fail(e); } raf = requestAnimationFrame(loop); }

  function collect(gf) {
    rollDay(); gf.taken = true; const a = Math.min(gf.amount, left()), t = $('#evToast');
    if (a > 0) {
      st.total = r1(st.total + a); st.today = r1(st.today + a); st.found.push({ a, t: Date.now(), km: +(gf.s / 1000).toFixed(2) }); if (st.found.length > 200) st.found.shift(); save();
      ping(); t.innerHTML = '+' + fmt(a) + ' ₽<small>сегодня ' + fmt(st.today) + ' из ' + CFG.dayCap + ' ₽</small>';
      try { if (typeof window.A51Event.onReward === 'function') window.A51Event.onReward(a, { km: gf.s / 1000, total: st.total, today: st.today }); window.dispatchEvent(new CustomEvent('a51-event-reward', { detail: { amount: a, total: st.total, today: st.today } })); } catch (e) {}
    } else t.innerHTML = '0 ₽<small>дневной лимит выбран, приходи завтра</small>';
    t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
  }
  function tap(e) {
    const c = cv(), r = c.getBoundingClientRect(), p = e.touches ? e.touches[0] : e, px = (p.clientX - r.left) * W / r.width, py = (p.clientY - r.top) * H / r.height;
    for (const gf of gifts) { if (gf.taken || !gf.rect) continue; const [x, y, w, h, d] = gf.rect; if (d > 60) continue; const pad = 34; if (px >= x - pad && px <= x + w + pad && py >= y - pad && py <= y + h + pad) { collect(gf); return; } }
  }

  function open() {
    ov.style.display = 'block'; document.body.style.overflow = 'hidden';
    try {
      if (!SP.spruce) buildSprites();
      rollDay(); resize(); pos = 0; v = 0; time = 0; jointIdx = 0; gifts = []; lastGift = 0; chunks.clear(); junctions = []; nextJ = 0; jid = 0; headBase = 0; baseSalt = 0; showPick(null);
      ensureGifts(1500); ensureJunctions(1700);
      snow.length = 0; for (let i = 0; i < 130; i++) snow.push(flake(false));
      $('#evHint').innerHTML = left() > 0 ? HINT : 'Дневной лимит выбран.<br>Подарки вернутся завтра.';
      $('#evHint').style.opacity = 1; audioInit(); run = true; last = performance.now(); raf = requestAnimationFrame(loop);
    } catch (e) { fail(e); }
  }
  function close() {
    run = false; cancelAnimationFrame(raf); ov.style.display = 'none'; document.body.style.overflow = '';
    try { if (ac) ac.close(); } catch (e) {} ac = null;
  }
  btn.addEventListener('click', open);
  ov.addEventListener('click', e => { if (e.target.closest('.btns,.pick')) return; tap(e); });
  ov.querySelector('#evPick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setDir(cur, +b.dataset.d); });
  ov.querySelector('#evClose').addEventListener('click', close);
  ov.querySelector('#evMute').addEventListener('click', e => { muted = !muted; e.target.textContent = muted ? '🔇' : '🔊'; if (master) master.gain.value = muted ? 0 : .75; });
  document.addEventListener('keydown', e => { if (!run) return; if (e.key === 'Escape') close(); const d = { ArrowLeft: -1, ArrowUp: 0, ArrowRight: 1 }[e.key]; if (d !== undefined && cur) setDir(cur, d); });
  window.addEventListener('resize', () => { if (run) resize(); });
  window.A51Event = { open, close, state: st, onReward: null };
})();
