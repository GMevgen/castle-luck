/* Замок удачи v3 — изометрическая карта замка на canvas 2D.
   Только отрисовка и ввод (пан, щипок, колесо, тап по спрайту). Игровая логика — в engine.js/ui.js.
   Координаты мира = пиксели исходной карты 1024×1024; камера: центр (x, y) и масштаб z (css-px на пиксель карты). */
(function (root) {
  'use strict';
  var CL = root.CL, D = CL.Data;
  var ISO = D.ISO, SPR = CL.IsoSpr || {};
  var LFONT = (CL.Theme && CL.Theme.iso('labelFont', null)) || 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif';   // 0.7: шрифт подписей — из темы
  /* 0.7.2: цвета подписей построек из темы, как есть (без перекраски палитрой): {bg, fg, lockBg, lockFg, subBg, subFg, outline} */
  var LBL = (CL.Theme && CL.Theme.iso('label', null)) || null;
  function lc(k, def) { return LBL && LBL[k] ? '=' + LBL[k] : def; }
  var imgs = {}, masks = {};
  function img(name) {
    var im = imgs[name];
    if (!im) { im = new Image(); im.decoding = 'async'; im.src = name === 'map' ? ISO.map : 'img/iso/' + name + '.webp'; imgs[name] = im; }
    return im;
  }
  function ok(im) { return im.complete && im.naturalWidth > 0; }
  /* маска попадания (битовая, из tools/v3_masks.py) — без getImageData, т.к. в WebView file:// холст «заражается» */
  function hitMask(name, u, v) {
    var s = SPR[name]; if (!s) return u >= 0 && u <= 1 && v >= 0 && v <= 1;
    var m = masks[name];
    if (!m) { var b = atob(s.m), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); m = masks[name] = a; }
    var x = Math.floor(u * s.mw), y = Math.floor(v * s.mh);
    if (x < 0 || y < 0 || x >= s.mw || y >= s.mh) return false;
    var k = y * s.mw + x; return (m[k >> 3] >> (7 - (k & 7))) & 1;
  }
  function preload() {
    var list = ['map', 'ruins', 'scaffold', 'orchard', 'garden', 'smith0', 'smith1', 'v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7'];
    D.BUILDINGS.forEach(function (b) { for (var t = 1; t <= 3; t++) list.push(b.id + '_' + t); });
    list.forEach(img);
  }
  function lerpPath(path, loop, u) {
    var segs = [], tot = 0, i, n = path.length;
    for (i = 0; i < n - 1 + (loop ? 1 : 0); i++) { var a = path[i], b = path[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); segs.push([a, b, l]); tot += l; }
    var d = u * tot;
    for (i = 0; i < segs.length; i++) { if (d <= segs[i][2] || i === segs.length - 1) { var s = segs[i], k = s[2] ? Math.min(1, d / s[2]) : 0; return [s[0][0] + (s[1][0] - s[0][0]) * k, s[0][1] + (s[1][1] - s[0][1]) * k, s[1][0] - s[0][0], tot]; } d -= segs[i][2]; }
    return [path[0][0], path[0][1], 1, tot];
  }

  function create(host, api) {
    preload();
    var cv = document.createElement('canvas'); cv.className = 'iso-cv'; cv.setAttribute('aria-label', 'Карта замка'); host.appendChild(cv);
    var ctx = cv.getContext('2d', { alpha: false });
    var W = 0, H = 0, dpr = 1, model = [], alive = true, raf = 0, last = 0, T = 0;
    var cam = { x: ISO.home[0], y: ISO.home[1], z: 1 }, inited = false, vel = { x: 0, y: 0 }, anim = null;
    var parts = [], press = {}, rects = [], emitT = {}, stats = { frames: 0, dts: [] };
    var fx = CL.IsoFx ? CL.IsoFx.create() : null, quality = 'high', autoLow = false, fpsWin = [], dirty = true, lastDraw = 0, onScreenT = 0;
    var lampGlow = (function () { var c = document.createElement('canvas'); c.width = c.height = 44; var g = c.getContext('2d'), gr = g.createRadialGradient(22, 22, 0, 22, 22, 22); gr.addColorStop(0, 'rgba(255,210,120,.55)'); gr.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, 44, 44); return c; })();
    var walkers = (ISO.walks || []).map(function (w, i) { return { w: w, u: w.ph || (i * 0.23) % 1, dir: 1 }; });

    function minZ() { var b = ISO.bounds; return Math.max(W / (b[2] - b[0]), H / (b[3] - b[1])); }
    function maxZ() { return Math.max(2.4, minZ() * 1.6); }
    function clamp() {
      var b = ISO.bounds; cam.z = Math.min(maxZ(), Math.max(minZ(), cam.z));
      var hw = W / 2 / cam.z, hh = H / 2 / cam.z;
      cam.x = b[2] - b[0] <= 2 * hw ? (b[0] + b[2]) / 2 : Math.min(b[2] - hw, Math.max(b[0] + hw, cam.x));
      cam.y = b[3] - b[1] <= 2 * hh ? (b[1] + b[3]) / 2 : Math.min(b[3] - hh, Math.max(b[1] + hh, cam.y));
    }
    function home() { cam.x = ISO.home[0]; cam.y = ISO.home[1]; cam.z = Math.max(minZ(), 0.95); clamp(); }
    function resize() {
      var r = host.getBoundingClientRect(), nd = Math.min(quality === 'high' ? 2 : 1.5, root.devicePixelRatio || 1); // экономный режим — меньше пикселей
      if (r.width < 2 || r.height < 2) return false;
      if (r.width !== W || r.height !== H || nd !== dpr) {
        W = r.width; H = r.height; dpr = nd;
        dirty = true; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
        if (!inited) { inited = true; home(); } else clamp();
      }
      return true;
    }
    function toWorld(sx, sy) { return [cam.x + (sx - W / 2) / cam.z, cam.y + (sy - H / 2) / cam.z]; }
    function toScreen(wx, wy) { return [(wx - cam.x) * cam.z + W / 2, (wy - cam.y) * cam.z + H / 2]; }

    /* ---------- отрисовка ---------- */
    function placeSprite(name, plot, scale) {
      var s = SPR[name]; if (!s) return null;
      var k = plot.w * (scale || 1.1) / s.dw;
      return { name: name, x: plot.x - s.ax * k, y: plot.y - s.ay * k, w: s.w * k, h: s.h * k, k: k };
    }
    function drawSpr(r, alpha) {
      var im = img(r.name); if (!ok(im)) return;
      if (alpha != null) ctx.globalAlpha = alpha;
      ctx.drawImage(im, r.x, r.y, r.w, r.h);
      if (alpha != null) ctx.globalAlpha = 1;
    }
    function diamond(p, grow) { var hw = p.w / 2 * (grow || 1), hh = p.w * 0.31 * (grow || 1); ctx.beginPath(); ctx.moveTo(p.x, p.y - hh); ctx.lineTo(p.x + hw, p.y); ctx.lineTo(p.x, p.y + hh); ctx.lineTo(p.x - hw, p.y); ctx.closePath(); }
    function puff(x, y, kind) {
      if (parts.length > 260) return;
      if (kind === 'smoke') parts.push({ x: x, y: y, vx: 2 + Math.random() * 3, vy: -9 - Math.random() * 4, r: 2.5, gr: 3.2, life: 0, max: 3.6, a: 0.42, c: '236,232,226' });
      else if (kind === 'dust') parts.push({ x: x, y: y, vx: (Math.random() - 0.5) * 10, vy: -4 - Math.random() * 6, r: 2, gr: 4.5, life: 0, max: 1.6, a: 0.5, c: '196,164,120' });
      else if (kind === 'spark') parts.push({ x: x, y: y, vx: (Math.random() - 0.5) * 40, vy: -20 - Math.random() * 20, r: 1.1, gr: -0.4, life: 0, max: 0.45, a: 1, c: '255,214,110', g: 60 });
    }
    function drawBuilding(m, now) {
      var p = ISO.plots[m.id]; if (!p) return;
      var name = (m.locked || m.lvl <= 0) ? 'ruins' : D.bldSprite(m.id, m.lvl);
      var pr = press[m.id], bump = pr ? Math.max(0, 1 - (T - pr) / 0.35) : 0;
      var r = placeSprite(name, p, 1.1 * (name === 'ruins' ? 0.95 : 1) * (1 + 0.05 * Math.sin(bump * Math.PI)));
      if (!r) return;
      if (m.can && !m.job && !m.locked) { // золотая подсветка участка: можно улучшить
        diamond(p, 1.02 + 0.03 * Math.sin(T * 3)); ctx.fillStyle = 'rgba(255,214,90,' + (0.18 + 0.12 * Math.sin(T * 3)).toFixed(3) + ')'; ctx.fill();
      }
      var vis = r.x < V.x1 && r.x + r.w > V.x0 && r.y < V.y1 && r.y + r.h > V.y0;
      if (vis) drawSpr(r, m.locked ? 0.82 : null);
      var hit = [r];
      if (m.job) {
        var sr = placeSprite('scaffold', p, m.lvl > 0 ? 0.9 : 0.86);
        if (sr) {
          if (m.lvl > 0) { sr.y -= r.h * 0.06; }
          if (vis) drawSpr(sr, 0.96); hit.push(sr);
        }
        if (m.job.active && vis) {
          var hw = p.w / 2, hh = p.w * 0.31, key = 'b_' + m.id;
          if ((emitT[key] || 0) < T) { emitT[key] = T + 0.09; var u = Math.random(), side = Math.random() < 0.5 ? -1 : 1; puff(p.x + side * hw * (1 - u), p.y + hh * u * 0.95, 'dust'); }
          // строители: один стучит молотком, другой ходит с доской вдоль фасада
          var hb = Math.abs(Math.sin(T * 6.5 + p.x)), bx = p.x - hw * 0.52, by = p.y + hh * 0.55;
          drawWalker('v0', bx, by, 1, 30, -0.18 + hb * 0.3);
          if (hb > 0.97 && (emitT['s_' + m.id] || 0) < T) { emitT['s_' + m.id] = T + 0.2; for (var q = 0; q < 4; q++) puff(bx + 9, by - 16, 'spark'); }
          var wu = (Math.sin(T * 0.7 + p.y) + 1) / 2;
          drawWalker('v1', p.x + hw * (0.15 + 0.45 * wu), p.y + hh * (0.85 - 0.45 * wu), Math.cos(T * 0.7 + p.y) > 0 ? -1 : 1, 28, Math.sin(T * 9) * 0.05, Math.abs(Math.sin(T * 9)) * 1.5);
        }
      }
      rects.push({ id: m.id, plot: p, r: hit });
    }
    function drawWalker(name, x, y, face, hpx, rot, bob) {
      var s = SPR[name], im = img(name); if (!s || !ok(im)) return;
      var h = hpx, w = s.w / s.h * h;
      ctx.save(); ctx.translate(x, y - (bob || 0)); if (rot) ctx.rotate(rot); if (face < 0) ctx.scale(-1, 1);
      ctx.drawImage(im, -w / 2, -h, w, h); ctx.restore();
    }
    var V = { x0: 0, x1: 1024, y0: 0, y1: 1024 };
    var FACE = { v0: 1, v1: 1, v2: 1, v3: -1, v4: 1, v5: 1, v6: 1, v7: 1 };
    function draw(now) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#f7f3e8'; ctx.fillRect(0, 0, cv.width, cv.height);
      var z = cam.z * dpr;
      ctx.setTransform(z, 0, 0, z, dpr * (W / 2 - cam.x * cam.z), dpr * (H / 2 - cam.y * cam.z));
      ctx.imageSmoothingEnabled = true; try { ctx.imageSmoothingQuality = 'high'; } catch (e) { }
      V = { x0: cam.x - W / 2 / cam.z, x1: cam.x + W / 2 / cam.z, y0: cam.y - H / 2 / cam.z, y1: cam.y + H / 2 / cam.z };
      var map = img('map'); if (ok(map)) ctx.drawImage(map, 0, 0, ISO.size, ISO.size);
      // вода: блики на пруду и реке
      var pd = ISO.pond; ctx.fillStyle = '#ffffff';
      for (var i = 0; i < 6; i++) { var a = T * 0.6 + i * 1.7; ctx.globalAlpha = 0.25 + 0.25 * Math.sin(T * 2 + i); ctx.fillRect(pd[0] + Math.cos(a) * pd[2] * 0.6 - 4, pd[1] + Math.sin(a * 1.3) * pd[3] * 0.5, 8, 1.4); }
      for (i = 0; i < 16; i++) { var pt = lerpPath(ISO.river, false, ((T * 0.018 + i / 16) % 1)); ctx.globalAlpha = 0.3 + 0.3 * Math.sin(T * 3 + i * 2); ctx.fillRect(pt[0] - 5 + (i % 3) * 6, pt[1] + ((i * 7) % 11) - 5, 10, 1.6); }
      ctx.globalAlpha = 1;
      if (fx) fx.drawGround(ctx, V);
      // сортировка по глубине (y)
      rects = [];
      var list = [];
      model.forEach(function (m) { var p = ISO.plots[m.id]; if (p) list.push({ y: p.y, b: m }); });
      (ISO.decor || []).forEach(function (d) { list.push({ y: d.y, d: d }); });
      walkers.forEach(function (w) {
        var p = lerpPath(w.w.path, w.w.loop, w.u); list.push({ y: p[1], wk: w, p: p });
      });
      if (fx) fx.depthItems(V, model).forEach(function (it) { list.push({ y: it.y, fx: it }); });
      list.sort(function (a, b) { return a.y - b.y; });
      list.forEach(function (it) {
        if (it.b) drawBuilding(it.b, now);
        else if (it.fx) fx.drawDepth(ctx, it.fx);
        else if (it.d) { var r = placeSprite(it.d.spr, it.d, 1.05); if (r) drawSpr(r); }
        else if (it.p[0] > V.x0 - 30 && it.p[0] < V.x1 + 30 && it.p[1] > V.y0 - 10 && it.p[1] < V.y1 + 40) { var w = it.wk, dx = it.p[2] * w.dir; drawWalker(w.w.spr, it.p[0], it.p[1], (dx < 0 ? -1 : 1) * FACE[w.w.spr], 24, Math.sin(T * 8 + w.u * 50) * 0.04, Math.abs(Math.sin(T * 8 + w.u * 50)) * 1.2); }
      });
      // дым из труб
      model.forEach(function (m) {
        if (m.locked || m.lvl <= 0) return;
        var name = D.bldSprite(m.id, m.lvl), ch = ((window.CL && CL.Theme && CL.Theme.iso('smoke', null)) || ISO.smoke)[name]; if (!ch) return;   // 0.7: трубы — у каждой темы свои
        var r = placeSprite(name, ISO.plots[m.id], 1.1);
        ch.forEach(function (c, j) { var key = name + j; if ((emitT[key] || 0) < T) { emitT[key] = T + 0.32 + Math.random() * 0.2; puff(r.x + r.w * c[0], r.y + r.h * c[1], 'smoke'); } });
      });
      parts.forEach(function (p) {
        var k = p.life / p.max, al = p.a * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
        ctx.globalAlpha = Math.max(0, al); ctx.fillStyle = 'rgb(' + p.c + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.3, p.r + p.gr * p.life), 0, 6.283); ctx.fill();
      });
      ctx.globalAlpha = 1;
      // фонари: тёплое мерцание
      ctx.globalCompositeOperation = 'lighter';
      ISO.lamps.forEach(function (l, j) {
        var f = 0.55 + 0.25 * Math.sin(T * 2.3 + j * 1.9) + 0.08 * Math.sin(T * 11 + j);
        ctx.globalAlpha = Math.min(1, f); ctx.drawImage(lampGlow, l[0] - 22, l[1] - 22, 44, 44);
      });
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      if (fx) fx.drawAir(ctx, V, cam);
      drawLabels(now);
    }
    function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    /* 0.9.2 v2: вывеска в духе советского ретрофутуризма (тема задаёт iso.label.sign = 'neon'): латунная рамка со скошенными углами,
       эмалевая плашка, объёмные буквы с неоновой подсветкой и красная звёздочка. Шрифт — LBL.signFont (OFL, с кириллицей). */
    var SFONT = (LBL && LBL.signFont) || LFONT;
    if (LBL && LBL.sign && document.fonts && document.fonts.load) try { document.fonts.load('16px ' + SFONT); document.fonts.load('600 14px ' + LFONT); } catch (e) {}
    function chamfer(x, y, w, h, c) { ctx.beginPath(); ctx.moveTo(x + c, y); ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c); ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h); ctx.lineTo(x, y + h - c); ctx.lineTo(x, y + c); ctx.closePath(); }
    function star5(cx, cy, r) { ctx.beginPath(); for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? r * 0.45 : r; ctx.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); } ctx.closePath(); }
    function neonSign(m, t, sub, s, fs, now) {
      var can = m.can && !m.job && !m.locked, txt = (m.locked ? m.name : t).toUpperCase(), F = fs + 1;
      ctx.font = F + 'px ' + SFONT; if ('letterSpacing' in ctx) ctx.letterSpacing = '0.5px';
      var tw = ctx.measureText(txt).width, w = tw + 34 + (can ? 18 : 0), h = F + 12, x = s[0] - w / 2, y = s[1], c = 5;
      var flick = m.locked ? 0 : 0.85 + 0.15 * Math.sin(now / 260 + (p0(m.id) * 7));
      ctx.save();
      ctx.shadowColor = '=rgba(0,0,0,.45)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
      var gb = ctx.createLinearGradient(0, y, 0, y + h); gb.addColorStop(0, '=#f3dc97'); gb.addColorStop(0.45, '=#c9a24a'); gb.addColorStop(1, '=#6e5220');
      chamfer(x - 2, y - 2, w + 4, h + 4, c + 1); ctx.fillStyle = gb; ctx.fill();
      ctx.shadowColor = '=rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      var gf = ctx.createLinearGradient(0, y, 0, y + h);
      if (m.locked) { gf.addColorStop(0, '=#3a4247'); gf.addColorStop(1, '=#1d2326'); } else { gf.addColorStop(0, '=#263b47'); gf.addColorStop(0.5, '=#16252e'); gf.addColorStop(1, '=#0d161c'); }
      chamfer(x, y, w, h, c); ctx.fillStyle = gf; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = m.locked ? '=rgba(160,170,170,.35)' : m.job ? '=rgba(124,196,255,.9)' : '=rgba(95,240,224,' + (0.55 * flick).toFixed(2) + ')'; chamfer(x + 2.5, y + 2.5, w - 5, h - 5, c - 1.5); ctx.stroke();
      ctx.fillStyle = '=rgba(255,255,255,.10)'; ctx.fillRect(x + c, y + 1.5, w - 2 * c, 1);
      star5(x + 12, y + h / 2, 5); ctx.fillStyle = m.locked ? '=#6d6f6f' : '=#e0372a'; ctx.fill(); ctx.lineWidth = 0.8; ctx.strokeStyle = '=#f3dc97'; ctx.stroke();
      var tx = x + 21 + tw / 2, ty = y + h / 2 + 1;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '=#4a3410'; ctx.fillText(txt, tx + 1, ty + 1.5);                       // объём: «выдавленный» латунный край
      if (m.locked) { ctx.fillStyle = '=#9aa7a8'; ctx.fillText(txt, tx, ty); }
      else {
        ctx.shadowColor = m.job ? '=rgba(124,196,255,.95)' : '=rgba(95,240,224,.95)'; ctx.shadowBlur = 9 * flick;
        ctx.fillStyle = m.job ? '=#dff1ff' : '=#eafffb'; ctx.fillText(txt, tx, ty); ctx.shadowBlur = 4 * flick; ctx.fillText(txt, tx, ty);
        ctx.shadowBlur = 0; ctx.shadowColor = '=rgba(0,0,0,0)';
      }
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      if (can) { ctx.beginPath(); ctx.arc(x + w - 13, y + h / 2, 7, 0, 6.283); ctx.fillStyle = '=#2f9e5a'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '=#f3dc97'; ctx.stroke(); ctx.fillStyle = '=#fff'; ctx.font = '900 9px sans-serif'; ctx.fillText('▲', x + w - 13, y + h / 2 + 0.5); }
      var yy = y + h + 5;
      if (m.job && m.job.active) {
        var k = Math.min(1, Math.max(0, (now - m.job.start) / Math.max(1, m.job.end - m.job.start))), bw = Math.max(64, w * 0.8);
        rr(s[0] - bw / 2, yy, bw, 7, 2); ctx.fillStyle = '=rgba(13,22,28,.8)'; ctx.fill();
        rr(s[0] - bw / 2 + 1, yy + 1, Math.max(5, (bw - 2) * k), 5, 2); ctx.fillStyle = '=#5ff0e0'; ctx.fill();
        sub = '🔨 → ' + m.job.to + ' · ' + api.fmtTime(m.job.end - now); yy += 10;
      }
      if (m.locked && !sub) sub = 'Откроется на ' + m.unlock + ' ур.';
      if (sub) {
        ctx.font = '600 ' + (fs - 1) + 'px ' + LFONT;
        var sw = ctx.measureText(sub).width + 14; chamfer(s[0] - sw / 2, yy, sw, fs + 4, 3); ctx.fillStyle = m.locked ? '=rgba(27,42,51,.88)' : '=rgba(198,42,31,.94)'; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = '=rgba(243,220,151,.8)'; ctx.stroke();
        ctx.fillStyle = '=#fff4dc'; ctx.fillText(sub, s[0], yy + (fs + 4) / 2 + 0.5);
      }
      ctx.restore();
    }
    function p0(id) { var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997; return h / 997; }
    function drawLabels(now) {
      if (window.__noIsoLabels) return;   // 0.7: для снимков-превью стилей
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      var fs = Math.round(Math.min(14, Math.max(11, 9 + cam.z * 3)));
      model.forEach(function (m) {
        var p = ISO.plots[m.id]; if (!p) return;
        var s = toScreen(p.x, p.y + p.w * 0.3); if (s[0] < -80 || s[0] > W + 80 || s[1] < -40 || s[1] > H + 60) return;
        var t = m.locked ? '🔒 ' + m.name : m.name + (m.lvl ? ' · ' + m.lvl : ''), sub = null;
        if (m.locked) sub = 'Откроется на ' + m.unlock + ' ур.';
        else if (m.job && !m.job.active) sub = 'в очереди → ' + m.job.to;
        else if (!m.job && m.lvl <= 0) sub = m.can ? 'Можно построить' : 'Не построено';
        if (LBL && LBL.sign === 'neon') { neonSign(m, t, sub, s, fs, now); return; }
        ctx.font = '800 ' + fs + 'px ' + LFONT;
        var w = ctx.measureText(t).width + 18 + (m.can && !m.job && !m.locked ? 18 : 0), h = fs + 10, x = s[0] - w / 2, y = s[1];
        rr(x, y, w, h, h / 2); ctx.fillStyle = m.locked ? lc('lockBg', 'rgba(70,58,46,.82)') : lc('bg', 'rgba(251,244,228,.94)'); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = m.job ? '#3f7fae' : m.can && !m.locked ? '#5aa04a' : '#d9a441'; ctx.stroke();
        ctx.fillStyle = m.locked ? lc('lockFg', '#fff3dc') : lc('fg', '#4a2f1c');
        if (LBL && LBL.outline) { ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = '=' + LBL.outline; ctx.strokeText(CL.Theme.tx ? CL.Theme.tx(t) : t, s[0] - (m.can && !m.job && !m.locked ? 9 : 0), y + h / 2 + 0.5); }
        ctx.fillText(t, s[0] - (m.can && !m.job && !m.locked ? 9 : 0), y + h / 2 + 0.5);
        if (m.can && !m.job && !m.locked) { ctx.beginPath(); ctx.arc(x + w - 13, y + h / 2, 7, 0, 6.283); ctx.fillStyle = '#5aa04a'; ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '900 9px sans-serif'; ctx.fillText('▲', x + w - 13, y + h / 2 + 0.5); }
        var yy = y + h + 3;
        if (m.job && m.job.active) {
          var k = Math.min(1, Math.max(0, (now - m.job.start) / Math.max(1, m.job.end - m.job.start))), bw = Math.max(64, w * 0.8);
          rr(s[0] - bw / 2, yy, bw, 7, 3.5); ctx.fillStyle = 'rgba(40,30,20,.55)'; ctx.fill();
          rr(s[0] - bw / 2 + 1, yy + 1, Math.max(5, (bw - 2) * k), 5, 2.5); ctx.fillStyle = '#7cc4ff'; ctx.fill();
          sub = '🔨 → ' + m.job.to + ' · ' + api.fmtTime(m.job.end - now); yy += 10;
        }
        if (sub) {
          ctx.font = '700 ' + (fs - 1) + 'px ' + LFONT;
          var sw = ctx.measureText(sub).width + 12; rr(s[0] - sw / 2, yy, sw, fs + 4, 6); ctx.fillStyle = lc('subBg', 'rgba(30,22,14,.6)'); ctx.fill();
          ctx.fillStyle = lc('subFg', '#fff6e2'); ctx.fillText(sub, s[0], yy + (fs + 4) / 2 + 0.5);
        }
      });
    }

    /* ---------- обновление ---------- */
    function effQuality() { var q = (api.quality && api.quality()) || 'high'; return q === 'high' && autoLow ? 'low' : q; }
    function update(dt) {
      var eq = effQuality(); if (fx && fx.quality() !== eq) fx.setQuality(eq); quality = eq;
      if (eq !== 'off') {
      T += dt;
      parts = parts.filter(function (p) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.g) p.vy += p.g * dt; return p.life < p.max; });
      walkers.forEach(function (w) {
        var len = lerpPath(w.w.path, w.w.loop, 0)[3] || 1, sp = 11 * (w.w.speed || 1) / len;
        w.u += sp * dt * w.dir;
        if (w.w.loop) w.u = (w.u + 1) % 1; else if (w.u > 1) { w.u = 1; w.dir = -1; } else if (w.u < 0) { w.u = 0; w.dir = 1; }
      });
      if (fx) fx.update(dt, { model: model });
      }
      if (anim) {
        var k = Math.min(1, (T - anim.t0) / anim.d), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        cam.x = anim.a.x + (anim.b.x - anim.a.x) * e; cam.y = anim.a.y + (anim.b.y - anim.a.y) * e; cam.z = anim.a.z + (anim.b.z - anim.a.z) * e;
        clamp(); dirty = true; if (k >= 1) anim = null;
      } else if (!drag && (Math.abs(vel.x) > 0.5 || Math.abs(vel.y) > 0.5)) { // инерция после броска
        cam.x -= vel.x * dt / cam.z; cam.y -= vel.y * dt / cam.z; vel.x *= Math.pow(0.04, dt); vel.y *= Math.pow(0.04, dt); clamp(); dirty = true;
      }
    }
    function frame(ts) {
      raf = 0; if (!alive) return;
      if (!cv.isConnected) { destroy(); return; }
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016; last = ts;
      if (stats.dts.length >= 240) stats.dts.shift(); stats.dts.push(dt); stats.frames++;
      if (resize() && !(api.paused && api.paused())) {
        update(dt);
        if (quality !== 'off' || dirty || ts - lastDraw > 1000) { draw(api.now()); dirty = false; lastDraw = ts; }
        // авто-экономия: если в «высоком» качестве 4 с подряд меньше 45 fps — переходим на «экономное»
        onScreenT += dt;
        if (quality === 'high' && onScreenT > 2.5 && !autoLow) { // окно 4 с по времени
          fpsWin.push(dt); var sum = 0; fpsWin.forEach(function (d) { sum += d; }); while (sum > 4.2 && fpsWin.length > 1) sum -= fpsWin.shift();
          if (sum >= 4 && fpsWin.length / sum < 45) { autoLow = true; if (api.onAutoLow) api.onAutoLow(); }
        }
      }
      raf = requestAnimationFrame(frame);
    }

    /* ---------- ввод: пан, щипок, колесо, тап ---------- */
    var ptrs = {}, drag = null, pinch = null;
    function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function hitTest(sx, sy) {
      var w = toWorld(sx, sy);
      for (var i = rects.length - 1; i >= 0; i--) {
        var it = rects[i];
        for (var j = it.r.length - 1; j >= 0; j--) { var r = it.r[j]; if (w[0] >= r.x && w[0] <= r.x + r.w && w[1] >= r.y && w[1] <= r.y + r.h && hitMask(r.name, (w[0] - r.x) / r.w, (w[1] - r.y) / r.h)) return it.id; }
      }
      for (i = rects.length - 1; i >= 0; i--) { var p = rects[i].plot; if (Math.abs(w[0] - p.x) / (p.w / 2) + Math.abs(w[1] - p.y) / (p.w * 0.31) <= 1) return rects[i].id; }
      return null;
    }
    function startDrag(id) { var p = ptrs[id]; drag = { id: id, sx: p[0], sy: p[1], cx: cam.x, cy: cam.y, moved: false, t: performance.now(), lx: p[0], ly: p[1], lt: performance.now() }; vel.x = vel.y = 0; }
    function startPinch() {
      var ids = Object.keys(ptrs), a = ptrs[ids[0]], b = ptrs[ids[1]];
      var mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      pinch = { d: Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1])), z: cam.z, w: toWorld(mid[0], mid[1]) }; drag = null;
    }
    function onDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try { cv.setPointerCapture(e.pointerId); } catch (er) { }
      ptrs[e.pointerId] = pos(e); anim = null;
      var n = Object.keys(ptrs).length;
      if (n === 1) startDrag(e.pointerId); else if (n === 2) startPinch();
      e.preventDefault();
    }
    function onMove(e) {
      if (!ptrs[e.pointerId]) {
        if (e.pointerType === 'mouse') cv.style.cursor = hitTest.apply(null, pos(e)) ? 'pointer' : 'grab';
        return;
      }
      ptrs[e.pointerId] = pos(e);
      if (pinch && Object.keys(ptrs).length >= 2) {
        var ids = Object.keys(ptrs), a = ptrs[ids[0]], b = ptrs[ids[1]], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        cam.z = pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d; clamp();
        cam.x = pinch.w[0] - (mid[0] - W / 2) / cam.z; cam.y = pinch.w[1] - (mid[1] - H / 2) / cam.z; clamp(); dirty = true;
      } else if (drag && drag.id === e.pointerId) {
        var p = ptrs[e.pointerId], dx = p[0] - drag.sx, dy = p[1] - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) > 7) drag.moved = true;
        if (drag.moved) {
          cam.x = drag.cx - dx / cam.z; cam.y = drag.cy - dy / cam.z; clamp(); dirty = true;
          var t = performance.now(), dtt = Math.max(1, t - drag.lt);
          vel.x = 0.6 * vel.x + 0.4 * (p[0] - drag.lx) / dtt * 1000; vel.y = 0.6 * vel.y + 0.4 * (p[1] - drag.ly) / dtt * 1000;
          drag.lx = p[0]; drag.ly = p[1]; drag.lt = t;
          if (e.pointerType === 'mouse') cv.style.cursor = 'grabbing';
        }
      }
      e.preventDefault();
    }
    function onUp(e) {
      if (!ptrs[e.pointerId]) return;
      var wasDrag = drag && drag.id === e.pointerId ? drag : null;
      delete ptrs[e.pointerId];
      var n = Object.keys(ptrs).length;
      if (pinch) { if (n < 2) { pinch = null; if (n === 1) startDrag(Object.keys(ptrs)[0]); } vel.x = vel.y = 0; return; }
      drag = null;
      if (wasDrag) {
        if (performance.now() - wasDrag.lt > 90) { vel.x = vel.y = 0; }
        if (!wasDrag.moved && e.type === 'pointerup') {
          var p = pos(e), id = hitTest(p[0], p[1]);
          if (id) { press[id] = T; api.onTap(id); }
        }
      }
      if (e.pointerType === 'mouse') cv.style.cursor = 'grab';
    }
    function onWheel(e) {
      e.preventDefault(); anim = null;
      var p = pos(e), w = toWorld(p[0], p[1]), dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      cam.z *= Math.exp(-dy * 0.0016); clamp();
      cam.x = w[0] - (p[0] - W / 2) / cam.z; cam.y = w[1] - (p[1] - H / 2) / cam.z; clamp(); dirty = true;
    }
    function noGesture(e) { e.preventDefault(); }
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);
    cv.addEventListener('lostpointercapture', onUp);
    cv.addEventListener('wheel', onWheel, { passive: false });
    cv.addEventListener('gesturestart', noGesture);
    cv.addEventListener('contextmenu', noGesture);
    cv.style.cursor = 'grab';

    function destroy() { alive = false; if (raf) cancelAnimationFrame(raf); raf = 0; if (cv.parentNode) cv.parentNode.removeChild(cv); }
    raf = requestAnimationFrame(frame);
    var self = {
      setModel: function (m) { model = m || []; dirty = true; },
      fx: function () { return fx; },
      quality: function () { return quality; },
      autoLow: function () { return autoLow; },
      alive: function () { return alive && cv.isConnected; },
      destroy: destroy,
      view: function () { return { x: cam.x, y: cam.y, z: cam.z, minZ: minZ(), maxZ: maxZ(), W: W, H: H }; },
      setView: function (v, ms) {
        var b = { x: v.x != null ? v.x : cam.x, y: v.y != null ? v.y : cam.y, z: v.z != null ? v.z : cam.z };
        if (ms) { anim = { a: { x: cam.x, y: cam.y, z: cam.z }, b: b, t0: T, d: ms / 1000 }; }
        else { cam.x = b.x; cam.y = b.y; cam.z = b.z; clamp(); } dirty = true;
      },
      zoomBy: function (f) { var c = { x: cam.x, y: cam.y, z: cam.z }; cam.z *= f; clamp(); var z2 = cam.z; cam.z = c.z; self.setView({ z: z2 }, 220); },
      home: function () { var c = { x: cam.x, y: cam.y, z: cam.z }; home(); var h = { x: cam.x, y: cam.y, z: cam.z }; cam.x = c.x; cam.y = c.y; cam.z = c.z; self.setView(h, 400); },
      focus: function (id, z) { var p = ISO.plots[id]; if (p) self.setView({ x: p.x, y: p.y - p.w * 0.2, z: z || Math.max(cam.z, 1.4) }, 450); },
      /* экранная точка центра спрайта постройки (для тестов/подсказок) */
      screenOf: function (id) { var p = ISO.plots[id]; if (!p) return null; var s = toScreen(p.x, p.y - p.w * 0.12); var r = cv.getBoundingClientRect(); return { x: s[0] + r.left, y: s[1] + r.top, inView: s[0] > 0 && s[0] < W && s[1] > 0 && s[1] < H }; },
      hitTest: function (cx, cy) { var r = cv.getBoundingClientRect(); return hitTest(cx - r.left, cy - r.top); },
      fps: function () { var a = stats.dts.slice(-120); if (!a.length) return 0; var s = 0; a.forEach(function (d) { s += d; }); return a.length / s; },
      frames: function () { return stats.frames; },
      canvas: cv
    };
    return self;
  }
  CL.Iso = { create: create, preload: preload };
})(typeof globalThis !== 'undefined' ? globalThis : this);
