/* 0.9.3: «Карандаш» — полноэкранная карандашная штриховка поверх всего интерфейса. 0.9.6: штрихи по краям, виньетка и рамка убраны —
   только лёгкая равномерная фактура бумаги. Один статичный холст: рисуется ОДИН раз при запуске и заново только при смене размера окна
   (без покадровой перерисовки), pointer-events:none, без will-change (так дешевле для композитора). В центре почти прозрачен —
   текст читается; плотные штрихи и «рамка от руки» только по краям. Выключается в Настройках. */
(function (root) {
  'use strict';
  var CL = root.CL = root.CL || {};
  var doc = root.document;
  function on() { var T = CL.Theme; return !!(T && T.fx && T.fx('hatch', T.id === 'pencil')); }
  /* детерминированный ГПСЧ — штриховка одинаковая при каждом запуске (не Math.random: так снимки повторяемы) */
  function prng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  var el = null, lastW = 0, lastH = 0, stats = { draws: 0, ms: 0, strokes: 0 };

  function draw(cv, W, H, k) {
    var t0 = (root.performance || Date).now(), g = cv.getContext('2d'), R = prng(1979 + W * 7 + H), n = 0;
    g.clearRect(0, 0, cv.width, cv.height); g.setTransform(k, 0, 0, k, 0, 0); g.lineCap = 'round';
    /* 0.9.6: по просьбе игрока штрихи по краям экрана, виньетка и рамка-набросок убраны (были в 0.9.3: шаги 2–5 и усиление edge()).
       Осталась только едва заметная равномерная штриховка «бумаги» — одинаковая по всему экрану, без затемнения краёв. */
    function stroke(x, y, ang, len, w, col, a) {
      var c = Math.cos(ang), s = Math.sin(ang), bend = (R() - 0.5) * len * 0.18;
      g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = w; g.beginPath();
      g.moveTo(x - c * len / 2, y - s * len / 2);
      g.quadraticCurveTo(x - s * bend, y + c * bend, x + c * len / 2 + (R() - 0.5) * 2, y + s * len / 2 + (R() - 0.5) * 2); g.stroke(); n++;
    }
    var A1 = -0.78, A2 = 0.52;
    for (var i = 0, N = Math.round(W * H / 520); i < N; i++) {
      var x = R() * W, y = R() * H, dark = R() < 0.7;
      stroke(x, y, (R() < 0.5 ? A1 : A2) + (R() - 0.5) * 0.12, 8 + R() * 16, 0.6 + R() * 0.5, dark ? '#16120e' : '#d8d0c2', dark ? 0.03 : 0.02);
    }
    g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0);
    stats.draws++; stats.ms = Math.round(((root.performance || Date).now() - t0) * 10) / 10; stats.strokes = n;
  }
  function build(force) {
    var app = doc.getElementById('app'); if (!app) return;
    var r = app.getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
    if (!W || !H) return;
    if (!el) { el = doc.createElement('canvas'); el.className = 'hatch-fx'; el.setAttribute('aria-hidden', 'true'); app.appendChild(el); }
    if (!force && W === lastW && H === lastH) return;
    lastW = W; lastH = H;
    var k = Math.min(2, root.devicePixelRatio || 1);   // на 3× экранах хватает 2× — меньше памяти, штрих тот же
    el.width = Math.round(W * k); el.height = Math.round(H * k); draw(el, W, H, k);
  }
  function enabled() { try { var s = root.CLGame && root.CLGame.state; return !(s && s.settings && s.settings.hatch === false); } catch (e) { return true; } }
  function apply() {
    if (!on()) return;
    if (!enabled()) { if (el) el.style.display = 'none'; return; }
    build(); if (el) el.style.display = '';
  }
  var rt = 0;
  CL.Hatch = {
    available: on, apply: apply, stats: function () { return { on: !!(el && el.style.display !== 'none'), w: lastW, h: lastH, draws: stats.draws, ms: stats.ms, strokes: stats.strokes }; },
    init: function () {
      if (!on() || !doc) return;
      apply();
      root.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(apply, 250); });   // только по смене размера
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
