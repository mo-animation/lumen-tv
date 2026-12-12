/* Screens + app shell. Tab screens are built once and kept, so switching tabs is instant.
   Nothing opens on focus/hover: tabs, categories and seasons all need OK / click. */
(function () {
  'use strict';
  var L = window.L, h = L.h, N = L.nav, K = L.K, D = L.data, t = L.t;
  var app = document.getElementById('app');
  var A = L.app = { layers: [], tabs: {}, tab: null, mode: null };
  var main, view, nav, launch, btn = {}, rootScope;
  var MODE = { home: 'vod', movies: 'vod', series: 'vod', library: 'vod', live: 'live' };

  /* Samsung: unless the page scale is pinned, the TV zooms the page out to 0.9, fit() scales the app up to fill
     the screen and the UI jumps (shrinks, then grows back). Pinned here too for TVs that get this over the air. */
  if (L.lite) {
    var vp = document.querySelector('meta[name="viewport"]');
    if (vp) vp.setAttribute('content', 'width=1920, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no');
  }
  var fitW = 0, fitH = 0;
  function fit() {
    var w = window.innerWidth, hh = window.innerHeight;
    /* Samsung: same width but shorter is the on-screen keyboard; keep the layout where it is */
    if (L.lite && fitW && w === fitW && hh < fitH) return;
    fitW = w; fitH = hh;
    var s = Math.min(w / 1920, hh / 1080);
    if (Math.abs(s - 1) < 0.01) s = 1;
    L.scale = s;
    app.style.transform = s === 1 ? '' : 'scale(' + s + ')';
    app.style.left = Math.max(0, (window.innerWidth - 1920 * s) / 2) + 'px';
    app.style.top = Math.max(0, (window.innerHeight - 1080 * s) / 2) + 'px';
  }
  window.addEventListener('resize', fit); fit();
  var toast = h('div'); toast.id = 'toast'; app.appendChild(toast);
  function noop() { }
  /* the LG Content Store version is called "Lumen Player" (another store app is already named Lumen) */
  function brand() { return h('div', 'brand', [h('i'), h('span', '', 'lumen'), L.storeBuild ? h('em', '', 'player') : null]); }
  function named(k) { return t(k).replace('Lumen', L.appName); }

  function topLayer() { return A.layers[A.layers.length - 1]; }
  function onShow() { if (topLayer() === main && A.mode && A.tabs[A.tab] && A.tabs[A.tab].show) A.tabs[A.tab].show(); }
  A.cover = function (b) { var l = topLayer(); if (l) l.style.display = b ? 'none' : ''; if (!b) onShow(); };
  A.push = function (scr) {
    topLayer().style.display = 'none';
    A.layers.push(scr.el); app.appendChild(scr.el);
    N.push({ root: scr.el, onBack: scr.onBack || A.pop, onKey: scr.onKey });
  };
  A.pop = function () {
    var el = A.layers.pop(); if (el.parentNode) el.parentNode.removeChild(el);
    topLayer().style.display = ''; onShow(); N.pop();
  };
  function mainActive() { return N.top() === rootScope && main.style.display !== 'none'; }

  L.open = function (it, list) {
    if (it.t === 'live') {
      var ls = (list || [it]).filter(function (x) { return x.t === 'live'; }), i = ls.indexOf(it);
      if (i < 0) { ls = [it]; i = 0; }
      L.player.open({ live: true, list: ls, idx: i });
    } else L.detail(it);
  };
  function playVod(it, restart, onClose) {
    var pr = L.prog.get(L.key(it));
    L.player.open({ item: it, start: !restart && pr ? pr.pos : 0, onClose: onClose });
  }

  /* ================= shell + launcher ================= */
  var BUILD = {};
  function shell() {
    main = h('div', 'layer'); main.id = 'main';
    view = h('div', 'layer'); nav = h('div', 'fg'); nav.id = 'nav';
    nav._move = function (dir) {
      if (dir !== L.K.DOWN) return false;
      var s = A.tabs[A.tab], x = s && s.top && s.top();
      if (x) { N.focus(x); return true; }
      return false;
    };
    var tabs = h('div', 'tabs glass'), right = h('div', 'navr');
    function mk(name, cls, label, icon) {
      var b = h('div', cls + ' f', label); if (icon) b.appendChild(L.icon(icon));
      b._act = function () { A.show(name); };
      btn[name] = b; return b;
    }
    [['home', 'home'], ['live', 'live'], ['movies', 'movies'], ['series', 'series'], ['library', 'mylist']].forEach(function (x) { tabs.appendChild(mk(x[0], 'tab', t(x[1]))); });
    right.appendChild(mk('search', 'ibtn', null, 'search')); right.appendChild(mk('settings', 'ibtn', null, 'gear'));
    nav.appendChild(brand()); nav.appendChild(tabs); nav.appendChild(right);

    /* launcher: the first thing you see */
    function big(icon, title, sub, fn) { var c = h('div', 'lcard glass f', [L.icon(icon), h('b', '', title), h('span', '', sub)]); c._act = fn; return c; }
    var cLive = big('tv', t('live'), t('l_live_sub'), function () { A.enter('live', 'live'); });
    var cVod = big('film', t('l_vod'), t('l_vod_sub'), function () { A.enter('vod', 'home'); });
    var bSet = h('div', 'btn f', [L.icon('gear'), h('span', '', t('settings'))]);
    bSet._act = function () { A.enter(A.lastMode || 'vod', 'settings'); };
    launch = h('div', 'layer', [h('div', 'l-brand', brand()), h('div', 'l-title', t('choose')), h('div', 'l-cards fg', [cLive, cVod]), h('div', 'l-foot', bSet)]);
    launch._first = cLive;

    main.appendChild(view); main.appendChild(nav); main.appendChild(launch); app.appendChild(main);
    A.layers = [main];
    var exitT = 0;
    rootScope = {
      root: main, onBack: function () {
        if (!A.mode) {
          if (L.storeBuild) L.toHome();
          else if (Date.now() - exitT < 2500) L.exit();
          else { exitT = Date.now(); L.toast(t('exit_again')); }
        } else if (!nav.contains(N.cur)) { var s = A.tabs[A.tab]; if (s.back && s.back()) return; N.focus(btn[A.tab]); }
        else A.home();
      }
    };
    N.scopes = [rootScope];
  }
  A.home = function () {
    A.mode = null; view.style.display = 'none'; nav.style.display = 'none'; launch.style.display = '';
    N.focus(N.vis(launch._last) ? launch._last : launch._first);
    if (A.updateReady) setTimeout(applyUpdate, 300);
  };
  A.enter = function (mode, tab) {
    launch._last = N.cur && launch.contains(N.cur) ? N.cur : launch._first;
    A.mode = A.lastMode = mode;
    for (var k in MODE) btn[k].style.display = MODE[k] === mode ? '' : 'none';
    launch.style.display = 'none'; view.style.display = ''; nav.style.display = '';
    A.show(tab, true);
    var s = A.tabs[tab], f = s.first && s.first();
    if (f) { if (f._grid) f._grid.go(f._idx); else N.focus(f); } else N.focus(btn[tab]);
  };
  A.show = function (name, force) {
    if (A.tab === name && !force) return;
    var old = A.tabs[A.tab]; if (old) { old.el.style.display = 'none'; btn[A.tab].classList.remove('on'); }
    var s = A.tabs[name];
    if (!s) { s = A.tabs[name] = BUILD[name](); view.appendChild(s.el); }
    s.el.style.display = ''; A.tab = name; btn[name].classList.add('on');
    if (s.show) s.show();
  };

  /* ================= home (movies & shows) ================= */
  BUILD.home = function () {
    var el = h('div', 'screen home'), vs = h('div', 'vs'), fade = h('div', 'topfade');
    var himg = h('img', 'hero-img'), hpos = h('img', 'hero-poster'), ttl = h('div', 'hero-title'), meta = h('div', 'hero-meta'), plot = h('div', 'hero-plot');
    /* the banner is one card: the picture, the title, the genre and the story. Select it and press OK for the
       movie's page; left / right bring the previous / next movie */
    var info = h('div', 'hero-info hi', [ttl, meta, plot]);
    /* banner carousel: the featured card, the next titles as smaller cards beside it, a 01 / 05 pager under it */
    var card = h('div', 'hc f', [himg, h('div', 'hero-shade'), hpos]), ring = h('div', 'hring');
    var queue = h('div', 'hq'), count = h('span', 'pg-n'), segs = h('div', 'segs'), pager = h('div', 'pager', [count, segs]);
    var hero = h('div', 'hero', [card, queue, info, ring, pager]);
    pager.dir = 'ltr';
    var rows = h('div'), load = h('div', 'loading', [h('div', 'spin'), h('div', '', t('loading_lib'))]);
    ttl.dir = 'auto'; plot.dir = 'auto';
    vs._mt = 150; vs._mb = 24; vs._onScroll = function (y) { fade.classList.toggle('on', y > 0); lazy(); };
    vs.appendChild(hero); vs.appendChild(rows); el.appendChild(vs); el.appendChild(fade); el.appendChild(load);
    hero.style.display = 'none';
    var feats = [], fi = 0, built = false, fy = [], fyRow = null, cwRow = null, popular = false;
    var qcs = [], moving = false, picReady = true, picWait = null;
    function picDone() { picReady = true; if (picWait) { var f = picWait; picWait = null; f(); } }
    himg.onload = function () { himg.style.opacity = 1; hpos.style.opacity = 0; picDone(); };
    hpos.onload = function () { hpos.style.opacity = 1; picDone(); };
    himg.onerror = function () { himg.style.opacity = 0; picDone(); };

    /* the featured card's text */
    function fill(it, noPic) {
      ttl.textContent = it.n;
      meta.textContent = ''; plot.textContent = '';
      setTimeout(function () { info.classList.remove('swap'); }, 20);
      D.info(it).then(function (inf) {
        if (feats[fi] !== it) return;
        meta.textContent = inf.genre || '';
        plot.textContent = inf.plot;
        if (!noPic) pic(it, inf);
      }, function () { if (!noPic && feats[fi] === it) pic(it, {}); });
    }
    /* the featured card's picture: the backdrop, or the poster on the side when there is none */
    function pic(it, inf) {
      picReady = false;
      if (inf.bd) {
        hpos.style.opacity = 0;
        if (himg.src === inf.bd && himg.complete && himg.naturalWidth) { himg.style.opacity = 1; picDone(); }
        else { himg.style.opacity = 0; himg.src = inf.bd; }
      } else {
        himg.style.opacity = 0;
        var p = (inf.tm && inf.poster) || it.i;
        if (p) hpos.src = p; else picDone();
      }
    }
    function picOf(it, f) { D.info(it).then(function (inf) { if (feats[fi] === it) { pic(it, inf); f && f(); } }, function () { if (feats[fi] === it) { pic(it, {}); f && f(); } }); }
    /* each card loads its movie's backdrop ahead of time (the banner and its neighbours), so a growing card
       can turn into the banner picture as it grows */
    function prep(i) {
      var c = qcs[i]; if (!c || c._prep) return; c._prep = true;
      D.info(feats[i]).then(function (inf) { if (inf.bd) c._bd.src = inf.bd; }, function () {});
    }
    /* ---- card motion, the way TV apps do it ----
       A card is never resized. Every card is laid out once at the banner's size, and the GPU zooms it
       (transform) to the size of its slot, so moving or growing a card redraws nothing. The pictures and the
       title inside get the opposite zoom, so they never look stretched: the poster always fills its card and
       the backdrop always fills the banner. Motions run on the GPU's own clock (element.animate), so a busy
       moment in the app can't make them stutter. */
    var GEO = { H: [80, 150, 1040, 560, 30], Q1: [1160, 180, 330, 500, 26], Q2: [1526, 205, 296, 450, 24], Q3: [1856, 230, 270, 410, 22], X: [2200, 230, 270, 410, 22] };
    var HW = 1040, HH = 560, PW = 333, PH = 500, BX = L.rtl ? 1920 - 80 - HW : 80, BY = 150, DUR = 460;
    function slotOf(rel) { return rel === 1 ? 'Q1' : rel === 2 ? 'Q2' : rel === 3 ? 'Q3' : 'X'; }
    function rect(g) { return { x: L.rtl ? 1920 - g[0] - g[2] : g[0], y: g[1], w: g[2], h: g[3], r: g[4] }; }
    function n2(v) { return Math.round(v * 1000) / 1000; }
    /* the zoom of the card and of each layer inside it, for the card filling rectangle R on screen */
    function tf(R) {
      var sx = R.w / HW, sy = R.h / HH;
      function cover(w, hh) {
        var u = Math.max(R.w / w, R.h / hh);
        return 'translate3d(' + n2((R.w - w * u) / 2 / sx) + 'px,' + n2((R.h - hh * u) / 2 / sy) + 'px,0) scale(' + n2(u / sx) + ',' + n2(u / sy) + ')';
      }
      var k = R.h / PH;
      return {
        o: 'translate3d(' + n2(R.x - BX) + 'px,' + n2(R.y - BY) + 'px,0) scale(' + n2(sx) + ',' + n2(sy) + ')',
        p: cover(PW, PH), b: cover(HW, HH),
        l: 'translate3d(0,' + n2((R.h - PH * k) / sy) + 'px,0) scale(' + n2(k / sx) + ',' + n2(k / sy) + ')'
      };
    }
    /* the rounded corners, given in the card's own (zoomed) units so they come out round on screen */
    function corners(c, R) { c.style.borderRadius = n2(R.r * HW / R.w) + 'px / ' + n2(R.r * HH / R.h) + 'px'; }
    function stop(c) { (c._an || []).forEach(function (a) { a.cancel(); }); c._an = []; }
    function place(c, R) {
      stop(c); var t = tf(R);
      c.style.transform = t.o; c._p.style.transform = t.p; c._bd.style.transform = t.b; c._l.style.transform = t.l;
      corners(c, R); c._R = R;
    }
    /* same easing as before (a touch of overshoot), worked out here so the GPU can play it as keyframes */
    function ease(t) {
      var x1 = .25, y1 = .9, x2 = .3, y2 = 1.04, lo = 0, hi = 1, s = t;
      for (var i = 0; i < 18; i++) { var x = 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s; if (x < t) lo = s; else hi = s; s = (lo + hi) / 2; }
      return 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s;
    }
    function glide(c, R1) {
      var R0 = c._R || R1;
      if (!c.animate) { place(c, R1); return; }
      stop(c);
      var ko = [], kp = [], kb = [], kl = [], N = 16;
      for (var i = 0; i <= N; i++) {
        var e = ease(i / N), R = { x: R0.x + (R1.x - R0.x) * e, y: R0.y + (R1.y - R0.y) * e, w: R0.w + (R1.w - R0.w) * e, h: R0.h + (R1.h - R0.h) * e }, t = tf(R), off = i / N;
        ko.push({ transform: t.o, offset: off }); kp.push({ transform: t.p, offset: off }); kb.push({ transform: t.b, offset: off }); kl.push({ transform: t.l, offset: off });
      }
      var o = { duration: DUR, easing: 'linear', fill: 'forwards' };
      var t1 = tf(R1);
      c.style.transform = t1.o; c._p.style.transform = t1.p; c._bd.style.transform = t1.b; c._l.style.transform = t1.l;
      corners(c, R1); c._R = R1;
      c._an = [c.animate(ko, o), c._p.animate(kp, o), c._bd.animate(kb, o), c._l.animate(kl, o)];
    }
    function vis(c, op, still) { c.classList.toggle('still', !!still); c.style.opacity = op; }
    /* where every card belongs for the banner at fi; "near" cards (the banner's and the next one) keep the
       backdrop and the banner shade ready for a morph */
    function arrange(how, skip) {
      var n = feats.length;
      qcs.forEach(function (c, i) {
        if (skip && skip.indexOf(i) >= 0) return;
        var rel = (i - fi + n) % n, R = rect(rel === 0 ? GEO.H : GEO[slotOf(rel)]);
        c.classList.toggle('big', rel === 0); c.classList.toggle('dim', rel >= 2);
        if (how !== 'glide') c.classList.toggle('near', rel <= 1);   /* not mid-motion: showing a layer would redraw the card */
        if (rel === 0) { place(c, R); vis(c, 0, true); }
        else { if (how === 'glide' && c._R) glide(c, R); else place(c, R); vis(c, 1, how === 'still'); }
        if (rel === 0 || rel === 1 || rel === n - 1) prep(i);
      });
      if (how === 'still') { void queue.offsetWidth; qcs.forEach(function (c) { c.classList.remove('still'); }); }
    }
    function layout(still) { qcs.forEach(function (c) { c.style.zIndex = ''; }); arrange(still ? 'still' : 'place'); }
    function pagerSync() {
      var n = feats.length, pad = function (x) { return (x < 10 ? '0' : '') + x; };
      count.innerHTML = '<b>' + pad(fi + 1) + '</b> / ' + pad(n);
      for (var d = 0; d < segs.childNodes.length; d++) segs.childNodes[d].className = d === fi ? 'on' : '';
    }
    function setHero(i) { fi = i; fill(feats[i]); layout(true); pagerSync(); }
    /* Next: the next card grows into the banner while its poster turns into the banner picture and the text
       shade comes in; the new title arrives during the growth. Once it covers the banner exactly, the banner
       under it takes the same picture and the card is lifted away unseen.
       Previous: the banner becomes an identical card on top, then shrinks back into the queue the same way. */
    function step(d) {
      var n = feats.length; if (n < 2 || moving) return;
      moving = true; info.classList.add('swap'); card.classList.add('snap');
      var old = fi; fi = (fi + d + n) % n;
      var it = feats[fi];
      function end(ms) { setTimeout(function () { card.classList.remove('snap'); layout(false); moving = false; }, ms); }
      setTimeout(function () { if (feats[fi] === it) fill(it, true); }, 150);
      if (d > 0) {
        var mc = qcs[fi];
        mc.style.zIndex = 3; mc.classList.remove('dim'); mc.classList.add('big', 'near');
        glide(mc, rect(GEO.H));
        place(qcs[old], rect(GEO.X)); vis(qcs[old], 0, true); qcs[old].classList.remove('big', 'near');
        arrange('glide', [fi, old]);
        setTimeout(function () {
          var done = false;
          function away() {
            if (done) return; done = true; picWait = null;
            var same = mc._bd.classList.contains('ok') && himg.src === mc._bd.src && himg.style.opacity === '1';
            if (same) { vis(mc, 0, true); end(20); }
            else { vis(mc, 0, false); end(320); }
          }
          picReady = false; picWait = away; picOf(it); setTimeout(away, 800);
        }, DUR + 10);
      } else {
        var oc = qcs[old];
        oc.style.zIndex = 3; oc.classList.remove('dim'); vis(oc, 1, true);
        var go = false;
        function shrink() {
          if (go) return; go = true; picWait = null;
          oc.classList.remove('still', 'big');
          glide(oc, rect(GEO.Q1));
          arrange('glide', [old]);
          end(DUR + 20);
        }
        picReady = false; picWait = shrink; picOf(it); setTimeout(shrink, 250);
      }
      pagerSync();
    }
    card._act = function () { L.detail(feats[fi]); };
    /* left from Play / right from More Info: previous / next movie in the banner (mirrored in Arabic) */
    card._move = function (dir) {
      if (dir === (L.rtl ? L.K.LEFT : L.K.RIGHT)) { step(1); return true; }
      if (dir === (L.rtl ? L.K.RIGHT : L.K.LEFT)) { step(-1); return true; }
      return false;
    };
    function heroOn() { return hero.style.display !== 'none' && feats.length; }
    /* Up from the first row goes to the banner, not past it to the top bar */
    function hookTop() {
      for (var i = 0; i < rows.childNodes.length; i++) if (rows.childNodes[i]._hs) rows.childNodes[i]._hs._move = null;
      var f = rows.firstChild;
      if (f && f._hs) f._hs._move = function (dir) { if (dir === L.K.UP && heroOn()) { N.focus(card); return true; } return false; };
    }
    setInterval(function () {
      if (A.tab !== 'home' || !A.mode || !mainActive() || feats.length < 2 || N.cur === card || (vs._y || 0) > 0) return;
      step(1);
    }, 10000);

    /* Samsung: rows load their posters only when they come near the screen */
    function lazy() {
      if (!L.lean) return;
      var y = vs._y || 0, r = rows.childNodes;
      for (var i = 0; i < r.length; i++) if (r[i]._hs && r[i]._hs._lazy && r[i].offsetTop - y < 1380) r[i]._hs._lazy();
    }
    function mkRow(title, items, o) { o = o || {}; o.wait = true; return L.row(title, items, o); }
    function first() { return hero.style.display === 'none' ? rows.querySelector('.f') : card; }
    function build() {
      var wasCard = N.cur && rows.contains(N.cur);
      rows.textContent = '';
      var cw = L.prog.list(), fm = L.fav.list(false), f;
      function changed() { L.dirty = true; build(); }
      cwRow = cw.length ? mkRow(t('cw'), cw, { ctx: 'cw', changed: changed, act: function (it) { if (it.t === 'vod') playVod(it); else L.detail(it); } }) : null;
      if (cwRow) rows.appendChild(cwRow);
      fyRow = fy.length ? mkRow(t('for_you'), fy) : null;
      if (fyRow) rows.appendChild(fyRow);
      if (fm.length) rows.appendChild(mkRow(t('mylist'), fm, { changed: changed }));
      L.lists.all().forEach(function (l) { var li = L.lists.items(l.id); if (li.length) rows.appendChild(mkRow(l.name, li, { changed: changed })); });
      if ((f = D.full.vod) && f.items.length) rows.appendChild(mkRow(t('recent_movies'), f.items.slice(0, 24)));
      if ((f = D.full.series) && f.items.length) rows.appendChild(mkRow(t('recent_series'), f.items.slice(0, 24)));
      hookTop();
      built = true; L.dirty = false; setTimeout(lazy, 0);
      if (rows.firstChild || feats.length) load.style.display = 'none';
      if (A.tab === 'home' && A.mode && (!N.vis(rootScope.last) || wasCard)) {
        var x = (wasCard && rows.querySelector('.f')) || first();
        rootScope.last = x;
        if (x && mainActive() && !nav.contains(N.cur)) N.focus(x);
      }
    }
    /* Banner: what's popular now on TMDB, only titles on the server; recently added when TMDB is off,
       finds fewer than 3, or takes longer than 2.5 s (the TMDB list is kept for a day, so later starts are instant) */
    var heroBusy = false;
    function initHero() {
      if (feats.length || heroBusy) return; heroBusy = true;
      var asked = Date.now();
      function recent() { return (D.full.vod && D.full.vod.items.length ? D.full.vod.items : (D.full.series ? D.full.series.items : [])).slice(0, 5); }
      var pop = L.tmdb.key() ? Promise.race([L.tmdb.list('vod', 'popular').catch(function () { return []; }), new Promise(function (r) { setTimeout(function () { r(null); }, 2500); })]) : Promise.resolve(null);
      pop.then(function (l) {
        heroBusy = false;
        if (feats.length) return;
        popular = !!(l && l.length >= 3);
        feats = popular ? l.slice(0, 6) : recent();
        if (!feats.length) return;
        segs.textContent = ''; queue.textContent = ''; qcs = [];
        feats.forEach(function (it, i) {
          segs.appendChild(h('i'));
          var img = h('img', 'qp'), bd = h('img', 'qb'), lab = h('div', 'qc-t', it.n), lb = h('div', 'ql', lab);
          var c = h('div', 'qc', [img, bd, h('div', 'qs'), lb, h('div', 'qd')]);
          lab.dir = 'auto'; if (it.i) img.src = it.i; img.decoding = 'async'; bd.decoding = 'async';
          c._p = img; c._bd = bd; c._l = lb;
          c.style.left = BX + 'px'; c.style.top = BY + 'px';
          img.onerror = function () { img.style.display = 'none'; };
          bd.onload = function () { bd.classList.add('ok'); };
          /* Magic Remote: pointing at a queued card and clicking brings it in */
          c.addEventListener('click', function () { var n = feats.length, rel = (i - fi + n) % n; if (rel === 1) step(1); else if (rel > 1 && !moving) setHero(i); });
          qcs.push(c); queue.appendChild(c);
        });
        hero.style.display = ''; load.style.display = 'none'; setHero(0);
        /* land on the banner, unless you pressed a key since the page opened */
        if (A.tab === 'home' && A.mode && mainActive() && !(N.keyT > asked)) { rootScope.last = card; N.focus(card); }
      });
    }
    /* For You arrives after the page is up; it goes in right under Continue Watching without rebuilding the rows */
    function loadFY() {
      D.forYou().then(function (l) {
        var same = l.map(L.key).join() === fy.map(L.key).join(); fy = l;
        if (same || !built) return;
        var had = fyRow && fyRow.contains(N.cur), row = l.length ? mkRow(t('for_you'), l) : null;
        if (fyRow && fyRow.parentNode) { if (row) rows.replaceChild(row, fyRow); else rows.removeChild(fyRow); }
        else if (row) rows.insertBefore(row, cwRow ? cwRow.nextSibling : rows.firstChild);
        fyRow = row; hookTop(); setTimeout(lazy, 0);
        if (had) N.focus((row && row.querySelector('.f')) || first());
        if (!rows.firstChild && !feats.length) return; load.style.display = 'none';
      });
    }
    D.all('vod').catch(noop).then(function () { build(); initHero(); return D.all('series'); }).catch(noop).then(function () {
      build(); initHero();
      setTimeout(loadFY, 1500);
      if (!rows.firstChild && !feats.length) { load.firstChild.style.display = 'none'; load.lastChild.textContent = t('lib_fail'); }
    });
    return {
      el: el, first: first, top: function () { return heroOn() ? card : null; },
      show: function () { if (built && L.dirty) { build(); setTimeout(loadFY, 800); } }
    };
  };

  /* ================= browse: sidebar + virtual grid ================= */
  function Browse(c) {
    var el = h('div', 'screen'), side = h('div', 'vs side fg'), title = h('div', 'b-title'), count = h('div', 'b-count'), host = h('div', 'b-grid');
    var load = h('div', 'b-load', [h('div', 'spin'), h('div', '', t('loading'))]);
    var sideVp = h('div', 'side-vp', side);
    el.appendChild(sideVp); el.appendChild(title); el.appendChild(count); el.appendChild(host); el.appendChild(load);
    title.dir = 'auto'; side._mt = 60; side._mb = 60;
    var cfg = c.kind === 'wide' ? L.GRID.wide() : L.GRID.poster(6);
    cfg.fill = function (e, it) { L.card.fill(e, it); };
    cfg.act = function (it, i, items) { L.open(it, items); };
    cfg.long = function (it, e) {
      L.longFav(it, e, null, c.ctx ? c.ctx(sel) : null, function () {
        if (!c.reload) return;
        if (c.sideKey && c.sideKey() !== sideKey) { sideKey = c.sideKey(); fillSide(src); N.focus(selEl); return; }
        var cat = sel, b = selEl; sel = null; if (cat) pick(cat, b); N.focus(b);
      });
    };
    var grid = new L.VGrid(host, cfg), tok = 0, sideTok = 0, sel = null, selEl = null, sideKey = c.sideKey ? c.sideKey() : '';
    var src = { sections: c.sections, cats: c.cats, load: c.load, empty: c.empty };

    function pick(cat, b) {
      if (sel === cat) return;
      sel = cat; if (selEl) selEl.classList.remove('on'); selEl = b; b.classList.add('on');
      title.textContent = cat.name; count.textContent = '';
      var my = ++tok, s = src; grid.set([], ' ');
      load.lastChild.textContent = s.loadMsg || t('loading'); load.style.display = 'block';
      s.load(cat.id).then(function (items) {
        if (my !== tok) return;
        load.style.display = 'none'; grid.set(items, s.empty || t('nothing'));
        count.textContent = items.length ? items.length + t(c.kind === 'wide' ? 'n_channels' : 'n_titles') : '';
      }, function (e) {
        if (my !== tok) return;
        load.style.display = 'none'; sel = null; grid.set([], (e && e.message || t('load_fail')) + t('retry_cat'));
      });
    }
    function add(cat) {
      var b = h('div', 'cat f', cat.name); b.dir = 'auto'; b._cat = cat;
      b._act = function () { pick(cat, b); };
      side.appendChild(b); return b;
    }
    function fillSide(s) {
      src = s; var my = ++sideTok;
      side.textContent = ''; side._y = 0; side.style.transform = ''; side._last = null; sel = null; selEl = null;
      s.sections.forEach(function (x, i) { var b = add(x); if (!i) pick(x, b); });
      if (s.cats) s.cats().then(function (list) {
        if (my !== sideTok) return;
        list.forEach(function (x, i) { var b = add(x); if (!s.sections.length && !i) pick(x, b); });
      }, noop);
    }

    /* IPTV / TMDB switch: TMDB only reorganises titles that exist on the server */
    if (c.tmdb && L.tmdb.key()) {
      var tsrc = { sections: [], cats: c.tmdb.cats, load: c.tmdb.load, empty: t('tm_none'), loadMsg: t('tm_loading') }, isrc = src;
      var seg = h('div', 'seg glass fg'), bI = h('div', 'segb f on', 'IPTV'), bT = h('div', 'segb f', 'TMDB');
      function use(s, b) {
        if (src === s) return;
        bI.classList.toggle('on', b === bI); bT.classList.toggle('on', b === bT);
        fillSide(s);
      }
      bI._act = function () { use(isrc, bI); };
      bT._act = function () { use(tsrc, bT); };
      seg.appendChild(bI); seg.appendChild(bT);
      el.appendChild(seg); el.classList.add('has-seg');
    }
    fillSide(src);
    return {
      el: el,
      first: function () { return host._enter() || selEl; },
      back: function () { if (host.contains(N.cur)) { N.focus(selEl); return true; } },
      show: function () {
        if (!c.reload) { grid.refresh(); return; }
        if (c.sideKey && c.sideKey() !== sideKey) { sideKey = c.sideKey(); var keep = sel && sel.id; fillSide(src);
          for (var q = 0; keep && q < side.childNodes.length; q++) if (side.childNodes[q]._cat && side.childNodes[q]._cat.id === keep) { side.childNodes[q]._act(); break; }
          return; }
        var had = host.contains(N.cur), cat = sel, b = selEl;
        sel = null; if (cat) pick(cat, b);
        if (had) { rootScope.last = b; if (mainActive()) N.focus(b); }
      }
    };
  }
  BUILD.live = function () {
    return Browse({ kind: 'wide', sections: [{ id: null, name: t('all_channels') }, { id: '__fav', name: t('favorites') }], empty: t('hold_ch'),
      cats: function () { return D.cats('live'); }, load: function (id) { return id === '__fav' ? Promise.resolve(L.fav.list(true)) : D.list('live', id); } });
  };
  BUILD.movies = function () {
    return Browse({ sections: [{ id: null, name: t('all_movies') }], cats: function () { return D.cats('vod'); }, load: function (id) { return D.list('vod', id); },
      tmdb: { cats: function () { return L.tmdb.cats('vod'); }, load: function (id) { return L.tmdb.list('vod', id); } } });
  };
  BUILD.series = function () {
    return Browse({ sections: [{ id: null, name: t('all_series') }], cats: function () { return D.cats('series'); }, load: function (id) { return D.list('series', id); },
      tmdb: { cats: function () { return L.tmdb.cats('series'); }, load: function (id) { return L.tmdb.list('series', id); } } });
  };
  BUILD.library = function () {
    var s = Browse({ reload: true, sections: [{ id: 'list', name: t('mylist') }, { id: 'cw', name: t('cw') }], empty: t('hold_any'),
      /* your own lists follow My List and Continue Watching */
      cats: function () { return Promise.resolve(L.lists.all().map(function (l) { return { id: 'L:' + l.id, name: l.name }; })); },
      sideKey: function () { return L.lists.all().map(function (l) { return l.id + l.name; }).join('|'); },
      ctx: function (sel) { return sel && sel.id === 'cw' ? 'cw' : null; },
      load: function (id) { return Promise.resolve(id === 'list' ? L.fav.list(false) : id === 'cw' ? L.prog.list() : L.lists.items(id.slice(2))); } });
    var show = s.show, n = 0;
    s.show = function () { if (n++ === 0) return; show(); };
    return s;
  };

  /* ================= search ================= */
  BUILD.search = function () {
    var el = h('div', 'screen'), qEl = h('div', 's-q ph', t('search_ph')), kb = h('div', 'kb fg'), host = h('div', 's-grid'), ttl = h('div', 's-title', t('results'));
    el.appendChild(h('div', 's-panel glass', [qEl, kb])); el.appendChild(ttl); el.appendChild(host);
    qEl.dir = 'auto';
    var cfg = L.GRID.poster(5);
    cfg.fill = function (e, it) { L.card.fill(e, it); };
    cfg.act = function (it, i, items) { L.open(it, items); };
    cfg.long = function (it, e) { L.longFav(it, e); };
    var grid = new L.VGrid(host, cfg), q = '', ar = L.rtl, lastMode = null;
    var EN = 'abcdefghijklmnopqrstuvwxyz0123456789', AR = 'ابتثجحخدذرزسشصضطظعغفقكلمنهويءةىئؤأإآ';
    function norm(s, a) {
      s = s.toLowerCase();
      return a ? s.replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : s;
    }
    function types() { return A.mode === 'live' ? ['live'] : ['vod', 'series']; }
    function search() {
      var s = q.trim(), a = /[؀-ۿ]/.test(s); s = norm(s, a);
      if (s.length < 2) { grid.set([], t('type2')); return; }
      var out = [], rest = [];
      types().forEach(function (ty) {
        var f = D.full[ty]; if (!f) return;
        for (var i = 0, l = f.items, p; i < l.length && out.length + rest.length < 400; i++) {
          p = norm(l[i].n, a).indexOf(s);
          if (p === 0) out.push(l[i]); else if (p > 0) rest.push(l[i]);
        }
      });
      grid.set(out.concat(rest).slice(0, 200), t('no_results') + '“' + q.trim() + '”');
    }
    var run = L.debounce(search, 260);
    function upd() { qEl.textContent = q || t('search_ph'); qEl.classList.toggle('ph', !q); run(); }
    function key(label, cls, fn) { var k = h('div', 'key f ' + (cls || ''), label); k._act = fn; kb.appendChild(k); return k; }
    function layout() {
      kb.textContent = '';
      (ar ? AR : EN).split('').forEach(function (ch) { key(ch, '', function () { q += ch; upd(); }); });
      key(t('space'), 'w2', function () { if (q && q.slice(-1) !== ' ') { q += ' '; upd(); } });
      key(t('del'), 'w2', function () { q = q.slice(0, -1); upd(); });
      key(t('clear'), 'w2', function () { q = ''; upd(); });
      key(ar ? 'English' : 'عربي', 'w2', function () { ar = !ar; layout(); N.focus(kb.lastChild); });
    }
    layout(); grid.set([], t('type2'));
    return {
      el: el, first: function () { return kb.firstChild; },
      back: function () { if (host.contains(N.cur)) { N.focus(N.vis(kb._last) ? kb._last : kb.firstChild); return true; } },
      show: function () {
        types().forEach(function (ty) { D.all(ty).then(function () { if (q) run(); }, noop); });
        if (lastMode !== A.mode) { lastMode = A.mode; search(); } else grid.refresh();
      }
    };
  };

  /* ================= updates (over the air, from the GitHub repo) ================= */
  function updUrl(file) {
    var c = window.LUMEN_CFG || {}; if (!c.repo || L.storeBuild) return null;
    return 'https://raw.githubusercontent.com/' + c.repo + '/' + (c.branch || 'main') + '/update/' + file + '?t=' + Date.now();
  }
  function running() { return (window.LUMEN && window.LUMEN.build) || 0; }
  function checkUpdate(v) {
    var u = updUrl('bundle.json'); if (!u) { v.textContent = t('upd_none'); return; }
    v.textContent = t('checking');
    fetch(u).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (b) {
      if (!b || !b.js || !b.css || !(b.build > running())) { v.textContent = t('uptodate'); return; }
      localStorage.setItem('lm.update', JSON.stringify(b));
      v.textContent = t('installing'); setTimeout(function () { location.reload(); }, 700);
    }).catch(function () { v.textContent = t('upd_fail'); });
  }
  /* automatic updates: checked at start, when the app comes back to the screen, and every 2 hours.
     A new version is downloaded quietly; it switches over at once if you're on the start screen,
     otherwise the next time you return to it (never in the middle of watching). */
  var updBusy = false;
  A.updateReady = false;
  function idle() { return !A.mode && !L.player.on && N.top() === rootScope; }
  function applyUpdate() { if (A.updateReady && idle()) { L.toast(t('installing')); setTimeout(function () { location.reload(); }, 900); } }
  function autoUpdate() {
    if (updBusy || A.updateReady) return;
    var u = updUrl('version.json'); if (!u) return;
    updBusy = true;
    fetch(u).then(function (r) { return r.ok ? r.json() : null; }).then(function (v) {
      if (!v || !(v.build > running())) return;
      return fetch(updUrl('bundle.json')).then(function (r) { return r.ok ? r.json() : null; }).then(function (b) {
        if (!b || !b.js || !b.css || !(b.build > running())) return;
        localStorage.setItem('lm.update', JSON.stringify(b));
        A.updateReady = true; applyUpdate();
      });
    }).catch(noop).then(function () { updBusy = false; });
  }
  A.applyUpdate = applyUpdate;
  setInterval(autoUpdate, 2 * 3600 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(autoUpdate, 1500); });

  /* ================= settings ================= */
  BUILD.settings = function () {
    var el = h('div', 'screen'), list = h('div', 'set-wrap glass fg'), p = D.profile, cfg = window.LUMEN_CFG || {};
    el.appendChild(h('div', 'set-h', [h('div', 'gear glass', L.icon('gear')), h('b', '', t('settings'))])); el.appendChild(h('div', 'set-vp', list));
    function row(label, val, fn) { var v = h('span', '', val || ''), r = h('div', 'srow f', [h('div', '', label), v]); v.dir = 'auto'; r._act = function () { if (fn) fn(v); }; list.appendChild(r); return r; }
    var host = p.url ? p.url.replace(/^https?:\/\//, '').split('/')[0] : '';
    row(t('account'), p.type === 'demo' ? t('demo_lib') : (p.user ? p.user + ' @ ' : '') + host);
    row(t('language'), L.rtl ? 'العربية' : 'English', function () { L.store.set('lang', L.rtl ? 'en' : 'ar'); location.reload(); });
    row(t('appearance'), t(L.store.get('theme', 'light')), function (v) { var n = L.store.get('theme', 'light') === 'dark' ? 'light' : 'dark'; L.setTheme(n); v.textContent = t(n); });
    var inp = null;
    var tm = row(t('tmdb'), t(L.tmdb.key() ? 'tmdb_on' : 'tmdb_off'), function (v) {
      if (cfg.tmdb) return;
      if (!inp) {
        inp = h('input', 'inp f'); inp.type = 'text'; inp.placeholder = t('tmdb_ph'); inp.autocomplete = 'off'; inp.spellcheck = false; inp.value = L.store.get('tmdb', '');
        inp._act = function () { inp.focus(); };
        inp.addEventListener('change', function () {
          var k = inp.value.trim();
          if (!k) { L.store.del('tmdb'); D.forgetInfo(); v.textContent = t('tmdb_off'); return; }
          v.textContent = t('checking');
          L.tmdb.test(k).then(function () { L.store.set('tmdb', k); D.forgetInfo(); v.textContent = t('tmdb_on'); L.toast(t('tmdb_saved')); },
            function () { v.textContent = t('tmdb_off'); L.toast(t('tmdb_bad')); });
        });
        list.insertBefore(inp, tm.nextSibling);
      }
      N.focus(inp); inp.focus();
    });
    row(t('live_fmt'), L.store.get('fmt', 'm3u8') === 'ts' ? 'MPEG-TS' : 'HLS', function (v) {
      var n = L.store.get('fmt', 'm3u8') === 'ts' ? 'm3u8' : 'ts'; L.store.set('fmt', n); v.textContent = n === 'ts' ? 'MPEG-TS' : 'HLS';
    });
    if (L.storeBuild) row(t('version'), (window.LUMEN && window.LUMEN.version) || '');
    else row(t('update'), (window.LUMEN && window.LUMEN.version) || '', checkUpdate);
    row(t('refresh'), t('refresh_sub'), function (v) { v.textContent = t('refreshing'); L.cache.clear().then(function () { location.reload(); }); });
    row(t('clear_hist'), '', function (v) { L.prog.clear(); v.textContent = t('cleared'); });
    row(t('signout'), t('signout_sub'), function () {
      L.store.del('profile'); L.store.del('fav'); L.store.del('prog');
      L.cache.clear().then(function () { location.reload(); });
    });
    /* footnote: Lumen brings no content of its own, and TMDB's required credit */
    el.appendChild(h('div', 'set-note', [h('p', '', named('about_note')), h('div', 'set-tmdb', [h('i', 'tmdb-logo'), h('span', '', t('tmdb_note'))])]));
    return { el: el, first: function () { return list.firstChild; } };
  };

  /* ================= detail ================= */
  var regionNames = null;
  function countries(inf) {
    if (inf.cc && inf.cc.length) {
      try { regionNames = regionNames || new Intl.DisplayNames([L.lang], { type: 'region' }); return inf.cc.map(function (c) { return regionNames.of(c); }).join(', '); }
      catch (e) { return inf.cc.join(', '); }
    }
    return inf.country || '';
  }
  L.detail = function (item) {
    var el = h('div', 'layer detail'), bd = h('img', 'd-bd'), shade = h('div', 'd-shade'), poster = h('img', 'd-poster');
    var ttl = h('div', 'd-title', item.n), meta = h('div', 'd-meta'), plot = h('div', 'd-plot'), cast = h('div', 'd-cast'), btns = h('div', 'btns fg'), extra = h('div', 'd-extra');
    ttl.dir = 'auto'; plot.dir = 'auto'; cast.dir = 'auto';
    el.appendChild(bd); el.appendChild(shade); el.appendChild(poster);
    /* d-move holds the info and the rows; it slides up when you go down to "More Like This" */
    var move = h('div', 'd-move', [h('div', 'd-info', [ttl, meta, plot, cast, btns]), extra]);
    el.appendChild(move);
    bd.onload = function () { bd.style.opacity = 1; shade.style.opacity = 1; poster.style.display = 'none'; };
    poster.onload = function () { poster.style.visibility = 'visible'; };
    var info = null, sIdx = 0, epRow = null, pills = null, recRow = null, versions = [];
    function slide(y) { move.style.transform = y ? 'translate3d(0,' + (-y) + 'px,0)' : ''; }
    function up() { slide(0); }
    function down() {
      if (!recRow) return;
      var bottom = extra.offsetTop + recRow.offsetTop + recRow.offsetHeight;
      slide(Math.max(0, bottom - 1050));
    }

    function B(label, icon, fn) { var b = h('div', 'btn f', [icon ? L.icon(icon) : null, h('span', '', label)]); b._act = fn; b._onFocus = up; btns.appendChild(b); return b; }
    function resumeEp() {
      var pr = L.prog.get(L.key(item)), s = 0, e = 0, start = 0;
      if (pr && pr.ep && info) info.seasons.forEach(function (se, si) { se.eps.forEach(function (ep, ei) { if (String(ep.id) === String(pr.ep.id)) { s = si; e = ei; start = pr.pos; } }); });
      return { s: s, e: e, start: start, has: !!(pr && pr.ep) };
    }
    function playEp(s, e, start) { L.player.open({ item: item, eps: info.seasons[s].eps, epIdx: e, start: start || 0, onClose: refresh }); }
    function buttons() {
      btns.textContent = '';
      var pr = L.prog.get(L.key(item));
      if (item.t === 'vod') {
        if (pr && pr.pos > 30) {
          B(t('resume_from') + L.fmt(pr.pos), 'play', function () { playVod(item, false, refresh); });
          B(t('start_over'), 'back', function () { playVod(item, true, refresh); });
        } else B(t('play'), 'play', function () { playVod(item, true, refresh); });
      } else if (info && info.seasons && info.seasons.length) {
        var r = resumeEp(), ep = info.seasons[r.s].eps[r.e];
        B(t(r.has ? 'resume' : 'play') + ' S' + ep.s + ' · E' + ep.e, 'play', function () { playEp(r.s, r.e, r.start); });
      }
      /* the same title in other qualities on the server (4K / Full HD / HD...): pick one, the page switches to it */
      if (versions.length > 1) {
        var curV = versions.filter(function (x) { return L.key(x.item) === L.key(item); })[0];
        var qb = B(t('quality') + ': ' + (curV ? curV.label : '\u2014'), 'quality', function () {
          L.menu(qb, t('quality'), versions.map(function (x) {
            var mine = L.key(x.item) === L.key(item);
            return { label: x.label, icon: mine ? 'check' : 'play', on: mine, fn: function () { if (!mine) { A.pop(); L.detail(x.item); } } };
          }));
        });
      }
      if (info && info.trailer) B(t('trailer'), 'film', function () { L.trailer(info.trailer); });
      var on = L.fav.has(item);
      B(t(on ? 'in_list' : 'mylist'), on ? 'check' : 'plus', function () { L.fav.toggle(item); buttons(); N.focus(btns.lastChild); });
    }
    function season(i) {
      sIdx = i;
      for (var k = 0; k < pills.childNodes.length; k++) pills.childNodes[k].classList.toggle('on', k === i);
      if (epRow) extra.removeChild(epRow);
      var pr = L.prog.get(L.key(item)), eps = info.seasons[i].eps, r = resumeEp();
      epRow = L.row('', eps, {
        kind: 'wide', noLong: true,
        fill: function (c, ep) {
          var cur = pr && pr.ep && String(pr.ep.id) === String(ep.id), nm = ep.n || t('episode') + ep.e;
          /* watched: finished before, or comes before the episode you're on now */
          var done = !cur && (L.seen.has(item, ep) || (r.has && (i < r.s || (i === r.s && eps.indexOf(ep) < r.e))));
          L.card.fill(c, { t: 'ep', id: ep.id, n: nm, i: ep.img }, { label: ep.e + '. ' + nm, fb: 'E' + ep.e, noStar: true, noProg: true, pct: done ? 1 : cur && pr.dur ? pr.pos / pr.dur : 0 });
          c.classList.toggle('seen', done); c._onFocus = up;
          c._long = function () { L.cardMenu(item, c, { ep: 1, title: ep.e + '. ' + nm, play: function () { playEp(i, eps.indexOf(ep), 0); } }); };
        },
        act: function (ep, list, idx) { var cur = pr && pr.ep && String(pr.ep.id) === String(ep.id); playEp(i, idx, cur ? pr.pos : 0); }
      });
      if (recRow) extra.insertBefore(epRow, recRow); else extra.appendChild(epRow);
    }
    function refresh() {
      var inRow = epRow && epRow.contains(N.cur);
      var keep = inRow ? Array.prototype.indexOf.call(epRow._hs.childNodes, N.cur) : -1;
      buttons();
      if (pills) { season(sIdx); if (keep >= 0) { N.focus(epRow._hs.childNodes[keep]); return; } }
      N.focus(btns.firstChild);
    }

    buttons();
    A.push({ el: el });
    N.focus(btns.firstChild);
    D.versions(item).then(function (vs) {
      if (vs.length < 2 || A.layers.indexOf(el) < 0) return;
      versions = vs;
      var onBtns = btns.contains(N.cur), at = onBtns ? Array.prototype.indexOf.call(btns.childNodes, N.cur) : -1;
      buttons(); if (onBtns) N.focus(btns.childNodes[at] || btns.firstChild);
    });
    if (item.i && /^https?:/i.test(item.i)) poster.src = item.i;
    D.info(item).then(function (inf) {
      if (A.layers.indexOf(el) < 0) return;
      info = inf;
      meta.textContent = [inf.year, countries(inf), inf.dur, inf.genre, inf.rating ? '★ ' + inf.rating : ''].filter(Boolean).join('  ·  ');
      plot.textContent = inf.plot || ''; cast.textContent = inf.cast ? t('cast') + inf.cast : '';
      if (inf.poster && (inf.tm || !item.i)) poster.src = inf.poster;
      if (inf.bd) bd.src = inf.bd;
      var onBtns = btns.contains(N.cur);
      buttons(); if (onBtns) N.focus(btns.firstChild);
      if (item.t === 'series') {
        if (!inf.seasons || !inf.seasons.length) { extra.appendChild(h('div', 'row', h('h2', '', t('no_eps')))); return; }
        pills = h('div', 'hs pills fg');
        inf.seasons.forEach(function (se, i) {
          var p = h('div', 'pill f', t('season') + se.s); p._onFocus = up;
          p._act = function () { if (sIdx !== i) season(i); };
          pills.appendChild(p);
        });
        extra.appendChild(h('div', 'rvp', pills));
        var r = resumeEp(); sIdx = r.s; season(r.s);
        pills._last = pills.childNodes[r.s];
      }
      /* More Like This: TMDB picks that are on the IPTV server */
      L.tmdb.similar(item, inf).then(function (list) {
        if (!list.length || A.layers.indexOf(el) < 0) return;
        recRow = L.row(t('more_like'), list);
        recRow.classList.add('d-recs');
        for (var k = 0; k < recRow._hs.childNodes.length; k++) recRow._hs.childNodes[k]._onFocus = down;
        extra.appendChild(recRow);
      });
    }, function (e) { plot.textContent = (e && e.message) || t('load_fail'); });
  };

  /* ================= setup ================= */
  function setup() {
    var el = h('div', 'layer'), msg = h('div', 'setup-msg');
    function inp(ph) { var i = h('input', 'inp f'); i.placeholder = ph; i.type = 'text'; i.autocomplete = 'off'; i.spellcheck = false; i._act = function () { i.focus(); }; return i; }
    var url = inp(t('s_url')), user = inp(t('s_user')), pass = inp(t('s_pass'));
    pass.type = 'password';
    var go1 = h('div', 'btn f', t('connect')), demo = h('div', 'btn f', t('demo')), lang = h('div', 'btn f', L.rtl ? 'English' : 'العربية');
    el.appendChild(h('div', 'setup-card glass fg', [brand(), h('h1', '', t('s_title')), h('p', '', t('s_text')), url, user, pass, h('div', 'btns', [go1, demo, lang]), msg, h('div', 'setup-note', named('setup_note'))]));
    function start(p) {
      msg.textContent = t('connecting');
      D.init(p);
      D.prov.login().then(function () { L.store.set('profile', p); app.removeChild(el); boot(p); },
        function (e) { msg.textContent = (e && e.message) || t('conn_fail'); });
    }
    go1._act = function () {
      var u = url.value.trim(), us = user.value.trim(), pw = pass.value.trim();
      if (!u) { msg.textContent = t('need_url'); return; }
      if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
      var m = u.match(/^(https?:\/\/[^\/?#]+)\/.*[?&]username=([^&]+)&password=([^&]+)/i);
      if (m) start({ type: 'xtream', url: m[1], user: decodeURIComponent(m[2]), pass: decodeURIComponent(m[3]) });
      else if (us && pw) start({ type: 'xtream', url: u.match(/^https?:\/\/[^\/?#]+/i)[0], user: us, pass: pw });
      else start({ type: 'm3u', url: u });
    };
    demo._act = function () { start({ type: 'demo' }); };
    lang._act = function () { L.store.set('lang', L.rtl ? 'en' : 'ar'); location.reload(); };
    app.appendChild(el); A.layers = [el];
    N.scopes = [{ root: el, onBack: function () { if (L.storeBuild) L.toHome(); } }];
    N.focus(url);
  }

  function boot(p) {
    D.init(p); shell(); A.home();
    setTimeout(autoUpdate, 3000);
  }
  var prof = L.store.get('profile', null);
  if (prof) boot(prof); else setup();
  try { localStorage.removeItem('lm.booting'); } catch (e) { }
})();
