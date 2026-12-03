/* 0.9.3: «Карандаш» — полноэкранная карандашная штриховка и виньетка-набросок поверх всего интерфейса (в духе нуарных
   рисованных игр). Один статичный холст: рисуется ОДИН раз при запуске и заново только при смене размера окна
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
    var cx = W / 2, cy = H * 0.48, rx = W * 0.62, ry = H * 0.6;
    function edge(x, y) { var dx = (x - cx) / rx, dy = (y - cy) / ry, d = Math.sqrt(dx * dx + dy * dy); return Math.max(0, Math.min(1, (d - 0.55) / 0.5)) * (y < 62 || y > H - 72 ? 0.62 : 1); }   // 0 в центре → 1 у края; над верхней панелью и меню слабее
    function stroke(x, y, ang, len, w, col, a) {
      var c = Math.cos(ang), s = Math.sin(ang), bend = (R() - 0.5) * len * 0.18;
      g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = w; g.beginPath();
      g.moveTo(x - c * len / 2, y - s * len / 2);
      g.quadraticCurveTo(x - s * bend, y + c * bend, x + c * len / 2 + (R() - 0.5) * 2, y + s * len / 2 + (R() - 0.5) * 2); g.stroke(); n++;
    }
    // 1) едва заметная штриховка по всему экрану (бумага, тронутая грифелем) — в центре альфа ~0.03
    var A1 = -0.78, A2 = 0.52;
    for (var i = 0, N = Math.round(W * H / 260); i < N; i++) {
      var x = R() * W, y = R() * H, e = edge(x, y), dark = R() < 0.7;
      stroke(x, y, (R() < 0.5 ? A1 : A2) + (R() - 0.5) * 0.12, 8 + R() * 16 + e * 18, 0.6 + R() * 0.5, dark ? '#16120e' : '#d8d0c2', (dark ? 0.035 : 0.025) + e * (dark ? 0.2 : 0.07));
    }
    // 2) густые пачки параллельных штрихов у краёв (виньетка) — по 4–9 линий, как рука штрихует тень
    for (i = 0, N = Math.round((W + H) * 1.4); i < N; i++) {
      var side = R(), px, py;
      if (side < 0.3) { px = R() * W; py = R() * H * 0.16; } else if (side < 0.6) { px = R() * W; py = H - R() * H * 0.14; }
      else if (side < 0.8) { px = R() * W * 0.14; py = R() * H; } else { px = W - R() * W * 0.14; py = R() * H; }
      var ee = edge(px, py); if (ee < 0.15) continue;
      var ang = (R() < 0.6 ? A1 : A2) + (R() - 0.5) * 0.2, cnt = 4 + ((R() * 6) | 0), gap = 2.2 + R() * 1.6, len = 14 + R() * 26, nx = -Math.sin(ang), ny = Math.cos(ang);
      for (var j = 0; j < cnt; j++) stroke(px + nx * gap * j + (R() - 0.5), py + ny * gap * j, ang + (R() - 0.5) * 0.05, len * (0.8 + R() * 0.3), 0.7 + R() * 0.6, '#120e0a', 0.06 + ee * 0.24);
    }
    // 3) мягкое затемнение углов под штрихами (одна радиальная заливка)
    g.globalAlpha = 1; var vg = g.createRadialGradient(cx, cy, Math.min(W, H) * 0.42, cx, cy, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(12,9,6,0)'); vg.addColorStop(0.7, 'rgba(12,9,6,.12)'); vg.addColorStop(1, 'rgba(12,9,6,.28)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    // 4) рамка-набросок: по каждому краю 3 неровные линии «от руки», с нахлёстом в углах
    function rough(x0, y0, x1, y1) {
      var len = Math.hypot(x1 - x0, y1 - y0), segs = Math.max(6, Math.round(len / 40)), nx2 = -(y1 - y0) / len, ny2 = (x1 - x0) / len;
      g.beginPath(); g.moveTo(x0, y0);
      for (var s2 = 1; s2 <= segs; s2++) { var f = s2 / segs, wob = (R() - 0.5) * 3.2; g.lineTo(x0 + (x1 - x0) * f + nx2 * wob, y0 + (y1 - y0) * f + ny2 * wob); }
      g.stroke(); n++;
    }
    g.strokeStyle = '#1a1510';
    for (var r2 = 0; r2 < 3; r2++) {
      var m = 5 + r2 * 3 + R() * 3, o = 12 + R() * 14; g.lineWidth = 1.1 + R() * 0.9; g.globalAlpha = 0.34 - r2 * 0.07;
      rough(-o, m + R() * 3, W + o, m + R() * 3); rough(-o, H - m - R() * 3, W + o, H - m - R() * 3);
      rough(m + R() * 3, -o, m + R() * 3, H + o); rough(W - m - R() * 3, -o, W - m - R() * 3, H + o);
    }
    // 5) пара светлых графитовых бликов по краю — штриховка читается и на тёмном интерфейсе
    g.strokeStyle = '#e8e1d4';
    for (i = 0; i < 60; i++) { var lx = R() < 0.5 ? R() * 22 : W - R() * 22, ly = R() * H; stroke(lx, ly, A1 + (R() - 0.5) * 0.2, 10 + R() * 18, 0.6, '#e8e1d4', 0.07); }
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
