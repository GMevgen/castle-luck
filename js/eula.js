/* 0.9.5: экран принятия лицензионного соглашения (до туториала). Принятие хранится отдельно от сохранения игры. */
(function (root) {
  'use strict';
  var CL = root.CL = root.CL || {};
  var lang = 'ru';
  var gateEl = null;

  var I18N = {
    ru: {
      title: 'Лицензионное соглашение',
      lead: 'Прокрутите текст до конца или отметьте пункт ниже — затем нажмите «Принимаю». Если вы не согласны, нажмите «Отказаться».',
      leadView: 'Условия использования игры. Можно переключить язык.',
      check: 'Я прочитал(а) и принимаю соглашение',
      accept: 'Принимаю',
      decline: 'Отказаться',
      close: 'Закрыть',
      back: 'Назад к настройкам',
      refuse: 'Без принятия соглашения играть нельзя.'
    },
    en: {
      title: 'License agreement',
      lead: 'Scroll to the end or tick the box below, then tap “I accept”. If you do not agree, tap “Decline”.',
      leadView: 'Terms of use. You can switch the language.',
      check: 'I have read and accept the agreement',
      accept: 'I accept',
      decline: 'Decline',
      close: 'Close',
      back: 'Back to settings',
      refuse: 'You cannot play without accepting the agreement.'
    }
  };

  function L() { return CL.LEGAL || { version: '0', ru: '', en: '', discRu: '', discEn: '', isAccepted: function () { return true; } }; }
  function T() { return I18N[lang] || I18N.ru; }
  function text() { var o = L(); return (lang === 'en' ? o.en : o.ru) || o.ru || ''; }
  function disc() { var o = L(); return (lang === 'en' ? (o.discShortEn || o.discEn) : (o.discShortRu || o.discRu)) || o.discRu || ''; }

  function atEnd(el) {
    if (!el) return false;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= 12;
  }

  function updateEnabled() {
    if (!gateEl) return;
    var pre = gateEl.querySelector('.eula-text');
    var box = gateEl.querySelector('#eula-check');
    var btn = gateEl.querySelector('[data-eula="accept"]');
    if (!btn) return;
    var ok = !!(box && box.checked) || atEnd(pre);
    btn.disabled = !ok;
  }

  function bindScroll(pre) {
    if (!pre) return;
    pre.addEventListener('scroll', updateEnabled, { passive: true });
    // короткий текст (всё уже видно) — считаем, что конец достигнут
    requestAnimationFrame(function () { updateEnabled(); });
  }

  function fill() {
    if (!gateEl) return;
    var t = T();
    var view = gateEl.getAttribute('data-mode') === 'view';
    gateEl.querySelector('.eula-title').textContent = t.title;
    gateEl.querySelector('.eula-lead').textContent = view ? t.leadView : t.lead;
    gateEl.querySelector('.eula-disc').textContent = disc();
    var pre = gateEl.querySelector('.eula-text');
    pre.textContent = text();
    pre.scrollTop = 0;
    var lab = gateEl.querySelector('.eula-check span');
    if (lab) lab.textContent = t.check;
    var acc = gateEl.querySelector('[data-eula="accept"]');
    if (acc) acc.textContent = t.accept;
    var dec = gateEl.querySelector('[data-eula="decline"]');
    if (dec) dec.textContent = t.decline;
    var clo = gateEl.querySelector('[data-eula="close"]');
    if (clo) clo.textContent = (gateEl.getAttribute('data-back') === '1') ? t.back : t.close;
    var ru = gateEl.querySelector('[data-eula-lang="ru"]');
    var en = gateEl.querySelector('[data-eula-lang="en"]');
    if (ru) ru.classList.toggle('on', lang === 'ru');
    if (en) en.classList.toggle('on', lang === 'en');
    var msg = gateEl.querySelector('.eula-msg');
    if (msg && !msg.getAttribute('data-keep')) msg.textContent = '';
    updateEnabled();
  }

  function close() {
    if (gateEl && gateEl.parentNode) gateEl.parentNode.removeChild(gateEl);
    gateEl = null;
  }

  function show(opts) {
    opts = opts || {};
    lang = opts.lang || lang || 'ru';
    close();
    var t = T();
    var view = !opts.gate;
    var el = document.createElement('div');
    el.id = 'eula-gate';
    el.className = 'eula-ov';
    el.setAttribute('data-mode', view ? 'view' : 'gate');
    if (opts.back) el.setAttribute('data-back', '1');
    el.setAttribute('data-notx', '');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    var actions;
    if (view) {
      actions = '<div class="eula-actions"><button type="button" class="btn sec wide" data-eula="close">' + t.close + '</button></div>';
    } else {
      actions = '<label class="eula-check"><input type="checkbox" id="eula-check"><span>' + t.check + '</span></label>' +
        '<div class="eula-actions">' +
          '<button type="button" class="btn green wide" data-eula="accept" disabled>' + t.accept + '</button>' +
          '<button type="button" class="btn sec wide" data-eula="decline">' + t.decline + '</button>' +
        '</div>' +
        '<div class="eula-msg" role="status"></div>';
    }
    el.innerHTML = '<div class="eula-head"><h2 class="eula-title"></h2>' +
      '<div class="eula-lang" role="group">' +
        '<button type="button" data-eula-lang="ru">RU</button>' +
        '<button type="button" data-eula-lang="en">EN</button>' +
      '</div></div>' +
      '<p class="eula-lead"></p>' +
      '<div class="eula-disc"></div>' +
      '<pre class="eula-text"></pre>' +
      '<div class="eula-bar">' + actions + '</div>';
    var app = document.getElementById('app') || document.body;
    app.appendChild(el);
    gateEl = el;
    fill();
    bindScroll(el.querySelector('.eula-text'));
    el.addEventListener('click', function (e) {
      var langBtn = e.target.closest('[data-eula-lang]');
      if (langBtn) {
        lang = langBtn.getAttribute('data-eula-lang') === 'en' ? 'en' : 'ru';
        var msg = el.querySelector('.eula-msg');
        if (msg) { msg.removeAttribute('data-keep'); msg.textContent = ''; }
        fill();
        bindScroll(el.querySelector('.eula-text'));
        return;
      }
      if (e.target.closest('#eula-check') || e.target.closest('.eula-check')) {
        setTimeout(updateEnabled, 0);
        return;
      }
      if (e.target.closest('[data-eula="accept"]')) {
        if (e.target.closest('[data-eula="accept"]').disabled) return;
        L().accept && L().accept();
        var cb = opts.onAccept;
        close();
        if (cb) cb();
        return;
      }
      if (e.target.closest('[data-eula="decline"]')) {
        var msg = el.querySelector('.eula-msg');
        if (msg) { msg.textContent = T().refuse; msg.setAttribute('data-keep', '1'); }
        return;
      }
      if (e.target.closest('[data-eula="close"]')) {
        var cb = opts.onClose;
        close();
        if (cb) cb();
      }
    });
    el.querySelector('#eula-check') && el.querySelector('#eula-check').addEventListener('change', updateEnabled);
    return el;
  }

  CL.Eula = {
    show: show,
    close: close,
    needed: function () { return !(L().isAccepted && L().isAccepted()); },
    lang: function (v) { if (v) lang = v === 'en' ? 'en' : 'ru'; return lang; },
    el: function () { return gateEl; },
    atEnd: atEnd
  };
})(typeof window !== 'undefined' ? window : globalThis);
