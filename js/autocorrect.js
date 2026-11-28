/* Самописное автоисправление для редактора страниц. Без библиотек и внешних сервисов, всё работает в браузере.
   Подключается из dev.html. Что делает:
   1) частые слитные/раздельные написания и опечатки (словарь DICT ниже, дополняй его сам);
   2) тся/ться, жи/ши, ча/ща, чу/щу;
   3) опечатки в «стволе» слова по словарю самого сайта (слова берутся из search.json, нужно слово минимум 2 раза);
   4) пробелы, знаки препинания, заглавная в начале предложения, «ёлочки», повтор слов.
   Не трогает: шапку ---, теги, ссылки, `код`, адреса и имена файлов. Всё отменяется кнопкой «Отменить». */
(function () {
  if (window.__ac) return; window.__ac = 1;
  const D = document, $ = s => D.querySelector(s);
  const SEL = 'textarea.mdta,#title,input[data-f="desc"],input[data-s][data-k="h"]';
  const LSK = 'ac-on', IGN = 'ac-ign';
  const ld = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } };
  const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  /* ---------- словарь: «как пишут неправильно» : «как правильно» (всё в нижнем регистре) ---------- */
  const DICT = {
    'немогу': 'не могу', 'незнаю': 'не знаю', 'ненадо': 'не надо', 'нехочу': 'не хочу', 'неможет': 'не может', 'небудет': 'не будет',
    'потомучто': 'потому что', 'почемуто': 'почему-то', 'чтото': 'что-то', 'както': 'как-то', 'гдето': 'где-то', 'кудато': 'куда-то',
    'когдато': 'когда-то', 'ктото': 'кто-то', 'чтонибудь': 'что-нибудь', 'както-то': 'как-то', 'вобщем': 'в общем', 'вообщем': 'в общем',
    'тоесть': 'то есть', 'тоисть': 'то есть', 'всвязи': 'в связи', 'вследствии': 'вследствие', 'втечении': 'в течение', 'в течении': 'в течение',
    'незавсегда': 'не навсегда', 'поэтому-то': 'поэтому', 'по этому': 'поэтому', 'из за': 'из-за', 'из под': 'из-под', 'по тому': 'потому',
    'сдесь': 'здесь', 'зделать': 'сделать', 'зделал': 'сделал', 'зделана': 'сделана', 'зделано': 'сделано', 'щас': 'сейчас',
    'пожалуйсто': 'пожалуйста', 'пожалуста': 'пожалуйста', 'пажалуйста': 'пожалуйста', 'спосибо': 'спасибо', 'спасиба': 'спасибо',
    'будующий': 'будущий', 'будующее': 'будущее', 'следущий': 'следующий', 'следущая': 'следующая', 'следущее': 'следующее',
    'приемущество': 'преимущество', 'коментарий': 'комментарий', 'коментарии': 'комментарии', 'правельно': 'правильно', 'неправельно': 'неправильно',
    'интерестно': 'интересно', 'интересна': 'интересна', 'каторый': 'который', 'катлрый': 'который', 'какойто': 'какой-то', 'какаято': 'какая-то',
    'зделаешь': 'сделаешь', 'используеться': 'используется', 'получаеться': 'получается', 'находиться': 'находиться',
    'пожайлуйста': 'пожалуйста', 'вобщем-то': 'в общем-то', 'канечно': 'конечно', 'конешно': 'конечно', 'сдаётся': 'сдаётся',
    'ихний': 'их', 'ихняя': 'их', 'ихнее': 'их', 'координально': 'кардинально', 'вообщето': 'вообще-то', 'вобщето': 'вообще-то',
    'насчёт': 'насчёт', 'навсегда': 'навсегда', 'чтоб': 'чтобы', 'тк': 'так как', 'дальше-больше': 'дальше-больше'
  };
  delete DICT['находиться']; delete DICT['интересна']; delete DICT['сдаётся']; delete DICT['насчёт']; delete DICT['навсегда'];
  delete DICT['дальше-больше']; delete DICT['чтоб']; delete DICT['тк']; delete DICT['както-то']; delete DICT['поэтому-то'];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const DICT_RE = new RegExp('(?<![\\p{L}-])(' + Object.keys(DICT).sort((a, b) => b.length - a.length).map(esc).join('|') + ')(?![\\p{L}-])', 'giu');
  /* сохраняем регистр: «Немогу» → «Не могу», «НЕМОГУ» → «НЕ МОГУ» */
  const cs = (o, n) => o === o.toUpperCase() && o.length > 1 && o !== o.toLowerCase() ? n.toUpperCase()
    : o[0] !== o[0].toLowerCase() ? n[0].toUpperCase() + n.slice(1) : n;

  /* ---------- словарь сайта для поиска опечаток ---------- */
  const C = new Map(); let loaded = false;
  async function loadC() {
    if (loaded) return; loaded = true;
    try {
      const r = await fetch('search.json'); if (!r.ok) return;
      let t = await r.text(); try { t = JSON.stringify(JSON.parse(t)); } catch (e) {}
      t.toLowerCase().replace(/[^а-яё]+/g, ' ').split(' ').forEach(w => { if (w.length >= 4) C.set(w, (C.get(w) || 0) + 1); });
    } catch (e) {}
  }
  const AL = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя';
  /* ищем слово из словаря сайта на расстоянии 1 правки. Окончание (последние 2 буквы) не меняем,
     чтобы не «исправлять» нормальные падежи и формы слов */
  function cand(w) {
    let best = null, bc = 1; const lim = w.length - 2;
    const chk = s => { const c = C.get(s); if (c > bc) { best = s; bc = c; } };
    for (let i = 0; i < lim; i++) {
      chk(w.slice(0, i) + w.slice(i + 1));
      if (i + 1 < lim) chk(w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2));
      for (const a of AL) { if (a !== w[i]) chk(w.slice(0, i) + a + w.slice(i + 1)); chk(w.slice(0, i) + a + w.slice(i)); }
    }
    return best;
  }

  /* ---------- что не трогаем ---------- */
  const PROT = /(^---\n[\s\S]*?\n---\n?)|(<[^>]+>)|(\]\([^)]*\))|(`[^`\n]*`)|(https?:\/\/\S+)|([\w.\/-]+\.(?:html|md|avif|webp|png|jpe?g|svg|gif|json|js|css)(?!\w))|(&#?\w+;)/g;
  function split(s) {
    const r = []; let i = 0, m; PROT.lastIndex = 0;
    while ((m = PROT.exec(s))) { if (m.index > i) r.push({ t: s.slice(i, m.index), p: 0 }); r.push({ t: m[0], p: 1 }); i = m.index + m[0].length; }
    if (i < s.length) r.push({ t: s.slice(i), p: 0 });
    return r;
  }

  function fixPlain(t, ch, ign) {
    const rec = (m, n) => { if (m === n) return m; ch.push([m, n]); return n; };
    return t
      /* 1. словарь частых ошибок */
      .replace(DICT_RE, m => ign.includes(m.toLowerCase()) ? m : rec(m, cs(m, DICT[m.toLowerCase()])))
      /* 2. тся / ться */
      .replace(/(?<![\p{L}])(он|она|оно|это|который|которая|которое) (\p{L}+)ться(?![\p{L}])/giu, (m, a, b) => rec(m, a + ' ' + b + 'тся'))
      .replace(/(?<![\p{L}])(будет|может|могут|хочет|хотят|нужно|надо|можно|чтобы|стоит|должен|должна|должно|должны|пришлось|будут|любит|начнёт|начнет) (\p{L}*и)тся(?![\p{L}])/giu, (m, a, b) => rec(m, a + ' ' + b + 'ться'))
      /* 3. жи/ши, ча/ща, чу/щу (только слова, написанные строчными) */
      .replace(/(?<![\p{L}])([а-яё]*[жш])ы([а-яё]*)(?![\p{L}])/gu, (m, a, b) => rec(m, a + 'и' + b))
      .replace(/(?<![\p{L}])([а-яё]*[чщ])я([а-яё]*)(?![\p{L}])/gu, (m, a, b) => rec(m, a + 'а' + b))
      .replace(/(?<![\p{L}])([а-яё]*[чщ])ю([а-яё]*)(?![\p{L}])/gu, (m, a, b) => rec(m, a + 'у' + b))
      /* 4. опечатки по словарю сайта */
      .replace(/(?<![\p{L}-])[а-яё]{5,}(?![\p{L}-])/giu, w => {
        if (!C.size) return w; const l = w.toLowerCase();
        if (C.has(l) || ign.includes(l)) return w;
        const c = cand(l); return c ? rec(w, cs(w, c)) : w;
      })
      /* 5. пробелы и знаки */
      .replace(/(\S) {2,}(?=\S)/g, '$1 ')
      .replace(/[ \t]+(?=\n)/g, '')
      .replace(/([\p{L}\d)»]) +([,;!?]|\.(?![\p{L}\d.])|:(?=\s|$))/gu, '$1$2')
      .replace(/([,;!?])(?=\p{L})/gu, '$1 ')
      .replace(/([а-яё])\.(?=[А-ЯЁ])/g, '$1. ')
      .replace(/(?<![\p{L}\d])([а-яё]+) \1(?![\p{L}\d-])/giu, (m, a) => rec(m, a))
      .replace(/(\p{L}{3,}[.!?…]) +([а-яё])/gu, (m, a, b) => a + ' ' + b.toUpperCase())
      .replace(/"([^"\n]*[а-яё][^"\n]*)"/gi, '«$1»');
  }

  function fixText(v, ch) {
    const ign = ld(IGN, []);
    const parts = split(v).map(p => p.p ? p : { t: fixPlain(p.t, ch, ign), p: 0 });
    if (parts[0] && !parts[0].p) parts[0].t = parts[0].t.replace(/^(\s*)([а-яё])/, (m, a, b) => a + b.toUpperCase());
    return parts.map(p => p.t).join('');
  }

  /* ---------- интерфейс ---------- */
  let batch = [], lastCh = [];
  function fix(el) {
    const v = el.value; if (!v.trim()) return false;
    const ch = [], text = fixText(v, ch);
    if (text === v) return false;
    batch.push([el, v]); lastCh.push(...ch);
    el.value = text; el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  const tb = $('#tb'); if (!tb) return;
  tb.insertAdjacentHTML('beforeend', '<button class="ed-btn" id="acNow">✨ Исправить ошибки</button><button class="ed-btn" id="acUndo" hidden>↩ Отменить</button><label><input type="checkbox" id="acOn"> автоисправление при выходе из поля</label><span id="acMsg" class="hint" style="flex-basis:100%"></span>');
  const on = $('#acOn'); on.checked = ld(LSK, true); on.onchange = () => sv(LSK, on.checked);
  function report(n) {
    const e = D.createElement('div');
    e.textContent = lastCh.slice(0, 10).map(c => c[0] + ' → ' + c[1]).join('; ');
    $('#acMsg').innerHTML = (n ? '<span class="ok">✓ Исправлено полей: ' + n + '.</span> ' : 'Ошибок не найдено. ') +
      (C.size ? '' : '<span class="warn">Словарь сайта не загрузился: опечатки в словах не проверены.</span> ') + e.innerHTML;
    $('#acUndo').hidden = !n;
  }
  $('#acNow').onclick = async () => {
    await loadC(); batch = []; lastCh = []; let n = 0;
    D.querySelectorAll(SEL).forEach(el => { if (el.offsetParent && fix(el)) n++; });
    report(n);
  };
  $('#acUndo').onclick = () => {
    const ign = ld(IGN, []); lastCh.forEach(c => { if (/^[а-яё-]+$/i.test(c[0])) ign.push(c[0].toLowerCase()); }); sv(IGN, ign);
    batch.forEach(([el, v]) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); });
    batch = []; lastCh = []; $('#acUndo').hidden = true;
    $('#acMsg').textContent = 'Отменено. Эти слова больше не трогаю.';
  };
  D.addEventListener('focusout', async e => {
    if (!on.checked || !e.target.matches || !e.target.matches(SEL)) return;
    await loadC(); batch = []; lastCh = [];
    if (fix(e.target)) report(1);
  });
  loadC();
})();
