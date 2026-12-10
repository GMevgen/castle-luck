/* Замок удачи — интерфейс. */
(function () {
  'use strict';
  var D = CL.Data, E = CL.Engine, S = CL.Sfx;
  var rng = new CL.Rng(); // crypto.getRandomValues
  var SAVE_KEY = 'castleLuck.save', BAK_KEY = 'castleLuck.save.bak';
  var state, screen = 'slot', qtab = 'story', spinning = false, auto = false, coinOffset = 0, lastWin = '';
  var reelPos = [40, 45, 50], cellH = 100, strips = [], modalStack = [], sheetCtx = null, readyChests = {};
  var fps = { frames: 0, t0: 0, samples: [] };
  var IC = { coin: 'img/sym/0.webp', energy: 'img/sym/3.webp', xp: 'img/sym/4.webp', mana: 'img/sym/5.webp', key: 'img/sym/8.webp',
             seal: 'img/skill/5.webp', cards: 'img/sym/6.webp', chest: 'img/sym/7.webp', bag: 'img/sym/1.webp' };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function now() { return Date.now() + (window.__timeOffset || 0); }

  /* ---------- форматирование ---------- */
  function grp(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f'); }
  function fmt(n) {
    n = Math.round(n || 0); var a = Math.abs(n);
    if (a < 100000) return grp(n);
    if (a < 1e6) return (n / 1e3).toFixed(a < 1e5 ? 1 : 0).replace('.', ',') + ' тыс';
    if (a < 1e9) return (n / 1e6).toFixed(2).replace(/\.?0+$/, '').replace('.', ',') + ' млн';
    if (a < 1e12) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '').replace('.', ',') + ' млрд';
    return (n / 1e12).toFixed(2).replace(/\.?0+$/, '').replace('.', ',') + ' трлн';
  }
  /* v0.6: компактные числа для верхней панели: 9 999 · 12.5K · 125K · 1.2M · 3.4B */
  function fmtK(n) {
    n = Math.round(n || 0); var a = Math.abs(n), u = '', v = n;
    if (a < 10000) return grp(n);
    if (a < 1e6) { v = n / 1e3; u = 'K'; } else if (a < 1e9) { v = n / 1e6; u = 'M'; } else if (a < 1e12) { v = n / 1e9; u = 'B'; } else { v = n / 1e12; u = 'T'; }
    var av = Math.abs(v), s = av < 100 ? (Math.floor(av * 10) / 10).toFixed(1).replace(/\.0$/, '') : String(Math.floor(av));
    return (v < 0 ? '-' : '') + s + u;
  }
  function fmtTime(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    if (d) return d + 'д ' + h + 'ч'; if (h) return h + 'ч ' + (m < 10 ? '0' : '') + m + 'м';
    if (m) return m + 'м ' + (sec < 10 ? '0' : '') + sec + 'с'; return sec + 'с';
  }
  function fmtXp(x) { x = Math.round((x || 0) * 10) / 10; return String(x).replace('.', ','); }
  function plural(n, a, b, c) { n = Math.abs(n) % 100; var n1 = n % 10; if (n > 10 && n < 20) return c; if (n1 > 1 && n1 < 5) return b; if (n1 === 1) return a; return c; }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pill(icon, txt) { return '<span class="pill"><img src="' + icon + '">' + txt + '</span>'; }
  function bar(v, max, cls) { return '<div class="bar ' + (cls || '') + '"><i style="width:' + Math.min(100, max ? v / max * 100 : 0).toFixed(1) + '%"></i></div>'; }
  function timerSpan(end) { return '<span class="timer" data-end="' + end + '">' + fmtTime(end - now()) + '</span>'; }
  function rewardPills(rw) {
    var d = E.derived(state), out = [];
    if (rw.coinsB) out.push(pill(IC.coin, fmt(rw.coinsB * d.B)));
    if (rw.energy) out.push(pill(IC.energy, '+' + rw.energy));
    if (rw.mana) out.push(pill(IC.mana, '+' + rw.mana));
    if (rw.keys) out.push(pill(IC.key, '+' + rw.keys));
    if (rw.chest != null) out.push(pill(D.CHESTS[rw.chest].img, D.CHESTS[rw.chest].name.split(' ')[0]));
    if (rw.cards) out.push(pill(IC.cards, '+' + rw.cards));
    if (rw.eventCards) out.push(pill(IC.cards, '+' + rw.eventCards + ' карт события'));
    if (rw.seals) out.push(pill(IC.seal, '+' + rw.seals));
    return out.join(' ');
  }

  /* ---------- сохранение ---------- */
  /* 0.9.7: ежедневные снимки сохранения (последние 5 дней) + снимок «перед действием» (сброс, импорт, восстановление, до 2 шт.).
     Повреждённое основное сохранение (ошибка разбора/миграции или более новая версия) не затирается: оно откладывается
     в castleLuck.save.broken, а резервная копия при первой записи не перезаписывается им. */
  var SNAP_KEY = 'castleLuck.snaps', BROKEN_KEY = 'castleLuck.save.broken', SNAP_DAYS = 5, SNAP_MANUAL = 2, keepBak = false;
  function snapsGet() { try { var a = JSON.parse(localStorage.getItem(SNAP_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function snapsPut(a) {
    for (var k = 0; k < 4; k++) { try { localStorage.setItem(SNAP_KEY, JSON.stringify(a)); return true; } catch (e) { if (a.length <= 1) return false; a = a.slice(0, a.length - 1); } }   // мало места — отбрасываем самые старые
    return false;
  }
  function snapOf(st, why) { return { why: why, at: Date.now(), d: E.dayKey(now()), lvl: st.level, coins: E.safeCoins(st.coins), name: (st.hero && st.hero.name) || '', data: E.serialize(st) }; }
  function snapTrim(a) {
    var day = a.filter(function (x) { return x.why === 'day'; }).slice(0, SNAP_DAYS), man = a.filter(function (x) { return x.why !== 'day'; }).slice(0, SNAP_MANUAL);
    return day.concat(man).sort(function (x, y) { return y.at - x.at; });
  }
  function snapshot(why, st) { if (!(st || state)) return; var a = snapsGet(); a.unshift(snapOf(st || state, why)); snapsPut(snapTrim(a)); }
  function dailySnap() {
    var a = snapsGet(), dk = E.dayKey(now());
    if (a.some(function (x) { return x.why === 'day' && x.d === dk; })) return;
    a.unshift(snapOf(state, 'day')); snapsPut(snapTrim(a));
  }
  function quarantine(raw, err) {
    try { var old = localStorage.getItem(BROKEN_KEY); if (old && JSON.parse(old).raw === raw) return; localStorage.setItem(BROKEN_KEY, JSON.stringify({ at: Date.now(), err: String(err && err.message || err), raw: raw })); } catch (e) { }
  }
  function loadRaw(raw) {   // сохранение из более новой версии игры не «мигрируем» вниз — это его испортит
    var o = JSON.parse(raw), c = E.checkSave(o);
    if (!c.ok && (o.v || o.version || 0) > D.SAVE_VERSION) throw new Error(c.reason);
    return E.migrate(o, now());
  }
  function load() {
    var src = 'new', raw;
    try { raw = localStorage.getItem(SAVE_KEY); if (raw) { state = loadRaw(raw); src = 'main'; } } catch (e) { console.warn('save main', e); state = null; if (raw) { quarantine(raw, e); keepBak = true; loadErr = e; } }
    if (!state) try { raw = localStorage.getItem(BAK_KEY); if (raw) { state = loadRaw(raw); src = 'backup'; } } catch (e) { state = null; }
    if (!state) { var sn = snapsGet(); for (var i = 0; i < sn.length && !state; i++) try { state = loadRaw(sn[i].data); src = 'snapshot'; } catch (e) { state = null; } }
    if (!state && window.AndroidBridge) try { raw = window.AndroidBridge.load(); if (raw) { state = E.deserialize(raw, now()); src = 'android'; } } catch (e) { state = null; }
    if (!state) { state = E.newState(now()); src = loadErr ? 'broken' : 'new'; }
    return src;
  }
  var loadErr = null;
  var saveTimer = null;
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); }
  function saveNow() {
    clearTimeout(saveTimer);
    var j = E.serialize(state);
    try { var prev = localStorage.getItem(SAVE_KEY); if (prev && !keepBak) localStorage.setItem(BAK_KEY, prev); localStorage.setItem(SAVE_KEY, j); keepBak = false; } catch (e) { console.warn(e); }
    try { dailySnap(); } catch (e) { }
    if (window.AndroidBridge) try { window.AndroidBridge.save(j); } catch (e) { }
  }

  /* ---------- модальные окна ---------- */
  function openOverlay(inner, cls, onClose) {
    var o = document.createElement('div'); o.className = 'overlay ' + (cls || '');
    o.innerHTML = inner; $('#app').appendChild(o);
    var m = { el: o, onClose: onClose }; modalStack.push(m);
    o.addEventListener('click', function (e) { if (e.target === o && !o.classList.contains('center')) closeModal(m); });
    return m;
  }
  function closeModal(m) {
    m = m || modalStack[modalStack.length - 1]; if (!m) return;
    var i = modalStack.indexOf(m); if (i >= 0) modalStack.splice(i, 1);
    if (m.el.parentNode) m.el.parentNode.removeChild(m.el);
    if (sheetCtx && sheetCtx.m === m) sheetCtx = null;
    if (m.onClose) m.onClose();
    setTimeout(function () { if (typeof pumpScenes === 'function') pumpScenes(); }, 350);
  }
  function modalOpen() { return tutOpen || modalStack.length > 0 || !!$('.story') || !!$('.viewer'); }
  function openSheet(title, renderFn) {
    var m = openOverlay('<div class="sheet"><div class="grab"><h2 style="margin:0">' + title + '</h2><button class="close" data-act="close" aria-label="Закрыть">✕</button></div><div class="content"></div></div>');
    sheetCtx = { m: m, render: renderFn };
    m.el.querySelector('.content').innerHTML = renderFn();
    return m;
  }
  function refreshSheet() {
    if (!sheetCtx || !sheetCtx.m.el.parentNode) return;
    var sh = sheetCtx.m.el.querySelector('.sheet'), top = sh.scrollTop;
    sheetCtx.m.el.querySelector('.content').innerHTML = sheetCtx.render(); sh.scrollTop = top;
  }
  function dialog(html, buttons) {
    var b = (buttons || [{ t: 'Отлично!', act: 'close' }]).map(function (x) { return '<button class="btn ' + (x.cls || '') + ' wide" data-act="' + x.act + '" ' + (x.data || '') + '>' + x.t + '</button>'; }).join('<div style="height:8px"></div>');
    return openOverlay('<div class="dialog">' + html + '<div style="margin-top:12px">' + b + '</div></div>', 'center');
  }
  var queue = [];
  function enqueue(fn) { queue.push(fn); if (queue.length === 1) fn(); }
  function dequeue() { queue.shift(); if (queue.length) setTimeout(queue[0], 120); }
  function queuedDialog(html, buttons) { enqueue(function () { var m = dialog(html, buttons); m.onClose = dequeue; }); }
  function toast(html, img, opt) {   // 0.9.3: opt.cls / opt.ms — реплики жителей держатся дольше
    opt = opt || {};
    var t = document.createElement('div'); t.className = 'toast' + (opt.cls ? ' ' + opt.cls : ''); t.innerHTML = (img ? '<img src="' + img + '">' : '') + '<span>' + html + '</span>';
    var box = $('#toasts'); box.appendChild(t); while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, opt.ms || 2900);
  }
  /* 0.9.3: вибрация (Настройки → Вибрация). В APK — через мост Android, в браузере — navigator.vibrate, если есть */
  function haptic(ms) {
    if (!state || state.settings.vibro === false) return;
    try { if (window.AndroidBridge && AndroidBridge.vibrate) AndroidBridge.vibrate(Array.isArray(ms) ? ms.reduce(function (a, b) { return a + b; }, 0) : ms | 0); else if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { }
  }

  /* ---------- награды ---------- */
  /* «Живая» карта: мерцание, лёгкое покачивание, параллакс-наклон пальцем, частицы для эпических/легендарных */
  function particles(r) { return (r === 'E' || r === 'L') ? '<span class="pt">' + (r === 'L' ? '<i></i><i></i><i></i><i></i><i></i><i></i>' : '<i></i><i></i><i></i><i></i>') + '</span>' : ''; }
  var cardSeq = 0;
  function cardMini(res, delay) {
    var c = D.CARD_BY_ID[res.id];
    return '<div class="kcard live tilt r-' + c.r + ' flip" style="animation-delay:' + (delay || 0) + 'ms;--d:' + ((cardSeq++ % 7) * 0.7).toFixed(1) + 's"><img src="' + c.img + '" loading="lazy">' + particles(c.r) + '<div class="kn">' + esc(c.name) + '</div>' + (res.isNew ? '<span class="new">НОВАЯ</span>' : '') + '</div>';
  }
  function rewardHTML(r) {
    if (!r) return '';
    var it = [];
    if (r.coins) it.push('<div class="rw"><img src="' + IC.coin + '">' + fmt(r.coins) + '</div>');
    if (r.energy) it.push('<div class="rw"><img src="' + IC.energy + '">+' + r.energy + '</div>');
    if (r.mana) it.push('<div class="rw"><img src="' + IC.mana + '">+' + r.mana + '</div>');
    if (r.keys) it.push('<div class="rw"><img src="' + IC.key + '">+' + r.keys + '</div>');
    if (r.seals) it.push('<div class="rw"><img src="' + IC.seal + '">+' + r.seals + '</div>');
    if (r.chest != null) it.push('<div class="rw"><img src="' + D.CHESTS[r.chest].img + '">' + D.CHESTS[r.chest].name.split(' ')[0] + '</div>');
    var h = it.length ? '<div class="rewards">' + it.join('') + '</div>' : '';
    if (r.cards && r.cards.length) h += '<div class="mini-cards">' + r.cards.map(function (c, i) { return cardMini(c, i * 90); }).join('') + '</div>';
    if (r.chestToCoins) h += '<div class="muted small">Нет места для сундука — он превращён в монеты.</div>';
    return h;
  }
  function showReward(title, r, img) {
    var cl = (r && r.cards || []).filter(function (c) { return c.completed; });
    queuedDialog((img ? '<img src="' + img + '" style="width:120px;height:120px;object-fit:contain;margin:0 auto 6px">' : '') + '<h2>' + title + '</h2>' + rewardHTML(r));
    cl.forEach(function (c) { showCollectionDone(c.completed); });
    if (r && r.cards && r.cards.length) S.card();
  }
  function showCollectionDone(cd) {
    var col = D.COL_BY_ID[cd.col], k; var bonus = [];
    for (k in col.bonus) bonus.push(D.BONUS_TEXT[k](col.bonus[k]));
    queuedDialog('<div class="cgrid" style="margin-bottom:10px">' + col.cards.map(function (c, i) { return '<div class="kcard live tilt flip r-' + c.r + '" style="animation-delay:' + i * 80 + 'ms;--d:' + (i * 0.5) + 's"><img src="' + c.img + '">' + particles(c.r) + '<div class="kn">' + esc(c.name) + '</div></div>'; }).join('') + '</div>' +
      '<h2>Коллекция собрана!</h2><div class="serif" style="font-size:18px">«' + col.name + '»</div><p>Постоянный бонус: <b class="ok">' + bonus.join(', ') + '</b></p>' + rewardHTML({ coins: E.derived(state).B * cd.reward.coinsB, energy: cd.reward.energy, chest: cd.reward.chest }));
    S.bigWin();
  }
  function showLevelUps(list) {
    list.forEach(function (lu) {
      var newBet = D.BETS.filter(function (b) { return b.lvl === lu.level; })[0];
      var cols = D.COLLECTIONS.filter(function (c) { return !c.event && c.unlock === lu.level; });
      var blds = D.BUILDINGS.filter(function (b) { return b.unlock === lu.level; });
      var extra = [];
      if (newBet) extra.push('Новая ставка: <b>×' + newBet.x + '</b>');
      cols.forEach(function (c) { extra.push('Новая коллекция: <b>' + c.name + '</b>'); });
      blds.forEach(function (b) { extra.push('Можно построить: <b>' + b.name + '</b>'); });
      queuedDialog('<div class="lvl" style="width:90px;height:90px;font-size:38px;margin:4px auto 10px">' + lu.level + '</div><h2>Новый уровень!</h2>' +
        rewardHTML({ energy: lu.reward.energy, coins: E.derived(state).B * lu.reward.coinsB, keys: lu.reward.keys }) + (extra.length ? '<p>' + extra.join('<br>') + '</p>' : ''));
      S.level();
    });
  }

  /* ---------- верхняя панель и навигация ---------- */
  function buildTop() {
    $('#top').innerHTML =
      '<button class="lvl" data-act="profile" id="tLvl"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" fill="none" stroke="rgba(0,0,0,.5)" stroke-width="4"/><circle id="tRing" cx="26" cy="26" r="24" fill="none" stroke="#7cc4ff" stroke-width="4" stroke-linecap="round" stroke-dasharray="150.8" stroke-dashoffset="150.8"/></svg><span id="tLv">1</span></button>' +
      resChip('coins', IC.coin, 'tCoins', '') + resChip('energy', IC.energy, 'tEnergy', 'tEnergyMax') +
      resChip('mana', IC.mana, 'tMana', 'tManaMax') + resChip('keys', IC.key, 'tKeys', 'tKeysMax') +
      '<button class="gear" data-act="settings" aria-label="Настройки">⚙</button>';
  }
  function resChip(k, ic, id, idMax) {
    return '<button class="res ' + k + '" data-act="resInfo" data-r="' + k + '" aria-label="' + RES_NAME[k] + '"><span class="ri"' + (k === 'energy' ? ' id="tERing"' : '') + '><img src="' + ic + '" alt=""></span>' +
      '<span class="tx"><b class="v" id="' + id + '">0</b>' + (idMax ? '<span class="mx" id="' + idMax + '"></span>' : '') + '</span></button>';
  }
  var RES_NAME = { coins: 'Монеты', energy: 'Энергия', mana: 'Мана', keys: 'Ключи' };
  function resInfo(k) {
    var d = E.derived(state, now()), t;
    if (k === 'coins') t = 'Монеты: ' + grp(state.coins) + '. Лимита нет — копите сколько угодно.';
    else if (k === 'energy') t = 'Энергия: ' + state.energy + ' из ' + d.maxEnergy + (state.energy >= d.maxEnergy ? '. Полная!' : '. +1 через ' + fmtTime(state.energyT + d.regenMs - Math.max(now(), state.time.high)));
    else if (k === 'mana') t = 'Мана: ' + state.mana + ' из ' + d.maxMana + '. Для заклинаний Башни архимага.';
    else t = 'Ключи: ' + state.keys + ' из ' + d.maxKeys + '. Открывают сундуки сразу. Связку расширяет Склад.';
    toast(t, IC[k === 'coins' ? 'coin' : k === 'keys' ? 'key' : k]);
  }
  function updateTop() {
    var d = E.derived(state, now()), need = D.xpNeed(state.level);
    $('#tLv').textContent = state.level;
    $('#tRing').setAttribute('stroke-dashoffset', (150.8 * (1 - Math.min(1, state.xp / need))).toFixed(1));
    $('#tCoins').textContent = fmtK(state.coins - coinOffset);
    $('#tEnergy').textContent = fmtK(state.energy);
    $('#tEnergyMax').textContent = '/' + fmtK(d.maxEnergy);
    var ep = state.energy >= d.maxEnergy ? 100 : 100 * (1 - Math.max(0, state.energyT + d.regenMs - Math.max(now(), state.time.high)) / d.regenMs);
    $('#tERing').style.setProperty('--p', ep.toFixed(1));
    $('#tMana').textContent = fmtK(state.mana);
    $('#tManaMax').textContent = '/' + fmtK(d.maxMana);
    $('#tKeys').textContent = fmtK(state.keys);
    $('#tKeysMax').textContent = '/' + fmtK(d.maxKeys);
    var n = E.notifications(state, now()); $('#top').classList.toggle('has-new', !!n.quests);
    setBadge('castle', n.castle); setBadge('quests', n.quests); setBadge('events', n.events);
    updateDeco();
  }
  function setBadge(id, n) { var b = $('#nav [data-to="' + id + '"] .badge'); if (!b) return; b.textContent = n; b.classList.toggle('hidden', !n); }
  function buildNav() {
    var ev = E.currentEvent(now()).ev;
    var items = [['slot', 'Удача', 'img/sym/2.webp'], ['castle', 'Замок', 'img/bld/citadel.webp'], ['cards', 'Карты', IC.cards], ['quests', 'Задания', IC.xp], ['events', 'Событие', ev.banner]];
    $('#nav').innerHTML = items.map(function (it) { return '<button data-act="go" data-to="' + it[0] + '" class="' + (screen === it[0] ? 'on' : '') + '"><img src="' + it[2] + '"><span>' + it[1] + '</span><span class="badge hidden">0</span></button>'; }).join('');
  }
  function go(to) {
    if (spinning && to !== 'slot') { auto = false; }
    if (to !== 'castle' && iso) { iso.destroy(); iso = null; }
    screen = to; buildNav(); renderScreen(); updateTop(); $('#screen').scrollTop = 0;
  }
  function renderScreen() {
    var el = $('#screen');
    if ($('#app')) $('#app').classList.toggle('slot-deco', screen === 'slot' && slotDeco());
    el.classList.toggle('iso-mode', screen === 'castle');
    if (screen !== 'castle' && iso) { iso.destroy(); iso = null; }
    if (screen === 'slot') { el.innerHTML = renderSlot(); mountSlot(); }
    else if (screen === 'castle') { if (iso && iso.alive() && $('#isoHud')) updateCastle(); else { el.innerHTML = renderCastle(); mountCastle(); } }
    else if (screen === 'cards') el.innerHTML = renderCards();
    else if (screen === 'quests') el.innerHTML = renderQuests();
    else if (screen === 'events') el.innerHTML = renderEvents();
  }
  function refreshAll() {
    updateTop();
    if (screen === 'slot') { updateSlotUI(); }
    else { var el = $('#screen'), top = el.scrollTop; renderScreen(); el.scrollTop = top; }
    refreshSheet(); save();
  }

  /* ---------- экран слота ---------- */
  function stripHTML() {
    var h = ''; for (var k = 0; k < 3; k++) for (var i = 0; i < D.STRIP.length; i++) h += '<div class="cell"><img src="' + D.SYMBOLS[D.STRIP[i]].img + '" alt=""></div>';
    return h;
  }
  function renderSlot() {
    var ce = E.currentEvent(now());
    return '<div class="slot"><div class="bgimg" style="background-image:url(img/ui/castle_bg.webp)"></div>' +
      '<button class="goalline" id="goalLine" data-act="goal"><span class="gl-t" id="goalTxt"></span><span class="pill gl-ev">' + timerSpan(ce.end) + '</span></button>' +
      '<button class="evstrip" data-act="go" data-to="events"><img src="' + ce.ev.banner + '"><div class="grow" style="text-align:left"><b>' + ce.ev.name + '</b><div class="small muted">' + ce.ev.bonusText + '</div></div><span class="pill">' + timerSpan(ce.end) + '</span>' + (window.CLF ? CLF.slotPill() : '') + '</button>' +
      evBarHTML(ce) + (window.CLX ? CLX.slotBarHTML() : '') +
      (slotDeco() ? decoTop(ce) : '') +
      '<div class="machine"><div class="title">✦ Колесо Судьбы ✦</div><div class="reels" id="reels">' +
      [0, 1, 2].map(function (i) { return '<div class="reel" id="reel' + i + '"><div class="strip" id="strip' + i + '">' + stripHTML() + '</div><div class="hl"></div></div>'; }).join('') +
      '<div class="payline"></div></div></div>' +
      (slotDeco() ? '<div class="tdeco tenergy"><div class="trk"><i id="tEnFill"></i><b id="tEnTxt"></b></div><div class="plank" id="tEnNext"></div></div>' : '') +
      '<div class="winline" id="winline">' + (lastWin || '<span class="muted">Потяните рычаг судьбы — нажмите «Крутить»</span>') + '</div>' +
      '<div class="spells-active" id="spellsActive"></div>' +
      '<div class="controls">' + (slotDeco() ? '<button class="tdeco tcards" data-act="go" data-to="cards" aria-label="Карты"><img src="img/extra/cards.webp" alt=""></button>' : '') + '<div class="betbox"><span class="small muted">Ставка</span><span class="val" id="betVal">×1</span><div class="arrows"><button data-act="bet" data-d="-1" aria-label="меньше">−</button><button data-act="bet" data-d="1" aria-label="больше">+</button></div></div>' +
      '<button class="spinbtn" id="spinBtn" data-act="spin">' + (slotDeco() ? 'СПИН' : 'КРУТИТЬ') + '<small id="spinCost"></small></button>' +
      '<div class="side"><button class="toggle" id="autoBtn" data-act="auto">АВТО</button><button class="toggle" id="turboBtn" data-act="turbo">ТУРБО</button></div></div>' +
      '<div class="row"><button class="btn sec sm grow" data-act="spells">✨ Заклинания</button><button class="btn sec sm grow" data-act="paytable">📜 Выплаты</button></div>' + (window.CLX ? CLX.slotButtonsHTML() : '') +
      '<div class="chests" id="chests"></div>' +
      '</div>';
  }
  /* 0.9.1: украшения экрана удачи только в стиле «Монеточка» (slotDeco) */
  function slotDeco() { return !!(window.CL && CL.Theme && CL.Theme.iso && CL.Theme.iso('slotDeco', false)); }
  function decoTop(ce) {
    var h = { img: D.CHARS.hero.img, name: D.CHARS.hero.name };
    return '<div class="tdeco troof"><img class="roofimg" src="img/extra/roof.webp" alt="">' +
      '<button class="tjar" data-act="go" data-to="events"><img src="img/extra/jar.webp" alt=""><span class="tag">' + timerSpan(ce.end) + '</span></button>' +
      '<div class="tplate"><img src="' + h.img + '" alt=""><div class="tpt"><b>' + esc(h.name).toUpperCase() + '</b><span><img src="' + IC.coin + '" alt=""><i id="tPlCoins"></i></span></div><em id="tPlBet">Х 1</em></div>' +
      '<img class="twand" src="img/extra/wand.webp" alt="">' +
      '<span class="tshd" id="tShd"></span><button class="trac" data-act="xch"><img src="img/extra/raccoon.webp" alt=""><span class="plank">ОБМЕНЯТЬ</span></button></div>' +
      '<img class="tdeco tpup" src="img/guide/raven.webp" alt="">';
  }
  function updateDeco() {
    var c = $('#tPlCoins'); if (!c) return;
    var d = E.derived(state, now()); c.textContent = grp(state.coins - coinOffset); $('#tShd').textContent = '🛡×' + ((state.raid && state.raid.shields) || 0); $('#tPlBet').textContent = 'Х ' + state.bet;
    $('#tEnTxt').textContent = state.energy + '/' + d.maxEnergy;
    $('#tEnFill').style.width = Math.min(100, state.energy / d.maxEnergy * 100).toFixed(1) + '%';
    var left = state.energyT + d.regenMs - Math.max(now(), state.time.high);
    $('#tEnNext').textContent = state.energy >= d.maxEnergy ? 'Энергия полная' : '+1 энергия через ' + fmtTime(left);
  }
    /* ---------- шкала предметов события (единственное место, где видны предметы) ---------- */
  function evBarHTML(ce) {
    var it = ce.ev.item;
    return '<div class="evbar" id="evbar"><div class="ico" id="evIco"><img src="' + it.img + '" alt=""></div><div class="grow"><div class="small" style="font-weight:800;margin:0 0 3px 2px" id="evTitle"></div><div class="trk"><i id="evFill"></i><span id="evTxt"></span></div></div><div class="erw" id="evRw"></div></div>';
  }
  function updateEvBar() {
    if (!$('#evFill')) return;
    var ce = E.currentEvent(now()), b = E.eventBar(state), rw = b.reward, ic = [];
    $('#evTitle').textContent = ce.ev.item.name + ' · этап ' + (b.stage + 1) + (b.loop ? ' (бонусный)' : ' из ' + D.EVENT_BAR.length);
    $('#evFill').style.width = Math.min(100, b.items / b.need * 100).toFixed(1) + '%';
    $('#evTxt').textContent = b.items + ' / ' + b.need;
    if (rw.energy) ic.push('<img src="' + IC.energy + '">+' + rw.energy);
    if (rw.chest != null) ic.push('<img src="' + D.CHESTS[rw.chest].img + '">');
    else if (rw.eventCards) ic.push('<img src="' + IC.cards + '">');
    else if (rw.keys) ic.push('<img src="' + IC.key + '">');
    else if (rw.mana) ic.push('<img src="' + IC.mana + '">');
    else if (rw.coinsB) ic.push('<img src="' + IC.coin + '">');
    $('#evRw').innerHTML = ic.join('');
  }
  function flyItems(r, onArrive) {
    var app = $('#app'), ico = $('#evIco'); if (!ico || !r.eventItems) { if (onArrive) onArrive(); return; }
    var ar = app.getBoundingClientRect(), tr = ico.getBoundingClientRect(), ev = E.currentEvent(now()).ev, n = Math.min(6, r.eventItems);
    var srcIdx = []; r.syms.forEach(function (sy, i) { if (D.SYMBOLS[sy].id === ev.sym) srcIdx.push(i); }); if (!srcIdx.length) srcIdx = [1];
    for (var i = 0; i < n; i++) (function (i) {
      var reel = $('#reel' + srcIdx[i % srcIdx.length]); if (!reel) return;
      var rr = reel.getBoundingClientRect(), p = document.createElement('img'); p.src = ev.item.img; p.className = 'flyitem';
      var x = rr.left - ar.left + rr.width / 2 - 17 + (i % 3 - 1) * 10, y = rr.top - ar.top + rr.height / 2 - 17;
      p.style.left = x + 'px'; p.style.top = y + 'px'; p.style.animationDelay = (i * 70) + 'ms';
      p.style.setProperty('--dx', (tr.left - ar.left + 6 - x) + 'px'); p.style.setProperty('--dy', (tr.top - ar.top + 6 - y) + 'px');
      app.appendChild(p); setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 800 + i * 70);
    })(i);
    setTimeout(function () { var ic2 = $('#evIco'); if (ic2) { ic2.classList.remove('bump'); void ic2.offsetWidth; ic2.classList.add('bump'); } S.coin(); if (onArrive) onArrive(); }, 650 + n * 70);
  }
  /* выпавшая карта: рубашка переворачивается лицом и улетает к вкладке «Карты» */
  var popQueue = [], popBusy = false;
  function cardPop(res) { popQueue.push(res); if (!popBusy) nextPop(); }
  function nextPop() {
    var res = popQueue.shift(); if (!res) { popBusy = false; return; } popBusy = true;
    var k = D.CARD_BY_ID[res.id], app = $('#app'), el = document.createElement('div'); el.className = 'cardpop';
    var gc = { C: 'rgba(255,240,200,.7)', R: 'rgba(140,200,255,.8)', E: 'rgba(200,150,255,.85)', L: 'rgba(255,210,90,.95)' }[k.r];
    el.style.setProperty('--gc', gc);
    el.innerHTML = '<div class="glow"></div><div class="fl"><div class="back"></div><div class="kcard live r-' + k.r + '"><img src="' + k.img + '">' + particles(k.r) + '<div class="kn">' + esc(k.name) + '</div>' + (res.isNew ? '<span class="new">НОВАЯ</span>' : '') + '</div></div>';
    app.appendChild(el);
    var hold = (k.r === 'E' || k.r === 'L' || res.isNew) ? 1300 : 800;
    setTimeout(function () {
      var nb = $('#nav [data-to="cards"]'), ar = app.getBoundingClientRect(), er = el.getBoundingClientRect();
      if (nb) { var nr = nb.getBoundingClientRect(); el.style.setProperty('--dx', (nr.left + nr.width / 2 - (er.left + er.width / 2)) + 'px'); el.style.setProperty('--dy', (nr.top - (er.top + er.height / 2)) + 'px'); }
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); nextPop(); }, 560);
    }, (state.settings.turbo ? 500 : 900) + hold);
  }
  /* наклон карт пальцем/мышью (параллакс картинки внутри рамки) */
  function tiltAt(el, cx, cy) {
    var r = el.getBoundingClientRect(), x = (cx - r.left) / r.width - 0.5, y = (cy - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', (x * 22).toFixed(1) + 'deg'); el.style.setProperty('--rx', (-y * 22).toFixed(1) + 'deg');
    el.style.setProperty('--tx', (-x * 10).toFixed(1) + 'px'); el.style.setProperty('--ty', (-y * 10).toFixed(1) + 'px');
  }
  function untilt(el) { ['--rx', '--ry', '--tx', '--ty'].forEach(function (v) { el.style.removeProperty(v); }); }
  var tiltEl = null;
  document.addEventListener('pointermove', function (e) {
    var el = e.target.closest && e.target.closest('.tilt');
    if (tiltEl && tiltEl !== el) { untilt(tiltEl); tiltEl = null; }
    if (el) { tiltEl = el; tiltAt(el, e.clientX, e.clientY); }
  }, { passive: true });
  document.addEventListener('pointerdown', function (e) { var el = e.target.closest && e.target.closest('.tilt'); if (el) { tiltEl = el; tiltAt(el, e.clientX, e.clientY); } }, { passive: true });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { document.addEventListener(t, function () { if (tiltEl) { untilt(tiltEl); tiltEl = null; } }, { passive: true }); });

  function mountSlot() {
    strips = [0, 1, 2].map(function (i) { return $('#strip' + i); });
    layoutReels(); updateSlotUI();
    if (slotDeco()) requestAnimationFrame(function () { layoutReels(); });
  }
  function layoutReels() {
    var r0 = $('#reel0'); if (!r0) return;
    var mach = $('#screen .machine'); if (mach && !slotDeco()) { mach.style.width = ''; mach.style.alignSelf = ''; }
    cellH = Math.round(r0.clientWidth * 0.92);
    if (slotDeco()) {
      var spin = $('#spinBtn'), screen = $('#screen');
      if (spin && screen) {
        var need = spin.offsetHeight + 90;
        var room = screen.clientHeight - (r0.getBoundingClientRect().top - screen.getBoundingClientRect().top) - need;
        if (room > 0) cellH = Math.min(cellH, Math.max(52, Math.floor(room / 3)));
      }
    }
    applyCell();
    /* 0.9.7: во всех стилях кнопка «Крутить» должна быть видна без прокрутки: если она ниже края экрана, барабаны ужимаются (до 44 px на ячейку) */
    if (!slotDeco()) {
      var sb = $('#screen .controls') || $('#spinBtn'), sc = $('#screen');
      for (var g0 = 0; sb && sc && g0 < 16 && cellH > 44; g0++) {
        var bottom = sb.getBoundingClientRect().bottom - sc.getBoundingClientRect().top + sc.scrollTop, over0 = bottom - (sc.clientHeight - 6);
        if (over0 <= 0) break;
        cellH = Math.max(44, cellH - Math.max(2, Math.ceil(over0 / 3))); applyCell();
      }
      // барабаны сильно ужались по высоте — сужаем и автомат, чтобы символы не превращались в «полоски»
      var ratio = cellH / (r0.clientWidth * 0.92);
      if (mach && ratio < 0.8) { mach.style.width = Math.round(mach.offsetWidth * Math.max(0.62, ratio + 0.1)) + 'px'; mach.style.alignSelf = 'center'; }
    }
    /* 0.9.4: в «Монеточке» (slotDeco) экран без прокрутки — если последняя строка (сундуки) не влезает в экран с учётом отступов
       под вырез и home indicator, барабаны ужимаются ступенями, пока всё не поместится (минимум 40 px на ячейку) */
    if (slotDeco()) {
      var scr = $('#screen'), last = $('#chests') || $('.slot .row:last-of-type');
      for (var g = 0; scr && last && g < 14 && cellH > 40; g++) {
        var over = last.getBoundingClientRect().bottom - (scr.getBoundingClientRect().bottom - 6);
        if (over <= 0) break;
        cellH = Math.max(40, cellH - Math.max(2, Math.ceil(over / 3))); applyCell();
      }
    }
  }
  function applyCell() {
    $('#reels').style.setProperty('--cell', cellH + 'px');
    [0, 1, 2].forEach(function (i) {
      $('#reel' + i).style.height = (cellH * 3) + 'px';
      Array.prototype.forEach.call(strips[i].children, function (c) { c.style.height = cellH + 'px'; });
      setReel(i, reelPos[i]);
    });
  }
  function setReel(i, pos) {
    var N = D.STRIP.length, p = N + (((pos % N) + N) % N);
    strips[i].style.transform = 'translate3d(0,' + (-(p - 1) * cellH).toFixed(2) + 'px,0)';
  }
  function updateSlotUI() {
    if (screen !== 'slot' || !$('#spinBtn')) return;
    var free = (state.spells.active.calm || 0) > 0;
    $('#betVal').textContent = '×' + state.bet; if (window.CLX) CLX.updateSlot();
    $('#spinCost').textContent = free ? 'бесплатно (' + state.spells.active.calm + ')' : '−' + state.bet + ' ' + plural(state.bet, 'энергия', 'энергии', 'энергии');
    $('#spinBtn').classList.toggle('dis', !free && state.energy < state.bet);
    $('#spinBtn').classList.toggle('busy', spinning);
    $('#autoBtn').classList.toggle('on', auto); $('#turboBtn').classList.toggle('on', !!state.settings.turbo);
    var act = state.spells.active, chips = [];
    for (var id in act) { var sp = D.SPELL_BY_ID[id]; chips.push('<span class="pill"><img src="' + sp.img + '">' + sp.name + ': ' + act[id] + '</span>'); }
    $('#spellsActive').innerHTML = chips.join('');
    if (!spinning) updateEvBar();
    renderChests(); updateGoal();
  }
  /* 0.9.7: «что сделать сейчас» — одна строка над колесом (на невысоких экранах заменяет полосу события) */
  function nextGoal() {
    var t = Math.max(now(), state.time.high), i;
    for (i = 0; i < state.chests.length; i++) { var c = state.chests[i]; if (c && c.end && t >= c.end) return { txt: '🗝 Сундук готов — открыть', act: 'chest', i: i }; }
    var n = E.notifications(state, now());
    if (n.quests) return { txt: '📜 В «Заданиях» ждёт награда', to: 'quests' };
    if (n.castle) return { txt: '🏰 Замок ждёт: улучшение или казна', to: 'castle' };
    if (n.events) return { txt: '🎉 Событие: можно забрать награду', to: 'events' };
    var busy = state.chests.some(function (c) { return c && c.end && t < c.end; });
    if (!busy) for (i = 0; i < state.chests.length; i++) if (state.chests[i] && !state.chests[i].end) return { txt: '⏳ Начните отпирать сундук', act: 'chest', i: i };
    var ev = E.currentEvent(now()).ev;
    return { txt: '✨ ' + ev.name + ': ' + ev.bonusText, to: 'events' };
  }
  var goalNow = null;
  function updateGoal() {
    var el = $('#goalTxt'); if (!el) return;
    goalNow = nextGoal(); if (el.textContent !== goalNow.txt) el.textContent = goalNow.txt;
  }
  function renderChests() {
    var box = $('#chests'); if (!box) return;
    var d = E.derived(state), n = d.chestSlots, h = '', t = Math.max(now(), state.time.high);
    box.style.setProperty('--n', n);
    for (var i = 0; i < n; i++) {
      var c = state.chests[i];
      if (!c) { h += '<div class="cslot empty"><img class="eico" src="' + D.CHESTS[0].img + '" alt=""><span class="lab muted">Пусто</span></div>'; continue; }   // 0.9.4: иконка сундука в пустом слоте (видна в «Монеточке»)
      var ready = c.end && t >= c.end, lab = ready ? 'Открыть!' : c.end ? '🔓 ' + fmtTime(c.end - t) : '⏳ ' + fmtTime(E.chestMs(state, c.tier));
      h += '<button class="cslot t' + c.tier + ' ' + (ready ? 'ready' : c.end ? 'wait' : 'idle') + '" data-act="chest" data-i="' + i + '"><img src="' + D.CHESTS[c.tier].img + '"><span class="lab">' + lab + '</span></button>';
    }
    box.innerHTML = h;
  }

  function doSpin() {
    if (spinning) return;
    S.unlock();
    var r = E.spin(state, now(), rng);
    if (!r.ok) {
      auto = false; updateSlotUI(); S.error();
      var d = E.derived(state);
      toast('Не хватает энергии. +1 через ' + fmtTime(state.energyT + d.regenMs - now()) + (state.bet > 1 ? ' — или уменьшите ставку' : ''), IC.energy);
      if (window.CLB) CLB.say('energy', { force: true }); haptic(30);
      return;
    }
    spinning = true; coinOffset = r.coins; save();
    [0, 1, 2].forEach(function (i) { var el = $('#reel' + i); if (el) el.classList.remove('win'); });
    if ($('#winline')) $('#winline').innerHTML = '<span class="muted">Колесо вращается…</span>';
    updateTop(); updateSlotUI();
    animateReels(r.stops, function () {
      spinning = false; coinOffset = 0; showResult(r); updateTop(); updateSlotUI(); save();
      if (!auto) setTimeout(pumpScenes, 900);
      if (auto) setTimeout(function () {
        if (!auto) return;
        if (screen !== 'slot' || modalOpen()) { auto = false; updateSlotUI(); return; }
        doSpin();
      }, state.settings.turbo ? 180 : 520);
    });
  }
  window.__spinDone = true;
  function reduceMotion() { try { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function animateReels(stops, done) {
    var calm = reduceMotion(), turbo = !!state.settings.turbo || calm, N = D.STRIP.length, t0 = performance.now(), lastTick = 0, stopped = [false, false, false];
    window.__spinDone = false;
    var plans = [0, 1, 2].map(function (i) {
      var cur = Math.round(reelPos[i]), idx = ((cur % N) + N) % N;
      var dist = (calm ? 0 : (3 + i + (turbo ? 0 : 1)) * N) + (((idx - stops[i]) % N) + N) % N;   // 0.9.7: «меньше движения» — без лишних оборотов
      return { from: cur, to: cur - dist, dur: calm ? 220 + 120 * i : (turbo ? 380 : 950) + (turbo ? 140 : 330) * i };
    });
    var BOUNCE = calm ? 0 : turbo ? 90 : 170;
    fps.frames = 0; fps.t0 = t0;
    function frame(ts) {
      fps.frames++;
      var t = ts - t0, all = true;
      for (var i = 0; i < 3; i++) {
        var p = plans[i], pos;
        if (t < p.dur) { var u = t / p.dur; pos = p.from + (p.to - p.from) * (1 - Math.pow(1 - u, 4)); all = false; }
        else if (t < p.dur + BOUNCE) { var v = (t - p.dur) / BOUNCE; pos = p.to - 0.18 * Math.sin(Math.PI * v) * (1 - v); all = false; if (!stopped[i]) { stopped[i] = true; S.stop(i); } }
        else { pos = p.to; if (!stopped[i]) { stopped[i] = true; S.stop(i); } }
        reelPos[i] = pos; if (strips[i] && screen === 'slot') setReel(i, pos);
      }
      if (ts - lastTick > 85 && !all) { lastTick = ts; S.tick(); }
      if (!all) requestAnimationFrame(frame);
      else {
        var secs = (ts - t0) / 1000; if (secs > 0.3) { fps.samples.push(fps.frames / secs); if (fps.samples.length > 50) fps.samples.shift(); }
        reelPos = plans.map(function (p) { return p.to; });
        window.__spinDone = true; done();
      }
    }
    requestAnimationFrame(frame);
  }
  function showResult(r) {
    var d = E.derived(state), line = r.line, parts = [];
    var cnt = line.counts, onSlot = screen === 'slot' && $('#winline');
    if (onSlot) r.syms.forEach(function (s, i) { if (cnt[D.SYMBOLS[s].id] >= 2) $('#reel' + i).classList.add('win'); });
    if (r.coins > 0) parts.push('<span class="big"><img src="' + IC.coin + '">+' + fmt(r.coins) + '</span>');
    if (r.energy) parts.push(pill(IC.energy, '+' + r.energy));
    if (r.mana) parts.push(pill(IC.mana, '+' + r.mana));
    if (r.keys) parts.push(pill(IC.key, '+' + r.keys));
    if (r.xp > 0) parts.push(pill(IC.xp, '+' + fmtXp(r.xp) + ' опыта'));
    if (!parts.length && !r.cards.length && r.chest == null && !r.eventItems) parts.push('<span class="pill muted">Без комбинации</span>');
    if (r.eventItems) parts.push(pill(E.currentEvent(now()).ev.item.img, '+' + r.eventItems));
    if (r.cards.length) parts.push(pill(IC.cards, '+' + r.cards.length));
    if (r.chest != null) parts.push(pill(D.CHESTS[r.chest].img, r.chestSlot >= 0 ? 'сундук!' : 'нет места'));
    if (r.horse) parts.push('<span class="pill">🍀 Подкова: ×2</span>');
    if (r.gold) parts.push('<span class="pill">✨×2</span>');
    lastWin = parts.join(' ');
    if (onSlot) $('#winline').innerHTML = lastWin;
    var big = r.coins >= 12 * d.B * r.bet;
    if (line.jackpot) { bigWin('ДЖЕКПОТ!', r.coins); S.bigWin(); haptic([60, 40, 120]); }
    else if (line.triple || big) { if (big) bigWin(line.triple ? 'Три в ряд!' : 'Крупный выигрыш!', r.coins); S.win(); haptic(50); }
    if ((line.jackpot || big || (line.triple && r.coins > 0)) && !r.swordAttack && !r.raidDig) { if (window.CLB) CLB.say('win'); }
    else if (r.coins > 0) S.coin();   // 0.9.7: скобки — раньше else цеплялся к «if (window.CLB)», и звук обычного выигрыша не играл
    if (r.coins > 0 && onSlot) coinBurst(Math.min(18, 4 + Math.floor(r.coins / (d.B * r.bet))));
    r.cards.forEach(function (c) {
      var k = D.CARD_BY_ID[c.id];
      if (onSlot) cardPop(c);
      else toast((c.isNew ? 'Новая карта: ' : 'Карта: ') + esc(k.name) + ' <span style="color:' + D.RARITY[k.r].ink + '">(' + D.RARITY[k.r].name.toLowerCase() + ')</span>', k.img);
      if (c.completed) { auto = false; showCollectionDone(c.completed); }
    });
    if (r.cards.some(function (c) { return c.isNew; }) && !r.swordAttack && !r.raidDig) if (window.CLB) CLB.say('card');
    // предметы события летят в шкалу; заполненные этапы — награда сразу
    if (onSlot && r.eventItems) flyItems(r, function () { updateEvBar(); stageRewards(r.eventStages); });
    else { updateEvBar(); stageRewards(r.eventStages); }
    if (window.CLX) CLX.afterSpin(r, onSlot);
    if (window.CLT) CLT.afterSpin(r, onSlot);
    if (r.cards.length) S.card();
    if (r.chest != null) toast(r.chestSlot >= 0 ? D.CHESTS[r.chest].name + ' получен!' : 'Нет места для сундука — он превращён в монеты', D.CHESTS[r.chest].img);
    if (r.levelUps) { auto = false; showLevelUps(r.levelUps); if (window.CLB) CLB.say('level', { force: true }); }
    if (line.jackpot) auto = false;
  }
  function stageRewards(list) {
    (list || []).forEach(function (st) {
      var bar = $('#evbar'); if (bar) { bar.classList.remove('burst'); void bar.offsetWidth; bar.classList.add('burst'); }
      var g = st.got || {}, parts = [];
      if (g.energy) parts.push('+' + g.energy + ' энергии'); if (g.coins) parts.push('+' + fmt(g.coins) + ' монет'); if (g.mana) parts.push('+' + g.mana + ' маны'); if (g.keys) parts.push('+' + g.keys + ' кл.');
      if (st.reward.chest != null) parts.push(D.CHESTS[st.reward.chest].name.toLowerCase());
      if (g.cards && g.cards.length) parts.push(g.cards.length + ' ' + plural(g.cards.length, 'карта', 'карты', 'карт') + ' события');
      toast('Этап ' + st.stage + ' шкалы пройден! ' + parts.join(', '), IC.energy); S.win(); if (window.CLB) CLB.say('event');
      (g.cards || []).forEach(function (c) { cardPop(c); if (c.completed) showCollectionDone(c.completed); });
    });
  }
  function bigWin(title, coins) {
    var el = document.createElement('div'); el.className = 'bigwin';
    el.innerHTML = '<b>' + title + '</b><span>+' + fmt(coins) + '</span>';
    $('#app').appendChild(el); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1700);
  }
  function coinBurst(n) {
    if (reduceMotion()) return;
    var app = $('#app'), m = $('.machine') || $('#screen'); if (!m) return;
    var ar = app.getBoundingClientRect(), mr = m.getBoundingClientRect(), tr = $('#tCoins').getBoundingClientRect();
    for (var i = 0; i < n; i++) {
      var p = document.createElement('img'); p.src = IC.coin; p.className = 'particle';
      var x = mr.left - ar.left + mr.width * (0.2 + 0.6 * (i / n)), y = mr.top - ar.top + Math.min(mr.height, 400) * 0.5;
      p.style.left = x + 'px'; p.style.top = y + 'px';
      p.style.setProperty('--dx', (tr.left - ar.left - x) + 'px'); p.style.setProperty('--dy', (tr.top - ar.top - y) + 'px');
      p.style.setProperty('--rot', (i * 47 % 360) + 'deg'); p.style.animationDelay = (i * 35) + 'ms';
      app.appendChild(p); (function (p) { setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 1300 + i * 35); })(p);
    }
  }

  /* ---------- сундуки ---------- */
  function openChestDialog(i) {
    var c = state.chests[i]; if (!c) return;
    var ch = D.CHESTS[c.tier], t = Math.max(now(), state.time.high), ready = c.end && t >= c.end;
    var unlockingOther = state.chests.some(function (x, j) { return j !== i && x && x.end && x.end > t; });
    var cost = E.chestKeyCost(state, i, t), btns = [];
    if (ready) btns.push({ t: 'Открыть', act: 'chestOpen', data: 'data-i="' + i + '"', cls: 'green' });
    else {
      if (!c.end) btns.push({ t: unlockingOther ? 'Другой сундук уже отпирается' : 'Отпереть · ' + fmtTime(E.chestMs(state, c.tier)), act: 'chestStart', data: 'data-i="' + i + '"', cls: unlockingOther ? 'sec dis' : 'sec' });
      btns.push({ t: '<img src="' + IC.key + '">Открыть сейчас за ' + cost + ' ' + plural(cost, 'ключ', 'ключа', 'ключей'), act: 'chestOpen', data: 'data-i="' + i + '" data-keys="1"', cls: state.keys >= cost ? '' : 'dis' });
    }
    btns.push({ t: 'Закрыть', act: 'close', cls: 'sec' });
    var d = E.derived(state);
    dialog('<img src="' + ch.img + '" style="width:150px;height:150px;object-fit:contain;margin:0 auto"><h2>' + ch.name + '</h2>' +
      '<p class="muted">Внутри: ' + fmt(d.B * ch.coins[0] * d.coinMul) + '–' + fmt(d.B * ch.coins[1] * d.coinMul) + ' монет, ' + ch.cards + ' ' + plural(ch.cards, 'карта', 'карты', 'карт') +
      ' (минимум одна «' + D.RARITY[c.tier === 3 ? 'E' : ch.minR].name.toLowerCase() + '»)' + (ch.energy[1] ? ', энергия' : '') + (ch.mana[1] ? ', мана' : '') + (ch.keyR[1] ? ', ключи' : '') + (ch.seals ? ', печати' : '') + '.</p>' +
      (c.end && !ready ? '<p>Откроется через ' + timerSpan(c.end) + '</p>' : ''), btns);
  }

  /* ---------- замок (v3: изометрическая карта) ---------- */
  var iso = null, resK = {};
  function chapterBtnHTML() {
    var ch = E.chapter(state);
    if (state.story.finished) return '<button class="chapbtn" data-act="storyTab"><img src="img/story/10.webp"><div class="grow"><b>Сказание завершено</b><div class="small muted">Перечитать главы — во вкладке «Задания»</div></div></button>';
    var done = ch.obj.filter(function (o) { return E.objProgress(state, o) >= o.t; }).length;
    return '<button class="chapbtn" data-act="storyTab"><img src="' + ch.img + '"><div class="grow"><b>Глава ' + ch.n + ': ' + ch.title + '</b><div class="small ' + (E.chapterDone(state) ? 'ok' : 'muted') + '">' + (E.chapterDone(state) ? '✓ Все цели выполнены — продолжить историю' : 'Цели: ' + done + ' из ' + ch.obj.length) + '</div></div><span style="font-size:22px">›</span></button>';
  }
  function castleHudHTML() {
    var d = E.derived(state, now()), q = state.builds, active = q.filter(function (j) { return j.start != null; }).length;
    var can = D.BUILDINGS.filter(function (b) { return E.canUpgrade(state, b.id).ok && !state.builds.some(function (j) { return j.id === b.id; }); }).length;
    return '<div class="iso-top">' + chapterBtnHTML() + '</div>' +
      '<div class="iso-bottom"><button class="isob q" data-act="bqueue">🔨 Стройка <b>' + active + '/' + d.builders + '</b>' + (q.length > active ? ' <span class="muted">+' + (q.length - active) + '</span>' : '') + '</button>' +
      '<button class="isob" data-act="bldList">☰ Постройки' + (can ? ' <span class="badge2">' + can + '</span>' : '') + '</button></div>' +
      '<div class="iso-zoom"><button class="isob r" data-act="isoZoom" data-f="1.3" aria-label="Приблизить">＋</button><button class="isob r" data-act="isoZoom" data-f="0.77" aria-label="Отдалить">－</button><button class="isob r" data-act="isoHome" aria-label="К цитадели">⌂</button></div>';
  }
  function renderCastle() {
    return '<div class="iso-wrap" id="isoWrap"><div class="iso-host" id="isoHost"></div><div class="iso-hud" id="isoHud">' + castleHudHTML() + '</div>' +
      '<div class="iso-hint" id="isoHint">Тяните карту пальцем, щипок — масштаб. Нажмите на постройку.</div></div>';
  }
  function castleModel() {
    var t = now();
    return D.BUILDINGS.map(function (b) {
      var job = null;
      state.builds.forEach(function (j) { if (j.id !== b.id) return; if (j.start != null) job = { active: true, start: j.start, end: j.end, to: j.to }; else if (!job) job = { active: false, to: j.to }; });
      return { id: b.id, name: b.name, lvl: state.bld[b.id], locked: state.level < b.unlock, unlock: b.unlock, job: job, can: E.canUpgrade(state, b.id, t).ok };
    });
  }
  function mountCastle() {
    var host = $('#isoHost'); if (!host || !CL.Iso) return;
    iso = CL.Iso.create(host, { now: now, fmtTime: fmtTime, onTap: tapBuilding, paused: function () { return sceneOpen; },
      quality: function () { return state.settings.mapFx || 'high'; },
      onAutoLow: function () { toast('Анимация карты: включён экономный режим (устройство не успевает)'); } });
    iso.setModel(castleModel());
    var hint = $('#isoHint'); if (hint) setTimeout(function () { hint.classList.add('off'); }, 4200);
  }
  function updateCastle() { var hud = $('#isoHud'); if (hud) hud.innerHTML = castleHudHTML(); if (iso) iso.setModel(castleModel()); }
  /* тап по постройке: сначала короткая сценка жителя, затем окно улучшения */
  function tapBuilding(id) {
    var b = D.BLD_BY_ID[id]; if (!b) return;
    if (sceneOpen || modalStack.length) return;
    if (state.settings.residents === false) { ACT.bld({ id: id }); return; }
    var active = state.builds.some(function (j) { return j.id === id && j.start != null; });
    resK[id] = (resK[id] || 0) + 1;
    var sc = D.residentScene(id, state.bld[id], { locked: state.level < b.unlock, building: active, k: resK[id] });
    S.click();
    openScene('res_' + id, { data: sc, replay: true, quick: true, onDone: function () { ACT.bld({ id: id }); } });
  }
  function castleListHTML() {
    var h = '';
    h += '<div class="bgrid" style="padding:4px 0">';
    D.BUILDINGS.forEach(function (b) {
      var lvl = state.bld[b.id], locked = state.level < b.unlock, c = E.canUpgrade(state, b.id), st;
      var job = state.builds.filter(function (j) { return j.id === b.id; })[0], planned = E.plannedLevel(state, b.id);
      if (locked) st = '<span class="muted">🔒 Откроется на ' + b.unlock + ' ур.</span>';
      else if (planned >= D.BLD_MAX) st = '<span style="color:var(--gold)">' + (job ? 'Строится последний уровень' : 'Максимум') + '</span>';
      else if (c.ok) st = '<span class="ok">▲ ' + fmt(c.cost) + '</span>';
      else if (c.cost) st = '<span class="muted">' + fmt(c.cost) + ' · ' + c.reason.toLowerCase() + '</span>';
      else st = '<span class="muted">' + c.reason + '</span>';
      var badge = job ? '<span class="hammer">' + (job.start != null ? '→ ' + job.to : 'в очереди') + '</span>' : (c.ok ? '<span class="arrow">▲</span>' : '');
      h += '<button class="bcard ' + (locked ? 'locked' : '') + (c.ok && !job ? ' can' : '') + (job ? ' building' : '') + '" data-act="bld" data-id="' + b.id + '"><img src="' + b.img + '" loading="lazy"><span class="lv">' + (lvl ? 'Ур. ' + lvl : 'Не построено') + '</span>' + badge +
        '<div class="info"><div class="nm">' + b.name + '</div><div class="st">' + st + '</div></div></button>';
    });
    return h + '</div>';
  }
  /* ---------- очередь строительства ---------- */
  function buildQueueHTML() {
    var d = E.derived(state, now()), t = Math.max(now(), state.time.high), q = state.builds;
    var active = q.filter(function (j) { return j.start != null; }), waiting = q.filter(function (j) { return j.start == null; });
    var h = '<div class="bqueue"><div class="hd"><b class="grow">🔨 Стройка</b><span class="pill">Строители: ' + active.length + ' / ' + d.builders + '</span><span class="pill">Очередь: ' + q.length + ' / ' + D.BUILD_QUEUE_MAX + '</span></div>';
    active.forEach(function (j) {
      var b = D.BLD_BY_ID[j.id], k = E.buildSkipCost(state, j, t), i = q.indexOf(j);
      h += '<div class="bjob"><img src="' + b.img + '"><div class="grow"><b>' + b.name + ' → ' + j.to + '</b><div class="small">Готово через ' + timerSpan(j.end) + '</div>' + bar(t - j.start, j.end - j.start, 'blue') + '</div>' +
        '<button class="btn sm ' + (state.keys >= k ? '' : 'dis') + '" data-act="skipBuild" data-i="' + i + '" aria-label="Ускорить за ключи"><img src="' + IC.key + '">' + k + '</button>' +
        (CL.V010 ? (function () { var c = CL.V010.skipCoinsCost(state, j, t); return '<button class="btn sm ' + (state.coins >= c ? '' : 'dis') + '" data-act="skipCoins" data-i="' + i + '" aria-label="Ускорить за монеты"><img src="' + IC.coin + '">' + fmtK(c) + '</button>'; })() : '') + '</div>';
    });
    for (var f = active.length; f < d.builders; f++) h += '<div class="bjob free">' + (waiting.length ? 'Строитель ждёт: сначала нужен предыдущий уровень' : 'Свободный строитель — нажмите на постройку на карте') + '</div>';
    waiting.forEach(function (j) {
      var b = D.BLD_BY_ID[j.id], i = q.indexOf(j);
      h += '<div class="bjob wait"><img src="' + b.img + '"><div class="grow"><b>' + b.name + ' → ' + j.to + '</b><div class="small muted">Ждёт строителя · ' + fmtTime(j.ms) + '</div></div><button class="btn sec sm" data-act="cancelBuild" data-i="' + i + '">Отменить</button></div>';
    });
    if (d.builders < 3) h += '<div class="small muted" style="margin-top:6px">Ещё строитель — на ' + (d.builders === 1 ? 3 : 6) + ' уровне Цитадели. Стройка идёт и когда игра закрыта.</div>';
    return h + '</div>';
  }
  function hypo(id, lvl) { var s2 = {}; for (var k in state) s2[k] = state[k]; s2.bld = {}; for (var b in state.bld) s2.bld[b] = state.bld[b]; s2.bld[id] = lvl; return E.derived(s2, now()); }
  function effRow(label, cur, next) { return '<div class="stat-row"><span>' + label + '</span><span><b>' + cur + '</b>' + (next != null ? ' → <span class="nx">' + next + '</span>' : '') + '</span></div>'; }
  function buildingEffects(id) {
    var lvl = state.bld[id], a = hypo(id, lvl), max = lvl >= D.BLD_MAX, n = max ? null : hypo(id, lvl + 1), h = '';
    function nx(f) { return n ? f(n) : null; }
    function pct(v) { return Math.round(v * 100) + '%'; }
    switch (id) {
      case 'citadel':
        h += effRow('Макс. уровень построек', Math.min(10, lvl + 1), nx(function () { return Math.min(10, lvl + 2); }));
        h += effRow('Бонус монет', '+' + 3 * (lvl - 1) + '%', nx(function () { return '+' + 3 * lvl + '%'; }));
        h += effRow('Строителей', a.builders, nx(function (x) { return x.builders; }));
        h += effRow('Скорость стройки', '+' + pct(1 - a.buildMul), nx(function (x) { return '+' + pct(1 - x.buildMul); }));
        if (!max) h += effRow('Нужен уровень игрока', D.citadelReqLevel(lvl + 1));
        break;
      case 'warehouse':
        h += effRow('Макс. ключей', a.maxKeys, nx(function (x) { return x.maxKeys; }));
        h += effRow('Макс. энергии', a.maxEnergy, nx(function (x) { return x.maxEnergy; })); break;
      case 'academy':
        h += effRow('1 энергия каждые', fmtTime(a.regenMs), nx(function (x) { return fmtTime(x.regenMs); }));
        h += effRow('1 мана каждые', fmtTime(a.manaRegenMs), nx(function (x) { return fmtTime(x.manaRegenMs); }));
        h += effRow('Энергии в час', (3600000 / a.regenMs).toFixed(1), nx(function (x) { return (3600000 / x.regenMs).toFixed(1); })); break;
      case 'gallery':
        h += effRow('Усиление бонусов коллекций', '+' + 10 * Math.max(0, lvl - 1) + '%', nx(function () { return '+' + 10 * lvl + '%'; })); break;
      case 'market':
        h += effRow('Печатей за дубликаты', '+' + pct(a.sealMul - 1), nx(function (x) { return '+' + pct(x.sealMul - 1); }));
        h += effRow('Скидка в лавке', pct(1 - a.priceMul), nx(function (x) { return pct(1 - x.priceMul); })); break;
      case 'treasury':
        h += effRow('Доход в час', fmt(a.treasuryRate), nx(function (x) { return fmt(x.treasuryRate); }));
        h += effRow('Хранилище казны', a.treasuryCapH + ' ч', nx(function (x) { return x.treasuryCapH + ' ч'; })); break;
      case 'library':
        h += effRow('Макс. уровень навыков', a.skillCap, nx(function (x) { return x.skillCap; }));
        h += effRow('Скорость исследований', '+' + pct(1 - a.researchMul), nx(function (x) { return '+' + pct(1 - x.researchMul); })); break;
      case 'tower':
        h += effRow('Открыто заклинаний', Math.min(9, lvl), nx(function () { return Math.min(9, lvl + 1); }));
        h += effRow('Макс. маны', a.maxMana, nx(function (x) { return x.maxMana; }));
        h += effRow('Перезарядка', '−' + pct(1 - a.spellCdMul), nx(function (x) { return '−' + pct(1 - x.spellCdMul); }));
        h += effRow('Длительность', '+' + pct(a.spellPower - 1), nx(function (x) { return '+' + pct(x.spellPower - 1); })); break;
      case 'forge':
        h += effRow('Мест для сундуков', a.chestSlots, nx(function (x) { return x.chestSlots; }));
        h += effRow('Время отпирания', '−' + pct(1 - a.chestTimeMul), nx(function (x) { return '−' + pct(1 - x.chestTimeMul); }));
        h += effRow('Цена ключа', fmt(a.keyPrice), nx(function (x) { return fmt(x.keyPrice); })); break;
      case 'farm':
        if (CL.V096) { var fy = function (l) { return D.FARM.yieldBase + Math.floor(Math.max(0, l - 1) / D.FARM.yieldEvery); }, fc = function (l) { return D.FARM.capBase + D.FARM.capPerLvl * Math.max(0, l - 1); };
          h += effRow('Урожай с грядки', fy(lvl), nx(function () { return fy(lvl + 1); })); h += effRow('Склад урожая', fc(lvl), nx(function () { return fc(lvl + 1); }));
          h += effRow('Созревание', fmtTime(D.FARM.growMs)); }
        break;
    }
    return h;
  }
  function buildingHTML(id) {
    var b = D.BLD_BY_ID[id], lvl = state.bld[id], c = E.canUpgrade(state, id), d = E.derived(state, now());
    var h = (window.CLX ? CLX.damageHTML(id) : '') + '<img class="hero-img" src="' + b.img + '"><div class="muted small">' + (lvl ? 'Уровень ' + lvl + ' из ' + D.BLD_MAX : 'Не построено') + '</div>' +
      '<p>' + b.desc + '</p><div class="card">' + buildingEffects(id) + '</div>';
    var planned = E.plannedLevel(state, id), busy = state.builds.filter(function (j) { return j.start != null; }).length;
    if (planned > lvl) h += '<div class="card" style="border-color:var(--sky)">🔨 В очереди стройки: до ' + planned + ' уровня' + state.builds.filter(function (j) { return j.id === id && j.start != null; }).map(function (j) { return ' · готово через ' + timerSpan(j.end); }).join('') + '</div>';
    if (planned < D.BLD_MAX) {
      var tgt = planned + 1, lbl = (planned ? 'Улучшить до ' + tgt : 'Построить') + (busy >= d.builders || planned > lvl ? ' (в очередь)' : '');
      h += '<button class="btn wide ' + (c.ok ? 'green' : 'dis') + '" data-act="upgrade" data-id="' + id + '"><img src="' + IC.coin + '">' + lbl + (c.cost ? ' · ' + fmt(c.cost) : '') + (c.crops ? ' · ' + D.FARM.crop.ico + ' ' + c.crops : '') + '</button>' +
        (c.ok ? '<div class="small muted" style="text-align:center;margin-top:6px">Время стройки: ' + fmtTime(c.ms) + '</div>' : '<div class="small bad" style="text-align:center;margin-top:6px">' + c.reason + '</div>');
    }
    if (lvl < 1 && id !== 'citadel') return h;
    if (id === 'citadel') h += '<h3>Постройки замка</h3>' + D.BUILDINGS.filter(function (x) { return x.id !== 'citadel'; }).map(function (x) { return effRow(x.name, state.bld[x.id] + ' / ' + E.buildingCap(state, x.id)); }).join('');
    if (id === 'warehouse') h += '<h3>Сейчас на складе</h3>' + effRow('Монеты', fmt(state.coins) + ' (без лимита)') + effRow('Энергия', state.energy + ' / ' + d.maxEnergy) + '<p class="small muted">Максимум энергии растёт только с уровнем Склада (100 + 15 за уровень). Монеты Склад не ограничивает — лимита золота нет; энергия из наград может временно превышать максимум, но сама восстанавливается только до него.</p>';
    if (id === 'academy') h += '<p class="small muted">Энергия и мана копятся даже при закрытой игре: время считается по часам устройства. Если перевести часы назад, восстановление приостановится, пока время не догонит.</p>';
    if (id === 'gallery') h += galleryPanel();
    if (id === 'market') h += marketPanel();
    if (id === 'treasury') {
      var amt = E.treasuryAmount(state, now()), full = Math.max(now(), state.time.high) - state.treasuryT >= d.treasuryCapH * 3600000;
      h += '<div class="card" style="text-align:center"><div class="muted">Накоплено' + (full ? ' (хранилище полно!)' : '') + '</div><div class="serif" style="font-size:30px;color:var(--gold)">' + fmt(amt) + '</div>' +
        '<button class="btn wide ' + (amt > 0 ? '' : 'dis') + '" data-act="treasury"><img src="' + IC.coin + '">Собрать</button></div>';
    }
    if (id === 'library') h += libraryPanel();
    if (id === 'tower') h += '<h3>Заклинания</h3>' + spellsList();
    if (id === 'farm' && window.CLF) h += CLF.farmPanel();
    if (id === 'forge') h += '<div class="card"><div class="row"><img src="' + IC.key + '" style="width:56px;height:56px;border-radius:10px"><div class="grow"><b>Выковать ключ</b><div class="small muted">Ключи открывают сундуки и ускоряют исследования. У вас: ' + state.keys + '</div></div></div><div style="height:8px"></div><button class="btn wide ' + (state.coins >= d.keyPrice ? '' : 'dis') + '" data-act="craftKey"><img src="' + IC.coin + '">' + fmt(d.keyPrice) + '</button></div>';
    return h;
  }
  function libraryPanel() {
    var d = E.derived(state), h = '<h3>Навыки</h3>', t = Math.max(now(), state.time.high);
    if (state.research) {
      var sk = D.SKILL_BY_ID[state.research.id], left = state.research.end - t, k = E.researchSkipCost(state, t);
      h += '<div class="card"><div class="row"><img src="' + sk.img + '" style="width:56px;height:56px;border-radius:10px"><div class="grow"><b>Изучается: ' + sk.name + ' ' + (state.skills[sk.id] + 1) + '</b><div class="small">Осталось ' + timerSpan(state.research.end) + '</div>' + bar(state.research.total - left, state.research.total, 'blue') + '</div></div><div style="height:8px"></div>' +
        '<button class="btn sm wide ' + (state.keys >= k ? '' : 'dis') + '" data-act="skipResearch"><img src="' + IC.key + '">Завершить сейчас за ' + k + '</button></div>';
    }
    D.SKILLS.forEach(function (sk) {
      var lv = state.skills[sk.id], c = E.canResearch(state, sk.id);
      h += '<div class="item ' + (lv ? '' : 'off') + '"><img src="' + sk.img + '"><div class="grow"><div class="t">' + sk.name + ' · ' + lv + '/' + D.SKILL_MAX + '</div><div class="d">' + sk.desc + '</div>' +
        (lv < D.SKILL_MAX ? '<div class="d">' + fmt(D.skillCost(sk.id, lv + 1)) + ' монет · ' + fmtTime(D.skillMinutes(lv + 1) * 60000 * d.researchMul) + (c.ok ? '' : ' · <span class="bad">' + c.reason + '</span>') + '</div>' : '') + '</div>' +
        (lv < D.SKILL_MAX ? '<button class="btn sm ' + (c.ok ? 'blue' : 'dis') + '" data-act="research" data-id="' + sk.id + '">Изучить</button>' : '<span class="ok">✓</span>') + '</div>';
    });
    return h;
  }
  function spellsList() {
    var t = Math.max(now(), state.time.high);
    return D.SPELLS.map(function (sp) {
      var st = E.spellState(state, sp.id, t), n = E.spellN(state, sp.id);
      var btn = !st.unlocked ? '<span class="small muted">Башня ' + sp.tower + ' ур.</span>' :
        st.cdLeft > 0 ? '<span class="pill">⏳ ' + timerSpan(state.spells.cd[sp.id]) + '</span>' :
        '<button class="btn sm ' + (st.canCast ? 'blue' : 'dis') + '" data-act="cast" data-id="' + sp.id + '"><img src="' + IC.mana + '">' + sp.mana + '</button>';
      return '<div class="item ' + (st.unlocked ? '' : 'off') + '"><img src="' + sp.img + '"><div class="grow"><div class="t">' + sp.name + (st.active ? ' <span class="ok small">активно: ' + st.active + '</span>' : '') + '</div><div class="d">' + sp.desc.replace('{n}', n) + '</div><div class="d">Перезарядка ' + fmtTime(sp.cd * 60000 * E.derived(state).spellCdMul) + '</div></div>' + btn + '</div>';
    }).join('');
  }
  function marketPanel() {
    var v = E.duplicateValue(state), dup = 0; for (var id in state.cards) if (state.cards[id] > 1) dup += state.cards[id] - 1;
    var h = '<div class="card"><div class="row"><img src="img/port/4.webp" style="width:64px;height:64px;border-radius:12px"><div class="grow"><b>Бруни:</b> «Лишние карты? Давай сюда, дам честные печати гильдии!»</div></div>' +
      '<div style="height:8px"></div><div class="row"><div class="grow">Дубликатов: <b>' + dup + '</b><br>Печатей у вас: <b style="color:var(--gold)">' + state.seals + '</b></div>' +
      '<button class="btn ' + (v > 0 ? '' : 'dis') + '" data-act="sell"><img src="' + IC.seal + '">+' + v + '</button></div></div><h3>Лавка</h3>';
    D.MARKET.forEach(function (it) {
      var p = E.marketPrice(state, it), ok = state.bld.market >= it.lvl, img = it.chest != null ? D.CHESTS[it.chest].img : it.energy ? IC.energy : it.mana ? IC.mana : IC.key;
      h += '<div class="item ' + (ok ? '' : 'off') + '"><img src="' + img + '"><div class="grow"><div class="t">' + it.name + '</div><div class="d">' + (ok ? p + ' печатей' : 'Нужен Рынок ' + it.lvl + ' ур.') + '</div></div>' +
        (ok ? '<button class="btn sm ' + (state.seals >= p ? '' : 'dis') + '" data-act="buy" data-id="' + it.id + '"><img src="' + IC.seal + '">' + p + '</button>' : '') + '</div>';
    });
    h += '<p class="small muted">' + (state.bld.market >= D.MARKET_PICK_LVL ? 'Недостающую карту можно купить прямо в коллекции: нажмите на пустую карту.' : 'С ' + D.MARKET_PICK_LVL + ' уровня Рынка можно покупать конкретные недостающие карты.') + '</p>';
    return h;
  }
  function galleryPanel() {
    var mul = 1 + 0.1 * Math.max(0, state.bld.gallery - 1), rows = [];
    Object.keys(state.colDone).forEach(function (id) { var c = D.COL_BY_ID[id], b = []; for (var k in c.bonus) b.push(D.BONUS_TEXT[k](c.bonus[k] * mul)); rows.push(effRow(c.name, b.join(', '))); });
    return '<button class="btn wide" data-act="gallery">🖼 Открыть галерею (' + E.uniqueCards(state) + ' карт)</button><h3>Бонусы собранных коллекций</h3>' + (rows.length ? rows.join('') : '<p class="muted">Пока ни одной собранной коллекции.</p>') +
      '<div style="height:8px"></div><button class="btn sec wide" data-act="goCards">Все коллекции</button>';
  }

  /* ---------- карты ---------- */
  function renderCards() {
    var uniq = E.uniqueCards(state), main = D.COLLECTIONS.filter(function (c) { return !c.event; }), evs = D.COLLECTIONS.filter(function (c) { return c.event; });
    var mainDone = main.filter(function (c) { return state.colDone[c.id]; }).length;
    var ce = E.currentEvent(now());
    var h = '<div class="pad">' + (window.CLT ? CLT.visitorHTML() : '') + '<div class="card"><div class="serif" style="font-size:20px;color:var(--gold)">Альбом</div><div>Карт: <b>' + uniq + '</b> из 162 · Коллекций: <b>' + mainDone + '</b> из 14</div>' + bar(uniq, 162) + '<div style="height:10px"></div>' +
      '<div class="row"><button class="btn sm grow" data-act="gallery">🖼 Галерея</button><button class="btn sm sec grow" data-act="bld" data-id="market">♻ Обмен (' + E.duplicateValue(state) + ' печ.)</button></div></div>';
    h += '<h3>Событие сейчас</h3>' + colRow(D.COL_BY_ID[ce.ev.col], true);
    h += '<h3>Коллекции</h3>' + main.map(function (c) { return colRow(c); }).join('');
    h += '<h3>Коллекции событий</h3><p class="small muted">Карты выпадают только во время своего события (событие меняется каждые 3 дня).</p>' + evs.filter(function (c) { return c.id !== ce.ev.col; }).map(function (c) { return colRow(c); }).join('');
    return h + '</div>';
  }
  function colRow(c, hot) {
    var p = E.colProgress(state, c.id), locked = !c.event && c.unlock > state.level, done = !!state.colDone[c.id], b = [];
    for (var k in c.bonus) b.push(D.BONUS_TEXT[k](c.bonus[k]));
    var owned = c.cards.filter(function (k) { return state.cards[k.id]; }), thumb = (owned[owned.length - 1] || c.cards[8]).img;
    return '<button class="colrow ' + (done ? 'done' : '') + (locked ? ' locked' : '') + '" data-act="col" data-id="' + c.id + '"><img src="' + thumb + '" loading="lazy"><div class="grow"><div class="row"><b class="grow">' + c.name + '</b>' + (done ? '<span class="ok">✓</span>' : '<span class="small">' + p + '/9</span>') + '</div>' +
      (locked ? '<div class="small muted">Откроется на ' + c.unlock + ' уровне</div>' : bar(p, 9, done ? 'green' : '') + '<div class="small muted" style="margin-top:3px">Бонус: ' + b.join(', ') + (hot ? ' · <span class="ok">выпадает сейчас</span>' : '') + '</div>') + '</div></button>';
  }
  function collectionHTML(id) {
    var c = D.COL_BY_ID[id], p = E.colProgress(state, id), b = [], mul = 1 + 0.1 * Math.max(0, state.bld.gallery - 1);
    for (var k in c.bonus) b.push(D.BONUS_TEXT[k](c.bonus[k] * mul));
    var h = '<div class="muted">' + p + ' из 9 · ' + (state.colDone[id] ? '<span class="ok">Собрана! Бонус действует:</span>' : 'Бонус за сбор:') + ' <b>' + b.join(', ') + '</b></div>' + bar(p, 9, state.colDone[id] ? 'green' : '') + '<div style="height:10px"></div><div class="cgrid">';
    c.cards.forEach(function (k, i) {
      var n = state.cards[k.id] || 0;
      h += '<button class="kcard tilt r-' + k.r + (n ? ' live' : ' miss') + '" style="--d:' + (i * 0.55).toFixed(2) + 's" data-act="viewCol" data-id="' + id + '" data-i="' + i + '"><img src="' + k.img + '" loading="lazy">' + (n ? particles(k.r) : '<span class="q">?</span>') + '<div class="kn">' + (n ? esc(k.name) : D.RARITY[k.r].name) + '</div>' + (n > 1 ? '<span class="cnt">×' + n + '</span>' : '') + '</button>';
    });
    h += '</div><p class="small muted">Редкость: <span style="color:' + D.RARITY.C.ink + '">обычная</span> · <span style="color:' + D.RARITY.R.ink + '">редкая</span> · <span style="color:' + D.RARITY.E.ink + '">эпическая</span> · <span style="color:' + D.RARITY.L.ink + '">легендарная</span></p>';
    return h;
  }
  /* Полноэкранный просмотр карт (галерея) */
  function openViewer(ids, idx) {
    var v = document.createElement('div'); v.className = 'viewer'; $('#app').appendChild(v);
    var i = idx || 0, sx = 0;
    function draw() {
      var k = D.CARD_BY_ID[ids[i]], n = state.cards[k.id] || 0, col = D.COL_BY_ID[k.col], rr = D.RARITY[k.r];
      var buy = '';
      if (!n) {
        var price = E.cardPrice(state, k.id), r0 = (col.event ? E.currentEvent(now()).ev.col === col.id : col.unlock <= state.level);
        if (state.bld.market >= D.MARKET_PICK_LVL && r0) buy = '<button class="btn" data-vact="buyCard" style="margin-top:10px"><img src="' + IC.seal + '">Купить за ' + price + ' печатей (у вас ' + state.seals + ')</button>';
      }
      v.innerHTML = '<span class="idx">' + (i + 1) + ' / ' + ids.length + '</span><button class="x" data-vact="x" aria-label="Закрыть">✕</button>' +
        '<div class="art tilt r-' + k.r + (n ? ' live' : '') + '"><img src="' + k.img + '" style="' + (n ? '' : 'filter:grayscale(1) sepia(.4) brightness(.45) blur(2px)') + '">' + (n ? particles(k.r) : '') + '</div>' +
        '<div class="cap"><div class="serif" style="font-size:24px;color:' + rr.ink + '">' + (n ? esc(k.name) : '???') + '</div><div class="muted">' + rr.name + ' · «' + col.name + '»' + (n ? ' · в коллекции: ' + n : ' · ещё не найдена') + '</div>' + buy + '</div>' +
        (ids.length > 1 ? '<button class="nav2 prev" data-vact="p" aria-label="Предыдущая">‹</button><button class="nav2 next" data-vact="n" aria-label="Следующая">›</button>' : '');
    }
    v.addEventListener('click', function (e) {
      var a = e.target.closest('[data-vact]'); if (!a) return;
      var x = a.dataset.vact; S.click();
      if (x === 'x') { v.parentNode.removeChild(v); refreshAll(); }
      else if (x === 'p') { i = (i - 1 + ids.length) % ids.length; draw(); }
      else if (x === 'n') { i = (i + 1) % ids.length; draw(); }
      else if (x === 'buyCard') { var r = E.buyCard(state, ids[i], now()); if (!r.ok) { toast(r.reason); S.error(); } else { S.card(); toast('Карта куплена!', D.CARD_BY_ID[ids[i]].img); if (r.completed) showCollectionDone(r.completed); save(); draw(); } }
    });
    v.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    v.addEventListener('touchend', function (e) { var dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50 && ids.length > 1) { i = (i + (dx < 0 ? 1 : -1) + ids.length) % ids.length; draw(); } });
    draw();
  }

  /* ---------- задания ---------- */
  function renderQuests() {
    var h = '<div class="pad"><div class="tabs"><button data-act="qtab" data-t="story" class="' + (qtab === 'story' ? 'on' : '') + '">Сюжет</button><button data-act="qtab" data-t="daily" class="' + (qtab === 'daily' ? 'on' : '') + '">Ежедневные</button><button data-act="qtab" data-t="ach" class="' + (qtab === 'ach' ? 'on' : '') + '">Достижения</button></div>';
    if (state.login.pending) h += loginCard();
    if (qtab === 'story') h += storyPanel(); else if (qtab === 'daily') h += dailyPanel(); else h += achPanel();
    return h + '</div>';
  }
  function storyPanel() {
    var h = window.CLX ? CLX.chainPanelHTML() : '';
    if (state.story.finished) h += '<div class="card"><img src="img/story/10.webp" style="width:100%;border-radius:10px"><h3>Сказание завершено!</h3><p>Сердце Фортуны восстановлено. Колесо продолжает вращаться: собирайте коллекции, участвуйте в событиях и развивайте замок до максимума.</p></div>';
    else {
      var ch = E.chapter(state), done = E.chapterDone(state);
      h += '<div class="card"><img src="' + ch.img + '" style="width:100%;border-radius:10px;aspect-ratio:16/9;object-fit:cover"><div class="muted small" style="margin-top:8px">ГЛАВА ' + ch.n + ' ИЗ ' + D.CHAPTERS.length + '</div><h3 style="margin-top:2px">' + ch.title + '</h3>';
      ch.obj.forEach(function (o) { var p = E.objProgress(state, o); h += '<div style="margin:8px 0"><div class="row"><span class="grow">' + (p >= o.t ? '✅ ' : '◻️ ') + o.text + '</span><span class="small">' + p + '/' + o.t + '</span></div>' + bar(p, o.t, p >= o.t ? 'green' : '') + '</div>'; });
      h += '<div class="small muted">Награда: ' + rewardPills(ch.reward) + '</div><div style="height:10px"></div><div class="row"><button class="btn sec sm grow" data-act="readCh" data-n="' + ch.n + '">📖 Читать главу</button>' +
        '<button class="btn sm grow ' + (done ? 'green' : 'dis') + '" data-act="finishCh">Завершить главу</button></div></div>';
    }
    var past = D.CHAPTERS.filter(function (c) { return c.n < state.story.ch || state.story.finished; });
    if (past.length) h += '<h3>Прочитанные главы</h3>' + past.map(function (c) { return '<button class="colrow" data-act="readCh" data-n="' + c.n + '"><img src="' + c.img + '" style="width:86px;height:50px"><div class="grow"><b>Глава ' + c.n + '</b><div class="small muted">' + c.title + '</div></div><span>▶</span></button>'; }).join('');
    return h;
  }
  function dailyPanel() {
    var dd = state.daily, h = '<div class="small muted" style="margin-bottom:8px">Обновятся в полночь</div>';
    dd.quests.forEach(function (q, i) {
      var tpl = D.DAILY_POOL.filter(function (x) { return x.id === q.id; })[0], p = E.dailyProgress(state, q), ok = p >= q.t;
      h += '<div class="card"><div class="row"><div class="grow"><b>' + tpl.text.replace('{t}', fmt(q.t)) + '</b><div style="margin:6px 0">' + bar(p, q.t, ok ? 'green' : '') + '</div><div class="small">' + fmt(p) + ' / ' + fmt(q.t) + ' · ' + rewardPills(tpl.reward) + '</div></div>' +
        (q.claimed ? '<span class="ok">✓</span>' : '<button class="btn sm ' + (ok ? 'green' : 'dis') + '" data-act="claimDaily" data-i="' + i + '">Забрать</button>') + '</div></div>';
    });
    var all = dd.quests.every(function (q) { return q.claimed; });
    h += '<div class="card"><div class="row"><img src="' + D.CHESTS[1].img + '" style="width:60px;height:60px;object-fit:contain"><div class="grow"><b>Бонус за все задания дня</b><div class="small">' + rewardPills(D.DAILY_BONUS) + '</div></div>' +
      (dd.bonus ? '<span class="ok">✓</span>' : '<button class="btn sm ' + (all ? 'green' : 'dis') + '" data-act="claimBonus">Забрать</button>') + '</div></div>';
    return h + loginCalendar();
  }
  function loginCalendar() {
    var cur = (Math.max(1, state.login.streak) - 1) % 7;
    return '<div class="card"><b>Ежедневный вход</b> <span class="small muted">· серия ' + state.login.streak + ' ' + plural(state.login.streak, 'день', 'дня', 'дней') + '</span><div class="login-grid">' +
      D.LOGIN.map(function (rw, i) { var lab = rw.chest != null ? '<img src="' + D.CHESTS[rw.chest].img + '" style="width:28px;height:28px;margin:auto">' : '<img src="' + (rw.energy ? IC.energy : rw.coinsB ? IC.coin : rw.keys ? IC.key : IC.mana) + '" style="width:26px;height:26px;margin:auto;border-radius:50%">'; return '<div class="' + (i === cur ? 'on' : i < cur ? 'past' : '') + '">Д' + (i + 1) + lab + '</div>'; }).join('') + '</div></div>';
  }
  function loginCard() {
    var day = (state.login.streak - 1) % 7, rw = D.LOGIN[day];
    return '<div class="card" style="border-color:var(--gold)"><div class="row"><div class="grow"><b>Награда за вход — день ' + (day + 1) + '</b><div class="small">' + rewardPills(rw) + '</div></div><button class="btn sm green" data-act="claimLogin">Забрать</button></div></div>';
  }
  function achPanel() {
    return D.ACHIEVEMENTS.map(function (a) {
      var st = E.achState(state, a);
      return '<div class="card"><div class="row"><div class="grow"><b>' + a.name + '</b><div style="margin:6px 0">' + bar(st.v, a.t, st.done ? 'green' : '') + '</div><div class="small">' + fmt(st.v) + ' / ' + fmt(a.t) + ' · ' + rewardPills(a.reward) + '</div></div>' +
        (st.claimed ? '<span class="ok">✓</span>' : '<button class="btn sm ' + (st.done ? 'green' : 'dis') + '" data-act="claimAch" data-id="' + a.id + '">Забрать</button>') + '</div></div>';
    }).join('');
  }

  /* ---------- события ---------- */
  function renderEvents() {
    var ce = E.currentEvent(now()), ev = ce.ev, col = D.COL_BY_ID[ev.col], b = E.eventBar(state);
    var symName = D.SYMBOLS.filter(function (x) { return x.id === ev.sym; })[0].name;
    var h = '<div class="castle-hero" style="height:260px;background-image:url(' + ev.banner + ')"><div class="small muted" style="letter-spacing:2px;font-weight:800">СОБЫТИЕ</div><h2 style="margin:2px 0 4px;font-size:32px">' + ev.name + '</h2><div><span class="pill">⏳ До конца: ' + timerSpan(ce.end) + '</span> <span class="pill">✨ ' + ev.bonusText + '</span></div></div><div class="pad">';
    h += '<div class="card"><p style="margin-top:0">' + ev.text + '</p><p class="small" style="margin-bottom:0">Каждое вращение: <b>ставка × (1 за каждый символ «' + symName + '» + 5 за три в ряд + иногда ещё 1)</b>. Собранное наполняет <b>шкалу над Колесом Судьбы</b> — заглядывайте туда. Каждый этап сразу дарит энергию и награды. После 10-го этапа шкала продолжается бонусными этапами до конца события.</p>' +
      '<div style="height:8px"></div><button class="btn wide" data-act="go" data-to="slot">К Колесу Судьбы</button></div>';
    if (window.CLF) h += CLF.eventsHTML();   // 0.9.6: валюта события, поле 12×12, задания питомца
    h += '<h3>Награды этапов</h3>';
    D.EVENT_BAR.forEach(function (m, i) {
      var done = b.stage > i, cur = b.stage === i;
      h += '<div class="ms ' + (done ? 'done' : cur ? 'cur' : '') + '"><span class="pts">' + (i + 1) + '</span><div class="grow small">' + rewardPills(m.reward) + '</div>' + (done ? '<span class="ok">✓</span>' : cur ? '<span class="small ok">сейчас</span>' : '') + '</div>';
    });
    h += '<div class="ms ' + (b.loop ? 'cur' : '') + '"><span class="pts">∞</span><div class="grow small">' + rewardPills(D.EVENT_BAR_LOOP.reward) + ' <span class="muted">— каждый бонусный этап</span></div></div>';
    h += '<h3>Коллекция события</h3>' + colRow(col, true);
    h += '<h3>Расписание</h3>';
    for (var j = 1; j <= 3; j++) {
      var nx = E.currentEvent(ce.end + (j - 1) * D.EVENT_DAYS * 86400000 + 1000);
      h += '<div class="item"><img src="' + nx.ev.banner + '"><div class="grow"><div class="t">' + nx.ev.name + '</div><div class="d">через ' + timerSpan(nx.start) + ' · ' + nx.ev.bonusText + '</div></div></div>';
    }
    return h + '</div>';
  }

  /* ---------- катсцены: панорама-параллакс, портреты, печатная машинка, выборы ---------- */
  var sceneOpen = false;
  function openScene(id, opt) {
    opt = opt || {};
    var sc = opt.data || E.sceneData(id); if (!sc) { if (opt.onDone) opt.onDone(); return; }
    sceneOpen = true; auto = false;
    var el = document.createElement('div'); el.className = opt.quick ? 'story resi' : 'story intro'; $('#app').appendChild(el);
    var motes = ''; for (var m = 0; m < 14; m++) motes += '<i style="left:' + (m * 7.3 % 100).toFixed(1) + '%;--t:' + (7 + m % 5 * 1.6).toFixed(1) + 's;--dl:' + (m * 0.63).toFixed(2) + 's;--mx:' + ((m % 2 ? 1 : -1) * (20 + m * 3)) + 'px"></i>';
    el.innerHTML = '<div class="scene"><img class="lay bg" src="' + sc.img + '" alt=""><img class="lay fg" src="' + sc.img + '" alt=""><div class="motes">' + motes + '</div>' + (sc.sprite ? '<img class="spr" src="' + sc.sprite + '" alt="">' : '') +
      '<div class="actor l"><img alt=""></div><div class="actor r"><img alt=""></div><div class="vig"></div><div class="lb t"></div><div class="lb b"></div>' +
      '<div class="ttl">' + esc(D.g(sc.kicker || '')) + '<b>' + esc(D.g(sc.title || '')) + '</b></div></div>' +
      '<div class="dlg"><div class="who"><img id="sPort" alt=""><b id="sName"></b></div><div class="txt" id="sTxt"></div><div class="choices" id="sCh"></div>' +
      '<div class="hint"><button class="btn sec sm" id="sSkip">Пропустить</button><span id="sHint" class="nx">Нажмите, чтобы продолжить ▸</span></div></div>';
    var lines = sc.lines.slice(), li = -1, typing = null, full = '', sides = {}, nextSide = 'l', waitChoice = false, extra = [];
    var fg = el.querySelector('.lay.fg'), bg = el.querySelector('.lay.bg'), sceneBox = el.querySelector('.scene');
    function pan(k, n) {
      var W = sceneBox.clientWidth, H = sceneBox.clientHeight, iw = fg.naturalWidth || 16, ih = fg.naturalHeight || 9;
      var w = H * iw / ih, max = Math.max(0, w - W), u = n > 1 ? k / (n - 1) : 0.5;
      var x = -max * (0.1 + 0.8 * u), sc2 = 1.04 + 0.05 * Math.sin(k * 1.3);
      fg.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0) scale(' + sc2.toFixed(3) + ')';
      bg.style.transform = 'translate3d(' + (x * 0.55 - max * 0.2).toFixed(1) + 'px,0,0) scale(1.18)';
    }
    function startPan() { fg.style.transition = 'none'; bg.style.transition = 'none'; pan(0, 1); pan(-0.4, lines.length); void fg.offsetWidth; fg.style.transition = ''; bg.style.transition = ''; }
    if (fg.complete) startPan(); else fg.onload = startPan;
    setTimeout(function () { el.classList.remove('intro'); }, 1500);
    function actor(who) {
      var side = sides[who]; if (!side) { side = sides[who] = nextSide; nextSide = nextSide === 'l' ? 'r' : 'l'; }
      ['l', 'r'].forEach(function (sd) {
        var a = el.querySelector('.actor.' + sd);
        if (sd === side) { a.querySelector('img').src = D.CHARS[who].img; a.classList.remove('on'); void a.offsetWidth; a.classList.add('on'); }
        else a.classList.remove('on');
      });
    }
    function type(text) {
      full = text; var k = 0, tx = el.querySelector('#sTxt'); tx.textContent = '';
      clearInterval(typing); typing = setInterval(function () { k += 1; tx.innerHTML = esc(full.slice(0, k)) + '<span class="cur"></span>';  if (k >= full.length) { clearInterval(typing); typing = null; tx.textContent = full; } }, 24);
    }
    function sayLine(ln) {
      var who = D.CHARS[ln[0]]; actor(ln[0]);
      var emo = D.emoImg && D.emoImg(ln[0], D.g(ln[1]));   // 0.9.2: портрет с эмоцией, если тема его даёт
      if (emo) { var ai = el.querySelector('.actor.on img'); if (ai) ai.src = emo; }
      el.querySelector('#sPort').src = emo || who.img; el.querySelector('#sName').textContent = who.name; type(D.g(ln[1]));
    }
    var done = false, started = false;
    function show() {
      if (done) return; started = true;
      var ln = lines[li]; if (!ln) { finish(); return; }
      var chBox = el.querySelector('#sCh'); chBox.innerHTML = '';
      pan(li, lines.length);
      if (ln && ln.choice) {
        waitChoice = true; el.querySelector('#sHint').textContent = 'Выберите ответ';
        chBox.innerHTML = ln.choice.map(function (c, i) { return '<button class="btn sec wide" data-ch="' + i + '" style="animation-delay:' + i * 90 + 'ms">' + esc(D.g(c.t)) + '</button>'; }).join('');
        type(D.g(ln.prompt || 'Что ответить?')); el.querySelector('#sName').textContent = D.CHARS.hero.name; el.querySelector('#sPort').src = D.CHARS.hero.img; actor('hero');
        return;
      }
      sayLine(ln);
      el.querySelector('#sHint').textContent = li >= lines.length - 1 ? 'Завершить ▸' : 'Нажмите, чтобы продолжить ▸';
    }
    function finish() {
      clearInterval(typing); if (done || !el.parentNode) return; done = true; el.style.transition = 'opacity .35s'; el.style.opacity = '0';
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 360);
      if (!opt.replay) E.endScene(state);
      sceneOpen = false; save(); refreshAll();
      if (opt.onDone) opt.onDone(); else setTimeout(pumpScenes, 400);
      setTimeout(function () { if (screen === 'castle' && iso) updateCastle(); }, 0);
    }
    el.addEventListener('click', function (e) {
      if (e.target.id === 'sSkip') { finish(); return; }
      if (done || !started) return;
      var cb = e.target.closest('[data-ch]');
      if (cb && waitChoice) {
        var idx = +cb.dataset.ch, c = lines[li].choice[idx]; waitChoice = false; S.click();
        var r = opt.replay ? { ok: false } : E.sceneChoice(state, id, idx, rng, now());
        el.querySelector('#sCh').innerHTML = '';
        if (c.reply) { lines.splice(li + 1, 0, c.reply); }
        if (r.ok && r.reward) { var g = r.reward, p = []; if (g.energy) p.push('+' + g.energy + ' энергии'); if (g.mana) p.push('+' + g.mana + ' маны'); if (g.keys) p.push('+' + g.keys + ' ' + plural(g.keys, 'ключ', 'ключа', 'ключей')); if (g.seals) p.push('+' + g.seals + ' печатей'); if (p.length) toast('Подарок: ' + p.join(', '), IC.energy); updateTop(); save(); }
        li++; if (li >= lines.length) finish(); else show();
        return;
      }
      if (waitChoice) return;
      S.click();
      if (typing) { clearInterval(typing); typing = null; el.querySelector('#sTxt').textContent = full; return; }
      li++; if (li >= lines.length) finish(); else show();
    });
    li = 0; setTimeout(show, opt.quick ? 260 : 700);
  }
  /* показать следующую катсцену из очереди движка, когда ничего не мешает */
  function pumpScenes() {
    if (sceneOpen || spinning || modalStack.length || queue.length || $('.viewer') || popBusy || tutOpen) return;
    if (window.CL && CL.Eula && CL.Eula.el && CL.Eula.el()) return;   // 0.9.7: пока не принято соглашение — никаких сцен под ним
    if (!state.hero.chosen) return;
    if (state.tut.done && !state.tut.v093) { state.tut.v093 = true; save(); toast('Новое обучение: все механики по шагам — Настройки → Обучение', 'img/guide/raven.webp'); }   // 0.9.3: старых игроков в тур не тянем
    if (state.tut.news) { state.tut.news = false; save(); toast('Новое в ' + D.APP_VERSION + ': обучение с вороном Карром и выбор героя/героини — в Настройках', 'img/guide/raven.webp'); }
    // 0.9.7: новичку — сначала первые вращения, сюжет события и цепочек подождёт (кроме вступления «Наследство»)
    var hold = (state.stats.spins || 0) < 3 && state.scenes.queue.length && state.scenes.queue[0] !== 'ch_1';
    var id = hold ? null : E.takeScene(state); if (!id) { if (!state.tut.done && state.scenes.seen.ch_1) startTutorial(0, 'start'); else if (state.tut.done && !auto && screen === 'slot' && nextTip()) startTutorial(0, nextTip()); else if (state.tut.done && !state.tut.x2 && state.level >= 2) startTutorial(0, 'x2'); else if (state.tut.done && state.tut.x2 && !state.tut.x3 && state.level >= 2) startTutorial(0, 'x3'); else if (state.tut.done && state.tut.x3 && state.tut.x4 === false) startTutorial(0, 'x4'); return; }
    save();
    openScene(id, { onDone: function () {
      if (id === 'ch_1' && !state.tut.done) { setTimeout(function () { startTutorial(0, 'start'); }, 300); return; }
      setTimeout(pumpScenes, 400);
    } });
  }
  function openStory(n, onDone) {
    // перечитывание главы: начало + финал (если глава уже пройдена); награды за выборы не выдаются
    var withOut = n < state.story.ch || state.story.finished;
    openScene('ch_' + n, { replay: true, onDone: function () { if (withOut && E.sceneData('out_' + n)) openScene('out_' + n, { replay: true, onDone: onDone }); else if (onDone) onDone(); } });
  }

  /* ---------- прочие окна ---------- */
  function paytableDialog() {
    var st = E.paytableStats(), d = E.derived(state), bet = state.bet || 1, B = d.B;
    var num = function (x) { return String(Math.round(x * 1000) / 1000).replace('.', ','); };
    function cell(id, n) {
      var p = D.PAYTABLE[id], m = '', v = '';
      if (p.coins) { if (!p.coins[n]) return '<span class="muted">—</span>'; m = '×' + num(Math.round(p.coins[n] * bet * 100) / 100); v = '<img src="' + IC.coin + '">' + fmt(p.coins[n] * B * bet); }
      else if (p.energy) { if (!p.energy[n]) return '<span class="muted">—</span>'; m = '+' + num(p.energy[n] * bet); v = '<img src="' + IC.energy + '">' + num(p.energy[n] * bet) + ' эн.'; }
      else if (p.mana) { if (!p.mana[n]) return '<span class="muted">—</span>'; m = '+' + num(p.mana[n] * bet); v = num(p.mana[n] * bet) + ' маны'; }
      else if (p.keys) { if (!p.keys[n]) return '<span class="muted">—</span>'; m = '+' + p.keys[n]; v = '<img src="' + IC.key + '">' + p.keys[n] + ' кл.'; }
      else if (p.attack) { if (!p.attack[n]) return '<span class="muted">—</span>'; m = '⚔'; v = 'атака соседа'; }
      else if (p.raid) { if (!p.raid[n]) return '<span class="muted">—</span>'; m = '⛏'; v = 'набег-раскопки'; }
      else if (p.cards) { if (!p.cards[n]) return '<span class="muted">—</span>'; m = '+' + num(p.cards[n]); v = '<img src="' + IC.cards + '">' + (p.cards[n] === 1.5 ? '1–2 карты' : '1–' + p.cards[n] + ' карты'); }
      else if (p.chest) { if (p.chest[n] < 0) return '<span class="muted">—</span>'; m = ''; v = '<img src="' + D.CHESTS[p.chest[n]].img + '">' + D.CHESTS[p.chest[n]].name.split(' ')[0].toLowerCase() + ' сундук'; }
      return '<b class="ptm">' + m + '</b><span class="ptv">' + v + '</span>';
    }
    var rows = D.SYMBOLS.map(function (s) {
      return '<tr><td class="pts"><img src="' + s.img + '"><span>' + s.name + (s.id === 'crown' ? '<i>джекпот</i>' : '') + '</span></td><td>' + cell(s.id, 2) + '</td><td>' + cell(s.id, 3) + '</td></tr>';
    }).join('');
    var xp = fmtXp(D.BASE_XP_PER_BET * D.XP_MUL * bet);
    dialog('<h2>Таблица комбинаций</h2>' +
      '<p class="ptbet small">Ставка <b>×' + bet + '</b> · одна ставка = <b>' + fmt(B) + '</b> <img src="' + IC.coin + '"></p>' +
      '<div class="ptwrap"><table class="paytable pt2"><tr class="muted small"><td>Символ</td><td>2 одинаковых</td><td>3 одинаковых</td></tr>' + rows + '</table></div>' +
      '<div class="ptnote small"><b>Комбинация</b> — 2 или 3 одинаковых символа на линии. <b>Без комбинации вращение ничего не даёт.</b></div>' +
      '<ul class="ptlist small">' +
      '<li>Сверху в ячейке — множитель (×N — во сколько раз больше ставки в монетах), снизу — сколько получите при вашей ставке ×' + bet + '.</li>' +
      '<li>При любой комбинации: +' + xp + ' опыта. Предметы события, сбора дня, очки турнира и совместного события тоже начисляются только за комбинации.</li>' +
      '<li>Три короны — джекпот: он непременно выпадет в течение нескольких десятков вращений (в среднем раз в ~' + Math.round(st.cycle) + ').</li>' +
      '<li><b>Возврат монет (RTP): ' + (st.coinsPity * 100).toFixed(1).replace('.', ',') + '%</b> от ставки (без бонусов замка). Комбинация выпадает примерно в каждом ' + (1 / 0.3336).toFixed(1).replace('.', ',') + '-м вращении.</li>' +
      '</ul>' +
      '<p class="small muted" style="text-align:left">Генератор: crypto.getRandomValues (криптостойкий). Барабаны независимы; единственное исключение — гарантированный джекпот.</p>');
  }
  /* ---------- v0.6: выбор героя ---------- */
  function genderDialog(first) {
    var cards = ['m', 'f'].map(function (g) { var h = D.HEROES[g];
      return '<button class="gcard' + (state.hero.g === g && !first ? ' on' : '') + '" data-act="setGender" data-g="' + g + '"><img src="' + h.img + '" alt=""><b>' + h.name + '</b><span>' + h.label + '</span></button>'; }).join('');
    var m = dialog('<div class="gender"><h2>' + (first ? 'Кто унаследовал замок?' : 'Ваш герой') + '</h2><p class="small">' + (first ? 'Дед оставил Вальдмор внуку… или внучке? Введите имя и выберите, за кого играть — сменить можно в любой момент в Настройках.' : 'Диалоги и обращения жителей подстроятся под выбор. Прогресс не меняется.') + '</p>' +
      '<label class="gname">Имя <input id="heroName" maxlength="16" autocomplete="off" placeholder="' + esc(D.HEROES[state.hero.g].name) + '" value="' + esc(state.hero.name || '') + '"></label><div class="gpick">' + cards + '</div></div>',
      first ? [] : [{ t: 'Назад к настройкам', act: 'backSettings', cls: 'sec' }]);
    if (first) m.onClose = function () { if (!state.hero.chosen || !state.hero.named) { state.hero.chosen = true; state.hero.named = true; save(); } dequeue(); };
    return m;
  }
  /* ---------- v0.6: обучение с вороном Карром ---------- */
  /* 0.9.3: обучение — пошаговый тур с подсветкой. По очереди показывает все механики: колесо и ставку, энергию, символы,
     мечи и атаку, копилки и набег, сундуки, события и сбор дня, остров/замок и стройку, карты и коллекции, обмен, задания,
     события и настройки. «Далее», «Назад», «Пропустить»; повтор — Настройки → Обучение. Цель ищется по списку селекторов
     и прокручивается в центр; если её нет на экране (стиль, уровень), шаг показывается без подсветки — тур не застревает. */
  var SW = '<img class="tut-sym" src="img/sym/9.webp" alt="">', PIG = '<img class="tut-sym" src="img/sym/4.webp" alt="">';
  var TUT = [
    { k: 'hello', t: 'Кар-р! Знакомство', x: 'Я Карр, ворон замка Вальдмор и твой наставник. За пару минут покажу всё по шагу: что это, зачем и как этим пользоваться. Пропустить можно в любой момент, повторить — в Настройках.' },
    { k: 'spin', sel: ['#spinBtn', '[data-act="spin"]'], t: 'Колесо Судьбы', x: 'Главная кнопка. Жми «Крутить»: барабаны остановятся, и всё, что совпало на средней линии, твоё — монеты, энергия, ключи, карты, сундуки.' },
    { k: 'bet', sel: ['.betbox', '#betVal'], t: 'Ставка', x: 'Стрелки меняют множитель ×1…×10. Выше ставка — больше награда, но и энергии уходит больше. Новые ставки открываются с уровнем.' },
    { k: 'energy', sel: ['#top .res.energy'], t: 'Энергия', x: 'Топливо для Колеса: каждое вращение тратит энергию, равную ставке. Она копится сама, даже когда игра закрыта; кольцо у значка — время до следующей единицы. Кончилась — уменьши ставку или займись замком.' },
    { k: 'reels', sel: ['#reels', '.reels'], t: 'Символы', x: 'Три одинаковых символа на линии — крупная награда: мешок монет, молния энергии, ключи, карты, сундук. Полная таблица — кнопка «Выплаты».' },
    { k: 'attack', sel: ['#reels', '.reels'], t: 'Мечи и атака', x: SW + 'Три меча на линии — атака! Я покажу соседей: уровень, казна, есть ли щит. Коснись постройки соседа — удар унесёт часть его монет, разрушение даст ещё и печати.' },
    { k: 'raids', sel: ['[data-act="raids"]'], t: 'Журнал атак', x: 'Здесь соседи, журнал и месть. Соседи тоже нападают, но щит принимает первый удар, а «Отомстить» бьёт сквозь любой щит и даёт ×1,5.' },
    { k: 'raid', sel: ['#reels', '.reels'], t: 'Копилка и набег', x: PIG + 'Три копилки на линии — набег на деревню соседа! Четыре ямы, три лопаты: в трёх ямах золото, одна пустая. Кошель зависит от уровня соседа и ставки; цель — самый богатый сосед, но до первой ямы её можно сменить.' },
    { k: 'evcur', sel: ['#evcPill', '.evstrip'], t: 'Валюта события', x: 'У каждого праздника своя валюта: ледяные звёзды, колосья, пыльца, жетоны. Падает с барабанов медленно — примерно раз в 25 вращений на ×1, чаще на высокой ставке, плюс за этапы шкалы. Остаток в конце праздника превратится в энергию.' },
    { k: 'chests', sel: ['#chests'], t: 'Сундуки', x: 'Сундуки падают с барабанов. Нажми — начнётся отпирание по таймеру, или открой сразу ключами. Внутри монеты, энергия и карты.' },
    { k: 'event', sel: ['#evbar'], t: 'Шкала события', x: 'Во время праздников с барабанов падают особые предметы. Они наполняют шкалу, а за каждый этап — подарок.' },
    { k: 'daily', sel: ['#dbar'], t: 'Сбор дня', x: 'Каждый день в барабанах прячется свой предмет. 100 штук — 100 энергии, дальше больше. В полночь всё начинается заново.' },
    { k: 'castle', sel: ['#nav [data-to="castle"]'], t: 'Замок', x: 'А теперь — самое красивое: твой замок. Пойдём посмотрим!' },
    { k: 'island', screen: 'castle', sel: ['#isoHost'], t: 'Постройки', x: 'Карту двигают пальцем и приближают щипком. Каждая постройка что-то даёт: Склад — вместимость, Академия — быстрее энергия, Казна — доход. Коснись постройки — житель расскажет новости и откроется улучшение.' },
    { k: 'bldList', screen: 'castle', sel: ['#isoHud [data-act="bldList"]', '[data-act="bldList"]'], t: 'Улучшения', x: 'Список всех построек. ▲ значит «можно улучшить». Улучшение стоит монет и строится по настоящему времени — даже когда игра закрыта.' },
    { k: 'bqueue', screen: 'castle', sel: ['#isoHud [data-act="bqueue"]', '[data-act="bqueue"]'], t: 'Стройка', x: 'Очередь стройки. Каждый строитель ведёт один заказ; Цитадель добавляет строителей и ускоряет работу.' },
    { k: 'cards', screen: 'cards', sel: ['#nav [data-to="cards"]'], t: 'Карты и коллекции', x: 'Карты — осколки Сердца Фортуны. Собери коллекцию целиком — получишь вечный бонус. Дубликаты меняй на печати в лавке.' },
    { k: 'trade', screen: 'cards', sel: ['.xch'], t: 'Обмен', x: 'Раз в сутки заходит гость с одной картой. Отдаст её только в обмен один на один — на любую твою. Не нравится — откажись, завтра придёт снова.' },
    { k: 'quests', screen: 'quests', sel: ['#nav [data-to="quests"]'], t: 'Задания и сюжет', x: 'Главы истории, ежедневные задания и достижения. Выполнил — нажми «Забрать». За все задания дня — отдельный бонус.' },
    { k: 'events', screen: 'events', sel: ['#nav [data-to="events"]'], t: 'События', x: 'Праздники сменяют друг друга: у каждого своя коллекция, свой предмет для шкалы и свои бонусы.' },
    { k: 'grid', screen: 'events', sel: ['#egridCard'], t: 'Поле 12×12', x: 'Мини-игра события: 144 закрытые клетки. Одна клетка — одна валюта события. Под клетками монеты, энергия, мана, ключи, карты, сундуки — или пусто. Открой всё поле — получишь главный приз, и появится новое поле.' },
    { k: 'petq', screen: 'events', sel: ['#petqCard'], t: 'Задания питомца', x: 'Отдельная цепочка заданий события. Пройди все пять шагов — и на ферме поселится {питомец|питомец}: он сам сеет, поливает и собирает урожай, даже когда игра закрыта.' },
    { k: 'farm', screen: 'castle', sel: ['#isoHud [data-act="bldList"]', '[data-act="bldList"]'], t: 'Ферма и урожай', x: 'Ферма — девять грядок 3×3. Посеять, полить и через 5 минут собрать урожай. Как только ферма построена, каждое улучшение построек стоит ещё и немного урожая. Пока фермы нет — урожай не нужен.' },
    { k: 'forge', screen: 'castle', sel: ['#isoHud [data-act="bldList"]', '[data-act="bldList"]'], t: 'Ключи в Кузнице', x: 'Выковать ключ в Кузнице теперь в 20 раз дороже — ключи стали редкостью. Береги их: чаще всего ключи дают барабаны, сундуки и поле события.' },
    { k: 'settings', sel: ['#top .gear', '[data-act="settings"]'], t: 'Настройки', x: 'Звук, музыка, вибрация, стиль оформления, герой — и это обучение, если захочешь повторить.' },
    { k: 'bye', t: 'Всё, {готов|готова}!', x: 'Крути Колесо, строй замок, собирай карты. Если что — я рядом, на самой высокой башне. Кар-р!' }
  ];
  function tutBy(keys) { return keys.map(function (k) { return TUT.filter(function (s) { return s.k === k; })[0]; }).filter(Boolean); }
  var TUT_X2 = [{ k: 'x2', t: 'Кар-р! Новости', x: 'В замке перемены, и я обязан всё показать — у меня контракт.' }].concat(tutBy(['daily', 'attack', 'raids', 'raid', 'quests'])).concat([{ k: 'x2e', t: 'Это всё!', x: 'Иди крути, сражайся и не забывай мстить барону. Умеренно. Кар-р!' }]);
  var TUT_X3 = [{ k: 'x3', t: 'Кар-р! К оружию!', x: 'Короткая новость, обещаю. Барабаны теперь звенят сталью.' }].concat(tutBy(['attack', 'raid'])).concat([{ k: 'x3e', t: 'Вперёд!', x: 'Крути, лови мечи и копилки. Кар-р!' }]);
  var TUT_X4 = [{ k: 'x4', t: 'Кар-р! Версия 0.9.6', x: 'Новостей много: набег по-новому, валюта и поле события, ферма и питомец. Покажу коротко.' }].concat(tutBy(['raid', 'evcur', 'grid', 'petq', 'farm', 'forge'])).concat([{ k: 'x4e', t: 'Вперёд!', x: 'Копай, сей, собирай. И корми питомца — шучу, он сам. Кар-р!' }]);
  /* 0.9.7: короткий стартовый тур (до первого вращения) и подсказки, которые Карр показывает, когда механика открылась.
     Полный тур по-прежнему — Настройки → Обучение. */
  var TUT_START = [{ k: 'hello0', t: 'Кар-р! Знакомство', x: 'Я Карр, ворон замка Вальдмор и твой наставник. Покажу самое главное — и сразу крутить! Остальное расскажу, когда оно понадобится. Полный тур — в Настройках → Обучение.' }]
    .concat(tutBy(['spin', 'bet', 'energy'])).concat([{ k: 'go', sel: ['#spinBtn', '[data-act="spin"]'], t: 'Крути!', x: 'Жми «Крутить» — первая удача ждёт. Кар-р!' }]);
  var TIPS = [
    { id: 'reels', when: function (s) { return s.stats.spins >= 3; }, keys: ['reels', 'chests', 'event', 'daily'] },
    { id: 'castle', when: function (s) { return s.stats.spins >= 8 || s.level >= 2; }, keys: ['castle', 'island', 'bldList', 'bqueue', 'settings'] },
    { id: 'cards', when: function (s) { return E.uniqueCards(s) >= 1 && s.stats.spins >= 12; }, keys: ['cards', 'trade'] },
    { id: 'quests', when: function (s) { return s.level >= 3; }, keys: ['quests', 'events'] },
    { id: 'raids', when: function (s) { return s.level >= ((D.RAID && D.RAID.unlock) || 4); }, keys: ['attack', 'raids', 'raid'] },
    { id: 'evcur', when: function (s) { return !!(s.evc && (s.evc.n > 0 || s.evc.got > 0)); }, keys: ['evcur', 'grid'] },
    { id: 'farm', when: function (s) { return (s.bld.farm || 0) >= 1; }, keys: ['farm'] },
    { id: 'pet', when: function (s) { return !!(CL.V096 && s.pet && CL.V096.petOpen(s)); }, keys: ['petq'] },
    { id: 'forge', when: function (s) { return (s.bld.forge || 0) >= 1; }, keys: ['forge'] }
  ];
  function ensureTips() {
    if (state.tut.tips) return state.tut.tips;
    state.tut.tips = {};
    if (state.tut.done) TIPS.forEach(function (t) { state.tut.tips[t.id] = 1; });   // старые игроки уже видели полный тур
    return state.tut.tips;
  }
  function nextTip() {
    var seen = ensureTips();
    for (var i = 0; i < TIPS.length; i++) if (!seen[TIPS[i].id] && TIPS[i].when(state)) return 'tip:' + TIPS[i].id;
    return null;
  }
  var tutOpen = false;
  function tutFind(st) {
    var list = st.sel || [];
    for (var i = 0; i < list.length; i++) { var e = $(list[i]); if (e) { var r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return e; } }
    return null;
  }
  function startTutorial(from, list) {
    if (tutOpen) return; tutOpen = true; auto = false;
    var tip = typeof list === 'string' && list.indexOf('tip:') === 0 ? TIPS.filter(function (x) { return 'tip:' + x.id === list; })[0] : null;
    var STEPS = tip ? tutBy(tip.keys) : list === 'start' ? TUT_START : list === 'x2' ? TUT_X2 : list === 'x3' ? TUT_X3 : list === 'x4' ? TUT_X4 : TUT;
    if (!STEPS.length) { tutOpen = false; if (tip) { ensureTips()[tip.id] = 1; save(); } return; }
    var i = Math.max(0, Math.min(STEPS.length - 1, from || 0)), el = document.createElement('div'), seq = 0; el.className = 'tut'; $('#app').appendChild(el);
    function done(skipped) {
      if (tip) {   // подсказка о механике: отмечаем только её
        tutOpen = false; ensureTips()[tip.id] = 1; save(); if (el.parentNode) el.parentNode.removeChild(el);
        if (screen !== 'slot') go('slot'); setTimeout(pumpScenes, 400); return;
      }
      if (list === 'start' && !state.tut.tips) state.tut.tips = {};   // новичок: подсказки о механиках покажутся по мере открытия
      if (!list) TIPS.forEach(function (x) { ensureTips()[x.id] = 1; });   // полный тур из Настроек показал всё
      tutOpen = false; state.tut.done = true; state.tut.x2 = true; state.tut.x3 = true; state.tut.x4 = true; state.tut.v093 = true; state.tut.step = 0; save(); if (el.parentNode) el.parentNode.removeChild(el);
      if (screen !== 'slot') go('slot'); if (skipped && list !== 'start') toast('Обучение можно пройти снова: Настройки → Обучение', 'img/guide/raven.webp');
      setTimeout(pumpScenes, 400);
    }
    function render(st, tg) {
      var app = $('#app').getBoundingClientRect(), r = tg && tg.getBoundingClientRect(), hole = '', pos = '', cls = 'at-bot';
      if (r && r.width) {
        var p = 6, x = Math.max(2, r.left - app.left - p), y = Math.max(2, r.top - app.top - p), w = Math.min(app.width - x - 2, r.width + 2 * p), h = Math.min(app.height - y - 2, r.height + 2 * p);
        hole = '<div class="tut-hole" style="left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px"></div>';
        var above = y, below = app.height - (y + h);
        if (below >= above) { pos = 'top:' + Math.round(y + h + 8) + 'px'; cls = 'at-pos'; if (below < 190) { pos = ''; cls = 'at-top'; } }
        else { pos = 'bottom:' + Math.round(app.height - y + 8) + 'px'; cls = 'at-pos'; if (above < 190) { pos = ''; cls = 'at-bot'; } }
      }
      var n = STEPS.length;
      el.innerHTML = (hole || '<div class="tut-dim"></div>') + '<div class="tut-box ' + cls + '"' + (pos ? ' style="' + pos + '"' : '') + '><img class="tut-raven" src="img/guide/raven.webp" alt="Ворон Карр">' +
        '<div class="tut-bub"><div class="tut-k">Карр · шаг ' + (i + 1) + ' из ' + n + '</div><div class="tut-pr"><i style="width:' + Math.round((i + 1) / n * 100) + '%"></i></div><h3>' + D.g(st.t) + '</h3><p>' + D.g(st.x) + '</p>' +
        '<div class="tut-btns">' + (i > 0 ? '<button class="btn sec sm" data-t="back" aria-label="Назад">◂</button>' : '') + '<button class="btn sec sm" data-t="skip">Пропустить</button>' +
        '<button class="btn green sm" data-t="next">' + (i === n - 1 ? (tip ? 'Понятно!' : 'Начать игру!') : 'Далее ▸') + '</button></div></div></div>';
    }
    function show() {
      var st = STEPS[i], my = ++seq;
      if (st.screen && screen !== st.screen) go(st.screen);
      else if (!st.screen && screen !== 'slot' && !/^#nav|^#top/.test((st.sel || [''])[0])) go('slot');
      state.tut.step = i; save();
      el.innerHTML = '<div class="tut-dim"></div>';
      setTimeout(function () {
        if (my !== seq || !el.parentNode) return;
        var tg = tutFind(st);
        if (tg && tg.scrollIntoView && !tg.closest('#nav,#top')) try { tg.scrollIntoView({ block: 'center', behavior: 'auto' }); } catch (e) { tg.scrollIntoView(); }
        setTimeout(function () { if (my === seq && el.parentNode) render(st, tutFind(st)); }, tg ? 120 : 0);
      }, st.screen ? 320 : 60);
    }
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-t]'); if (!b) return; S.click();
      var t = b.dataset.t;
      if (t === 'skip') return done(true);
      if (t === 'back') { i = Math.max(0, i - 1); return show(); }
      if (i >= STEPS.length - 1) return done(false);
      i++; show();
    });
    show();
  }
  /* 0.9.3: компактные настройки — переключатели сеткой 2×N (меняются на месте, без переоткрытия окна),
     анимация карты — три кнопки, ниже стиль, герой, обучение и мелкие пункты сеткой 3×2. Всё влезает в 390×844 без прокрутки. */
  var SET_T = [
    { k: 'sound', ico: '🔊', off: '🔇', t: 'Звук' }, { k: 'music', ico: '🎵', t: 'Музыка', def: false },
    { k: 'vibro', ico: '📳', t: 'Вибрация' }, { k: 'turbo', ico: '⚡', t: 'Турбо', def: false },
    { k: 'residents', ico: '🎬', t: 'Катсцены' }, { k: 'barks', ico: '💬', t: 'Реплики' },
    { k: 'hatch', ico: '✏️', t: 'Штриховка', only: function () { return !!(CL.Hatch && CL.Hatch.available()); } }];
  function setVal(t) { var v = state.settings[t.k]; return v == null ? t.def !== false : !!v; }
  function setBtnHTML(t) { var v = setVal(t); return '<button class="set-t' + (v ? ' on' : '') + '" data-act="setT" data-k="' + t.k + '"><i>' + (v || !t.off ? t.ico : t.off) + '</i><span>' + t.t + '</span><b>' + (v ? 'вкл' : 'выкл') + '</b></button>'; }
  function settingsDialog() {
    var s = state.settings, fx = s.mapFx || 'high', th = (CL.THEMES && CL.THEMES.byId[CL.THEMES.active]) || { name: '—' };
    var togg = SET_T.filter(function (t) { return !t.only || t.only(); }).map(setBtnHTML).join('');
    var m = dialog('<h2 class="set-h">Настройки</h2>' +
      '<div class="set-grid">' + togg + '</div>' +
      '<div class="set-row"><span class="set-l">🏮 Анимация карты</span><div class="set-seg">' + [['high', 'полная'], ['low', 'экон.'], ['off', 'выкл']].map(function (o) { return '<button data-act="setFx" data-v="' + o[0] + '"' + (fx === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="set-2"><button class="set-b" data-act="v07theme"><i>🎨</i><span><small>Стиль</small>' + esc(th.name) + '</span></button>' +
      '<button class="set-b" data-act="gender"><i>' + (state.hero.g === 'f' ? '👩' : '👦') + '</i><span><small>' + D.HEROES[state.hero.g].label + '</small>' + esc(D.CHARS.hero.name) + '</span></button></div>' +
      '<button class="set-b wide" data-act="tutorial"><i>🎓</i><span><small>Обучение · все механики по шагам</small>Пройти снова</span></button>' +
      '<div class="set-3">' +
        '<button data-act="paytable">📜<span>Выплаты</span></button><button data-act="v07history">📰<span>Что нового</span></button><button data-act="credits">✒️<span>Создатели</span></button>' +
        '<button data-act="eula">📋<span>Соглашение</span></button><button data-act="export">💾<span>Экспорт</span></button><button data-act="import">📥<span>Импорт</span></button>' +
        '<button data-act="backups">🗂<span>Копии</span></button><button data-act="reset" class="bad">⟲<span>Заново</span></button></div>' +
      (window.CLPlatform && CLPlatform.settingsHTML ? CLPlatform.settingsHTML() : '') +
      '<p class="small muted set-v">' + D.CREDITS.title + ' ' + D.APP_VERSION + ' · сохранение v' + D.SAVE_VERSION + ' · офлайн, без покупок</p>', [{ t: 'Закрыть', act: 'close', cls: 'sec' }]);
    m.el.classList.add('set-ov'); return m;
  }
  function setToggle(k) {
    var t = SET_T.filter(function (x) { return x.k === k; })[0]; if (!t) return;
    var v = !setVal(t); state.settings[k] = v;
    if (k === 'sound') { S.setEnabled(v); if (CL.Music) CL.Music.set(v && state.settings.music === true); }
    if (k === 'music' && CL.Music) { S.unlock && S.unlock(); CL.Music.set(v && state.settings.sound !== false); }
    if (k === 'turbo') updateSlotUI();
    if (k === 'hatch' && CL.Hatch) CL.Hatch.apply();
    if (k === 'vibro' && v) haptic(40);
    save();
    var b = document.querySelector('.set-ov [data-act="setT"][data-k="' + k + '"]'); if (b) b.outerHTML = setBtnHTML(t);
  }
  function creditsDialog() { // экран «Создатели»: кто что делал
    var c = D.CREDITS;
    function card(role, name, items) { return '<div class="cr-card"><div class="cr-role">' + role + '</div><div class="cr-name">' + name + '</div><ul class="cr-list">' + items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul></div>'; }
    dialog('<div class="credits"><div class="cr-art"><img src="img/ui/castle_bg.webp" alt=""></div>' +
      '<div class="cr-kicker">Создатели</div><h2 class="cr-title">' + c.title + '</h2>' +
      '<div class="cr-ver">Версия ' + D.APP_VERSION + ' · ' + c.author + ' и ' + c.maker + '</div>' +
      card('Автор идеи', c.author, ['идея и замысел игры', 'мир замка, сюжет и жители — куда ведёт история', 'что добавить, что убрать и что переделать', 'выбор стиля, проверка и все решения по игре']) +
      card('Код и рисунки', c.maker, ['весь программный код игры', 'все рисунки: карта, постройки, жители, портреты, карты коллекций', 'анимации, звуки и эффекты', 'сборка для Android и iPhone']) +
      '<p class="cr-note">Игра «' + c.title + '» придумана ' + c.author + ' — это его игра. Код и рисунки выполнил ' + c.maker + ' по его задумке. ' +
      'Пожалуйста, не копируйте, не перепродавайте и не выкладывайте игру или её графику от своего имени без разрешения автора.</p>' +
      '<div class="cr-copy">© ' + c.year + ' ' + c.author + ' · код и рисунки: ' + c.maker + '</div>' +
      '<div class="cr-thanks">Спасибо, что играете! ✨</div></div>', [{ t: 'Назад к настройкам', act: 'backSettings', cls: 'sec' }]);
  }
  function profileDialog() {
    var d = E.derived(state), st = state.stats;
    dialog('<h2>' + D.g('Лорд Вальдмора') + '</h2>' + effRow('Уровень', state.level) + effRow('Опыт', fmtXp(state.xp) + ' / ' + fmt(D.xpNeed(state.level))) + effRow('Базовая монета B', fmt(d.B)) +
      effRow('Бонус монет', '+' + Math.round((d.coinMul - 1) * 100) + '%') + effRow('Бонус опыта', '+' + Math.round((d.xpMul - 1) * 100) + '%') + effRow('Шанс редких карт', '+' + Math.round(d.rare * 100) + '%') +
      effRow('Вращений', fmt(st.spins)) + effRow('Выиграно монет', fmt(st.coinsWon)) + effRow('Лучший выигрыш', fmt(st.bestWin)) + effRow('Три в ряд', fmt(st.triples)) + effRow('Джекпотов', st.jackpots) + effRow('Печати', state.seals), [{ t: 'Закрыть', act: 'close', cls: 'sec' }]);
  }
  /* 0.9.7: резервные копии */
  var pendingImport = null;
  var WHY = { day: 'ежедневная', reset: 'перед сбросом', 'import': 'перед импортом', restore: 'перед восстановлением' };
  function snapLabel(sn) {
    var d = new Date(sn.at), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getDate() + '.' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ' · ур. ' + sn.lvl + ' · ' + fmt(sn.coins) + ' монет' + (sn.name ? ' · ' + esc(sn.name) : '');
  }
  function backupsDialog() {
    var sn = snapsGet(), broken = null; try { broken = localStorage.getItem(BROKEN_KEY); } catch (e) { }
    var list = sn.length ? sn.map(function (x, i) { return '<div class="bk-row"><div class="grow"><b>' + snapLabel(x) + '</b><div class="small muted">' + (WHY[x.why] || x.why) + '</div></div><button class="btn sm sec" data-act="restoreSnap" data-i="' + i + '">Вернуть</button></div>'; }).join('')
      : '<p class="small muted">Копий пока нет — первая появится сегодня при сохранении.</p>';
    dialog('<h2>Резервные копии</h2><p class="small">Игра сама хранит копию прогресса за каждый из последних ' + SNAP_DAYS + ' дней, а также перед сбросом, импортом и восстановлением. Копии лежат на этом устройстве — для переноса используйте «Экспорт».</p>' +
      '<div class="bk-list">' + list + '</div>' + (broken ? '<button class="btn sec wide" data-act="brokenSave" style="margin-top:8px">⚠️ Отложенное повреждённое сохранение</button>' : ''),
      [{ t: 'Назад к настройкам', act: 'backSettings', cls: 'sec' }]);
  }
  function replaceState(ns, msg) {
    state = ns; var evs = E.tick(state, now()); D.setHero(state.hero.g, state.hero.name); saveNow(); closeAllModals(); lastWin = ''; toast(msg); go('slot');
    if (!state.hero.chosen || !state.hero.named) enqueue(function () { genderDialog(true); });
    handleTickEvents(evs); pumpScenes();
  }
  function loginDialog() {
    var L = state.login, first = !L.last && L.streak <= 1;   // 0.9.7: самый первый вход — «Добро пожаловать!»
    var fz = L.froze ? '<p class="small" style="color:#2f6f9a">❄️ Вы пропустили день, но заморозка сохранила серию!</p>'
      : '<p class="small muted">❄️ Заморозка серии: ' + ((L.freeze || 0) > 0 ? 'есть — простит один пропущенный день' : 'использована, вернётся за полную неделю входов') + '</p>';
    queuedDialog('<h2>' + (first ? 'Добро пожаловать!' : 'С возвращением!') + '</h2><p>Награда за вход — день ' + ((L.streak - 1) % 7 + 1) + ' из 7</p>' + loginCalendar() + (first ? '' : fz), [{ t: 'Забрать', act: 'claimLogin', cls: 'green' }]);
  }

  /* ---------- действия ---------- */
  function fail(r) { toast(r.reason || 'Нельзя'); S.error(); }
  var ACT = {
    close: function () { closeModal(); },
    go: function (d) { closeAllModals(); go(d.to); },
    goCards: function () { closeAllModals(); go('cards'); },
    storyTab: function () { qtab = 'story'; go('quests'); },
    spin: function () { doSpin(); },
    bet: function (d) {
      var o = E.betOptions(state), i = o.indexOf(state.bet) + (+d.d);
      if (i < 0) { toast('Минимальная ставка'); return; }
      if (i >= o.length) { toast('Большие ставки откроются с уровнем: ' + D.BETS.filter(function (b) { return b.lvl > state.level; }).slice(0, 2).map(function (b) { return '×' + b.x + ' — ' + b.lvl + ' ур.'; }).join(', ')); return; }
      E.setBet(state, o[i]); S.click(); updateSlotUI(); save();
    },
    auto: function () { auto = !auto; updateSlotUI(); if (auto && !spinning) doSpin(); },
    turbo: function () { state.settings.turbo = !state.settings.turbo; updateSlotUI(); save(); if ($('.dialog [data-act="turbo"]')) { closeModal(); settingsDialog(); } },
    spells: function () { openSheet('Заклинания', function () { return (state.bld.tower < 1 ? '<p class="muted">Постройте Башню архимага (откроется на 6 уровне), чтобы применять заклинания.</p>' : '') + '<div class="small muted" style="margin-bottom:8px">Мана: ' + state.mana + ' / ' + E.derived(state).maxMana + '</div>' + spellsList(); }); },
    paytable: function () { paytableDialog(); },
    chest: function (d) { openChestDialog(+d.i); },
    chestStart: function (d) { var r = E.startUnlock(state, +d.i, now()); closeModal(); if (!r.ok) return fail(r); refreshAll(); },
    chestOpen: function (d) {
      var c = state.chests[+d.i], tier = c && c.tier;
      var r = E.openChest(state, +d.i, now(), rng, !!d.keys); closeModal();
      if (!r.ok) return fail(r);
      S.chest(); showReward(D.CHESTS[tier].name, r.loot, D.CHESTS[tier].img); refreshAll(); if (window.CLB) CLB.say('chest');
    },
    bld: function (d) { var b = D.BLD_BY_ID[d.id]; openSheet(b.name, function () { return buildingHTML(d.id); }); },
    bqueue: function () { openSheet('Стройка', function () { return buildQueueHTML(); }); },
    bldList: function () { openSheet('Постройки замка', function () { return castleListHTML(); }); },
    isoZoom: function (d) { if (iso) iso.zoomBy(+d.f); },
    isoHome: function () { if (iso) iso.home(); },
    mapFx: function () { var o = ['high', 'low', 'off'], c = state.settings.mapFx || 'high'; state.settings.mapFx = o[(o.indexOf(c) + 1) % 3]; save(); closeModal(); settingsDialog(); },
    resInfo: function (d) { resInfo(d.r); },
    gender: function () { closeModal(); genderDialog(false); },
    setGender: function (d) {
      var first = !state.hero.chosen || !state.hero.named, ni = $('#heroName'); state.hero.g = d.g === 'f' ? 'f' : 'm'; state.hero.chosen = true; state.hero.named = true;
      if (ni) state.hero.name = D.cleanName(ni.value); D.setHero(state.hero.g, state.hero.name); saveNow(); S.click();
      closeModal(); if (!first) { toast((state.hero.g === 'f' ? 'Героиня' : 'Герой') + ': ' + D.CHARS.hero.name + '. Диалоги теперь обращаются к вам как к ' + (state.hero.g === 'f' ? 'миледи' : 'милорду') + '.', D.HEROES[state.hero.g].img); settingsDialog(); }
    },
    tutorial: function () { closeAllModals(); startTutorial(); },
    eula: function () { closeAllModals(); if (window.CL && CL.Eula) CL.Eula.show({ view: true, back: true, onClose: function () { settingsDialog(); } }); },
    setT: function (d) { S.click(); setToggle(d.k); },
    setFx: function (d) { state.settings.mapFx = d.v; save(); document.querySelectorAll('.set-ov [data-act="setFx"]').forEach(function (b) { b.classList.toggle('on', b.dataset.v === d.v); }); if (iso && iso.setQuality) try { iso.setQuality(d.v); } catch (e) { } },
    toggleResidents: function () { state.settings.residents = state.settings.residents === false; save(); closeModal(); settingsDialog(); },
    upgrade: function (d) {
      var r = E.upgrade(state, d.id, now()); if (!r.ok) return fail(r);
      S.build(); toast(D.BLD_BY_ID[d.id].name + ' → ' + r.to + ': ' + (r.started ? 'стройка началась, ' + fmtTime(r.ms) : 'добавлено в очередь') + (r.crops ? ' · −' + r.crops + ' ' + D.FARM.crop.ico : ''), D.BLD_BY_ID[d.id].img); if (window.CLB) CLB.say('build'); haptic(20);
      handleTickEvents(r.ev); refreshAll(); pumpScenes();
    },
    skipCoins: function (d) { var r = CL.V010.skipCoins(state, +d.i, now()); if (!r.ok) return fail(r); handleTickEvents(r.ev); refreshAll(); },
    skipBuild: function (d) { var r = E.skipBuild(state, +d.i, now()); if (!r.ok) return fail(r); handleTickEvents(r.ev); refreshAll(); },
    cancelBuild: function (d) { var r = E.cancelBuild(state, +d.i, now()); if (!r.ok) return fail(r); toast('Заказ отменён, возвращено ' + fmt(r.coins) + ' монет' + (r.crops ? ' и ' + r.crops + ' ' + D.FARM.crop.ico : ''), IC.coin); refreshAll(); },
    research: function (d) { var r = E.research(state, d.id, now()); if (!r.ok) return fail(r); S.spell(); toast('Исследование началось: ' + D.SKILL_BY_ID[d.id].name + ' · ' + fmtTime(r.ms), D.SKILL_BY_ID[d.id].img); refreshAll(); },
    skipResearch: function () { var r = E.skipResearch(state, now()); if (!r.ok) return fail(r); handleTickEvents(r.ev); refreshAll(); },
    cast: function (d) {
      var r = E.cast(state, d.id, now(), rng); if (!r.ok) return fail(r);
      S.spell(); var sp = D.SPELL_BY_ID[d.id]; if (r.ev) handleTickEvents(r.ev);
      toast(sp.name + ': ' + sp.desc.replace('{n}', r.n).toLowerCase(), sp.img);
      if (r.reward) showReward(sp.name, r.reward, sp.img);
      refreshAll();
    },
    sell: function () { var r = E.sellDuplicates(state); if (!r.ok) return fail(r); S.coin(); toast('Обменяно ' + r.cards + ' ' + plural(r.cards, 'карта', 'карты', 'карт') + ' на ' + r.seals + ' печатей', IC.seal); refreshAll(); },
    buy: function (d) { var r = E.buy(state, d.id, rng, now()); if (!r.ok) return fail(r); S.coin(); toast('Куплено!', IC.seal); refreshAll(); },
    treasury: function () { var r = E.collectTreasury(state, now()); if (!r.ok) return fail(r); S.coin(); coinBurst(10); toast('Казна: +' + fmt(r.coins) + ' монет' + (r.lost ? ' (склад полон, потеряно ' + fmt(r.lost) + ')' : ''), IC.bag); refreshAll(); },
    craftKey: function () { var r = E.craftKey(state); if (!r.ok) return fail(r); S.build(); toast('Выкован ключ', IC.key); refreshAll(); },
    gallery: function () {
      var ids = []; D.COLLECTIONS.forEach(function (c) { c.cards.forEach(function (k) { if (state.cards[k.id]) ids.push(k.id); }); });
      if (!ids.length) { toast('Галерея пуста — карты выпадают при вращениях и из сундуков'); return; }
      openViewer(ids, 0);
    },
    col: function (d) { var c = D.COL_BY_ID[d.id]; if (!c.event && c.unlock > state.level) { toast('Коллекция откроется на ' + c.unlock + ' уровне'); return; } openSheet(c.name, function () { return collectionHTML(d.id); }); },
    viewCol: function (d) { openViewer(D.COL_BY_ID[d.id].cards.map(function (k) { return k.id; }), +d.i); },
    qtab: function (d) { qtab = d.t; renderScreen(); },
    readCh: function (d) { openStory(+d.n); },
    finishCh: function () {
      var n0 = state.story.ch, r = E.completeChapter(state, rng, now()); if (!r.ok) return;
      S.level(); showReward('Глава ' + n0 + ' завершена!', r.reward, D.CHAPTERS[n0 - 1].img);
      refreshAll();
    },
    claimDaily: function (d) { var r = E.claimDaily(state, +d.i, rng, now()); if (r.ok) { showReward('Задание выполнено!', r.reward); if (window.CLB) CLB.say('quest'); refreshAll(); } },
    claimBonus: function () { var r = E.claimDailyBonus(state, rng, now()); if (r.ok) { showReward('Все задания дня!', r.reward); if (window.CLB) CLB.say('quest'); refreshAll(); } },
    claimLogin: function () { if ($('.dialog [data-act="claimLogin"]')) closeModal(); var r = E.claimLogin(state, rng, now()); if (r.ok) { showReward('Награда за вход: день ' + r.day, r.reward); if (r.freezeBack) toast('❄️ Неделя без пропусков — заморозка серии снова с вами', IC.energy); refreshAll(); } },
    claimAch: function (d) { var r = E.claimAch(state, d.id, rng, now()); if (r.ok) { showReward('Достижение!', r.reward); if (window.CLB) CLB.say('quest'); refreshAll(); } },
    settings: function () { settingsDialog(); },
    credits: function () { closeModal(); creditsDialog(); },
    backSettings: function () { closeModal(); settingsDialog(); },
    goal: function () { var g = goalNow || nextGoal(); if (g.act === 'chest') ACT.chest({ i: String(g.i) }); else if (g.to) go(g.to); },
    profile: function () { profileDialog(); },
    toggleSound: function () { state.settings.sound = !state.settings.sound; S.setEnabled(state.settings.sound); save(); closeModal(); settingsDialog(); },
    export: function () {
      if (window.CLPlatform && CLPlatform.onExport) CLPlatform.onExport();
      dialog('<h2>Экспорт</h2><p class="small">Скопируйте текст и сохраните в надёжном месте.</p><textarea style="width:100%;height:160px;background:#000;color:#ddd;border:1px solid var(--line);border-radius:8px;font-size:11px;user-select:text;-webkit-user-select:text" readonly>' + esc(E.serialize(state)) + '</textarea>', [{ t: 'Скопировать', act: 'copySave' }].concat(window.CLPlatform && CLPlatform.fileSave ? [{ t: 'Сохранить файлом', act: 'saveFile', cls: 'sec' }] : []).concat([{ t: 'Закрыть', act: 'close', cls: 'sec' }]));
    },
    copySave: function () {
      var ta = $('.dialog textarea'), txt = ta.value;
      function ok() { toast('Скопировано'); if (window.CLPlatform && CLPlatform.onExport) CLPlatform.onExport(); }
      function fallback() {
        ta.removeAttribute('readonly'); ta.focus(); ta.select(); try { ta.setSelectionRange(0, txt.length); } catch (e) { }
        var r = false; try { r = document.execCommand('copy'); } catch (e) { }
        ta.setAttribute('readonly', ''); ta.blur(); if (r) ok(); else toast('Выделите и скопируйте вручную');
      }
      if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(txt).then(ok, fallback); else fallback();
    },
    saveFile: function () {
      var d = new Date(), name = 'castle-luck-save-' + d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + '.txt';
      var url = URL.createObjectURL(new Blob([E.serialize(state)], { type: 'text/plain' })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      if (window.CLPlatform && CLPlatform.onExport) CLPlatform.onExport(); toast('Файл сохранения: ' + name);
    },
    loadFile: function () {
      var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.txt,text/plain';
      inp.onchange = function () { var f = inp.files && inp.files[0]; if (!f) return; var rd = new FileReader(); rd.onload = function () { var t = $('#impTxt'); if (t) t.value = String(rd.result || ''); }; rd.readAsText(f); };
      inp.click();
    },
    import: function () { dialog('<h2>Импорт</h2><p class="small bad">Текущий прогресс будет заменён.</p><textarea id="impTxt" style="width:100%;height:160px;background:#000;color:#ddd;border:1px solid var(--line);border-radius:8px;font-size:16px;user-select:text;-webkit-user-select:text"></textarea>', [{ t: 'Загрузить', act: 'doImport' }].concat(window.CLPlatform && CLPlatform.fileSave ? [{ t: 'Выбрать файл', act: 'loadFile', cls: 'sec' }] : []).concat([{ t: 'Отмена', act: 'close', cls: 'sec' }])); },
    doImport: function () {   // 0.9.7: проверка, подтверждение со сравнением и снимок текущего прогресса
      var txt = ($('#impTxt') && $('#impTxt').value || '').trim(), o;
      try { o = JSON.parse(txt); } catch (e) { toast('Это не сохранение: текст повреждён или неполный'); S.error(); return; }
      var chk = E.checkSave(o); if (!chk.ok) { toast(chk.reason); S.error(); return; }
      try { pendingImport = E.migrate(o, now()); } catch (e) { toast('Ошибка: ' + e.message); S.error(); return; }
      var a = state, b = pendingImport;
      dialog('<h2>Заменить прогресс?</h2>' + effRow('Сейчас', 'ур. ' + a.level + ' · ' + fmt(E.safeCoins(a.coins)) + ' монет') + effRow('Из сохранения', 'ур. ' + b.level + ' · ' + fmt(E.safeCoins(b.coins)) + ' монет') +
        '<p class="small muted">Текущий прогресс попадёт в «Копии» — его можно будет вернуть.</p>', [{ t: 'Да, загрузить', act: 'doImport2', cls: 'green' }, { t: 'Отмена', act: 'close', cls: 'sec' }]);
    },
    doImport2: function () { if (!pendingImport) return; snapshot('import'); replaceState(pendingImport, 'Сохранение загружено'); pendingImport = null; },
    reset: function () { dialog('<h2>Начать заново?</h2><p>Весь прогресс будет удалён. Копия текущего прогресса останется в «Копиях» (Настройки).</p>', [{ t: 'Да, удалить прогресс', act: 'doReset', cls: 'sec' }, { t: 'Отмена', act: 'close' }]); },
    doReset: function () {   // 0.9.7: после сброса — снова выбор героя, вступление и обучение (раньше игра оставалась «без героя» до перезагрузки)
      snapshot('reset');
      state = E.newState(now()); var evs = E.tick(state, now()); D.setHero(state.hero.g, state.hero.name); saveNow(); closeAllModals(); lastWin = ''; go('slot');
      enqueue(function () { genderDialog(true); }); handleTickEvents(evs); pumpScenes();
    },
    backups: function () { closeModal(); backupsDialog(); },
    restoreSnap: function (d) {
      var sn = snapsGet()[+d.i]; if (!sn) return;
      dialog('<h2>Вернуть копию?</h2><p>' + snapLabel(sn) + '</p><p class="small muted">Текущий прогресс тоже сохранится в «Копиях».</p>', [{ t: 'Да, вернуть', act: 'restoreSnap2', cls: 'green', data: 'data-i="' + (+d.i) + '"' }, { t: 'Отмена', act: 'close', cls: 'sec' }]);
    },
    restoreSnap2: function (d) {
      var sn = snapsGet()[+d.i]; if (!sn) return; var ns;
      try { ns = E.deserialize(sn.data, now()); } catch (e) { toast('Копия повреждена: ' + e.message); return; }
      snapshot('restore'); replaceState(ns, 'Копия восстановлена');
    },
    brokenSave: function () {
      var b = null; try { b = JSON.parse(localStorage.getItem(BROKEN_KEY) || 'null'); } catch (e) { }
      if (!b) return;
      dialog('<h2>Отложенное сохранение</h2><p class="small">Его не удалось открыть (' + esc(b.err) + '). Скопируйте текст и сохраните — его можно будет загрузить импортом после обновления игры.</p><textarea readonly style="width:100%;height:140px;font-size:12px;user-select:text;-webkit-user-select:text">' + esc(b.raw) + '</textarea>', [{ t: 'Назад', act: 'backups', cls: 'sec' }]);
    },
  };
  function closeAllModals() { while (modalStack.length) { var m = modalStack[modalStack.length - 1]; m.onClose = null; closeModal(m); } queue = []; }

  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-act]'); if (!a || a.closest('.viewer') || a.closest('.story')) return;
    var name = a.dataset.act; if (!ACT[name]) return;
    if (name !== 'spin' && name !== 'bet') S.click();
    try { ACT[name](a.dataset); } catch (err) { console.error(err); toast('Ошибка: ' + err.message); }
  });

  function handleTickEvents(evs) {
    (evs || []).forEach(function (ev) {
      if (ev.type === 'research') { toast('Изучено: ' + D.SKILL_BY_ID[ev.id].name + ' ' + ev.lvl, D.SKILL_BY_ID[ev.id].img); S.level(); }
      if (ev.type === 'build') { var b = D.BLD_BY_ID[ev.id]; if (window.CLB) CLB.say('buildDone'); toast(b.name + ': ' + (ev.lvl === 1 ? 'построено!' : 'уровень ' + ev.lvl + '!') + ' +' + fmtXp(ev.xp) + ' опыта', b.img); S.build(); if (ev.levelUps) showLevelUps(ev.levelUps); }
      if (ev.type === 'login') loginDialog();
      if (window.CLX) CLX.onTickEvent(ev);
      if (window.CLF) CLF.onTickEvent(ev);   // 0.9.6: питомец собрал урожай
      if (ev.type === 'event') { buildNav(); if (screen === 'slot') renderScreen(); }
    });
  }
  function secondTick() {
    var evs = E.tick(state, now());
    if (evs.length) { handleTickEvents(evs); refreshAll(); }
    updateTop(); pumpScenes();
    var t = now();
    Array.prototype.forEach.call(document.querySelectorAll('[data-end]'), function (el) { el.textContent = fmtTime(+el.dataset.end - t); });
    var tt = Math.max(t, state.time.high), changed = false;
    state.chests.forEach(function (c, i) { var r = !!(c && c.end && tt >= c.end); if (r && !readyChests[i]) { changed = true; toast(D.CHESTS[c.tier].name + ' готов к открытию!', D.CHESTS[c.tier].img); } readyChests[i] = r; });
    if (screen === 'slot') { if (!spinning) updateSlotUI(); else renderChests(); }
    else if (changed) refreshAll();
  }

  /* ---------- запуск ---------- */
  function boot() {
    var src = load(), before = { energy: state.energy, mana: state.mana, high: state.time.high };
    D.setHero(state.hero.g, state.hero.name);
    S.setEnabled(state.settings.sound);
    var evs = E.tick(state, now());
    state.chests.forEach(function (c, i) { readyChests[i] = !!(c && c.end && state.time.high >= c.end); });
    buildTop(); buildNav(); renderScreen(); updateTop();
    var bootEl = $('#boot'); if (bootEl) bootEl.parentNode.removeChild(bootEl);
    function afterEula() {
      if (src !== 'new' && now() - before.high > 5 * 60000) {
        var gained = state.energy - before.energy, gm = state.mana - before.mana;
        if (gained > 0 || gm > 0) toast('Пока вас не было (' + fmtTime(now() - before.high) + '): +' + gained + ' энергии, +' + gm + ' маны', IC.energy);
      }
      if (src === 'backup' || src === 'snapshot') toast('Основное сохранение не открылось — загружена резервная копия. Оригинал отложен: Настройки → Копии', null, { ms: 6000 });
      if (src === 'broken') toast('Сохранение не открылось и отложено (Настройки → Копии). Начата новая игра.', null, { ms: 6000 });
      if (state.time.rollback) toast('Часы устройства переведены назад — восстановление на паузе', IC.energy);
      if (window.__skipIntro) { state.scenes.queue = []; state.hero.chosen = true; state.tut.done = true; state.tut.news = false; state.tut.x2 = true; state.tut.x3 = true; state.tut.x4 = true; state.tut.v093 = true; state.themeAsked = true; state.seenVer = D.APP_VERSION; }
      if (!state.hero.chosen || !state.hero.named) enqueue(function () { genderDialog(true); });   // 0.9: и один раз для старых сохранений — ввести имя   // v0.6: сначала — кто унаследовал замок
      if (window.CLV07) CLV07.onBoot(src === 'broken' ? 'new' : src);   // 0.7: «Что нового» и выбор стиля оформления (после выбора героя)
      pumpScenes();
      handleTickEvents(evs);
      saveNow();
      if (src !== 'new' && state.hero.chosen && state.tut.done) setTimeout(function () { if (!sceneOpen && !tutOpen && !modalStack.length && !(window.CL && CL.Eula && CL.Eula.el && CL.Eula.el())) if (window.CLB) CLB.say('greet', { force: true }); }, 2600);
    }
    setInterval(secondTick, 1000);
    window.addEventListener('resize', function () { if (screen === 'slot') layoutReels(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { auto = false; saveNow(); } else secondTick(); });
    window.addEventListener('pagehide', saveNow);
    if (CL.Hatch) CL.Hatch.init();   // 0.9.3: штриховка «Карандаша» (только в этом стиле)
    if (CL.Music) CL.Music.set(state.settings.music === true && state.settings.sound !== false);
    // 0.9.5: соглашение — до туториала и прочих окон; прогресс не трогаем (принятие в отдельном ключе localStorage)
    if (!window.__skipIntro && window.CL && CL.Eula && CL.Eula.needed()) {
      CL.Eula.show({ gate: true, onAccept: afterEula });
    } else {
      afterEula();
    }
    window.__ready = true;
  }

  /* ---------- v0.6: помощники для ui-extra.js (мини-игры, набеги, дневной сбор, цепочки) ---------- */
  window.CLUI = {
    get state() { return state; }, get screen() { return screen; }, rng: rng, now: now, ACT: ACT, IC: IC, S: S,
    dialog: dialog, openSheet: openSheet, refreshSheet: refreshSheet, closeModal: closeModal, closeAll: function () { closeAllModals(); },
    enqueue: enqueue, dequeue: dequeue,
    toast: toast, save: save, saveNow: saveNow, refreshAll: function () { refreshAll(); }, updateTop: function () { updateTop(); }, go: function (t) { go(t); },
    fmt: fmt, fmtK: fmtK, fmtTime: fmtTime, esc: esc, plural: plural, pill: pill, bar: bar, showReward: showReward, cardPop: cardPop, rewardPills: function (rw) { return rewardPills(rw); },
    openScene: function (id, o) { openScene(id, o); }, pumpScenes: function () { pumpScenes(); }, startTutorial: function (i, list) { startTutorial(i, list); },
    setAuto: function (v) { auto = !!v; }, modalCount: function () { return modalStack.length; }, haptic: haptic, tutOpen: function () { return tutOpen; }
  };
  /* ---------- хуки для автотестов ---------- */
  window.CLGame = {
    get state() { return state; }, E: E, D: D, ACT: ACT,
    spin: function () { doSpin(); }, isSpinning: function () { return spinning; },
    go: go, saveNow: saveNow, refresh: refreshAll, closeAll: closeAllModals,
    fps: function () { return fps.samples.slice(); },
    setTurbo: function (v) { state.settings.turbo = !!v; },
    openStory: openStory, openScene: openScene, cardPop: cardPop, pumpScenes: pumpScenes, openViewer: openViewer, sceneOpen: function () { return sceneOpen; }, openBuilding: function (id) { ACT.bld({ id: id }); }, tapBuilding: function (id) { tapBuilding(id); }, iso: function () { return iso; },
    openCollection: function (id) { ACT.col({ id: id }); }, queueLen: function () { return queue.length; },
    setQtab: function (t) { qtab = t; }, startTutorial: function (i) { startTutorial(i); }, tutOpen: function () { return tutOpen; }, genderDialog: function (f) { genderDialog(f); }, fmtK: fmtK,
    /* кнопка «Назад» Android: закрыть верхнее окно; false — окон нет, можно спросить о выходе */
    back: function () {
      var v = document.querySelector('.viewer'); if (v) { v.querySelector('[data-vact="x"]').click(); return true; }
      var st = document.querySelector('.story'); if (st) { st.querySelector('#sSkip').click(); return true; }
      var tu = document.querySelector('.tut [data-t="skip"]'); if (tu) { tu.click(); return true; }   // 0.9.3: «Назад» закрывает обучение
      if (modalStack.length) { closeModal(); return true; }
      if (screen !== 'slot') { go('slot'); return true; }
      saveNow(); return false;
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
