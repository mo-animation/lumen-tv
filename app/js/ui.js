/* UI building blocks: cards, virtualized grid, horizontal rows. */
(function () {
  'use strict';
  var L = window.L, h = L.h, N = L.nav, K = L.K;

  /* ---------- Samsung (Tizen): small poster copies ----------
     IPTV servers often send 1-2 MP posters for a 212x318 card. Decoding dozens of them at once is what made
     Samsung TVs stutter, so each poster is fetched once, shrunk to card size off the main thread and kept in its
     own IndexedDB store; cards show the small copy. Anything that fails falls back to the original picture. */
  var TH = (function () {
    var ok = L.lite && typeof createImageBitmap === 'function' && typeof Map === 'function' && !!window.indexedDB && !!(window.URL && URL.createObjectURL);
    var urls = ok ? new Map() : null, wait = {}, queue = [], busy = 0, MAX = 4, KEEP = 400, LIMIT = 3000, dbp = null;
    function db() {
      if (!dbp) dbp = new Promise(function (res, rej) {
        var r = indexedDB.open('lumen-th', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('th'); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      });
      return dbp;
    }
    function read(key) {
      return db().then(function (d) {
        return new Promise(function (res) {
          try { var q = d.transaction('th').objectStore('th').get(key); q.onsuccess = function () { res(q.result); }; q.onerror = function () { res(null); }; }
          catch (e) { res(null); }
        });
      }).catch(function () { return null; });
    }
    function write(key, v) {
      db().then(function (d) {
        var n = (L.store.get('thn', 0) || 0) + 1;
        try {
          var st = d.transaction('th', 'readwrite').objectStore('th');
          if (n > LIMIT) { st.clear(); n = 1; }   /* keep the store bounded: start over now and then */
          st.put(v, key);
        } catch (e) { }
        L.store.set('thn', n);
      }).catch(function () { });
    }
    function keep(key, url) {
      urls.delete(key); urls.set(key, url);
      if (urls.size > KEEP) {
        var old = urls.keys().next().value, u = urls.get(old);
        urls.delete(old);
        if (u.indexOf('blob:') === 0) URL.revokeObjectURL(u);
      }
    }
    function done(key, url) {
      keep(key, url);
      var w = wait[key] || []; delete wait[key];
      for (var i = 0; i < w.length; i++) w[i].cb(url);
    }
    function shrink(blob, tw, th) {
      return createImageBitmap(blob).then(function (bmp) {
        var s = Math.max(tw / bmp.width, th / bmp.height);
        if (!(s < 0.8)) { if (bmp.close) bmp.close(); return null; }   /* already about card size */
        var w = Math.max(1, Math.round(bmp.width * s)), hh = Math.max(1, Math.round(bmp.height * s));
        return createImageBitmap(bmp, { resizeWidth: w, resizeHeight: hh, resizeQuality: 'high' }).catch(function () { return bmp; }).then(function (small) {
          var c = document.createElement('canvas'); c.width = w; c.height = hh;
          var x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
          x.drawImage(small, 0, 0, w, hh);
          if (small !== bmp && small.close) small.close();
          if (bmp.close) bmp.close();
          return new Promise(function (res) { c.toBlob(function (b) { res(b); }, 'image/jpeg', 0.86); });
        });
      });
    }
    function run(j) {
      var c = typeof AbortController === 'function' ? new AbortController() : null, tm = setTimeout(function () { if (c) c.abort(); }, 20000);
      return fetch(j.src, c ? { signal: c.signal } : {}).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.blob();
      }).then(function (b) { return shrink(b, j.tw, j.th); }).then(function (small) {
        clearTimeout(tm);
        if (small && small.size) { write(j.key, small); done(j.key, URL.createObjectURL(small)); }
        else { write(j.key, 'o'); done(j.key, j.src); }
      }, function () { clearTimeout(tm); done(j.key, j.src); });
    }
    function next() { busy--; pump(); }
    function pump() {
      while (busy < MAX && queue.length) {
        var j = queue.pop(), w = wait[j.key];   /* newest first: what is on screen now */
        if (!w || !w.some(function (x) { return x.want(); })) {
          delete wait[j.key];
          if (w) w.forEach(function (x) { x.cb(null); });   /* scrolled away: the card asks again when it is back */
          continue;
        }
        busy++;
        run(j).then(next, next);
      }
    }
    return {
      get: function (src, kind, want, cb) {
        if (!ok || kind === 'logo') { cb(src); return; }
        var tw = kind === 'wide' ? 288 : 240, th = kind === 'wide' ? 162 : 360, key = tw + '|' + src;
        var u = urls.get(key);
        if (u) { keep(key, u); cb(u); return; }
        var w = { want: want, cb: cb };
        if (wait[key]) {
          wait[key].push(w);
          /* asked for again (it is on screen now): move it to the front of the line */
          for (var i = 0; i < queue.length; i++) if (queue[i].key === key) { queue.push(queue.splice(i, 1)[0]); break; }
          return;
        }
        wait[key] = [w];
        read(key).then(function (v) {
          if (v === 'o') done(key, src);
          else if (v && v.size) done(key, URL.createObjectURL(v));
          else { queue.push({ key: key, src: src, tw: tw, th: th }); pump(); }
        });
      }
    };
  })();

  L.card = {
    make: function (kind) {
      var el = h('div', 'card f ' + (kind || '')), art = h('div', 'art'), fb = h('div', 'fb');
      var img = document.createElement('img'); img.decoding = 'async';
      img.onload = function () { img.style.visibility = 'visible'; };
      img.onerror = function () { img.style.visibility = 'hidden'; };
      var bar = h('div', 'pbar', h('i')), star = h('div', 'star', '★'), lab = h('div', 'lab');
      fb.dir = 'auto'; lab.dir = 'auto';
      art.appendChild(fb); art.appendChild(img); art.appendChild(bar); art.appendChild(star);
      el.appendChild(art); el.appendChild(lab);
      el._art = art; el._fb = fb; el._img = img; el._bar = bar; el._star = star; el._lab = lab;
      return el;
    },
    fill: function (el, it, o) {
      o = o || {};
      el._item = it;
      var live = it.t === 'live', img = el._img, src = o.img != null ? o.img : it.i;
      el.classList.toggle('logo', live);
      el._fb.textContent = o.fb || it.n; el._lab.textContent = o.label || it.n;
      if (live) el._art.style.background = '';
      else { var hu = L.hue(it.n); el._art.style.background = 'linear-gradient(160deg,hsl(' + hu + ',32%,48%),hsl(' + ((hu + 40) % 360) + ',38%,26%))'; }
      if (src && /^https?:/i.test(src)) {
        if (L.lite) {
          /* Samsung: the row or grid asks for the picture when the card is near the screen (L.card.load) */
          if (el._src !== src) { el._src = src; el._want = null; img.style.visibility = 'hidden'; }
          else if (img.complete && img.naturalWidth && img.getAttribute('src')) img.style.visibility = 'visible';
          if (!el._grid && !el._lazy) L.card.load(el);
        } else if (img.getAttribute('src') !== src) { img.style.visibility = 'hidden'; img.src = src; }
        else if (img.complete && img.naturalWidth) img.style.visibility = 'visible';
      } else { img.style.visibility = 'hidden'; img.removeAttribute('src'); el._src = null; el._want = null; }
      var p = o.pct != null ? o.pct : null;
      if (p == null && !live && !o.noProg) { var pr = L.prog.get(L.key(it)); if (pr && pr.dur) p = pr.pos / pr.dur; }
      if (p != null && p > 0) { el._bar.style.display = 'block'; el._bar.firstChild.style.width = Math.round(Math.min(1, p) * 100) + '%'; }
      else el._bar.style.display = 'none';
      el._star.style.display = !o.noStar && L.fav.has(it) ? 'block' : 'none';
    },
    /* Samsung: show the poster (a small copy, see TH above) once the card is close to the screen */
    load: function (el) {
      var src = el._src; if (!src || el._want === src) return;
      el._want = src;
      var img = el._img, kind = el.classList.contains('logo') ? 'logo' : el.classList.contains('wide') ? 'wide' : '';
      TH.get(src, kind, function () { return el._src === src; }, function (url) {
        if (el._src !== src) return;
        if (!url) { el._want = null; return; }
        if (img.getAttribute('src') !== url) img.src = url;
        else if (img.complete && img.naturalWidth) img.style.visibility = 'visible';
      });
    }
  };

  /* Virtualized grid: only the visible rows exist in the DOM, cards are recycled.
     Handles 50k+ items with ~30 nodes. */
  function VGrid(host, o) {
    var g = this;
    g.host = host; g.o = o; g.items = []; g.idx = 0; g.y = 0; g.map = {}; g.pool = [];
    host.classList.add('vg'); host.classList.add('fg');
    g.c = h('div', 'vg-c'); g.empty = h('div', 'vg-empty');
    host.appendChild(g.c); host.appendChild(g.empty);
    host._enter = function () { return g.items.length ? g.el(g.idx) : null; };
  }
  VGrid.prototype.set = function (items, emptyMsg) {
    var g = this;
    g.items = items || []; g.idx = 0; g.y = 0;
    for (var k in g.map) { g.map[k].style.display = 'none'; g.map[k].classList.remove('focus'); g.pool.push(g.map[k]); }
    g.map = {};
    g.c.style.transform = 'translate3d(0,0,0)';
    g.empty.textContent = g.items.length ? '' : (emptyMsg || L.t('nothing'));
    g._now = true;
    g.draw();
  };
  VGrid.prototype.draw = function () {
    var g = this, o = g.o, n = g.items.length, rowH = o.h + o.gy, vh = g.host.clientHeight || 880;
    var r0 = Math.max(0, Math.floor(g.y / rowH) - 1), r1 = Math.floor((g.y + vh) / rowH) + 1;
    var a = r0 * o.cols, b = Math.min(n, (r1 + 1) * o.cols), k, i, el;
    for (k in g.map) if (+k < a || +k >= b) { el = g.map[k]; el.style.display = 'none'; g.pool.push(el); delete g.map[k]; }
    for (i = a; i < b; i++) {
      if (g.map[i]) continue;
      el = g.pool.pop();
      if (!el) el = g.mk();
      el._idx = i;
      el.style[L.rtl ? 'right' : 'left'] = (20 + (i % o.cols) * (o.w + o.gx)) + 'px';
      el.style.top = (18 + Math.floor(i / o.cols) * rowH) + 'px';
      el.style.display = '';
      o.fill(el, g.items[i]);
      g.map[i] = el;
    }
    if (L.lite) g.loadSoon();
  };
  /* Samsung: pictures for the cards on screen once the grid stops moving (holding a key scrolls past many rows) */
  VGrid.prototype.loadSoon = function () {
    var g = this; clearTimeout(g._lt);
    g._lt = setTimeout(function () {
      Object.keys(g.map).sort(function (a, b) { return Math.abs(b - g.idx) - Math.abs(a - g.idx); })
        .forEach(function (k) { L.card.load(g.map[k]); });
    }, g._now ? 0 : 150);
    g._now = false;
  };
  VGrid.prototype.mk = function () {
    var g = this, o = g.o, el = L.card.make(o.kind);
    el.style.width = o.w + 'px'; el._grid = g;
    el._act = function () { o.act(g.items[el._idx], el._idx, g.items); };
    if (o.long) el._long = function () { o.long(g.items[el._idx], el); };
    g.c.appendChild(el);
    return el;
  };
  VGrid.prototype.el = function (i) { if (!this.map[i]) this.draw(); return this.map[i]; };
  VGrid.prototype.go = function (i) {
    var g = this, o = g.o, rowH = o.h + o.gy, vh = g.host.clientHeight || 880;
    var rows = Math.ceil(g.items.length / o.cols), total = rows * rowH + 36;
    var y = Math.min(Math.floor(i / o.cols) * rowH, Math.max(0, total - vh));
    g.idx = i;
    if (y !== g.y) { g.y = y; g.c.style.transform = 'translate3d(0,' + (-y) + 'px,0)'; }
    g.draw();
    N.focus(g.map[i], true);
  };
  VGrid.prototype.move = function (dir) {
    var g = this, c = g.o.cols, n = g.items.length, i = g.idx, ni;
    if (L.rtl) dir = dir === K.LEFT ? K.RIGHT : dir === K.RIGHT ? K.LEFT : dir;
    if (dir === K.LEFT) { if (i % c === 0) return false; ni = i - 1; }
    else if (dir === K.RIGHT) { if (i % c === c - 1 || i + 1 >= n) return true; ni = i + 1; }
    else if (dir === K.UP) { if (i < c) return false; ni = i - c; }
    else { ni = i + c; if (ni >= n) { if (Math.floor((n - 1) / c) > Math.floor(i / c)) ni = n - 1; else return true; } }
    g.go(ni);
    return true;
  };
  VGrid.prototype.refresh = function () { for (var k in this.map) this.o.fill(this.map[k], this.items[k]); };
  L.VGrid = VGrid;

  L.GRID = {
    poster: function (cols) { return { kind: '', cols: cols, w: 212, h: 360, gx: cols === 6 ? 28 : 35, gy: 22 }; },
    wide: function () { return { kind: 'wide', cols: 5, w: 260, h: 188, gx: 30, gy: 26 }; }
  };

  /* long-press OK: channels toggle Favorites; movies and shows open the card menu */
  L.longFav = function (it, el, refill, ctx, changed) {
    if (it && it.t !== 'live' && el) { L.cardMenu(it, el, ctx, function (big) { (refill || L.card.fill)(el, it); if (changed) changed(big); }); return; }
    var on = L.fav.toggle(it);
    L.toast(L.t(on ? 'added' : 'removed'));
    if (el) (refill || L.card.fill)(el, it);
  };

  /* ---------- glass menu beside a card ---------- */
  var menuOpen = false;
  /* Apple-style: the screen dims, the held card lifts slightly above the dim, the menu springs out beside it.
     Only opacity/transform animate (no blur: it stutters on TV chips). */
  L.menu = function (anchor, title, entries) {
    if (menuOpen) return;
    var N = L.nav, app = document.getElementById('app');
    var shade = h('div', 'cm-shade'), panel = h('div', 'cmenu glass'), ov = h('div', 'cmenu-ov', [shade]);
    if (title) { var tl = h('div', 'cm-title', title); tl.dir = 'auto'; panel.appendChild(tl); }
    entries.forEach(function (e) {
      if (e.sep) { panel.appendChild(h('div', 'cm-sep')); return; }
      var lab = h('span', '', e.label); lab.dir = 'auto';
      var it = h('div', 'cm-item f' + (e.on ? ' on' : ''), [L.icon(e.icon || 'plus'), lab]);
      it._act = function () { close(); e.fn(); };
      panel.appendChild(it);
    });
    var ar = app.getBoundingClientRect(), r = anchor.getBoundingClientRect(), sc = L.scale || 1;
    var x0 = (r.left - ar.left) / sc, x1 = (r.right - ar.left) / sc, y0 = (r.top - ar.top) / sc, vw = (r.right - r.left) / sc, vh = (r.bottom - r.top) / sc;

    /* a copy of the card sits above the dim, at exactly the same spot, then grows a little */
    var lift = anchor.cloneNode(true), w0 = anchor.offsetWidth || vw, h0 = anchor.offsetHeight || vh, s0 = vw / w0;
    lift.classList.remove('f'); lift.classList.add('focus', 'cm-lift');
    lift.style.left = Math.round(x0 + (vw - w0) / 2) + 'px'; lift.style.top = Math.round(y0 + (vh - h0) / 2) + 'px';
    lift.style.width = w0 + 'px'; lift.style.transform = 'scale(' + s0 + ')';
    ov.appendChild(lift); ov.appendChild(panel);

    function close() {
      if (!menuOpen) return; menuOpen = false;
      ov.classList.remove('on'); lift.style.transform = 'scale(' + s0 + ')';
      setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 220);
      N.pop();
    }
    menuOpen = true;
    app.appendChild(ov);
    /* beside the card: right side, or left when there's no room (mirrored in Arabic) */
    var w = panel.offsetWidth, hgt = panel.offsetHeight, gap = 40;
    var right = x1 + gap + w <= 1890, left = x0 - gap - w >= 30;
    var onLeft = L.rtl ? left : !right;
    var x = onLeft ? x0 - gap - w : x1 + gap;
    var y = Math.max(40, Math.min(1080 - hgt - 40, y0));
    panel.style.left = Math.round(x) + 'px'; panel.style.top = Math.round(y) + 'px';
    panel.style.transformOrigin = (onLeft ? '100% ' : '0 ') + Math.max(0, Math.min(hgt, y0 + vh / 2 - y)) + 'px';
    N.push({ root: panel, onBack: close });
    N.focus(panel.querySelector('.f'));
    void ov.offsetWidth; /* start the animation from the first frame */
    ov.classList.add('on'); lift.style.transform = 'scale(' + (s0 * 1.07) + ')';
    return close;
  };

  /* name a new list */
  L.ask = function (title, ph, ok) {
    var N = L.nav, app = document.getElementById('app');
    var inp = h('input', 'inp f'); inp.placeholder = ph; inp.type = 'text'; inp.autocomplete = 'off'; inp.spellcheck = false; inp.dir = 'auto';
    inp._act = function () { inp.focus(); };
    var go = h('div', 'btn f', L.t('m_create')), no = h('div', 'btn f', L.t('m_cancel'));
    var box = h('div', 'cask glass fg', [h('div', 'cm-title', title), inp, h('div', 'btns', [go, no])]), ov = h('div', 'cmenu-ov', [h('div', 'cm-shade'), box]);
    function close() { ov.classList.remove('on'); setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 220); N.pop(); }
    go._act = function () { var v = inp.value.trim(); if (!v) { N.focus(inp); inp.focus(); return; } close(); ok(v); };
    no._act = close;
    inp.addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); go._act(); } });
    app.appendChild(ov); void ov.offsetWidth; ov.classList.add('on');
    N.push({ root: box, onBack: close });
    N.focus(inp); setTimeout(function () { inp.focus(); }, 50);
  };

  /* the menu for a movie / show / episode card. ctx: 'cw' (Continue Watching row) or {ep, play} for episodes */
  L.cardMenu = function (it, el, ctx, after) {
    var t = L.t, E = [];
    after = after || function () { };
    if (ctx && ctx.ep) {
      E.push({ label: t('m_from_start'), icon: 'back', fn: function () { ctx.play(0); } });
      L.menu(el, ctx.title || '', E); return;
    }
    var fav = L.fav.has(it);
    E.push({ label: t(fav ? 'm_rm_fav' : 'm_add_fav'), icon: fav ? 'check' : 'star', on: fav, fn: function () { L.fav.toggle(it); L.toast(t(fav ? 'removed' : 'added')); after(); } });
    L.lists.all().slice(0, 3).forEach(function (l) {
      var on = L.lists.has(l.id, it);
      E.push({ label: (on ? t('m_in') : t('m_add_to')) + l.name, icon: on ? 'check' : 'list', on: on, fn: function () {
        var now = L.lists.toggle(l.id, it); L.toast(t(now ? 'm_added_to' : 'm_removed_from') + l.name); after();
      } });
    });
    E.push({ label: t('m_new_list'), icon: 'plus', fn: function () {
      L.ask(t('m_new_list').replace('…', ''), t('m_list_name'), function (name) {
        var l = L.lists.create(name); L.lists.toggle(l.id, it); L.toast(t('m_created') + name); after();
      });
    } });
    if (ctx === 'cw') {
      E.push({ sep: 1 });
      E.push({ label: t('m_rm_cw'), icon: 'close', fn: function () { L.prog.del(L.key(it)); L.toast(t('m_rm_cw_done')); after(true); } });
    }
    L.menu(el, it.n, E);
  };

  /* horizontal row of cards (home / detail) */
  L.row = function (title, items, o) {
    o = o || {};
    var hs = h('div', 'hs fg'), row = h('div', 'row', [title ? h('h2', '', title) : null, h('div', 'rvp', hs)]);
    items.forEach(function (it, i) {
      var el = L.card.make(o.kind || (it.t === 'live' ? 'wide' : ''));
      el._lazy = L.lite;
      (o.fill || L.card.fill)(el, it, o.opt);
      el._act = function () { (o.act || L.open)(it, items, i); };
      if (!o.noLong) el._long = function () { L.longFav(it, el, function () { (o.fill || L.card.fill)(el, it, o.opt); }, o.ctx, o.changed); };
      hs.appendChild(el);
    });
    if (L.lite) {
      /* Samsung: load the posters in view plus a few ahead; reveal() asks for more as the row slides */
      var stride = o.kind === 'wide' || (items[0] && items[0].t === 'live') ? 290 : 240;
      hs._lazy = function () {
        var k = hs.childNodes, a = Math.max(0, Math.floor((hs._x || 0) / stride) - 1), b = a + Math.ceil(1920 / stride) + 3;
        for (var i = a; i < b && i < k.length; i++) L.card.load(k[i]);
      };
      if (!o.wait) setTimeout(hs._lazy, 0);
    }
    row._hs = hs;
    return row;
  };
})();
