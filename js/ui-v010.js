/* 0.10 — интерфейс «Новых земель»: земли и переезд, турнир, напарник, летопись, питомцы, оправы, сводка набегов. */
(function () {
  'use strict';
  var CL = window.CL, D = CL.Data, E = CL.Engine, W = CL.V010, U = window.CLUI; if (!U || !W) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function st() { return U.state; }
  function t() { return Math.max(U.now(), st().time.high); }
  function timer(end) { return '<span class="timer" data-end="' + end + '">' + U.fmtTime(end - U.now()) + '</span>'; }
  function pills(rw) { return U.rewardPills(rw); }
  function ok(r) { if (!r.ok) { U.toast(r.reason || 'Пока нельзя'); U.S.error && U.S.error(); return false; } return true; }
  var A = U.ACT, esc = U.esc;

  /* ---------- вид: земля и оправа ---------- */
  function applyLook() {
    var s = st(), app = $('#app'); if (!s || !app) return;
    var n = s.land ? s.land.n : 1;
    for (var i = 1; i <= D.LANDS.length; i++) app.classList.toggle('land-' + i, i === n);
    var f = s.cos && s.cos.on && D.FRAME_BY_ID[s.cos.on];
    app.style.setProperty('--frame', f ? f.c : 'transparent'); app.classList.toggle('has-frame', !!f);
    var top = $('#isoHud .iso-top');
    if (top && !$('#landBar')) { var b = document.createElement('button'); b.id = 'landBar'; b.className = 'landbar'; b.dataset.act = 'v10lands'; top.appendChild(b); }
    var lb = $('#landBar'); if (lb) { var L = W.land(s), p = W.landProgress(s), c = W.canMove(s); lb.innerHTML = '<span class="lb-i">' + L.ico + '</span><span class="lb-t"><b>' + L.name + '</b><small>Земля ' + L.n + ' из ' + D.LANDS.length + ' · на максимуме ' + p.maxed + '/' + p.total + '</small></span>' + (c.ok ? '<span class="pill lb-go">В путь ▸</span>' : ''); }
  }
  new MutationObserver(function () { if ($('#isoHud .iso-top') && !$('#landBar')) applyLook(); }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(applyLook, 2000); setTimeout(applyLook, 300);

  /* ---------- земли ---------- */
  function landsHTML() {
    var s = st(), c = W.canMove(s), n = s.land.n, done = s.land.done.length;
    var h = '<p class="small">Когда все постройки земли достроены до ' + D.BLD_MAX + ' уровня, можно переехать дальше. Постройки и монеты остаются на старой земле; карты, навыки, питомцы, сундуки и уровень — с вами. ' +
      'За каждую обжитую землю навсегда: <b>+' + Math.round(D.LAND_BONUS.coins * 100) + '% монет, +' + Math.round(D.LAND_BONUS.xp * 100) + '% опыта, +' + D.LAND_BONUS.energy + ' к запасу энергии</b>.</p>' +
      (done ? '<p class="small ok">Сейчас бонус земель: +' + Math.round(D.LAND_BONUS.coins * 100 * done) + '% монет, +' + Math.round(D.LAND_BONUS.xp * 100 * done) + '% опыта, +' + D.LAND_BONUS.energy * done + ' энергии.</p>' : '');
    D.LANDS.forEach(function (L) {
      var state = L.n < n ? '✓ обжита' : L.n === n ? 'вы здесь' : L.n === n + 1 ? (c.ok ? 'можно переехать' : c.reason) : 'нужен ' + L.req + ' уровень';
      h += '<div class="card land-card' + (L.n === n ? ' cur' : '') + '"><div class="row"><div class="land-ico">' + L.ico + '</div><div class="grow"><b>' + L.name + '</b><div class="small muted">' + L.text + '</div>' +
        '<div class="small">' + state + (L.costMul > 1 ? ' · стройка ×' + U.fmtK(L.costMul) : '') + '</div></div>' +
        (L.n === n + 1 && c.ok ? '<button class="btn sm green" data-act="v10move">В путь</button>' : '') + '</div></div>';
    });
    return h;
  }
  A.v10lands = function () { U.closeAll(); U.openSheet('Земли Вальдмора', landsHTML); };
  A.v10move = function () {
    var c = W.canMove(st()); if (!ok(c)) return;
    U.dialog('<h2>' + c.next.ico + ' ' + c.next.name + '</h2><p>' + c.next.text + '</p><p class="small">Постройки начнутся заново, монеты останутся на старой земле (в путь — дорожный кошель). Карты, навыки, питомцы, уровень и сундуки — с вами. Бонус за обжитую землю — навсегда.</p>',
      [{ t: 'Отправиться', act: 'v10move2', cls: 'green' }, { t: 'Позже', act: 'close', cls: 'sec' }]);
  };
  A.v10move2 = function () {
    var r = W.move(st(), U.now()); if (!ok(r)) return;
    U.saveNow(); U.closeAll(); U.go('castle'); applyLook();
    U.dialog('<div class="land-big">' + r.land.ico + '</div><h2>' + r.land.name + '</h2><p>Добро пожаловать на новую землю! Бонус обжитых земель вырос, а в «Оправах» появилась ' + (D.FRAME_BY_ID[r.frame] ? '«' + D.FRAME_BY_ID[r.frame].name + '»' : 'новая оправа') + '.</p>', [{ t: 'Строить!', act: 'close', cls: 'green' }]);
    U.refreshAll();
  };

  /* ---------- турнир ---------- */
  function tourCard() {
    var s = st(), T = W.tour(s, t()), b = W.tourBoard(s, t()), top = b.rows.slice(0, 3), me = b.rows[b.place - 1];
    var prize = W.tourPrize(b.place);
    var h = '<div class="card v10card" id="tourCard"><div class="row"><div class="v10ico">🏆</div><div class="grow"><b>Турнир соседей</b><div class="small">Очки: ставка за вращение, ×5 за три в ряд, атаки. Финиш через ' + timer(b.end) + '</div></div></div>';
    if (T.prev) h += '<div class="v10claim">Прошлый турнир: <b>' + T.prev.place + ' место</b> ' + (W.tourPrize(T.prev.place) ? pills(W.tourPrize(T.prev.place)) : '') + ' <button class="btn sm green" data-act="v10tourClaim">Забрать</button></div>';
    h += '<ol class="tour-mini">' + top.map(function (r) { return '<li' + (r.me ? ' class="me"' : '') + '><span>' + U.esc(r.name) + '</span><b>' + U.fmt(r.pts) + '</b></li>'; }).join('') + '</ol>';
    if (b.place > 3) h += '<div class="tour-me">' + b.place + '. Вы — <b>' + U.fmt(me.pts) + '</b></div>';
    h += '<div class="small">Сейчас награда: ' + (prize ? pills(prize) : '—') + '</div><div style="height:6px"></div><button class="btn wide sec" data-act="v10tour">Вся таблица</button></div>';
    return h;
  }
  A.v10tour = function () {
    U.closeAll(); U.openSheet('Турнир соседей', function () {
      var b = W.tourBoard(st(), t());
      return '<p class="small">Финиш через ' + timer(b.end) + '. Награды: 1 место — ' + pills(D.TOUR.prizes[0].rw) + '; 2–3 — ' + pills(D.TOUR.prizes[1].rw) + '; 4–10 — ' + pills(D.TOUR.prizes[2].rw) + '.</p><ol class="tour-full">' +
        b.rows.map(function (r) { return '<li' + (r.me ? ' class="me"' : '') + '><span>' + U.esc(r.name) + '</span><b>' + U.fmt(r.pts) + '</b></li>'; }).join('') + '</ol>';
    });
  };
  A.v10tourClaim = function () { var r = W.tourClaim(st(), U.rng, U.now()); if (!r.ok) return; if (r.reward) U.showReward('Турнир: ' + r.place + ' место', r.res); U.save(); U.refreshAll(); };

  /* ---------- напарник ---------- */
  function partnerCard() {
    var s = st(), I = W.partner(s, t()), P = I.P, ch = D.CHARS[P.who] || D.CHARS.karr;
    if (!I.w.on) return '<div class="card v10card"><div class="row"><img class="v10port" src="' + ch.img + '" alt=""><div class="grow"><b>Общее дело с жителем</b><div class="small muted">Следующее начнётся через ' + timer(I.w.next) + '</div></div></div></div>';
    var miles = D.PARTNER.miles.map(function (m, i) { return '<span class="pill' + (i < P.got ? ' ok' : '') + '">' + Math.round(m.p * 100) + '% ' + pills(m.rw) + '</span>'; }).join(' ');
    var can = P.got < D.PARTNER.miles.length && I.frac >= D.PARTNER.miles[P.got].p;
    return '<div class="card v10card" id="partnerCard"><div class="row"><img class="v10port" src="' + ch.img + '" alt=""><div class="grow"><b>' + P.goal + ' · вместе с ' + ch.name + '</b><div class="small">Каждая единица ставки — вклад. ' + ch.name + ' тоже работает, пока вы не в игре. Ещё ' + timer(I.w.end) + '</div></div></div>' +
      U.bar(I.total, P.need) + '<div class="small">Вы: <b>' + U.fmt(P.pts) + '</b> · ' + ch.name + ': <b>' + U.fmt(I.mate) + '</b> · цель ' + U.fmt(P.need) + '</div><div class="v10miles">' + miles + '</div>' +
      (can ? '<button class="btn wide green" data-act="v10partnerClaim">Забрать награду</button>' : '') + '</div>';
  }
  A.v10partnerClaim = function () { var r = W.partnerClaim(st(), U.rng, U.now()); if (!r.ok) return; r.got.forEach(function (g) { U.showReward('Общее дело', g.res); }); U.save(); U.refreshAll(); };

  /* ---------- летопись ---------- */
  function albumCard() {
    var s = st(), Al = W.album(s, t()), done = Object.keys(Al.pages).length;
    return '<div class="card v10card"><div class="row"><div class="v10ico">📖</div><div class="grow"><b>Летопись сезона</b><div class="small">Страниц: ' + done + ' / ' + Al.cols.length + ' · ⭐ ' + Al.stars + ' · до конца ' + timer(W.seasonEnd(t())) + '</div></div><button class="btn sm" data-act="v10album">Открыть</button></div></div>';
  }
  function albumHTML() {
    var s = st(), Al = W.album(s, t());
    var h = '<p class="small">Карты этих коллекций, полученные в этом сезоне, вклеиваются в летопись. Повтор — звёзды ⭐ (обычная 1, редкая 2, эпическая 4, легендарная 8). Полная страница — ' + pills(D.ALBUM.page) + ', вся летопись — ' + pills(D.ALBUM.full) + ' и «Оправа летописца».</p>';
    Al.cols.forEach(function (id) {
      var c = D.COL_BY_ID[id], p = W.pageCount(Al, id), claimed = Al.pages[id];
      h += '<div class="card"><div class="row"><b class="grow">' + c.name + '</b><span class="pill">' + p.got + '/' + p.n + '</span>' + (claimed ? '<span class="ok">✓</span>' : p.got >= p.n ? '<button class="btn sm green" data-act="v10page" data-id="' + id + '">Забрать</button>' : '') + '</div><div class="alb-row">' +
        c.cards.map(function (k) { return '<img class="alb' + (Al.got[k.id] ? '' : ' miss') + '" src="' + k.img + '" alt="' + U.esc(k.name) + '" title="' + U.esc(k.name) + '">'; }).join('') + '</div></div>';
    });
    h += '<h3>Лавка звёзд · ⭐ ' + Al.stars + '</h3>' + D.ALBUM.shop.map(function (it) { return '<div class="card row"><div class="grow">' + D.CHESTS[it.chest].name + '</div><button class="btn sm' + (Al.stars >= it.stars ? '' : ' dis') + '" data-act="v10star" data-id="' + it.id + '">⭐ ' + it.stars + '</button></div>'; }).join('');
    return h;
  }
  A.v10album = function () { U.closeAll(); U.openSheet('Летопись сезона', albumHTML); };
  A.v10page = function (d) { var r = W.pageClaim(st(), d.id, U.rng, U.now()); if (!ok(r)) return; U.showReward('Страница летописи', r.res); if (r.full) U.toast('Летопись заполнена! Новая оправа — в профиле'); U.save(); U.refreshSheet(); U.updateTop(); };
  A.v10star = function (d) { var r = W.starBuy(st(), d.id, U.now()); if (!ok(r)) return; U.toast('Сундук — в слоте сундуков'); U.save(); U.refreshSheet(); };

  /* ---------- питомцы ---------- */
  function petsCard() {
    var s = st(); return '<div class="card v10card"><div class="row"><div class="v10ico">🐾</div><div class="grow"><b>Питомцы</b><div class="small">Приручено ' + W.petCount(s) + ' из ' + D.PETS.length + '. Кормите урожаем или монетами — растут уровни.</div></div><button class="btn sm" data-act="v10pets">Открыть</button></div></div>';
  }
  function petsHTML() {
    var s = st();
    return D.PETS.map(function (p) {
      var has = W.petHas(s, p.id), l = W.petLvl(s, p.id), c = has ? W.feedCost(s, p.id) : null, max = l >= D.PET_MAX;
      return '<div class="card pet-card' + (has ? '' : ' locked') + '"><div class="row"><img class="petimg" src="' + p.img + '" alt=""><div class="grow"><b>' + p.name + '</b> <span class="pill">' + p.role + '</span>' +
        '<div class="small">' + (has ? 'Уровень ' + l + ' из ' + D.PET_MAX + ' · ' + p.eff : 'Как приручить: ' + p.how) + '</div></div></div>' +
        (has && !max ? '<div class="row" style="gap:6px;margin-top:6px"><button class="btn sm grow' + ((s.farm && s.farm.crops >= c.crops) ? '' : ' dis') + '" data-act="v10feed" data-id="' + p.id + '" data-how="crops">' + D.FARM.crop.ico + ' ' + c.crops + '</button>' +
          '<button class="btn sm grow' + (s.coins >= c.coins ? '' : ' dis') + '" data-act="v10feed" data-id="' + p.id + '" data-how="coins"><img src="' + U.IC.coin + '" alt="">' + U.fmtK(c.coins) + '</button></div>' : '') + '</div>';
    }).join('');
  }
  A.v10pets = function () { U.closeAll(); U.openSheet('Питомцы', petsHTML); };
  A.v10feed = function (d) { var r = W.feed(st(), d.id, d.how, U.now()); if (!ok(r)) return; U.toast(D.PET_BY_ID[d.id].name + ': уровень ' + r.lvl + '!', D.PET_BY_ID[d.id].img); U.save(); U.refreshSheet(); U.updateTop(); };

  /* ---------- экран событий ---------- */
  if (window.CLF && CLF.eventsHTML) {
    var _ev = CLF.eventsHTML;
    CLF.eventsHTML = function () { return tourCard() + partnerCard() + albumCard() + petsCard() + _ev.apply(this, arguments); };
  }

  /* ---------- оправы (профиль) ---------- */
  var _prof = A.profile;
  A.profile = function () {
    _prof.apply(this, arguments);
    var dl = document.querySelectorAll('.dialog'), d = dl[dl.length - 1]; if (!d) return;
    var b = document.createElement('button'); b.className = 'btn wide'; b.dataset.act = 'v10frames'; b.textContent = '🖼 Оправы портрета (' + st().cos.frames.length + ')';
    var last = d.lastElementChild; d.insertBefore(b, last);
  };
  A.v10frames = function () {
    U.closeAll(); U.openSheet('Оправы', function () {
      var s = st();
      return '<p class="small">Оправа вокруг значка уровня. Открываются на 30, 35, 40… уровнях, за летопись и за новые земли.</p><div class="frames">' +
        '<button class="frame-b' + (!s.cos.on ? ' on' : '') + '" data-act="v10frame" data-id=""><i style="--c:transparent"></i>Без оправы</button>' +
        D.FRAMES.map(function (f) { var has = s.cos.frames.indexOf(f.id) >= 0; return '<button class="frame-b' + (s.cos.on === f.id ? ' on' : '') + (has ? '' : ' dis') + '" data-act="v10frame" data-id="' + f.id + '"><i style="--c:' + f.c + '"></i>' + f.name + (has ? '' : '<small>' + (f.lvl ? f.lvl + ' ур.' : 'закрыта') + '</small>') + '</button>'; }).join('') + '</div>';
    });
  };
  A.v10frame = function (d) { if (!W.setFrame(st(), d.id)) { U.toast('Эта оправа ещё закрыта'); return; } U.save(); applyLook(); U.refreshSheet(); };

  /* ---------- сводка набегов «пока вас не было» ---------- */
  function raidSummary() {
    var s = st(); if (!s || !s.v10) return;
    var list = W.unseenRaids(s); if (!list.length) return;
    s.v10.raidSeen = s.raid.seq; U.save();
    var lost = 0, dmg = 0; list.forEach(function (e) { lost += e.coins || 0; if (e.dmg) dmg++; });
    var rv = list.filter(function (e) { return !e.blocked && !e.revenged; })[0];
    var rows = list.slice(0, 4).map(function (e) { var R = D.RIVAL_BY_ID[e.rival] || { name: 'Сосед' }; return '<li>' + U.esc(R.name || R.village || 'Сосед') + ': ' + (e.blocked ? 'щит выдержал 🛡' : e.steal ? 'унёс ' + U.fmt(e.coins) + ' монет' : 'повредил постройку 🔨') + '</li>'; }).join('');
    U.enqueue(function () {
      var m = U.dialog('<h2>Пока вас не было</h2><ul class="small" style="text-align:left">' + rows + '</ul>' + (dmg ? '<p class="small">Повреждённые постройки можно починить в Замке.</p>' : ''),
        (rv ? [{ t: '⚔️ Отомстить', act: 'rAttack', cls: 'green', data: 'data-id="' + rv.rival + '" data-rev="' + rv.id + '"' }] : []).concat([{ t: 'Понятно', act: 'close', cls: 'sec' }]));
      m.onClose = U.dequeue;
    });
  }
  setTimeout(function () { if (!(CL.Eula && CL.Eula.el && CL.Eula.el())) raidSummary(); }, 4500);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(raidSummary, 1500); });

  /* ---------- события тика и вращения ---------- */
  var lvq = [], lvT = null;
  function flushLv() {
    var q = lvq; lvq = []; if (!q.length) return;
    var fr = q.some(function (e) { return e.frame; }) ? ' · новая оправа — в профиле!' : '';
    if (q.length === 1) U.toast('Награда за ' + q[0].level + ' уровень: ' + pills(q[0].reward) + fr, null, { ms: 3200 });
    else U.toast('Награды за уровни ' + q[0].level + '–' + q[q.length - 1].level + ' получены' + fr, null, { ms: 3200 });
  }
  function onEv(ev) {
    if (ev.type === 'lvlReward') { lvq.push(ev); clearTimeout(lvT); lvT = setTimeout(flushLv, 250); }
    else if (ev.type === 'petNew') { var p = D.PET_BY_ID[ev.id]; U.enqueue(function () { var m = U.dialog('<img src="' + p.img + '" style="width:120px;border-radius:16px"><h2>' + p.name + '</h2><p>Новый питомец! Роль: <b>' + p.role + '</b> — ' + p.eff + '.</p>', [{ t: 'Ура!', act: 'close', cls: 'green' }]); m.onClose = U.dequeue; }); }
    else if (ev.type === 'tourEnd') U.toast('Турнир окончен: ' + ev.place + ' место. Награда — на экране «Событие»', null, { ms: 4000 });
    else if (ev.type === 'landReady') U.toast('Замок достроен! Новые земли ждут — Замок → Земли', null, { ms: 5000 });
    else if (ev.type === 'golemShield') U.toast('Голем Валун принёс купол 🛡', D.PET_BY_ID.golem.img);
  }
  if (window.CLF) { var _te = CLF.onTickEvent; CLF.onTickEvent = function (ev) { if (_te) _te.apply(this, arguments); onEv(ev); }; }
  if (window.CLT && CLT.afterSpin) { var _as = CLT.afterSpin; CLT.afterSpin = function (r) { _as.apply(this, arguments); if (r && r.v10ev) r.v10ev.forEach(onEv); }; }

  /* ---------- 0.10.1: обновление APK (Android) ---------- */
  function vnum(v) { var m = /(\d+)\.(\d+)\.(\d+)/.exec(String(v || '')); return m ? (+m[1]) * 1e6 + (+m[2]) * 1e3 + (+m[3]) : 0; }
  var isApp = !!window.AndroidBridge, upd = null;
  function openApk() { try { if (window.AndroidBridge && AndroidBridge.openUrl) AndroidBridge.openUrl(D.APK_URL); else window.open(D.APK_URL, '_blank'); } catch (e) { } }
  A.v10apk = function () { openApk(); };
  function checkApk(manual) {
    if (!isApp || !window.fetch) return;
    var last = +(localStorage.getItem('cl.apkChk') || 0);
    if (!manual && Date.now() - last < 12 * 3600 * 1000) { try { upd = JSON.parse(localStorage.getItem('cl.apkNew') || 'null'); } catch (e) { } return; }
    fetch(D.RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.tag_name) return;
      localStorage.setItem('cl.apkChk', Date.now());
      var cur = vnum((window.AndroidBridge && AndroidBridge.appVersion && AndroidBridge.appVersion()) || D.APP_VERSION);
      upd = vnum(j.tag_name) > cur ? { v: String(j.tag_name).replace(/^v/, '') } : null;
      localStorage.setItem('cl.apkNew', JSON.stringify(upd));
      if (upd) U.toast('📱 Доступно обновление ' + esc(upd.v) + ' — Настройки → «Скачать»', null, { ms: 6000 });
    }).catch(function () { });
  }
  if (isApp) setTimeout(checkApk, 7000);
  if (window.CLPlatform) {
    var _sh = CLPlatform.settingsHTML;
    CLPlatform.settingsHTML = function () {
      var h = _sh ? _sh.apply(this, arguments) : '';
      if (isApp) h += '<div class="pf-note' + (upd ? ' warn' : '') + '"><b>📱 Приложение ' + esc(D.APP_VERSION) + '</b><br>' +
        (upd ? 'Доступно обновление ' + esc(upd.v) + '.' : 'Установлена последняя известная версия.') +
        '<br><button class="btn sm" data-act="v10apk">' + (upd ? 'Доступно обновление — скачать' : 'Скачать APK') + '</button></div>';
      else if (!/iPhone|iPad|iPod/.test(navigator.userAgent)) h += '<p class="small muted">Android: <a href="' + D.APK_URL + '" target="_blank" rel="noopener">скачать APK (всегда новейший)</a></p>';
      return h;
    };
  }
  window.CLV10 = { applyLook: applyLook, raidSummary: raidSummary };
})();
