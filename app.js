'use strict';
/* Тренажёр «МСС на ВТ 2026. Вопросы для тренировки». Всё офлайн, прогресс — в localStorage. */
(function () {
  var DATA = window.MSS_DATA;
  var QS = DATA.questions;
  var BY_N = {};
  QS.forEach(function (q) { BY_N[q.n] = q; });
  var STORE = 'mssvt2026.v1';
  var app = document.getElementById('app');

  // ---------- хранилище ----------
  function defaults() {
    return { settings: { theme: 'system', shuffleQuestions: false, key33: 'rmg' }, session: null, mistakes: [], stats: { attempts: 0, best: null } };
  }
  var mem = null; // запас, если localStorage недоступен
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(STORE); } catch (e) { raw = mem; }
    var st = defaults();
    if (raw) {
      try {
        var p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          if (p.settings) Object.assign(st.settings, p.settings);
          if (p.session && Array.isArray(p.session.order)) st.session = p.session;
          if (Array.isArray(p.mistakes)) st.mistakes = p.mistakes;
          if (p.stats) Object.assign(st.stats, p.stats);
        }
      } catch (e) { /* повреждённые данные — начинаем заново */ }
    }
    return st;
  }
  function save() {
    var raw = JSON.stringify(state);
    mem = raw;
    try { localStorage.setItem(STORE, raw); } catch (e) { /* остаёмся в памяти */ }
  }
  var state = load();

  // ---------- утилиты ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function range(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }
  function sameSet(a, b) { if (!a || !b || a.length !== b.length) return false; var s = b.slice().sort(); return a.slice().sort().every(function (v, i) { return v === s[i]; }); }
  function sameOrder(a, b) { return !!a && !!b && a.length === b.length && a.every(function (v, i) { return v === b[i]; }); }
  function pct(x, n) { return n ? Math.round(x * 100 / n) : 0; }
  var toastTimer;
  function toast(msg) { var t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200); }

  // ---------- тема ----------
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function isDark() { return state.settings.theme === 'dark' || (state.settings.theme === 'system' && mq && mq.matches); }
  function applyTheme() {
    var dark = !!isDark();
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var bg = dark ? '#0F141B' : '#F3F6FA';
    document.querySelector('meta[name=color-scheme]').setAttribute('content', dark ? 'dark' : 'light');
    if (window.AndroidApp && window.AndroidApp.setTheme) { try { window.AndroidApp.setTheme(dark, bg); } catch (e) {} }
  }
  if (mq) { var onMq = function () { if (state.settings.theme === 'system') applyTheme(); }; if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq); }

  // ---------- логика вопросов ----------
  function keyOf(q) { return q.n === 33 ? (state.settings.key33 === 'exe' ? q.keyExe : q.keyRmg) : q.key; }
  function isAnswered(q, s) {
    var a = s.answers[q.n];
    if (q.type === 'sequence') return Array.isArray(a);
    return Array.isArray(a) && a.length > 0;
  }
  function isCorrect(q, s) {
    var a = s.answers[q.n];
    if (q.type === 'sequence') return sameOrder(a, q.items);
    return sameSet(a || [], keyOf(q));
  }
  function scoreOf(s) { var c = 0; s.order.forEach(function (n) { if (isCorrect(BY_N[n], s)) c++; }); return c; }

  function newSession(mode, nums) {
    var order = state.settings.shuffleQuestions ? shuffle(nums) : nums.slice().sort(function (a, b) { return a - b; });
    var s = { mode: mode, order: order, idx: 0, perm: {}, seq: {}, answers: {}, checked: {}, finished: false, recorded: false, startedAt: Date.now() };
    order.forEach(function (n) {
      var q = BY_N[n];
      if (q.type === 'sequence') {
        var base = q.items.map(function (_, i) { return i; });
        var p = shuffle(base), guard = 0;
        while (sameOrder(p.map(function (i) { return q.items[i]; }), q.items) && guard++ < 20) p = shuffle(base);
        s.seq[n] = p;
      } else {
        s.perm[n] = shuffle(range(q.options.length)); // варианты перемешиваются всегда, как в IREN
      }
    });
    return s;
  }

  // ---------- экраны ----------
  var view = 'home';
  var review = { search: '', section: '', open: {} };
  var dialog = null;

  function themeButton() {
    var dark = isDark();
    return '<button class="iconbtn" data-act="theme" aria-label="' + (dark ? 'Включить светлую тему' : 'Включить тёмную тему') + '" title="Тема">' + (dark ? '☀️' : '🌙') + '</button>';
  }
  function switchHtml(id, on, label) {
    return '<button class="switch" role="switch" id="' + id + '" data-act="' + id + '" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label) + '"><span class="track"></span><span class="thumb"></span></button>';
  }
  function key33Seg(prefix) {
    var k = state.settings.key33;
    return '<div class="seg" role="radiogroup" aria-label="Ключ вопроса 33">' +
      '<button role="radio" data-act="key33" data-v="rmg" aria-checked="' + (k === 'rmg') + '">по РМГ 29-99</button>' +
      '<button role="radio" data-act="key33" data-v="exe" aria-checked="' + (k === 'exe') + '">как в .exe</button></div>';
  }

  function renderHome() {
    var s = state.session;
    var h = '<div class="topbar"><h1>МСС на ВТ 2026</h1>' + themeButton() + '</div>' +
      '<p class="muted" style="margin-top:0">Вопросы для тренировки · 45 вопросов · работает без интернета</p>';
    h += '<div class="card hero"><div class="stack">';
    if (s && !s.finished) {
      var done = s.order.filter(function (n) { return s.checked[n]; }).length;
      h += '<button class="btn block" data-act="continue">▶ Продолжить ' + (s.mode === 'mistakes' ? 'работу над ошибками' : 'тренировку') + ' (' + done + ' из ' + s.order.length + ')</button>';
      h += '<button class="btn block" data-act="start">Начать новую тренировку</button>';
    } else if (s && s.finished) {
      h += '<button class="btn primary block" data-act="start">Начать тренировку</button>';
      h += '<button class="btn block" data-act="results">Итоги прошлой тренировки</button>';
    } else {
      h += '<button class="btn block" data-act="start">Начать тренировку</button>';
    }
    if (state.mistakes.length) h += '<button class="btn block" data-act="mistakes">Работа над ошибками (' + state.mistakes.length + ')</button>';
    h += '<button class="btn block" data-act="all">Все вопросы с ответами</button>';
    h += '</div></div>';

    h += '<div class="card"><h2>Настройки</h2>' +
      '<div class="setting"><div class="lbl"><b>Перемешивать порядок вопросов</b><div class="small muted">Варианты ответов перемешиваются всегда, как в IREN</div></div>' + switchHtml('shuffleQ', state.settings.shuffleQuestions, 'Перемешивать порядок вопросов') + '</div>' +
      '<div class="setting" style="flex-direction:column;align-items:stretch"><div class="lbl"><b>Ключ вопроса 33 (чувствительность)</b><div class="small muted">По умолчанию — по РМГ 29-99. «Как в .exe» — ключ программы-экзаменатора.</div></div>' + key33Seg() + '</div>' +
      '<div class="setting" style="flex-direction:column;align-items:stretch"><div class="lbl"><b>Тема</b></div><div class="seg" role="radiogroup" aria-label="Тема">' +
      [['system', 'Системная'], ['light', 'Светлая'], ['dark', 'Тёмная']].map(function (t) { return '<button role="radio" data-act="settheme" data-v="' + t[0] + '" aria-checked="' + (state.settings.theme === t[0]) + '">' + t[1] + '</button>'; }).join('') +
      '</div></div></div>';

    h += '<div class="card"><h2>Прогресс</h2>';
    h += '<p class="small muted" style="margin-top:0">Попыток завершено: ' + state.stats.attempts + (state.stats.best !== null ? ' · лучший результат: ' + state.stats.best + '%' : '') + '<br>В списке ошибок: ' + state.mistakes.length + '</p>';
    h += '<button class="btn danger block" data-act="reset">Сбросить прогресс</button></div>';
    app.innerHTML = h;
  }

  function q33Warning() {
    var k = state.settings.key33;
    return '<div class="warn" role="note"><b>Внимание, вопрос 33.</b> По РМГ 29-99 верно: «отношение изменения сигнала на выходе к изменению измеряемой величины». ' +
      'В ключе программы-экзаменатора (.exe) зашито: «отношение цены деления к диапазону показаний». Сейчас засчитывается вариант <b>' + (k === 'exe' ? 'как в .exe' : 'по РМГ 29-99') + '</b> — переключить можно в настройках на главном экране.</div>';
  }

  function optionsHtml(q, s, reviewMode) {
    var perm = reviewMode ? range(q.options.length) : (s.perm[q.n] || range(q.options.length));
    var sel = reviewMode ? [] : (s.answers[q.n] || []);
    var checked = reviewMode || (s && s.checked[q.n]);
    var key = keyOf(q);
    var multi = q.type === 'multi';
    var h = '';
    if (multi) h += '<p class="hint">Выберите все верные варианты</p>';
    h += '<ul class="opts" role="' + (multi ? 'group' : 'radiogroup') + '">';
    perm.forEach(function (oi, pos) {
      var on = sel.indexOf(oi) >= 0;
      var cls = 'opt ' + (multi ? 'check' : 'radio');
      var tag = '';
      if (checked) {
        if (key.indexOf(oi) >= 0) { cls += ' correct'; tag = '✓ верно'; }
        else if (on) { cls += ' wrong'; tag = '✗ ваш ответ'; }
        if (q.n === 33) {
          if (q.keyRmg.indexOf(oi) >= 0) tag = '✓ по РМГ 29-99';
          if (q.keyExe.indexOf(oi) >= 0) tag = (key.indexOf(oi) >= 0 ? '✓ ' : '') + 'ключ .exe';
          if (q.keyExe.indexOf(oi) >= 0 && key.indexOf(oi) < 0) cls = cls.replace(' correct', '') + (on ? ' wrong' : '');
        }
      }
      var mark = multi ? (on || (reviewMode && key.indexOf(oi) >= 0) ? '✓' : '') : String(pos + 1);
      if (!multi && reviewMode && key.indexOf(oi) >= 0) mark = '✓';
      h += '<li><button class="' + cls + '" role="' + (multi ? 'checkbox' : 'radio') + '" aria-checked="' + (on || (reviewMode && key.indexOf(oi) >= 0)) + '"' +
        (reviewMode ? ' disabled' : ' data-act="pick" data-i="' + oi + '"') + (checked && !reviewMode ? ' disabled' : '') + '>' +
        '<span class="mark" aria-hidden="true">' + mark + '</span><span>' + esc(q.options[oi]) + '</span>' + (tag ? '<span class="tag">' + tag + '</span>' : '') + '</button></li>';
    });
    h += '</ul>';
    return h;
  }

  function seqHtml(q, s) {
    var checked = !!s.checked[q.n];
    var order = s.seq[q.n];
    var h = '<p class="hint">Расположите пункты в верном порядке сверху вниз: кнопками ↑ ↓ или перетаскиванием за значок ☰.</p><ol class="seq" id="seq">';
    order.forEach(function (itemIdx, pos) {
      var cls = '';
      if (checked) cls = q.items[itemIdx] === q.items[pos] ? ' correct' : ' wrong';
      h += '<li class="' + cls + '" data-pos="' + pos + '"><span class="pos">' + (pos + 1) + '.</span><span class="txt">' + esc(q.items[itemIdx]) + '</span>';
      if (!checked) {
        h += '<button class="mv" data-act="up" data-pos="' + pos + '" aria-label="Переместить выше: ' + esc(q.items[itemIdx]) + '"' + (pos === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button class="mv" data-act="down" data-pos="' + pos + '" aria-label="Переместить ниже: ' + esc(q.items[itemIdx]) + '"' + (pos === order.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<span class="grip" data-grip="' + pos + '" aria-hidden="true">☰</span>';
      } else if (cls === ' wrong') {
        h += '<span class="tag small">верно: ' + (q.items.indexOf(q.items[itemIdx]) + 1) + '</span>';
      }
      h += '</li>';
    });
    return h + '</ol>';
  }

  function explanationHtml(q, s, ok) {
    var h = '';
    if (s) h += '<div class="verdict ' + (ok ? 'ok' : 'bad') + '" role="status">' + (ok ? '✓ Верно' : '✗ Неверно') + '</div>';
    if (q.type === 'sequence') {
      if (!ok || !s) {
        h += '<div><b>Правильный порядок:</b></div><ol class="seq answer" style="margin-top:6px">' + q.items.map(function (t, i) { return '<li><span class="pos">' + (i + 1) + '.</span><span class="txt">' + esc(t) + '</span></li>'; }).join('') + '</ol>';
      }
    } else if (q.n === 33) {
      h += '<div><b>Правильный ответ по РМГ 29-99:</b> ' + q.keyRmg.map(function (i) { return (i + 1) + ') ' + esc(q.options[i]); }).join('; ') + '<br>' +
        '<b>Ключ в .exe:</b> ' + q.keyExe.map(function (i) { return (i + 1) + ') ' + esc(q.options[i]); }).join('; ') + '</div>';
    } else if (!ok || !s) {
      h += '<div><b>Правильный ответ:</b> ' + keyOf(q).map(function (i) { return esc(q.options[i]); }).join('; ') + '</div>';
    }
    h += '<div class="expl"><b>Пояснение:</b> ' + esc(q.explanation) + '</div>';
    return h;
  }

  function renderTrain() {
    var s = state.session;
    if (!s) { view = 'home'; return renderHome(); }
    var n = s.order[s.idx], q = BY_N[n];
    var checkedCount = s.order.filter(function (m) { return s.checked[m]; }).length;
    var correct = scoreOf(s);
    var h = '<div class="topbar"><button class="iconbtn" data-act="' + (s.finished ? 'results' : 'home') + '" aria-label="' + (s.finished ? 'К итогам' : 'На главную') + '">←</button><h2>' + (s.finished ? 'Разбор · ' : '') + (s.mode === 'mistakes' ? 'Работа над ошибками' : 'Тренировка') + '</h2>' + themeButton() + '</div>';
    h += '<div class="meta"><span>Вопрос ' + (s.idx + 1) + ' из ' + s.order.length + '</span><span>Проверено: ' + checkedCount + ' · верно: ' + correct + ' (' + pct(correct, s.order.length) + '%)</span></div>';
    h += '<div class="progress" aria-hidden="true"><div style="width:' + pct(checkedCount, s.order.length) + '%"></div></div>';
    h += '<div class="card"><div class="meta"><span><b>№ ' + q.n + '</b> · раздел ' + esc(q.section) + ' ' + esc(q.sectionName) + '</span>' +
      (q.type === 'multi' ? '<span class="chip">несколько верных</span>' : q.type === 'sequence' ? '<span class="chip">последовательность</span>' : '') + '</div>';
    h += '<div class="qtext">' + esc(q.text) + '</div>';
    if (q.n === 33) h += q33Warning();
    h += q.type === 'sequence' ? seqHtml(q, s) : optionsHtml(q, s, false);
    var checked = !!s.checked[q.n];
    if (checked) h += explanationHtml(q, s, isCorrect(q, s));
    h += '</div>';
    h += '<div class="row">';
    h += '<button class="btn" data-act="prev"' + (s.idx === 0 ? ' disabled' : '') + '>← Назад</button>';
    if (!checked) {
      var can = q.type === 'sequence' || isAnswered(q, s);
      h += '<button class="btn primary" data-act="check"' + (can ? '' : ' disabled') + '>Проверить</button>';
    } else if (s.idx < s.order.length - 1) {
      h += '<button class="btn primary" data-act="next">Далее →</button>';
    } else {
      h += '<button class="btn primary" data-act="finish">Завершить</button>';
    }
    h += '</div>';
    if (checkedCount === s.order.length && !(checked && s.idx === s.order.length - 1)) h += '<button class="btn block" style="margin-top:10px" data-act="finish">Показать итоги</button>';
    app.innerHTML = h;
  }

  function finishSession() {
    var s = state.session;
    s.finished = true;
    var c = scoreOf(s), p = pct(c, s.order.length);
    if (!s.recorded) {
      s.recorded = true;
      if (s.mode === 'train') {
        state.stats.attempts++;
        if (state.stats.best === null || p > state.stats.best) state.stats.best = p;
        state.mistakes = s.order.filter(function (n) { return !isCorrect(BY_N[n], s); }).sort(function (a, b) { return a - b; });
      } else {
        // работа над ошибками: верно решённые уходят из списка, неверные остаются
        var wrongNow = s.order.filter(function (n) { return !isCorrect(BY_N[n], s); });
        state.mistakes = state.mistakes.filter(function (n) { return s.order.indexOf(n) < 0 || wrongNow.indexOf(n) >= 0; });
        wrongNow.forEach(function (n) { if (state.mistakes.indexOf(n) < 0) state.mistakes.push(n); });
        state.mistakes.sort(function (a, b) { return a - b; });
      }
    }
    save();
  }

  function renderResult() {
    var s = state.session;
    if (!s) { view = 'home'; return renderHome(); }
    var c = scoreOf(s), total = s.order.length;
    var wrong = s.order.filter(function (n) { return !isCorrect(BY_N[n], s); });
    var h = '<div class="topbar"><button class="iconbtn" data-act="home" aria-label="На главную">←</button><h2>Итоги</h2>' + themeButton() + '</div>';
    h += '<div class="card" style="text-align:center"><div class="muted">' + (s.mode === 'mistakes' ? 'Работа над ошибками' : 'Тренировка') + '</div>' +
      '<div class="score">' + c + ' из ' + total + '</div><div style="font-size:22px;font-weight:700">' + pct(c, total) + '%</div>' +
      '<div class="small muted">Баллы: ' + c + ' · ошибок: ' + wrong.length + '</div></div>';
    h += '<div class="card"><h2>Ответы по вопросам</h2><div class="grid">' + s.order.map(function (n, i) {
      var ok = isCorrect(BY_N[n], s);
      return '<button class="' + (ok ? 'ok' : 'bad') + '" data-act="goto" data-i="' + i + '" aria-label="Вопрос № ' + n + ': ' + (ok ? 'верно' : 'неверно') + '">' + n + '</button>';
    }).join('') + '</div><p class="small muted">Нажмите на номер, чтобы посмотреть вопрос, свой ответ и пояснение.</p></div>';
    h += '<div class="stack">';
    if (wrong.length) h += '<button class="btn primary block" data-act="mistakes-now">Работа над ошибками (' + wrong.length + ')</button>';
    else h += '<div class="verdict ok" style="text-align:center">Все ответы верные!</div>';
    h += '<button class="btn block" data-act="start">Новая тренировка (все 45)</button>';
    h += '<button class="btn block" data-act="home">На главную</button></div>';
    app.innerHTML = h;
  }

  function norm(t) { return String(t).toLowerCase().replace(/ё/g, 'е'); }
  function renderAll() {
    var h = '<div class="topbar"><button class="iconbtn" data-act="home" aria-label="На главную">←</button><h2>Все вопросы</h2>' + themeButton() + '</div>';
    h += '<div class="filters"><input id="search" type="search" placeholder="Поиск по номеру или тексту" aria-label="Поиск по номеру или тексту" value="' + esc(review.search) + '">' +
      '<select id="section" aria-label="Раздел"><option value="">Все разделы</option>' + DATA.sections.map(function (s) { return '<option value="' + s.id + '"' + (review.section === s.id ? ' selected' : '') + '>' + esc(s.id + ' ' + s.name) + '</option>'; }).join('') + '</select>' +
      '<div class="small muted" id="found"></div></div>';
    h += '<div id="list" class="review"></div>';
    app.innerHTML = h;
    fillList();
    document.getElementById('search').addEventListener('input', function (e) { review.search = e.target.value; fillList(); });
    document.getElementById('section').addEventListener('change', function (e) { review.section = e.target.value; fillList(); });
  }
  function fillList() {
    var term = norm(review.search.trim());
    var num = /^№?\s*(\d+)$/.exec(term);
    var list = QS.filter(function (q) {
      if (review.section && q.section !== review.section) return false;
      if (!term) return true;
      if (num) return q.n === +num[1];
      var hay = q.text + ' ' + (q.options || q.items).join(' ') + ' ' + q.explanation;
      return norm(hay).indexOf(term) >= 0;
    });
    document.getElementById('found').textContent = 'Найдено: ' + list.length + ' из ' + QS.length;
    document.getElementById('list').innerHTML = list.map(function (q) {
      var open = review.open[q.n] || !!term || !!review.section;
      var body = '';
      if (q.n === 33) body += q33Warning();
      if (q.type === 'sequence') body += '<ol class="seq answer">' + q.items.map(function (t, i) { return '<li><span class="pos">' + (i + 1) + '.</span><span class="txt">' + esc(t) + '</span></li>'; }).join('') + '</ol>';
      else body += optionsHtml(q, null, true);
      body += explanationHtml(q, null, true);
      return '<details class="q card" data-n="' + q.n + '"' + (open ? ' open' : '') + '><summary><span class="n">' + q.n + '.</span><span>' + esc(q.text) + ' <span class="chip">' + esc(q.section) + '</span>' +
        (q.type === 'multi' ? ' <span class="chip">несколько верных</span>' : q.type === 'sequence' ? ' <span class="chip">последовательность</span>' : '') + '</span></summary><div style="margin-top:8px">' + body + '</div></details>';
    }).join('') || '<p class="muted">Ничего не найдено.</p>';
    Array.prototype.forEach.call(document.querySelectorAll('details.q'), function (d) {
      d.addEventListener('toggle', function () { review.open[d.getAttribute('data-n')] = d.open; });
    });
  }

  function renderDialog() {
    var old = document.querySelector('.modal-bg'); if (old) old.remove();
    if (!dialog) return;
    var d = document.createElement('div');
    d.className = 'modal-bg';
    d.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">' + esc(dialog.title) + '</h2><p>' + esc(dialog.text) + '</p><div class="row">' +
      '<button class="btn" data-act="dlg-cancel">Отмена</button><button class="btn ' + (dialog.danger ? 'danger' : 'primary') + '" data-act="dlg-ok">' + esc(dialog.ok) + '</button></div></div>';
    document.body.appendChild(d);
    d.querySelector('[data-act=dlg-cancel]').focus();
  }

  function render() {
    applyTheme();
    if (view === 'home') renderHome();
    else if (view === 'train') renderTrain();
    else if (view === 'result') renderResult();
    else if (view === 'all') renderAll();
    renderDialog();
  }
  function go(v) { view = v; render(); window.scrollTo(0, 0); }

  function startMistakes(nums) {
    nums = nums && nums.length ? nums : state.mistakes;
    if (!nums.length) { toast('Ошибок нет'); return; }
    state.session = newSession('mistakes', nums);
    save(); go('train');
  }

  // ---------- события ----------
  app.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    var act = b.getAttribute('data-act'), s = state.session;
    switch (act) {
      case 'theme': state.settings.theme = isDark() ? 'light' : 'dark'; save(); render(); break;
      case 'settheme': state.settings.theme = b.getAttribute('data-v'); save(); render(); break;
      case 'shuffleQ': state.settings.shuffleQuestions = !state.settings.shuffleQuestions; save(); render(); break;
      case 'key33': state.settings.key33 = b.getAttribute('data-v'); save(); render(); break;
      case 'home': go('home'); break;
      case 'start':
        if (s && !s.finished) { dialog = { title: 'Начать новую тренировку?', text: 'Текущая незавершённая тренировка будет заменена.', ok: 'Начать', next: 'start' }; renderDialog(); }
        else { state.session = newSession('train', QS.map(function (q) { return q.n; })); save(); go('train'); }
        break;
      case 'continue': go(s && s.finished ? 'result' : 'train'); break;
      case 'results': go('result'); break;
      case 'all': go('all'); break;
      case 'mistakes': startMistakes(state.mistakes); break;
      case 'mistakes-now': startMistakes(s.order.filter(function (n) { return !isCorrect(BY_N[n], s); })); break;
      case 'reset': dialog = { title: 'Сбросить прогресс?', text: 'Будут удалены текущая тренировка, список ошибок и статистика. Настройки сохранятся.', ok: 'Сбросить', danger: true, next: 'reset' }; renderDialog(); break;
      case 'pick': {
        var q = BY_N[s.order[s.idx]], i = +b.getAttribute('data-i');
        if (s.checked[q.n]) break;
        var a = s.answers[q.n] || [];
        if (q.type === 'multi') { var k = a.indexOf(i); if (k >= 0) a.splice(k, 1); else a.push(i); }
        else a = [i];
        s.answers[q.n] = a; save(); renderTrainKeepScroll(); break;
      }
      case 'up': case 'down': {
        var q2 = BY_N[s.order[s.idx]], pos = +b.getAttribute('data-pos'), to = act === 'up' ? pos - 1 : pos + 1;
        moveSeq(q2, s, pos, to);
        var nb = app.querySelector('[data-act="' + act + '"][data-pos="' + to + '"]');
        if (nb && !nb.disabled) nb.focus(); else { var alt = app.querySelector('[data-act="' + (act === 'up' ? 'down' : 'up') + '"][data-pos="' + to + '"]'); if (alt) alt.focus(); }
        break;
      }
      case 'check': {
        var q3 = BY_N[s.order[s.idx]];
        if (q3.type === 'sequence') s.answers[q3.n] = s.seq[q3.n].map(function (i) { return q3.items[i]; });
        s.checked[q3.n] = true; save(); renderTrainKeepScroll(); break;
      }
      case 'next': if (s.idx < s.order.length - 1) { s.idx++; save(); go('train'); } break;
      case 'prev': if (s.idx > 0) { s.idx--; save(); go('train'); } break;
      case 'finish': finishSession(); go('result'); break;
      case 'goto': s.idx = +b.getAttribute('data-i'); go('train'); break;
    }
  });
  function renderTrainKeepScroll() { var y = window.scrollY; renderTrain(); window.scrollTo(0, y); }
  function moveSeq(q, s, from, to) {
    var arr = s.seq[q.n];
    if (s.checked[q.n] || to < 0 || to >= arr.length || from === to) return;
    var it = arr.splice(from, 1)[0]; arr.splice(to, 0, it);
    save(); renderTrainKeepScroll();
  }

  document.body.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b || !dialog) return;
    var act = b.getAttribute('data-act');
    if (act === 'dlg-cancel') { dialog = null; renderDialog(); }
    if (act === 'dlg-ok') {
      var next = dialog.next; dialog = null;
      if (next === 'start') { state.session = newSession('train', QS.map(function (q) { return q.n; })); save(); go('train'); }
      if (next === 'reset') { var keep = state.settings; state = defaults(); state.settings = keep; save(); toast('Прогресс сброшен'); go('home'); }
    }
  });

  // ---------- перетаскивание пунктов последовательности (сенсор и мышь) ----------
  var drag = null;
  app.addEventListener('pointerdown', function (e) {
    var g = e.target.closest('.grip');
    if (!g) return;
    var li = g.closest('li'), list = li.parentNode;
    drag = { list: list, li: li, from: +li.getAttribute('data-pos'), y: e.clientY, id: e.pointerId };
    li.classList.add('dragging');
    try { g.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  app.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag.li.style.transform = 'translateY(' + (e.clientY - drag.y) + 'px)';
    var items = Array.prototype.slice.call(drag.list.children);
    var target = -1;
    for (var i = 0; i < items.length; i++) {
      if (items[i] === drag.li) continue;
      var r = items[i].getBoundingClientRect();
      if (e.clientY >= r.top && e.clientY <= r.bottom) { target = +items[i].getAttribute('data-pos'); break; }
    }
    if (target >= 0 && target !== drag.from) {
      var s = state.session, q = BY_N[s.order[s.idx]], arr = s.seq[q.n];
      var it = arr.splice(drag.from, 1)[0]; arr.splice(target, 0, it);
      save();
      var y = window.scrollY;
      renderTrain(); window.scrollTo(0, y);
      var nl = app.querySelector('#seq li[data-pos="' + target + '"]');
      drag.li = nl; drag.from = target; drag.y = e.clientY; nl.classList.add('dragging');
      var grip = nl.querySelector('.grip'); try { grip.setPointerCapture(drag.id); } catch (err) {}
    }
  });
  function endDrag() { if (drag) { drag.li.classList.remove('dragging'); drag.li.style.transform = ''; drag = null; } }
  app.addEventListener('pointerup', endDrag);
  app.addEventListener('pointercancel', endDrag);

  // ---------- аппаратная кнопка «Назад» ----------
  window.MSSApp = {
    onBack: function () {
      if (dialog) { dialog = null; renderDialog(); return true; }
      if (view === 'train') { go(state.session && state.session.finished ? 'result' : 'home'); return true; }
      if (view === 'all') { go('home'); return true; }
      if (view === 'result') { go('home'); return true; }
      return false;
    },
    view: function () { return view; }
  };

  // незавершённая сессия — продолжить можно с главного экрана
  render();
})();
