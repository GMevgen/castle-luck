/* 0.10 — «Новые земли»: земли Вальдмора (переезд после полного замка), награды уровней и оправы,
   питомцы с уровнями и ролями, сезонная летопись (альбом), турниры с соседями-ботами, событие с напарником-жителем,
   продолжение сюжета (главы 11–15) и исправление «застревания» главы 7. Только логика, без DOM. */
(function (root) {
  'use strict';
  var CL = root.CL, D = CL.Data, E = CL.Engine, X = CL.Extra, V = CL.V096;
  var MIN = 60000, H = 60 * MIN, DAY = 24 * H;
  var W = CL.V010 = {};
  function hash01(n) { var x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }
  function rngFor(s) { return new CL.Rng(CL.makeSeededSource(Math.floor(s.time.high / 1000) % 2147483647 || 7)); }

  /* ---------- данные ---------- */
  D.MAX_LEVEL = 80;
  D.LANDS = [
    { n: 1, id: 'valdmor', name: 'Вальдмор', ico: '🏰', req: 0, costMul: 1, text: 'Родовой замок деда — с него всё началось.' },
    { n: 2, id: 'honey', name: 'Медовый город', ico: '🍯', req: 40, costMul: 25, text: 'Пасеки, янтарные крыши и купцы с бочонками мёда. Здесь всё тянется — и стройка тоже.' },
    { n: 3, id: 'cove', name: 'Пиратская бухта', ico: '🏴‍☠️', req: 50, costMul: 250, text: 'Скалы, маяк и бухта, где прячут клады. Соседи тут шумные.' },
    { n: 4, id: 'frost', name: 'Снежный перевал', ico: '❄️', req: 60, costMul: 1500, text: 'Крепость во льдах на старом торговом пути. Холодно, зато видно всю долину.' },
    { n: 5, id: 'sky', name: 'Небесный архипелаг', ico: '☁️', req: 70, costMul: 8000, text: 'Острова в облаках, где, говорят, родилось Колесо Судьбы.' }
  ];
  D.LAND_BONUS = { coins: 0.15, xp: 0.05, energy: 10 };   // постоянно, за каждую обжитую землю
  D.FRAMES = [
    { id: 'f30', lvl: 30, name: 'Бронзовая оправа', c: '#cd7f32' }, { id: 'f35', lvl: 35, name: 'Серебряная оправа', c: '#c9d1d9' },
    { id: 'f40', lvl: 40, name: 'Золотая оправа', c: '#ffcf3d' }, { id: 'f45', lvl: 45, name: 'Изумрудная оправа', c: '#2ecc71' },
    { id: 'f50', lvl: 50, name: 'Рубиновая оправа', c: '#e0115f' }, { id: 'f55', lvl: 55, name: 'Сапфировая оправа', c: '#2f6fdf' },
    { id: 'f60', lvl: 60, name: 'Аметистовая оправа', c: '#9b59b6' }, { id: 'f70', lvl: 70, name: 'Огненная оправа', c: '#ff6a00' },
    { id: 'f80', lvl: 80, name: 'Звёздная оправа', c: '#fff6a8' },
    { id: 'album', name: 'Оправа летописца', c: '#8b5a2b' },
    { id: 'land2', name: 'Медовая оправа', c: '#f5a623' }, { id: 'land3', name: 'Пиратская оправа', c: '#1f8a9e' },
    { id: 'land4', name: 'Ледяная оправа', c: '#9fe3ff' }, { id: 'land5', name: 'Небесная оправа', c: '#b7a6ff' }
  ];
  D.FRAME_BY_ID = {}; D.FRAMES.forEach(function (f) { D.FRAME_BY_ID[f.id] = f; });
  D.PETS = [
    { id: 'hedgehog', name: 'Ёжик Шустрик', img: 'img/pet/hedgehog.webp', role: 'Ферма', how: 'цепочка заданий праздника', eff: '+1 урожай с грядки за каждые 3 уровня' },
    { id: 'fox', name: 'Лиса Рыжуля', img: 'img/cards/beasts_4.webp', role: 'Набеги', col: 'beasts', how: 'собрать коллекцию «Звери леса»', eff: '+8% к кошелю набега за уровень' },
    { id: 'golem', name: 'Голем Валун', img: 'img/cards/creatures_8.webp', role: 'Щит', col: 'creatures', how: 'собрать коллекцию «Волшебные существа»', eff: 'приносит купол: раз в 12 ч (−½ ч за уровень)' },
    { id: 'drake', name: 'Дракончик Искра', img: 'img/cards/dragons_2.webp', role: 'Казна', col: 'dragons', how: 'собрать коллекцию «Драконы»', eff: '+10% дохода казны за уровень' }
  ];
  D.PET_BY_ID = {}; D.PETS.forEach(function (p) { D.PET_BY_ID[p.id] = p; });
  D.PET_MAX = 10;
  D.petFeedCrops = function (lvl) { return 15 * lvl; };          // урожай за следующий уровень
  D.petFeedCoinsB = function (lvl) { return 400 * lvl * lvl; };  // или монеты (× B) — трата лишнего золота
  D.ALBUM = { days: 60, pages: 6, stars: { C: 1, R: 2, E: 4, L: 8 },
    shop: [{ id: 'a0', stars: 40, chest: 1 }, { id: 'a1', stars: 100, chest: 2 }, { id: 'a2', stars: 250, chest: 3 }],
    page: { chest: 1, energy: 40 }, full: { chest: 3, energy: 200, seals: 50 } };
  D.TOUR = { days: 3, bots: 20, pts: { spinPerBet: 3, triple: 5, jackpot: 30, attack: 10 },   // 0.10.1: очки за вращение только при комбинации, ×3
    prizes: [{ to: 1, rw: { chest: 2, energy: 120, seals: 20 } }, { to: 3, rw: { chest: 1, energy: 80, seals: 10 } }, { to: 10, rw: { chest: 0, energy: 40 } }, { to: 21, rw: { energy: 15 } }],
    names: ['Барон фон Шнапс', 'Гриз Болотник', 'Леди Ровена', 'Сэр Бартоломью', 'Мельник Ганс', 'Ведьма Ягода', 'Граф Чернослив', 'Рыцарь Ульрих',
      'Купчиха Агата', 'Пират Сельдь', 'Монах Фрол', 'Принцесса Илва', 'Охотник Ярош', 'Алхимик Пиппин', 'Тролль Бубука', 'Бард Лютик', 'Капитан Крюгер', 'Фея Звонкая', 'Гном Дарвик', 'Старый Ёрш'] };
  D.PARTNER = { days: 5, cycle: 10, who: ['garet', 'marfa', 'bruni', 'elina', 'torm', 'mirra'], share: 0.35,
    goalName: ['Новая стена', 'Большая ярмарка', 'Обоз с товаром', 'Звёздный телескоп', 'Кузнечный горн', 'Сад травника'],
    miles: [{ p: 0.25, rw: { energy: 40 } }, { p: 0.5, rw: { chest: 1 } }, { p: 0.75, rw: { energy: 80, seals: 10 } }, { p: 1, rw: { chest: 2, energy: 120 } }] };
  D.LEVEL_SCENES[40] = D.LEVEL_SCENES[40] || 'lvl30';

  /* главы 11–15 */
  D.CHAPTERS.push(
    { n: 11, title: 'Карта деда', img: 'img/story/3.webp',
      lines: [['edric', 'Внук… в тайнике Цитадели лежит карта. Вальдмор — только начало. За холмами — земли, что когда-то присягали нашему роду.'],
              ['karr', 'Кар-р! Медовый город! Там пряники размером с колесо!'], ['hero', 'Сначала достроим дом. Потом — в дорогу.']],
      obj: [{ type: 'bld', id: 'citadel', t: 12, text: 'Улучшить Цитадель до 12 ур.' }, { type: 'level', t: 32, text: 'Достичь 32 уровня' }, { type: 'pets', t: 2, text: 'Приручить 2 питомцев' }],
      reward: { energy: 150, chest: 2 } },
    { n: 12, title: 'Медовый город', img: 'img/story/5.webp',
      lines: [['bruni', 'Хо-хо, милорд! Медовые купцы ждут нового хозяина. Говорят, пчёлы там жалят только должников.'],
              ['hero', 'Значит, поживём честно. Собираемся!']],
      obj: [{ type: 'land', t: 2, text: 'Переехать в Медовый город' }, { type: 'album', t: 2, text: 'Заполнить 2 страницы летописи' }],
      reward: { energy: 200, chest: 2, seals: 30 } },
    { n: 13, title: 'Турнир соседей', img: 'img/story/9.webp',
      lines: [['garet', 'Соседи устроили турнир удачи. Кто войдёт в тройку — того будут уважать во всех землях.'], ['karr', 'А кто проиграет — того будут уважать я. Немного.']],
      obj: [{ type: 'tour', t: 1, text: 'Войти в тройку турнира' }, { type: 'level', t: 45, text: 'Достичь 45 уровня' }],
      reward: { energy: 200, chest: 3 } },
    { n: 14, title: 'Пиратская бухта', img: 'img/story/6.webp',
      lines: [['mirra', 'Я видела во сне маяк и сундук на дне бухты. Сундук звал тебя по имени.'], ['hero', 'Тогда поплывём на зов.']],
      obj: [{ type: 'land', t: 3, text: 'Переехать в Пиратскую бухту' }, { type: 'pets', t: 3, text: 'Приручить 3 питомцев' }],
      reward: { energy: 250, chest: 3, seals: 50 } },
    { n: 15, title: 'Небо над землями', img: 'img/story/10.webp',
      lines: [['orvin', 'Колесо помнит все земли, где ты крутил его. Ещё два перевала — и ты увидишь, откуда оно пришло.'], ['hero', 'Значит, вверх — через снега, к облакам.']],
      obj: [{ type: 'land', t: 5, text: 'Добраться до Небесного архипелага' }, { type: 'level', t: 70, text: 'Достичь 70 уровня' }],
      reward: { energy: 400, chest: 3, seals: 100 } }
  );
  D.CHAPTER_OUTRO[11] = [['karr', 'Карта в лапах, сундуки собраны. Кар-р, в дорогу!']];
  D.CHAPTER_OUTRO[12] = [['bruni', 'Медовый город признал тебя, милорд. Пчёлы — тоже.']];
  D.CHAPTER_OUTRO[13] = [['garet', 'Тройка лучших! Теперь соседи здороваются первыми.']];
  D.CHAPTER_OUTRO[14] = [['mirra', 'Маяк снова горит. Сундук со дна… пуст? Нет — в нём карта неба.']];
  D.CHAPTER_OUTRO[15] = [['edric', 'Дед гордился бы тобой. Земли Вальдмора снова едины.']];

  /* ---------- состояние ---------- */
  function ensure(s) {
    if (!s) return s;
    if (!s.land) s.land = { n: 1, done: [], movedAt: null };
    if (!s.pets) s.pets = { hedgehog: { lvl: 1 } };
    if (!s.cos) s.cos = { frames: [], on: null };
    if (!s.lvr) s.lvr = { lvl: s.level };
    if (!s.album) s.album = { season: -1 };
    if (!s.tour) s.tour = { id: -1 };
    if (!s.partner) s.partner = { id: -1 };
    if (!s.v10) s.v10 = { raidSeen: (s.raid && s.raid.seq) || 0, golemT: null };
    ['tourPodium', 'tourWins', 'albumPages', 'petFeeds', 'landsMoved', 'partnerDone'].forEach(function (k) { if (s.stats[k] == null) s.stats[k] = 0; });
    // сюжет: у тех, кто уже прошёл 10 глав, история продолжается с 11-й
    if (s.story && s.story.finished && s.story.ch <= 10 && D.CHAPTERS.length > 10 && !s.v10.storyCont) {
      s.v10.storyCont = true; s.story.finished = false; s.story.ch = 11; s.story.base = {}; for (var k in s.stats) s.story.base[k] = s.stats[k];
      E.queueScene(s, 'ch_11');
    }
    return s;
  }
  W.ensure = ensure;
  var _new = E.newState;
  E.newState = function (now) { var s = _new(now); ensure(s); return s; };
  E.MIGRATIONS[7] = function (o) { if (o.stats) ensure(o); o.v = 8; return o; };   // старые сохранения: земля 1, награды уровней — с текущего уровня
  D.SAVE_VERSION = 8;

  /* ---------- земля и цены ---------- */
  var CUR = 1;
  function bind(s) { if (s && s.land) CUR = s.land.n; }
  W.land = function (s) { return D.LANDS[(s.land ? s.land.n : 1) - 1] || D.LANDS[0]; };
  var _cost = D.buildCost;
  D.buildCost = function (id, target) { return Math.round(_cost(id, target) * (D.LANDS[CUR - 1] || D.LANDS[0]).costMul); };
  var _der = E.derived;
  E.derived = function (s, now) {
    bind(s); var d = _der.apply(this, arguments), n = s.land ? s.land.done.length : 0;
    if (n) { d.coinMul *= 1 + D.LAND_BONUS.coins * n; d.xpMul *= 1 + D.LAND_BONUS.xp * n; d.maxEnergy += D.LAND_BONUS.energy * n; }
    var dr = s.pets && s.pets.drake; if (dr && d.treasuryRate) d.treasuryRate *= 1 + 0.1 * dr.lvl;
    return d;
  };
  ['canUpgrade', 'upgrade'].forEach(function (f) { var o = E[f]; E[f] = function (s) { bind(s); return o.apply(this, arguments); }; });
  W.landProgress = function (s) {
    var maxed = D.BUILDINGS.filter(function (b) { return s.bld[b.id] >= D.BLD_MAX; }).length;
    return { maxed: maxed, total: D.BUILDINGS.length };
  };
  W.canMove = function (s) {
    var next = D.LANDS[s.land.n]; if (!next) return { ok: false, reason: 'Все земли обжиты', last: true };
    var p = W.landProgress(s);
    if (p.maxed < p.total) return { ok: false, reason: 'Достройте все постройки до ' + D.BLD_MAX + ' ур. (' + p.maxed + '/' + p.total + ')', next: next };
    if ((s.builds || []).length) return { ok: false, reason: 'Дождитесь конца стройки', next: next };
    if (s.land.n === 1 && !s.story.finished && s.story.ch <= 10) return { ok: false, reason: 'Сначала пройдите главу 10 «Сердце Фортуны»', next: next };
    if (s.level < next.req) return { ok: false, reason: 'Нужен ' + next.req + ' уровень', next: next };
    return { ok: true, next: next };
  };
  W.move = function (s, now) {
    E.tick(s, now); var c = W.canMove(s); if (!c.ok) return c;
    var fresh = _new(now), from = s.land.n;
    s.land.done.push(from); s.land.n = from + 1; s.land.movedAt = now; s.stats.landsMoved++;
    D.BUILDINGS.forEach(function (b) { s.bld[b.id] = fresh.bld[b.id]; });
    s.builds = []; s.raid.dmg = {}; s.treasuryT = now;
    var B = E.derived(s, now).B; s.coins = Math.round(B * 60);   // монеты прошлой земли остаются там; дорожный кошель
    var fr = 'land' + s.land.n; if (D.FRAME_BY_ID[fr] && s.cos.frames.indexOf(fr) < 0) s.cos.frames.push(fr);
    bind(s);
    return { ok: true, from: from, to: s.land.n, land: W.land(s), frame: fr };
  };

  /* ---------- награды уровней ---------- */
  function levelRewards(s, rng, evs) {
    if (s.lvr.lvl >= s.level) { s.lvr.lvl = Math.min(s.lvr.lvl, s.level); return; }
    for (var L = s.lvr.lvl + 1; L <= s.level; L++) {
      var rw = {};
      if (L % 10 === 0) rw.chest = 2; else if (L % 5 === 0) rw.chest = 1; else if (L % 2 === 0) rw.chest = 0;
      if (L >= 30) rw.cards = L % 5 === 0 ? 2 : 1; else rw.seals = 2;
      var res = E.applyReward(s, rw, rng, null, s.time.high), fr = null;
      D.FRAMES.forEach(function (f) { if (f.lvl === L && s.cos.frames.indexOf(f.id) < 0) { s.cos.frames.push(f.id); fr = f.id; } });
      if (evs) evs.push({ type: 'lvlReward', level: L, reward: rw, res: res, frame: fr });
    }
    s.lvr.lvl = s.level;
  }
  W.levelPreview = function (L) { var rw = {}; if (L % 10 === 0) rw.chest = 2; else if (L % 5 === 0) rw.chest = 1; else if (L % 2 === 0) rw.chest = 0; if (L >= 30) rw.cards = L % 5 === 0 ? 2 : 1; else rw.seals = 2; return rw; };

  /* ---------- питомцы ---------- */
  W.petHas = function (s, id) { return id === 'hedgehog' ? !!(s.pet && s.pet.has) : !!(s.pets && s.pets[id]); };
  W.petCount = function (s) { return D.PETS.filter(function (p) { return W.petHas(s, p.id); }).length; };
  W.petLvl = function (s, id) { return W.petHas(s, id) ? ((s.pets[id] && s.pets[id].lvl) || 1) : 0; };
  function petUnlocks(s, evs) {
    D.PETS.forEach(function (p) {
      if (p.col && !s.pets[p.id] && s.colDone[p.col]) { s.pets[p.id] = { lvl: 1 }; if (p.id === 'golem') s.v10.golemT = s.time.high; if (evs) evs.push({ type: 'petNew', id: p.id }); }
    });
  }
  W.feed = function (s, id, how, now) {
    if (!W.petHas(s, id)) return { ok: false, reason: 'Питомец ещё не приручён' };
    if (!s.pets[id]) s.pets[id] = { lvl: 1 };
    var P = s.pets[id]; if (P.lvl >= D.PET_MAX) return { ok: false, reason: 'Максимальный уровень' };
    if (how === 'coins') { var c = Math.round(E.derived(s, now).B * D.petFeedCoinsB(P.lvl)); if (s.coins < c) return { ok: false, reason: 'Не хватает монет' }; s.coins -= c; }
    else { var n = D.petFeedCrops(P.lvl); if (!s.farm || s.farm.crops < n) return { ok: false, reason: 'Нужно ' + n + ' урожая' }; s.farm.crops -= n; }
    P.lvl++; s.stats.petFeeds++; return { ok: true, lvl: P.lvl };
  };
  W.feedCost = function (s, id) { var l = W.petLvl(s, id) || 1; return { crops: D.petFeedCrops(l), coins: Math.round(E.derived(s).B * D.petFeedCoinsB(l)) }; };
  var _yield = V.cropYield;
  V.cropYield = function (s) { return _yield(s) + (s.pet && s.pet.has ? Math.floor(W.petLvl(s, 'hedgehog') / 3) : 0); };
  var _pot = V.raidPot;
  V.raidPot = function (s) { var p = _pot.apply(this, arguments), f = W.petLvl(s, 'fox'); if (f && typeof p === 'number') return Math.round(p * (1 + 0.08 * f)); if (f && p && typeof p.pot === 'number') p.pot = Math.round(p.pot * (1 + 0.08 * f)); return p; };
  function golemWork(s, t, evs) {
    var g = W.petLvl(s, 'golem'); if (!g || !s.raid) return;
    var every = (12 - 0.5 * (g - 1)) * H; if (!s.v10.golemT) s.v10.golemT = t;
    while (t - s.v10.golemT >= every) { s.v10.golemT += every; if (s.raid.shields < D.RAID.maxShields) { s.raid.shields++; if (evs) evs.push({ type: 'golemShield' }); } }
  }

  /* ---------- летопись (сезонный альбом) ---------- */
  W.season = function (t) { return Math.floor(E.dayIndex(t) / D.ALBUM.days); };
  W.seasonEnd = function (t) { return E.localMidnight((W.season(t) + 1) * D.ALBUM.days); };
  function albumEnsure(s, t) {
    var se = W.season(t), A = s.album;
    if (A.season === se) return A;
    var main = D.COLLECTIONS.filter(function (c) { return !c.event && c.unlock <= Math.max(1, s.level); });
    var cols = []; for (var i = 0; i < D.ALBUM.pages && main.length; i++) cols.push(main.splice((se * 5 + i * 3) % main.length, 1)[0].id);
    s.album = { season: se, cols: cols, got: {}, stars: (A && A.stars) || 0, pages: {}, full: false };
    return s.album;
  }
  W.album = function (s, t) { return albumEnsure(s, t != null ? t : s.time.high); };
  W.pageCount = function (A, col) { var c = D.COL_BY_ID[col]; return { got: c.cards.filter(function (k) { return A.got[k.id]; }).length, n: c.cards.length }; };
  W.pageClaim = function (s, col, rng, now) {
    var A = W.album(s, now); if (A.cols.indexOf(col) < 0 || A.pages[col]) return { ok: false };
    var p = W.pageCount(A, col); if (p.got < p.n) return { ok: false, reason: 'Страница не заполнена' };
    A.pages[col] = 1; s.stats.albumPages++; var r = { reward: D.ALBUM.page, res: E.applyReward(s, D.ALBUM.page, rng, null, now) };
    if (Object.keys(A.pages).length === A.cols.length && !A.full) { A.full = true; r.full = E.applyReward(s, D.ALBUM.full, rng, null, now); if (s.cos.frames.indexOf('album') < 0) { s.cos.frames.push('album'); r.frame = 'album'; } }
    return Object.assign({ ok: true }, r);
  };
  W.starBuy = function (s, id, now) {
    var it = D.ALBUM.shop.filter(function (x) { return x.id === id; })[0], A = W.album(s, now); if (!it) return { ok: false };
    if (A.stars < it.stars) return { ok: false, reason: 'Не хватает звёзд' };
    A.stars -= it.stars; return { ok: true, res: E.applyReward(s, { chest: it.chest }, null, null, now) };
  };
  var _give = E.giveCard;
  E.giveCard = function (s, id, now) {
    var r = _give.apply(this, arguments), card = D.CARD_BY_ID[id];
    if (card && s.album) {
      var A = albumEnsure(s, now != null ? now : s.time.high);
      if (A.cols.indexOf(card.col) >= 0) { if (A.got[id]) { A.stars += D.ALBUM.stars[card.r] || 1; if (r && typeof r === 'object') r.star = D.ALBUM.stars[card.r]; } else A.got[id] = 1; }
    }
    if (s.pets) petUnlocks(s, null);
    return r;
  };

  /* ---------- турнир (3 дня) ---------- */
  function betMax(s) { var b = 1; D.BETS.forEach(function (x) { if (s.level >= x.lvl) b = x.x; }); return b; }
  W.tourId = function (t) { return Math.floor(E.dayIndex(t) / D.TOUR.days); };
  function tourEnsure(s, t, evs) {
    var id = W.tourId(t), T = s.tour;
    if (T.id === id) return T;
    if (T.id >= 0 && !T.done) { var res = W.tourBoard(s, E.localMidnight((T.id + 1) * D.TOUR.days)); T.place = res.place; T.done = true; if (evs) evs.push({ type: 'tourEnd', place: res.place }); }
    var prev = T.id >= 0 && T.done && !T.claimed ? { place: T.place, id: T.id } : (T.prev || null);
    s.tour = { id: id, pts: 0, base: Math.max(30, Math.round(0.5 * D.TOUR.days * DAY / E.derived(s, t).regenMs)), prev: prev, done: false };
    return s.tour;
  }
  W.tour = function (s, t) { return tourEnsure(s, t != null ? t : s.time.high); };
  W.tourBoard = function (s, t) {
    var T = s.tour, start = E.localMidnight(T.id * D.TOUR.days), end = E.localMidnight((T.id + 1) * D.TOUR.days);
    var f = Math.max(0, Math.min(1, (t - start) / (end - start))), rows = [];
    for (var i = 0; i < D.TOUR.bots; i++) {
      var m = 0.1 + 1.6 * Math.pow(hash01(T.id * 31 + i * 7.3), 1.8), wob = 0.85 + 0.3 * hash01(T.id + i * 3.1 + Math.floor(f * 12));
      rows.push({ name: D.TOUR.names[i], pts: Math.round(T.base * m * Math.pow(f, 0.9) * Math.min(1.1, wob)), bot: true });
    }
    rows.push({ name: 'Вы', pts: T.pts, me: true });
    rows.sort(function (a, b) { return b.pts - a.pts || (a.me ? -1 : 1); });
    var place = 1; rows.forEach(function (r, i) { if (r.me) place = i + 1; });
    return { rows: rows, place: place, start: start, end: end };
  };
  W.tourPrize = function (place) { for (var i = 0; i < D.TOUR.prizes.length; i++) if (place <= D.TOUR.prizes[i].to) return D.TOUR.prizes[i].rw; return null; };
  W.tourClaim = function (s, rng, now) {
    var T = W.tour(s, now), p = T.prev; if (!p) return { ok: false };
    var rw = W.tourPrize(p.place); T.prev = null; if (p.place <= 3) s.stats.tourPodium++; if (p.place === 1) s.stats.tourWins++;
    return { ok: true, place: p.place, reward: rw, res: rw ? E.applyReward(s, rw, rng, null, now) : null };
  };

  /* ---------- событие с напарником (5 дней из 10) ---------- */
  W.partnerWin = function (t) { var di = E.dayIndex(t), c = Math.floor(di / D.PARTNER.cycle), off = di - c * D.PARTNER.cycle; return { id: c, on: off < D.PARTNER.days, start: E.localMidnight(c * D.PARTNER.cycle), end: E.localMidnight(c * D.PARTNER.cycle + D.PARTNER.days), next: E.localMidnight((c + 1) * D.PARTNER.cycle) }; };
  function partnerEnsure(s, t) {
    var w = W.partnerWin(t), P = s.partner;
    if (P.id === w.id) return P;
    var k = ((w.id % D.PARTNER.who.length) + D.PARTNER.who.length) % D.PARTNER.who.length;
    s.partner = { id: w.id, who: D.PARTNER.who[k], goal: D.PARTNER.goalName[k], need: Math.round(40 * betMax(s) * D.PARTNER.days), pts: 0, got: 0 };
    return s.partner;
  }
  W.partner = function (s, t) {
    t = t != null ? t : s.time.high; var P = partnerEnsure(s, t), w = W.partnerWin(t);
    var f = Math.max(0, Math.min(1, (t - w.start) / (w.end - w.start)));
    var mate = Math.round(P.need * D.PARTNER.share * f), total = Math.min(P.need, P.pts + mate);
    return { P: P, w: w, mate: mate, total: total, frac: total / P.need };
  };
  W.partnerClaim = function (s, rng, now) {
    var I = W.partner(s, now), P = I.P, out = [];
    while (P.got < D.PARTNER.miles.length && I.frac >= D.PARTNER.miles[P.got].p) { var m = D.PARTNER.miles[P.got]; out.push({ reward: m.rw, res: E.applyReward(s, m.rw, rng, null, now) }); P.got++; if (P.got === D.PARTNER.miles.length) s.stats.partnerDone++; }
    return { ok: out.length > 0, got: out };
  };

  /* ---------- очки за вращения ---------- */
  var _spin = E.spin;
  E.spin = function (s, now, rng) {
    ensure(s); bind(s);
    var r = _spin.apply(this, arguments);
    if (r && r.ok !== false && r.line) {
      var t = s.time.high, T = tourEnsure(s, t, r.v10ev = []), bet = s.bet || 1, p = D.TOUR.pts;
      var pts = (r.line.combo ? p.spinPerBet * bet : 0) + (r.line.triple ? p.triple * bet : 0) + (r.line.jackpot ? p.jackpot * bet : 0) + (r.swordAttack ? p.attack : 0);
      T.pts += pts; r.tourPts = pts;
      var w = W.partnerWin(t); if (w.on && r.line.combo) { partnerEnsure(s, t).pts += 3 * bet; r.partnerPts = 3 * bet; }
      levelRewards(s, rng, r.v10ev); petUnlocks(s, r.v10ev);
    }
    return r;
  };
  var _tick = E.tick;
  E.tick = function (s, now) {
    ensure(s); bind(s);
    var evs = _tick.apply(this, arguments), t = s.time.high;
    tourEnsure(s, t, evs); albumEnsure(s, t); partnerEnsure(s, t);
    levelRewards(s, rngFor(s), evs); petUnlocks(s, evs); golemWork(s, t, evs);
    if (W.canMove(s).ok && !s.v10.moveHint) { s.v10.moveHint = s.land.n; evs.push({ type: 'landReady' }); }
    return evs;
  };

  /* ---------- сюжет: новые цели и «застревание» ---------- */
  var _obj = E.objProgress;
  E.objProgress = function (s, o) {
    if (o.type === 'land') return Math.min(o.t, s.land ? s.land.n : 1);
    if (o.type === 'pets') return Math.min(o.t, W.petCount(s));
    if (o.type === 'tour') return Math.min(o.t, s.stats.tourPodium || 0);
    if (o.type === 'album') return Math.min(o.t, s.stats.albumPages || 0);
    // 0.10: относительная цель «изучить N навыков», когда изучать уже нечего, засчитывается (раньше сюжет вставал на главе 7)
    if (o.type === 'rel' && o.stat === 'researched' && D.SKILLS.every(function (k) { return (s.skills[k.id] || 0) >= D.SKILL_MAX; }) && !s.research) return o.t;
    if (o.type === 'rel' && o.stat === 'upgrades' && D.BUILDINGS.every(function (b) { return s.bld[b.id] >= D.BLD_MAX; })) return o.t;
    return _obj.apply(this, arguments);
  };

  /* ---------- ускорение стройки за монеты (трата лишнего золота) ---------- */
  D.SKIP_COINS_B_PER_MIN = 10;
  W.skipCoinsCost = function (s, j, t) { if (!j || j.start == null) return 0; return Math.round(E.derived(s, t).B * D.SKIP_COINS_B_PER_MIN * Math.max(1, Math.ceil((j.end - t) / MIN))); };
  W.skipCoins = function (s, idx, now) {
    E.tick(s, now); var j = s.builds[idx]; if (!j || j.start == null) return { ok: false, reason: 'Стройка ещё не началась' };
    var c = W.skipCoinsCost(s, j, s.time.high); if (s.coins < c) return { ok: false, reason: 'Не хватает монет' };
    s.coins -= c; j.end = s.time.high; var ev = []; E.processBuilds(s, s.time.high, ev); return { ok: true, coins: c, ev: ev };
  };

  /* ---------- оправы ---------- */
  W.setFrame = function (s, id) { if (id && s.cos.frames.indexOf(id) < 0) return false; s.cos.on = id || null; return true; };
  W.unseenRaids = function (s) { return (s.raid && s.raid.log || []).filter(function (e) { return e.dir === 'in' && e.id > (s.v10.raidSeen || 0); }); };
})(typeof globalThis !== 'undefined' ? globalThis : this);
