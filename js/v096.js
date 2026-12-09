/* Замок удачи 0.9.6 — логика без DOM (работает и в Node для тестов):
   набег «как в Монеточке» (деревня соседа-бота, 4 ямы, 3 лопаты, кошель от уровня цели), валюта события и поле 12×12,
   ферма 3×3 (созревание 5 минут, и офлайн), урожай для улучшений (только после постройки фермы), питомец за цепочку заданий события.
   Все числа — в data.js (D.RAID_DIG, D.EVCUR, D.EGRID, D.FARM, D.PET, D.PET_CHAIN, D.KEY_PRICE_B). */
(function (root) {
  var CL = root.CL, D = CL.Data, E = CL.Engine, X = CL.Extra, T = CL.V08; if (!X || !T) return;
  var V = CL.V096 = {};
  function hash01(n) { var x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }
  function prng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  var CELL_KEYS = D.EGRID.cells.map(function (c) { return c.k; });

  /* ---------- состояние и миграция 5 → 6 ---------- */
  function freshFarm() { var p = []; for (var i = 0; i < D.FARM.plots; i++) p.push({ s: 'hole', t: 0 }); return { plots: p, crops: 0, petT: 0, petLog: [] }; }
  V.freshFarm = freshFarm;
  function addFields(s) {
    if (!s.farm) s.farm = freshFarm();
    if (!s.pet) s.pet = { has: false, at: null };
    if (!s.petq) s.petq = { k: 0, base: null };
    if (!s.evc) s.evc = { inst: -1, n: 0, got: 0, grid: null, lvl: 1, conv: null };
    var st = s.stats || (s.stats = {});
    ['evcGot', 'gridOpened', 'gridsDone', 'cropsHarvested', 'cropsSpent'].forEach(function (k) { if (st[k] == null) st[k] = 0; });
    if (s.bld && s.bld.farm == null) s.bld.farm = 0;
  }
  var _new = E.newState;
  E.newState = function (now) { var s = _new(now); addFields(s); s.stats.digRaids = 0; s.tut.x4 = false; return s; };
  E.MIGRATIONS[5] = function (o) {
    addFields(o);
    if (o.tut) o.tut.x4 = !o.tut.done;   // уже обученным — короткий тур по новинкам 0.9.6; новичкам всё покажет основной тур
    if (o.dig && !o.dig.v2) o.dig.v2 = false;   // незаконченный набег старого формата доигрывается по старым правилам
    o.v = 6; return o;
  };

  /* доработка 0.9.6: шаг цепочки питомца «набеги» считает только набеги с лопатами (stats.digRaids).
     Уже начатая цепочка не откатывается: если игрок сейчас на этом шаге, переносим его прогресс по старому счётчику
     (набеги + атаки), но не больше, чем нужно для шага. Если шаг ещё впереди — новый счёт с нуля; если уже пройден — не важно. */
  function fixDigRaids(o) {
    var st = o.stats || (o.stats = {});
    if (st.digRaids != null) return;
    st.digRaids = 0;
    var idx = -1; D.PET_CHAIN.forEach(function (c, i) { if (c.obj.stat === 'digRaids') idx = i; });
    if (idx < 0 || !o.petq || o.petq.k !== idx || (o.pet && o.pet.has)) return;
    var base = (o.petq.base && o.petq.base.raids) || 0;
    var old = Math.max(0, (st.raids || 0) - base);
    st.digRaids = Math.min(old, D.PET_CHAIN[idx].obj.t);
    if (o.petq.base) o.petq.base.digRaids = 0;
  }
  V.fixDigRaids = fixDigRaids;
  E.MIGRATIONS[6] = function (o) { fixDigRaids(o); o.v = 7; return o; };   // 0.9.6 (доработка): отдельный счётчик набегов с лопатами

  /* ---------- набег (0.9.6) ---------- */
  V.raidTarget = function (s, t) {   // «самая богатая» деревня, как у оригинала
    var best = null, bc = -1;
    D.RIVALS.forEach(function (r) { var R = X.rival(s, r.id, t); if (R.coins > bc) { bc = R.coins; best = r.id; } });
    return best;
  };
  V.raidPot = function (s, rivalId, bet, t) {
    var R = X.rival(s, rivalId, t), RD = D.RAID_DIG, M = D.RIVAL_META[rivalId] || { wealth: 1 }, B = E.derived(s, t).B;
    var full = R.cap > 0 ? Math.min(1, R.coins / R.cap) : 1;
    var want = Math.round(D.baseCoin(R.lvl) * RD.potB * M.wealth * bet * (1 - RD.poorMul + RD.poorMul * full));
    return Math.max(Math.round(B * RD.minB * bet), want);
  };
  function fillDig(s, g, rng, t) {
    var RD = D.RAID_DIG, pot = V.raidPot(s, g.rival, g.bet, t), sp = RD.shares.map(function (f) { return Math.round(pot * f); });
    for (var e = 0; e < RD.emptyHoles; e++) sp.push(0);
    for (var i = sp.length - 1; i > 0; i--) { var j = rng.int(i + 1), x = sp[i]; sp[i] = sp[j]; sp[j] = x; }
    g.spots = sp; g.pot = pot; g.chestAt = -1;
    if (rng.chance(RD.chestChance)) { var full = []; sp.forEach(function (v, k) { if (v > 0) full.push(k); }); g.chestAt = full[rng.int(full.length)]; }
    var R = X.rival(s, g.rival, t); g.tLvl = R.lvl; g.tCoins = R.coins;
  }
  T.makeDig = function (s, rng, bet) {
    var t = s.time.high, g = { v2: true, rival: V.raidTarget(s, t), bet: bet, open: [], left: D.RAID_DIG.shovels, got: 0, done: false, lvl: s.level };
    for (var i = 0; i < D.RAID_DIG.holes; i++) g.open.push(false);
    fillDig(s, g, rng, t); return g;
  };
  V.setDigTarget = function (s, rivalId, rng, t) {
    var g = s.dig; if (!g || !g.v2 || g.done || !D.RIVAL_BY_ID[rivalId]) return { ok: false };
    if (g.open.some(Boolean)) return { ok: false, reason: 'Цель уже выбрана — копать начали' };
    g.rival = rivalId; fillDig(s, g, rng, t); return { ok: true, dig: g };
  };
  var _dig = T.dig;
  T.dig = function (s, i, rng, now) {
    var g = s.dig; if (!g || !g.v2) return _dig(s, i, rng, now);
    if (g.done || g.left <= 0 || g.open[i] || i < 0 || i >= g.open.length) return { ok: false };
    g.open[i] = true; g.left--;
    var amt = g.spots[i], coins = 0, chest = null, d = E.derived(s, now), R = X.rival(s, g.rival, now);
    if (amt > 0) {
      coins = X.reward(s, { coinsB: amt / d.B }, rng, now).coins || 0;   // ровно сумма из ямы
      R.coins = Math.max(0, R.coins - amt);
      if (g.chestAt === i) { chest = E.applyReward(s, { chest: 0 }, rng, null, now); }
    }
    g.got += coins; var done = g.left <= 0;
    if (done) { g.done = true; s.stats.raids = (s.stats.raids || 0) + 1; s.stats.digRaids = (s.stats.digRaids || 0) + 1; }
    return { ok: true, coins: coins, empty: coins <= 0, chest: chest, done: done, total: g.got };
  };

  /* ---------- валюта события и поле 12×12 ---------- */
  V.evcInfo = function (id) { return D.EVCUR.names[id] || { name: 'Валюта события', one: 'жетон', ico: '🎟️' }; };
  function makeGrid(inst, lvl) {
    var R = prng(9001 + inst * 131 + lvl * 7), list = [];
    D.EGRID.cells.forEach(function (c, ci) { for (var k = 0; k < c.n; k++) list.push(ci); });
    for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)), x = list[i]; list[i] = list[j]; list[j] = x; }
    var N = D.EGRID.n * D.EGRID.n; if (list.length !== N) throw new Error('EGRID: состав поля должен быть ровно ' + N + ' клеток');
    return { c: list.map(function (v) { return String.fromCharCode(97 + v); }).join(''), o: new Array(N + 1).join('0'), lvl: lvl };
  }
  V.makeGrid = makeGrid;
  V.ensureEvent = function (s, t) {
    var ce = E.currentEvent(t), ev = s.evc;
    if (ev.inst !== ce.inst) {
      var conv = null;
      if (ev.inst >= 0 && ev.n > 0) { var en = Math.min(D.EVCUR.leftoverMax, ev.n * D.EVCUR.leftoverEnergy); s.energy += en; conv = { n: ev.n, energy: en, ev: (D.EVENTS[((ev.inst % D.EVENTS.length) + D.EVENTS.length) % D.EVENTS.length] || {}).id }; }
      s.evc = { inst: ce.inst, n: 0, got: 0, grid: makeGrid(ce.inst, 1), lvl: 1, conv: conv };
    }
    if (!s.evc.grid) s.evc.grid = makeGrid(ce.inst, s.evc.lvl || 1);
    return s.evc;
  };
  V.addEvc = function (s, n) { if (!(n > 0)) return 0; s.evc.n += n; s.evc.got += n; s.stats.evcGot += n; return n; };
  V.gridCell = function (g, i) { var ci = g.c.charCodeAt(i) - 97; return D.EGRID.cells[ci]; };
  V.gridOpenCount = function (g) { var n = 0; for (var i = 0; i < g.o.length; i++) if (g.o.charAt(i) === '1') n++; return n; };
  V.gridOpen = function (s, i, rng, now) {
    V.ensureEvent(s, now); var ev = s.evc, g = ev.grid, N = D.EGRID.n * D.EGRID.n;
    if (i < 0 || i >= N || g.o.charAt(i) === '1') return { ok: false, reason: 'Клетка уже открыта' };
    if (ev.n < D.EGRID.cost) return { ok: false, reason: 'Нужна валюта события — она выпадает на барабанах', need: true };
    ev.n -= D.EGRID.cost; g.o = g.o.slice(0, i) + '1' + g.o.slice(i + 1); s.stats.gridOpened++;
    var cell = V.gridCell(g, i), res = { ok: true, i: i, k: cell.k, got: null, grand: null };
    if (cell.rw) {
      if (cell.rw.evc) { ev.n += cell.rw.evc; res.got = { evc: cell.rw.evc }; }   // возврат валюты не считается «заработанной»
      else res.got = E.applyReward(s, cell.rw, rng, null, now);
    }
    if (V.gridOpenCount(g) >= N) {
      res.grand = E.applyReward(s, D.EGRID.grand, rng, null, now); s.stats.gridsDone++;
      ev.lvl = (ev.lvl || 1) + 1; ev.grid = makeGrid(ev.inst, ev.lvl); res.newGrid = true;
    }
    return res;
  };

  /* ---------- ферма ---------- */
  V.farmLvl = function (s) { return (s.bld && s.bld.farm) || 0; };
  V.cropYield = function (s) { return D.FARM.yieldBase + Math.floor(Math.max(0, V.farmLvl(s) - 1) / D.FARM.yieldEvery); };
  V.cropCap = function (s) { return D.FARM.capBase + D.FARM.capPerLvl * Math.max(0, V.farmLvl(s) - 1); };
  V.plotState = function (p, t) {   // 'hole' (лунка), 'seed' (посеяно, ждёт полива — тоже лунка), 'sprout' (всход), 'ripe' (созрело)
    if (p.s === 'grow') return t >= p.t + D.FARM.growMs ? 'ripe' : 'sprout';
    return p.s;
  };
  V.farmView = function (s, t) {
    return s.farm.plots.map(function (p) { var st = V.plotState(p, t); return { st: st, left: st === 'sprout' ? p.t + D.FARM.growMs - t : 0, k: st === 'sprout' ? Math.min(1, (t - p.t) / D.FARM.growMs) : st === 'ripe' ? 1 : 0 }; });
  };
  function harvest(s, p, at) {
    var y = V.cropYield(s), cap = V.cropCap(s);
    if (s.farm.crops + y > cap) return false;
    s.farm.crops += y; s.stats.cropsHarvested++; p.s = 'hole'; p.t = at; return y;
  }
  V.farmTap = function (s, i, t) {
    if (V.farmLvl(s) < 1) return { ok: false, reason: 'Сначала постройте ферму' };
    var p = s.farm.plots[i]; if (!p) return { ok: false };
    var st = V.plotState(p, t);
    if (st === 'hole') { p.s = 'seed'; p.t = t; return { ok: true, act: 'sow' }; }
    if (st === 'seed') { p.s = 'grow'; p.t = t; return { ok: true, act: 'water' }; }
    if (st === 'sprout') return { ok: false, reason: 'Ещё растёт', left: p.t + D.FARM.growMs - t };
    var y = harvest(s, p, t); if (y === false) return { ok: false, reason: 'Склад урожая полон — потратьте урожай на стройку' };
    return { ok: true, act: 'harvest', crops: y };
  };
  V.farmAll = function (s, t) {   // «Сделать всё»: собрать созревшее, посеять и полить лунки
    var n = { harvest: 0, sow: 0, water: 0, crops: 0, full: false };
    s.farm.plots.forEach(function (p, i) {
      var st = V.plotState(p, t);
      if (st === 'ripe') { var y = harvest(s, p, t); if (y === false) { n.full = true; return; } n.harvest++; n.crops += y; st = 'hole'; }
      if (st === 'hole') { p.s = 'seed'; n.sow++; st = 'seed'; }
      if (st === 'seed') { p.s = 'grow'; p.t = t; n.water++; }
    });
    return n;
  };
  /* питомец: сеет, поливает и собирает сам — и офлайн тоже (по времени созревания каждой грядки) */
  V.petWork = function (s, t) {
    if (!s.pet || !s.pet.has || V.farmLvl(s) < 1) return null;
    var G = D.FARM.growMs, start = Math.max(s.farm.petT || 0, s.pet.at || 0), out = { harvest: 0, sow: 0, crops: 0 };
    if (start > t) start = t;
    s.farm.plots.forEach(function (p) {
      if (p.s !== 'grow') { p.s = 'grow'; p.t = Math.max(start, p.t || 0, s.pet.at || 0); if (p.t > t) p.t = t; out.sow++; }
      for (var guard = 0; guard < 5000 && p.t + G <= t; guard++) {
        var at = p.t + G, y = harvest(s, p, at); if (y === false) break;   // склад полон — урожай ждёт на грядке
        out.harvest++; out.crops += y; p.s = 'grow'; p.t = at + D.FARM.petDelayMs; out.sow++;
      }
    });
    s.farm.petT = t;
    if (out.harvest || out.sow) { s.farm.petLog.unshift({ t: t, h: out.harvest, c: out.crops }); if (s.farm.petLog.length > 5) s.farm.petLog.length = 5; }
    return out;
  };

  /* ---------- урожай для стройки (только после постройки фермы) ---------- */
  V.cropNeed = function (s, id, target) { return V.farmLvl(s) >= 1 ? D.FARM.cropCost(target) : 0; };
  var _can = E.canUpgrade;
  E.canUpgrade = function (s, id) {
    var r = _can.apply(this, arguments);
    var target = r.target || (E.plannedLevel(s, id) + 1), need = V.cropNeed(s, id, target);
    r.crops = need;
    if (r.ok && need > 0 && (s.farm ? s.farm.crops : 0) < need) return { ok: false, reason: 'Не хватает урожая (' + need + ')', cost: r.cost, target: r.target, crops: need, noCrops: true };
    return r;
  };
  var _up = E.upgrade;
  E.upgrade = function (s, id, now) {
    E.tick(s, now);
    var c = E.canUpgrade(s, id), need = c.ok ? c.crops || 0 : 0;
    var r = _up.apply(this, arguments);
    if (r.ok && need > 0) {
      s.farm.crops -= need; s.stats.cropsSpent += need;
      for (var i = s.builds.length - 1; i >= 0; i--) if (s.builds[i].id === id && s.builds[i].to === r.to) { s.builds[i].crops = need; break; }
      r.crops = need;
    }
    return r;
  };
  var _cancel = E.cancelBuild;
  E.cancelBuild = function (s, idx, now) {
    var j = s.builds[idx], crops = j && j.start == null ? j.crops || 0 : 0;
    var r = _cancel.apply(this, arguments);
    if (r.ok && crops) { s.farm.crops += crops; r.crops = crops; }
    return r;
  };

  /* ---------- цепочка заданий события: питомец ---------- */
  function snap(s) { var o = {}; for (var k in s.stats) o[k] = s.stats[k]; return o; }
  V.petStep = function (s) { return D.PET_CHAIN[s.petq.k] || null; };
  V.petOpen = function (s) { return !s.pet.has && s.level >= D.PET.unlock && !!V.petStep(s); };
  V.petProgress = function (s) {
    var st = V.petStep(s); if (!st) return 0;
    if (st.obj.bld) return Math.min(st.obj.t, (s.bld[st.obj.bld] || 0));
    if (!s.petq.base) return 0;
    return Math.max(0, Math.min(st.obj.t, (s.stats[st.obj.stat] || 0) - (s.petq.base[st.obj.stat] || 0)));
  };
  V.petDone = function (s) { var st = V.petStep(s); return !!st && V.petOpen(s) && V.petProgress(s) >= st.obj.t; };
  V.petClaim = function (s, rng, now) {
    if (!V.petDone(s)) return { ok: false, reason: 'Задание ещё не выполнено' };
    var st = V.petStep(s), rw = {}, r;
    for (var k in st.rw) if (k !== 'pet') rw[k] = st.rw[k];
    r = E.applyReward(s, rw, rng, null, now);
    s.petq.k++; s.petq.base = null;
    if (st.rw.pet) { s.pet.has = true; s.pet.at = now; s.farm.petT = now; r.pet = true; }
    else s.petq.base = snap(s);
    return { ok: true, reward: r, pet: !!st.rw.pet };
  };

  /* ---------- вращение и такт ---------- */
  var _spin = E.spin;
  E.spin = function (s, now, rng) {
    var out = _spin(s, now, rng); if (!out.ok) return out;
    var t = s.time.high, ev = V.ensureEvent(s, t), ce = E.currentEvent(t), nSym = out.line && out.line.counts ? out.line.counts[ce.ev.sym] || 0 : 0;
    var n = rng.chance(Math.min(D.EVCUR.maxChance, D.EVCUR.perEnergy * (out.bet || s.bet || 1))) ? 1 : 0;
    if (nSym === 3) n += D.EVCUR.triple;
    if (out.eventStages && out.eventStages.length) n += out.eventStages.length * D.EVCUR.perStage;
    out.evc = V.addEvc(s, n);
    return out;
  };
  var _tick = E.tick;
  E.tick = function (s, now) {
    var ev = _tick(s, now) || [];
    if (!s.farm || !s.evc) addFields(s);
    var t = s.time.high;
    V.ensureEvent(s, t);
    var pw = V.petWork(s, t); if (pw && pw.harvest) ev.push({ type: 'pet', h: pw.harvest, crops: pw.crops });
    if (s.level >= D.BLD_BY_ID.farm.unlock && E.queueScene) E.queueScene(s, 'unlock_farm');
    if (V.petOpen(s) && !s.petq.base) s.petq.base = snap(s);
    return ev;
  };
  var _notif = E.notifications;
  E.notifications = function (s, now) { var n = _notif(s, now); if (s.petq && V.petDone(s)) n.events++; return n; };
})(typeof globalThis !== 'undefined' ? globalThis : this);
