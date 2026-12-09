/* 0.9.6 — интерфейс: набег на деревню соседа (4 ямы, 3 лопаты, выбор цели), валюта события, поле 12×12,
   цепочка заданий питомца, ферма 3×3 (лунки / всходы / урожай) с питомцем-помощником. */
(function () {
  'use strict';
  var CL = window.CL, D = CL.Data, E = CL.Engine, X = CL.Extra, T = CL.V08, V = CL.V096, U = window.CLUI; if (!U || !V) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function st() { return U.state; }
  function t() { return Math.max(U.now(), st().time.high); }
  function timer(end) { return '<span class="timer" data-end="' + end + '">' + U.fmtTime(end - U.now()) + '</span>'; }
  function evc() { var ce = E.currentEvent(U.now()); return { ce: ce, info: V.evcInfo(ce.ev.id), s: V.ensureEvent(st(), t()) }; }
  var F = window.CLF = {};

  /* ---------- экран удачи: счётчик валюты события ---------- */
  F.slotPill = function () { var e = evc(); return '<span class="pill evc" id="evcPill">' + e.info.ico + ' ' + e.s.n + '</span>'; };
  if (window.CLT && CLT.afterSpin) {
    var _after = CLT.afterSpin;
    CLT.afterSpin = function (r, onSlot) {
      _after.apply(this, arguments);
      var p = $('#evcPill'); if (p) { var e = evc(); p.textContent = e.info.ico + ' ' + e.s.n; if (r.evc) { p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); U.toast('+' + r.evc + ' ' + e.info.ico + ' ' + e.info.name, null, { ms: 1600 }); } }
    };
  }

  /* ---------- экран событий: валюта, поле, задания питомца ---------- */
  F.eventsHTML = function () {
    var e = evc(), g = e.s.grid, N = D.EGRID.n * D.EGRID.n, op = V.gridOpenCount(g), s = st(), h = '';
    h += '<div class="card evcard" id="egridCard"><div class="row"><div class="evico">' + e.info.ico + '</div><div class="grow"><b>' + e.info.name + ': ' + e.s.n + '</b>' +
      '<div class="small">Валюта этого праздника. Падает с барабанов медленно (≈' + Math.round(D.EVCUR.perEnergy * 100) + '% вращений на ×1, выше ставка — чаще), +' + D.EVCUR.triple + ' за три символа события, +' + D.EVCUR.perStage + ' за этап шкалы. Остаток в конце праздника станет энергией (×' + D.EVCUR.leftoverEnergy + ').</div></div></div>' +
      '<div style="height:8px"></div><div class="row"><div class="grow small">Поле 12×12 №' + (g.lvl || 1) + ': открыто <b>' + op + ' / ' + N + '</b>' + U.bar(op, N) + '</div></div>' +
      '<div style="height:8px"></div><button class="btn wide" data-act="egridOpen">Открыть поле 12×12 · клетка = 1 ' + e.info.ico + '</button></div>';
    h += F.petqHTML();
    return h;
  };
  F.petqHTML = function () {
    var s = st(), steps = D.PET_CHAIN, k = s.petq.k, h = '<div class="card petq" id="petqCard"><div class="row"><img class="petimg" src="' + D.PET.img + '" alt=""><div class="grow"><b>Задания питомца</b><div class="small">' +
      (s.pet.has ? D.PET.name + ' уже живёт на ферме и работает сам.' : s.level < D.PET.unlock ? 'Откроются на ' + D.PET.unlock + ' уровне.' : 'Пройдите цепочку — и ' + D.PET.name + ' поселится на ферме: сам сеет, поливает и собирает урожай.') + '</div></div></div>';
    steps.forEach(function (sp, i) {
      var done = s.pet.has || i < k, cur = !s.pet.has && i === k && s.level >= D.PET.unlock, pr = cur ? V.petProgress(s) : done ? sp.obj.t : 0;
      h += '<div class="ms ' + (done ? 'done' : cur ? 'cur' : '') + '"><span class="pts">' + (i + 1) + '</span><div class="grow small"><b>' + sp.t + '</b> · ' + pr + ' / ' + sp.obj.t +
        (cur ? U.bar(pr, sp.obj.t) : '') + '<div>' + U.rewardPills(sp.rw) + (sp.rw.pet ? ' <span class="pill">🐾 ' + D.PET.name + '</span>' : '') + '</div></div>' +
        (done ? '<span class="ok">✓</span>' : cur && pr >= sp.obj.t ? '<button class="btn sm green" data-act="petClaim">Забрать</button>' : '') + '</div>';
    });
    return h + '</div>';
  };
  U.ACT.petClaim = function () {
    var r = V.petClaim(st(), U.rng, U.now()); if (!r.ok) { U.toast(r.reason); return; }
    if (U.S.coin) U.S.coin();
    if (r.pet) U.dialog('<img src="' + D.PET.img + '" style="width:120px"><h2>' + D.PET.name + '</h2><p>Питомец поселился на ферме! Теперь он сам сеет, поливает и собирает урожай — даже когда игра закрыта.</p>' + (V.farmLvl(st()) ? '' : '<p class="small">Постройте ферму — и он сразу возьмётся за работу.</p>'));
    else U.toast('Задание выполнено!', D.PET.img);
    U.refreshAll();
  };

  /* ---------- поле 12×12 ---------- */
  function cellIcon(k, cell) {
    var I = U.IC, e = evc();
    switch (k) {
      case 'coins': return '<img src="' + I.coin + '" alt="">'; case 'energy': return '<img src="' + I.energy + '" alt="">'; case 'mana': return '<img src="' + I.mana + '" alt="">';
      case 'key': return '<img src="' + I.key + '" alt="">'; case 'card': return '<img src="' + I.cards + '" alt="">'; case 'chest': return '<img src="' + D.CHESTS[0].img + '" alt="">';
      case 'evc': return '<i>' + e.info.ico + '</i>'; default: return '';
    }
  }
  function gridHTML() {
    var e = evc(), g = e.s.grid, N = D.EGRID.n * D.EGRID.n, op = V.gridOpenCount(g), h = '<div class="egrid-h"><span class="pill" id="egN">' + e.info.ico + ' ' + e.s.n + '</span><span class="small">Открыто <b id="egOp">' + op + '</b> / ' + N + '</span></div><div class="egrid" id="egrid">';
    for (var i = 0; i < N; i++) { var o = g.o.charAt(i) === '1', c = V.gridCell(g, i); h += '<button class="ec' + (o ? ' o k-' + c.k : '') + '" data-act="egrid" data-i="' + i + '">' + (o ? cellIcon(c.k) : '') + '</button>'; }
    h += '</div><div class="card small"><b>Главный приз за всё поле:</b> ' + U.rewardPills(D.EGRID.grand) + '<div class="muted" style="margin-top:4px">Под клетками: ' + D.EGRID.cells.map(function (c) { return (c.k === 'empty' ? 'пусто' : c.k === 'coins' ? 'монеты' : c.k === 'energy' ? 'энергия' : c.k === 'mana' ? 'мана' : c.k === 'evc' ? e.info.name.toLowerCase() : c.k === 'card' ? 'карта события' : c.k === 'key' ? 'ключ' : 'сундук') + ' ×' + c.n; }).join(', ') + '.</div></div>';
    return h;
  }
  U.ACT.egridOpen = function () { U.openSheet('Поле 12×12', gridHTML); };
  U.ACT.egrid = function (d, btn) {
    var b = btn || $('#egrid [data-i="' + d.i + '"]'); if (b && b.classList.contains('o')) return;
    var r = V.gridOpen(st(), +d.i, U.rng, U.now());
    if (!r.ok) { U.toast(r.reason, null); return; }
    if (r.newGrid) { U.dialog('<h2>Поле открыто!</h2><p>Главный приз:</p>' + U.rewardPills(D.EGRID.grand) + '<p class="small">Появилось новое поле 12×12.</p>'); U.refreshAll(); return; }
    if (b) { b.className = 'ec o k-' + r.k + ' pop'; b.innerHTML = cellIcon(r.k); }
    var e = evc(), n = $('#egN'), o = $('#egOp'); if (n) n.textContent = e.info.ico + ' ' + e.s.n; if (o) o.textContent = String(V.gridOpenCount(e.s.grid));
    if (r.k !== 'empty' && U.S.coin) U.S.coin();
    if (r.k === 'chest' || r.k === 'card' || r.k === 'key') U.toast(r.k === 'chest' ? 'Сундук!' : r.k === 'card' ? 'Карта события!' : 'Ключ!', null, { ms: 1400 });
    if (r.got && r.got.cards && r.got.cards.length && U.cardPop) U.cardPop(r.got.cards[0]);
    U.updateTop(); U.save();
  };

  /* ---------- ферма ---------- */
  var STN = { hole: 'лунка', seed: 'посеяно — полить', sprout: 'всход', ripe: 'созрело!' };
  F.farmPanel = function () {
    var s = st(), now = t(), view = V.farmView(s, now), y = V.cropYield(s), cap = V.cropCap(s), pet = s.pet.has, h = '';
    h += '<div class="card farmc"><div class="row"><div class="grow"><b>' + D.FARM.crop.ico + ' Урожай: <span id="fCrops">' + s.farm.crops + '</span> / ' + cap + '</b><div class="small">С грядки: ' + y + ' · созревание ' + U.fmtTime(D.FARM.growMs) + ' (и когда игра закрыта). Урожай нужен для улучшения всех построек.</div></div></div>' +
      '<div class="farm3' + (pet ? ' haspet' : '') + '" id="farm3">';
    view.forEach(function (p, i) {
      h += '<button class="fplot st-' + p.st + '" data-act="fplot" data-i="' + i + '" style="--k:' + p.k.toFixed(2) + '"><span class="soil"></span><span class="plant"></span><span class="lbl">' + (p.st === 'sprout' ? timer(now + p.left) : STN[p.st]) + '</span></button>';
    });
    if (pet) h += '<img class="fpet" src="' + D.PET.img + '" alt="' + D.PET.name + '"><i class="fdrop"></i>';
    h += '</div>' + (pet ? '<div class="small ok" style="text-align:center;margin-top:6px">🐾 ' + D.PET.name + ' сам сеет, поливает и собирает урожай.</div>'
      : '<div style="height:8px"></div><button class="btn wide green" data-act="farmAll">Сделать всё: собрать · посеять · полить</button><div class="small muted" style="text-align:center;margin-top:6px">Питомца, который работает сам, можно получить в заданиях события.</div>') + '</div>';
    return h;
  };
  U.ACT.fplot = function (d) {
    if (st().pet.has) { U.toast(D.PET.name + ' уже работает на грядках', D.PET.img); return; }
    var r = V.farmTap(st(), +d.i, U.now());
    if (!r.ok) { U.toast(r.reason + (r.left ? ' · ' + U.fmtTime(r.left) : '')); return; }
    if (r.act === 'harvest') { U.toast('+' + r.crops + ' ' + D.FARM.crop.ico, null, { ms: 1200 }); if (U.S.coin) U.S.coin(); }
    U.refreshSheet(); U.save();
  };
  U.ACT.farmAll = function () {
    var n = V.farmAll(st(), U.now());
    U.toast((n.harvest ? 'Собрано ' + n.crops + ' ' + D.FARM.crop.ico + ' · ' : '') + 'посеяно ' + n.sow + ' · полито ' + n.water + (n.full ? ' · склад полон!' : ''));
    U.refreshSheet(); U.save();
  };
  F.onTickEvent = function (ev) {
    if (ev.type === 'pet' && ev.h) { var f = $('#farm3'); if (!f) U.toast(D.PET.name + ': собрано ' + ev.crops + ' ' + D.FARM.crop.ico, D.PET.img, { ms: 1800 }); }
  };
  /* перерисовать ферму, когда грядка созрела / питомец поработал; сообщить, во что превратился остаток валюты */
  var sig = '';
  setInterval(function () {
    var s = st(); if (!s || !s.farm) return;
    if (s.evc && s.evc.conv) { var c = s.evc.conv; s.evc.conv = null; U.toast('Праздник закончился: ' + c.n + ' ' + V.evcInfo(c.ev).ico + ' → +' + c.energy + ' энергии', U.IC.energy, { ms: 4000 }); U.save(); }
    if (!$('#farm3')) return;
    var v = V.farmView(s, t()).map(function (p) { return p.st; }).join('') + s.farm.crops;
    if (v !== sig) { sig = v; U.refreshSheet(); }
  }, 1000);

  /* ---------- набег: деревня соседа, 4 ямы, 3 лопаты ---------- */
  function rivalInfo(id) { var r0 = D.RIVAL_BY_ID[id] || {}, ch = D.CHARS[r0.who] || {}; return { name: ch.name || 'сосед', village: r0.village || '', img: ch.img || 'img/port/0.webp' }; }
  if (window.CLT) {
    var _open = CLT.openDig;
    CLT.openDig = function () {
      var g = st().dig; if (!g || $('.tdig')) return;
      if (!g.v2) return _open();
      var el = document.createElement('div'); el.className = 'tdig v096';
      function head() {
        var rv = rivalInfo(g.rival), R = X.rival(st(), g.rival, t());
        return '<div class="tdhero"><img src="' + rv.img + '" alt=""><div><b>' + rv.name + '</b><div class="small">деревня ' + rv.village + ' · ур. ' + R.lvl + '</div><div class="small"><b>Кошель набега: ' + U.fmt(g.pot) + '</b> (ставка ×' + g.bet + ')</div></div></div>';
      }
      function targets() {
        if (g.open.some(Boolean)) return '';
        return '<div class="tdtg">' + D.RIVALS.map(function (r) { var R = X.rival(st(), r.id, t()), rv = rivalInfo(r.id), pot = r.id === g.rival ? g.pot : V.raidPot(st(), r.id, g.bet, t()); return '<button class="' + (r.id === g.rival ? 'on' : '') + '" data-tg="' + r.id + '"><img src="' + rv.img + '" alt=""><span>ур. ' + R.lvl + '</span><b>' + U.fmtK(pot) + '</b></button>'; }).join('') + '</div><div class="small tdhint">Цель — самая богатая деревня. Сменить можно до первой ямы.</div>';
      }
      function holes() {
        return g.open.map(function (o, i) {
          return '<button class="hole' + (o ? ' open' : '') + '" data-i="' + i + '">' + (o ? (g.spots[i] ? '<img src="' + U.IC.coin + '" alt=""><b>+' + U.fmtK(g.spots[i]) + '</b>' : '<b>пусто</b>') : '<span>⛏</span>') + '</button>';
        }).join('');
      }
      function draw() {
        el.innerHTML = '<div class="tdbox" id="tdBox">' + head() + '<h2>Набег!</h2>' + targets() + '<p class="tdl">Лопат: <b id="tdLeft">' + g.left + '</b> из ' + D.RAID_DIG.shovels + ' · ям: ' + D.RAID_DIG.holes + '</p><div class="tdholes">' + holes() + '</div><div class="tdsum" id="tdSum">Добыто: <b>' + U.fmt(g.got) + '</b></div></div>';
        if (g.done) result();
      }
      function result() {
        var rv = rivalInfo(g.rival);
        $('#tdBox', el).innerHTML = '<div class="tdres"><div class="tdhero"><img src="' + rv.img + '" alt=""><div><b>' + rv.name + '</b><div class="small">деревня ' + rv.village + '</div></div></div><p>Набег окончен</p><div class="got">+' + U.fmt(g.got) + '</div><p class="small">золото уже у вас</p><button class="btn" data-x="ok">Забрать</button></div>';
      }
      $('#app').appendChild(el); draw();
      el.addEventListener('click', function (e) {
        if (e.target.closest('[data-x="ok"]')) { T.claimDig(st()); el.remove(); U.refreshAll(); return; }
        var tg = e.target.closest('[data-tg]'); if (tg) { V.setDigTarget(st(), tg.dataset.tg, U.rng, t()); g = st().dig; draw(); U.save(); return; }
        var b = e.target.closest('.hole'); if (!b || b.classList.contains('open') || b.classList.contains('digging')) return;
        var r = T.dig(st(), +b.dataset.i, U.rng, U.now()); if (!r.ok) return;
        b.classList.add('digging'); var tgs = $('.tdtg', el), hint = $('.tdhint', el); if (tgs) tgs.remove(); if (hint) hint.remove();
        setTimeout(function () {
          b.classList.remove('digging'); b.classList.add('open');
          b.innerHTML = r.coins ? '<img src="' + U.IC.coin + '" alt=""><b>+' + U.fmtK(r.coins) + '</b><i class="flyc">💰</i>' + (r.chest ? '<em>+ сундук</em>' : '') : '<b>пусто</b>';
          if (r.coins && U.S.coin) U.S.coin();
          $('#tdLeft', el).textContent = String(g.left); $('#tdSum', el).innerHTML = 'Добыто: <b>' + U.fmt(r.total) + '</b>';
          U.updateTop(); U.save();
          if (r.done) setTimeout(result, 700);
        }, 450);
      });
    };
  }
})();
