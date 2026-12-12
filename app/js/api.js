/* Data layer: Xtream Codes API, M3U playlists, and a demo provider.
   Items are kept tiny: {t:'live'|'vod'|'series', id, n:name, i:image, c:category, a:added, e:ext, u:url} */
(function () {
  'use strict';
  var L = window.L;
  var enc = encodeURIComponent;

  function req(url, asText, ms) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms || 30000);
    return fetch(url, { signal: c.signal }).then(function (r) {
      if (!r.ok) throw new Error('Server error (HTTP ' + r.status + ')');
      return asText ? r.text() : r.json();
    }).then(function (v) { clearTimeout(t); return v; }, function (e) {
      clearTimeout(t);
      if (e.name === 'AbortError') throw new Error('Server timed out');
      if (e.name === 'TypeError') throw new Error('Cannot reach server');
      if (e.name === 'SyntaxError') throw new Error('Unexpected reply from server');
      throw e;
    });
  }
  function arr(v) { return Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.keys(v).map(function (k) { return v[k]; }) : []); }
  function b64(s) { try { return decodeURIComponent(escape(atob(s))); } catch (e) { return s || ''; } }

  /* ---------------- Xtream Codes ---------------- */
  function Xtream(p) {
    this.base = p.url; this.u = p.user; this.p = p.pass;
    this.api = p.url + '/player_api.php?username=' + enc(p.user) + '&password=' + enc(p.pass);
  }
  Xtream.prototype = {
    login: function () {
      return req(this.api, false, 20000).then(function (d) {
        if (!d || !d.user_info || String(d.user_info.auth) === '0') throw new Error('Wrong username or password');
        if (d.user_info.status && d.user_info.status !== 'Active') throw new Error('Account is ' + d.user_info.status);
        return d.user_info;
      });
    },
    cats: function (t) {
      var a = { live: 'get_live_categories', vod: 'get_vod_categories', series: 'get_series_categories' }[t];
      return req(this.api + '&action=' + a).then(function (d) {
        return arr(d).map(function (c) { return { id: String(c.category_id), name: c.category_name || '' }; });
      });
    },
    list: function (t, cat) {
      var a = { live: 'get_live_streams', vod: 'get_vod_streams', series: 'get_series' }[t];
      return req(this.api + '&action=' + a + (cat ? '&category_id=' + enc(cat) : ''), false, 90000).then(function (d) {
        d = arr(d); var out = new Array(d.length), s;
        for (var i = 0; i < d.length; i++) {
          s = d[i];
          if (t === 'live') out[i] = { t: t, id: s.stream_id, n: s.name || '', i: s.stream_icon || '', c: String(s.category_id) };
          else if (t === 'vod') out[i] = { t: t, id: s.stream_id, n: s.name || '', i: s.stream_icon || '', c: String(s.category_id), a: +s.added || 0, e: s.container_extension || 'mp4' };
          else out[i] = { t: t, id: s.series_id, n: s.name || '', i: s.cover || '', c: String(s.category_id), a: +s.last_modified || 0 };
        }
        return out;
      });
    },
    info: function (it) {
      if (it.t === 'vod') return req(this.api + '&action=get_vod_info&vod_id=' + enc(it.id)).then(function (d) {
        var o = meta(d && d.info);
        if (d && d.movie_data && d.movie_data.container_extension) it.e = d.movie_data.container_extension;
        return o;
      });
      return req(this.api + '&action=get_series_info&series_id=' + enc(it.id)).then(function (d) {
        var o = meta(d && d.info), eps = (d && d.episodes) || {};
        o.seasons = [];
        Object.keys(eps).sort(function (a, b) { return a - b; }).forEach(function (k) {
          var list = arr(eps[k]); if (!list.length) return;
          o.seasons.push({
            s: +list[0].season || +k || 1,
            eps: list.map(function (e, i) {
              var inf = e.info && !Array.isArray(e.info) ? e.info : {};
              return { id: e.id, s: +e.season || +k || 1, e: +e.episode_num || i + 1, n: e.title || '', ext: e.container_extension || 'mp4', img: inf.movie_image || '' };
            })
          });
        });
        return o;
      });
    },
    url: function (it, ep, fmt) {
      var b = this.base + '/', cr = '/' + enc(this.u) + '/' + enc(this.p) + '/';
      if (ep) return b + 'series' + cr + ep.id + '.' + ep.ext;
      if (it.t === 'live') return b + 'live' + cr + it.id + '.' + (fmt || 'm3u8');
      return b + 'movie' + cr + it.id + '.' + (it.e || 'mp4');
    },
    epg: function (it) {
      return req(this.api + '&action=get_short_epg&stream_id=' + enc(it.id) + '&limit=2', false, 8000).then(function (d) {
        return arr(d && d.epg_listings).map(function (e) { return b64(e.title); });
      });
    }
  };
  function meta(i) {
    i = i && !Array.isArray(i) ? i : {};
    var bd = Array.isArray(i.backdrop_path) ? i.backdrop_path[0] : i.backdrop_path;
    var dur = i.duration || '';
    return {
      plot: i.plot || i.description || '', bd: bd || '', poster: i.movie_image || i.cover_big || i.cover || '',
      year: String(i.releasedate || i.releaseDate || i.release_date || '').slice(0, 4),
      dur: dur, genre: i.genre || '', cast: i.cast || '', rating: i.rating && +i.rating ? String(Math.round(+i.rating * 10) / 10) : '',
      tmdb: i.tmdb_id || i.tmdb || '', trailer: ytId(i.youtube_trailer), country: i.country || ''
    };
  }

  function ytId(v) {
    v = String(v || '').trim(); if (!v) return '';
    var m = v.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/); if (m) return m[1];
    return /^[\w-]{11}$/.test(v) ? v : '';
  }

  /* ---------------- TMDB enrichment (optional) ---------------- */
  var TM = L.tmdb = {};
  TM.key = function () { return (window.LUMEN_CFG && window.LUMEN_CFG.tmdb) || L.store.get('tmdb', ''); };
  TM.clean = function (name) {
    var y = (name.match(/[(\[\s](19\d\d|20\d\d)[)\]]?\s*$/) || name.match(/\((19\d\d|20\d\d)\)/) || [])[1] || '';
    var q = name.replace(/^\s*[A-Za-z]{2,4}\s*[|:]\s*|^\s*[A-Z]{2,4}\s+-\s+/, '')
      .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
      .replace(/\b(4k|uhd|fhd|hd|sd|1080p|720p|2160p|hevc|h265|x264|x265|multi[- ]?subs?|dubbed|subbed|bluray|web-?dl)\b/gi, ' ')
      .replace(/\s(19\d\d|20\d\d)\s*$/, ' ').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
    return { q: q || name, y: y };
  };
  function tm(path, q) { return req('https://api.themoviedb.org/3' + path + '?api_key=' + enc(TM.key()) + (q || ''), false, 8000); }
  /* ---- TMDB lists (trending, top rated, genres...) shown only where the title exists on the IPTV server ---- */
  var LIST_TTL = 24 * 3600 * 1000;
  TM.norm = function (name) { return TM.clean(String(name || '')).q.toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, ''); };
  function index(t) {
    var f = D.full[t]; if (!f) return {};
    if (f.ix) return f.ix;
    var ix = {}, k;
    for (var i = 0; i < f.items.length; i++) { k = TM.norm(f.items[i].n); if (k) (ix[k] || (ix[k] = [])).push(f.items[i]); }
    return (f.ix = ix);
  }
  TM.cats = function (t) {
    var type = t === 'vod' ? 'movie' : 'tv', lang = L.lang === 'ar' ? 'ar' : 'en-US';
    var fixed = (t === 'vod' ? ['trending', 'popular', 'top_rated', 'now_playing'] : ['trending', 'popular', 'top_rated', 'on_the_air'])
      .map(function (id) { return { id: id, name: L.t('tm_' + id) }; });
    return memo('tg' + t + lang, function () {
      return tm('/genre/' + type + '/list', '&language=' + lang).then(function (d) {
        return fixed.concat(((d && d.genres) || []).map(function (g) { return { id: 'g' + g.id, name: g.name }; }));
      }, function () { return fixed; });
    });
  };
  TM.list = function (t, id) {
    var type = t === 'vod' ? 'movie' : 'tv', path = '/' + type + '/' + id, q = '', pages = 10;
    if (id === 'trending') path = '/trending/' + type + '/week';
    else if (id.charAt(0) === 'g') { path = '/discover/' + type; q = '&with_genres=' + id.slice(1) + '&sort_by=popularity.desc&vote_count.gte=40'; pages = 15; }
    var key = 'tml:' + t + ':' + id;
    var raw = L.cache.get(key).then(function (c) {
      if (c && c.v && Date.now() - c.ts < LIST_TTL) return c.v;
      var reqs = [];
      for (var p = 1; p <= pages; p++) reqs.push(tm(path, q + '&language=en-US&page=' + p).then(function (d) { return (d && d.results) || []; }, function () { return []; }));
      return Promise.all(reqs).then(function (all) {
        var out = [];
        all.forEach(function (r) { r.forEach(function (x) { out.push({ id: x.id, n: x.title || x.name || '', o: x.original_title || x.original_name || '', y: String(x.release_date || x.first_air_date || '').slice(0, 4), p: x.poster_path || '' }); }); });
        if (out.length) L.cache.set(key, out);
        return out;
      });
    });
    return Promise.all([raw, D.all(t)]).then(function (r) { return match(t, r[0]); });
  };
  /* TMDB results → copies of the matching IPTV titles (with TMDB poster); titles the server lacks are dropped */
  function match(t, list, skip) {
      var ix = index(t), seen = {}, out = [];
      if (skip) seen[skip] = 1;
      list.forEach(function (x) {
        var names = [x.n, x.o];
        for (var j = 0; j < names.length; j++) {
          var c = ix[TM.norm(names[j])]; if (!c) continue;
          var pick = c.filter(function (it) { var y = TM.clean(it.n).y; return y && y === x.y; })[0] || c[0], k = L.key(pick);
          if (!seen[k]) {
            seen[k] = 1;
            var copy = {}; for (var f in pick) copy[f] = pick[f];
            copy.tmid = x.id; if (x.p) copy.i = 'https://image.tmdb.org/t/p/w342' + x.p;
            out.push(copy);
          }
          break;
        }
      });
      return out;
  }
  function slimRes(d) {
    return ((d && d.results) || []).map(function (x) { return { id: x.id, n: x.title || x.name || '', o: x.original_title || x.original_name || '', y: String(x.release_date || x.first_air_date || '').slice(0, 4), p: x.poster_path || '' }; });
  }
  TM.test = function (key) { return req('https://api.themoviedb.org/3/configuration?api_key=' + enc(key), false, 8000); };
  TM.fetch = function (it, inf) {
    var type = it.t === 'vod' ? 'movie' : 'tv', lang = L.lang === 'ar' ? 'ar' : 'en-US', c = TM.clean(it.n);
    function search(withYear) {
      var q = '&query=' + enc(c.q) + '&language=' + lang + (withYear && c.y ? '&' + (type === 'movie' ? 'year' : 'first_air_date_year') + '=' + c.y : '');
      return tm('/search/' + type, q).then(function (d) {
        var r = d && d.results && d.results[0];
        if (r) return r.id;
        if (withYear && c.y) return search(false);
        return null;
      });
    }
    var idp = it.tmid ? Promise.resolve(it.tmid) : inf && inf.tmid ? Promise.resolve(inf.tmid) : inf && inf.tmdb && /^\d+$/.test(String(inf.tmdb)) ? Promise.resolve(inf.tmdb) : search(true);
    if (inf && inf.idOnly) return idp;
    return idp.then(function (id) {
      if (!id) return { none: 1 };
      return tm('/' + type + '/' + id, '&language=' + lang + '&append_to_response=videos,credits&include_video_language=' + (lang === 'ar' ? 'ar,en,null' : 'en,null')).then(function (d) {
        var vids = (d.videos && d.videos.results || []).filter(function (v) { return v.site === 'YouTube'; });
        var tr = vids.filter(function (v) { return v.type === 'Trailer'; })[0] || vids[0];
        var rt = d.runtime || (d.episode_run_time && d.episode_run_time[0]) || 0;
        var o = {
          plot: d.overview || '', poster: d.poster_path ? 'https://image.tmdb.org/t/p/w500' + d.poster_path : '',
          bd: d.backdrop_path ? 'https://image.tmdb.org/t/p/w1280' + d.backdrop_path : '',
          year: String(d.release_date || d.first_air_date || '').slice(0, 4), rating: d.vote_average ? String(Math.round(d.vote_average * 10) / 10) : '',
          genre: (d.genres || []).slice(0, 3).map(function (g) { return g.name; }).join(', '),
          cast: ((d.credits && d.credits.cast) || []).slice(0, 5).map(function (p) { return p.name; }).join(', '),
          dur: rt ? (rt >= 60 ? Math.floor(rt / 60) + 'h ' : '') + (rt % 60) + 'm' : '', trailer: tr ? tr.key : '', tmid: id,
          cc: ((d.production_countries || []).map(function (c) { return c.iso_3166_1; }).concat(d.origin_country || [])).filter(function (c, i, a) { return c && a.indexOf(c) === i; }).slice(0, 2)
        };
        if (o.plot || lang !== 'ar') return o;
        return tm('/' + type + '/' + id, '&language=en-US').then(function (e) { o.plot = (e && e.overview) || ''; return o; }, function () { return o; });
      });
    });
  };
  /* "More Like This". TMDB's own recommendations are weak, so Lumen scores candidates itself:
     same collection (sequels) > same director > titles sharing several theme keywords > TMDB recommendations/similar,
     plus shared genres and a small bonus for well-rated titles. At most 6 from the same director, so the
     row stays varied. Only titles on the IPTV server are shown. Cached a week per title.
     (If this turns out not good enough, Trakt's "related" API is the planned alternative.) */
  TM.similar = function (it, inf) {
    if (!TM.key() || (it.t !== 'vod' && it.t !== 'series')) return Promise.resolve([]);
    var t = it.t, type = t === 'vod' ? 'movie' : 'tv';
    var q = {}; for (var f in (inf || {})) q[f] = inf[f]; q.idOnly = 1;
    function none() { return []; }
    return TM.fetch(it, q).then(function (id) {
      if (!id) return [];
      var key = 'tms4:' + type + ':' + id;
      var raw = L.cache.get(key).then(function (c) {
        if (c && c.v && Date.now() - c.ts < 7 * 24 * 3600 * 1000) return c.v;
        return tm('/' + type + '/' + id, '&language=en-US&append_to_response=keywords,credits,recommendations,similar').then(function (d) {
          var genres = {}, cand = {}, order = [];
          (d.genres || []).forEach(function (g) { genres[g.id] = 1; });
          var kws = ((d.keywords && (d.keywords.keywords || d.keywords.results)) || []).map(function (k) { return k.id; });
          function add(list, pts, tag) {
            (list || []).forEach(function (x) {
              if (!x || x.id === d.id || x.adult) return;
              var c = cand[x.id];
              if (!c) { c = cand[x.id] = { x: x, s: 0, tags: {} }; order.push(c); }
              if (!c.tags[tag]) { c.tags[tag] = 1; c.s += pts; }
            });
          }
          /* one query per theme keyword: titles sharing several themes add up */
          add(d.recommendations && d.recommendations.results, 3, 'rec');
          add(d.similar && d.similar.results, 1.5, 'sim');
          var more = [];
          if (d.belongs_to_collection) more.push(tm('/collection/' + d.belongs_to_collection.id, '&language=en-US').then(function (c) { add(c && c.parts, 20, 'col'); }, none));
          var makers = type === 'movie'
            ? ((d.credits && d.credits.crew) || []).filter(function (c) { return c.job === 'Director'; }).slice(0, 1)
            : (d.created_by || []).slice(0, 1);
          makers.forEach(function (p) {
            more.push(tm('/person/' + p.id + '/' + type + '_credits', '&language=en-US').then(function (cr) {
              var mine = ((cr && cr.crew) || []).filter(function (c) { return type === 'tv' || c.job === 'Director'; });
              mine.sort(function (a, b) { return (b.vote_count || 0) - (a.vote_count || 0); });
              add(mine.slice(0, 6), 5, 'dir');
            }, none));
          });
          kws.slice(0, 8).forEach(function (k) {
            more.push(tm('/discover/' + type, '&language=en-US&sort_by=vote_count.desc&with_keywords=' + k).then(function (r) { add(r && r.results, 2.5, 'kw' + k); }, none));
          });
          var anim = !!genres[16], lang = d.original_language;
          return Promise.all(more).then(function () {
            order.forEach(function (c) {
              var x = c.x, gs = x.genre_ids || (x.genres || []).map(function (g) { return g.id; }), shared = 0;
              gs.forEach(function (g) { if (genres[g]) shared++; });
              c.s += shared ? shared * 1.5 : -1.5;
              if (!anim && gs.indexOf(16) >= 0) c.s -= 6;                      /* no anime for live-action */
              if (lang === 'en' && x.original_language && x.original_language !== 'en') c.s -= 2;
              c.s += Math.min(2.5, (x.vote_average || 0) / 4);
              if ((x.vote_count || 0) < 150 && !c.tags.col) c.s -= 3;
            });
            order.sort(function (a, b) { return b.s - a.s; });
            var out = slimRes({ results: order.slice(0, 120).map(function (c) { return c.x; }) });
            if (out.length) L.cache.set(key, out);
            return out;
          });
        });
      });
      return Promise.all([raw, D.all(t)]).then(function (r) { return match(t, r[0], L.key(it)).slice(0, 24); });
    }).catch(function () { return []; });
  };
  /* cached per title; anything TMDB lacks stays as the IPTV server gave it */
  TM.enrich = function (it, inf) {
    if (!TM.key() || (it.t !== 'vod' && it.t !== 'series')) return Promise.resolve(inf);
    var k = D.pid + 'tmdb2:' + L.lang + ':' + L.key(it);
    return L.cache.get(k).then(function (c) {
      if (c && c.v) return c.v;
      return TM.fetch(it, inf).then(function (o) { L.cache.set(k, o); return o; });
    }).then(function (o) {
      if (o && !o.none) for (var f in o) if (o[f]) inf[f] = o[f];
      inf.tm = !!(o && !o.none);
      return inf;
    }).catch(function () { return inf; });
  };

  /* ---------------- M3U playlist ---------------- */
  /* the playlist address is kept as .src: a .url property would hide url(), the stream-address method below */
  function M3U(p) { this.src = p.url; }
  M3U.prototype = {
    login: function () { return this.load().then(function (d) { if (!d.live.length && !d.vod.length && !d.series.length) throw new Error('Playlist is empty or not M3U'); }); },
    load: function () {
      var me = this;
      if (!me._p) me._p = req(me.src, true, 120000).then(parseM3U);
      me._p.catch(function () { me._p = null; });
      return me._p;
    },
    cats: function (t) { return this.load().then(function (d) { return d.cats[t]; }); },
    list: function (t, cat) { return this.load().then(function (d) { return cat ? d[t].filter(function (x) { return x.c === cat; }) : d[t]; }); },
    info: function (it) {
      var o = meta(null);
      if (it.t === 'series') {
        var by = {}; o.seasons = [];
        (it.eps || []).forEach(function (e) { (by[e.s] || (by[e.s] = [])).push(e); });
        Object.keys(by).sort(function (a, b) { return a - b; }).forEach(function (k) {
          o.seasons.push({ s: +k, eps: by[k].sort(function (a, b) { return a.e - b.e; }) });
        });
      }
      return Promise.resolve(o);
    },
    url: function (it, ep) { return ep ? ep.u : it.u; },
    epg: function () { return Promise.resolve([]); }
  };
  function parseM3U(text) {
    var d = { live: [], vod: [], series: [], cats: { live: [], vod: [], series: [] } };
    var seen = { live: {}, vod: {}, series: {} }, shows = {}, pos = 0, n = 0, inf = null, line, end;
    var reA = /([\w-]+)="([^"]*)"/g, reEp = /^(.*?)[\s._-]*S(\d{1,2})[\s._-]*E(\d{1,3})/i;
    while (pos < text.length) {
      end = text.indexOf('\n', pos); if (end < 0) end = text.length;
      line = text.slice(pos, end).trim(); pos = end + 1;
      if (!line) continue;
      if (line.charCodeAt(0) === 35) { if (line.lastIndexOf('#EXTINF', 0) === 0) inf = line; continue; }
      if (!inf) continue;
      var at = {}, m; reA.lastIndex = 0;
      while ((m = reA.exec(inf))) at[m[1]] = m[2];
      var name = inf.slice(inf.lastIndexOf(',') + 1).trim() || at['tvg-name'] || 'Untitled';
      var grp = at['group-title'] || 'Other', logo = at['tvg-logo'] || '', u = line, t, ep;
      inf = null;
      var path = u.split('?')[0];
      if (/\/series\//i.test(path) || ((ep = reEp.exec(name)) && /\.(mp4|mkv|avi|mov)$/i.test(path))) t = 'series';
      else if (/\/movie\//i.test(path) || /\.(mp4|mkv|avi|mov|wmv|flv)$/i.test(path)) t = 'vod';
      else t = 'live';
      if (!seen[t][grp]) { seen[t][grp] = 1; d.cats[t].push({ id: grp, name: grp }); }
      if (t === 'series') {
        ep = ep || reEp.exec(name);
        var show = ep ? (ep[1].trim() || name) : name, key = grp + '|' + show, sh = shows[key];
        if (!sh) { sh = shows[key] = { t: t, id: 's' + (++n), n: show, i: logo, c: grp, a: 0, eps: [] }; d.series.push(sh); }
        sh.eps.push({ id: ++n, s: ep ? +ep[2] : 1, e: ep ? +ep[3] : sh.eps.length + 1, n: '', u: u });
      } else d[t].push({ t: t, id: ++n, n: name, i: logo, c: grp, a: 0, u: u });
    }
    return d;
  }

  /* ---------------- Demo ---------------- */
  var HLS = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
  var MP4 = 'https://archive.org/download/BigBuckBunny_124/Content/big_buck_bunny_720p_surround.mp4';
  function Demo() {
    var A = ['Silent', 'Last', 'Blue', 'Broken', 'Golden', 'Hidden', 'Northern', 'Paper', 'Electric', 'Midnight', 'Crimson', 'Glass', 'Distant', 'Wild', 'Iron'];
    var B = ['Horizon', 'River', 'Kingdom', 'Signal', 'Garden', 'Harbor', 'Empire', 'Echo', 'Station', 'Orbit', 'Summer', 'Frontier', 'Letters', 'Tide', 'Mirage'];
    var g = { live: ['News', 'Sports', 'Kids', 'Documentary', 'Music', 'Entertainment'], vod: ['Action', 'Comedy', 'Drama', 'Sci-Fi', 'Family', 'Thriller', 'Animation'], series: ['Drama', 'Crime', 'Comedy', 'Sci-Fi', 'Reality'] };
    var d = this.d = { live: [], vod: [], series: [] }, i;
    this.c = {};
    for (var t in g) this.c[t] = g[t].map(function (x, j) { return { id: String(j + 1), name: x }; });
    for (i = 0; i < 120; i++) d.live.push({ t: 'live', id: i + 1, n: g.live[i % 6] + ' ' + (Math.floor(i / 6) + 1) + ' HD', i: '', c: String(i % 6 + 1) });
    for (i = 0; i < 3000; i++) d.vod.push({ t: 'vod', id: i + 1, n: A[i % 15] + ' ' + B[(i * 7 + Math.floor(i / 15)) % 15] + (i >= 225 ? ' ' + (Math.floor(i / 225) + 1) : ''), i: 'https://picsum.photos/seed/v' + i + '/318/477', c: String(i % 7 + 1), a: 3000 - i, e: 'mp4' });
    for (i = 0; i < 400; i++) d.series.push({ t: 'series', id: i + 1, n: 'The ' + B[i % 15] + ' ' + A[(i * 4 + Math.floor(i / 15)) % 15], i: 'https://picsum.photos/seed/s' + i + '/318/477', c: String(i % 5 + 1), a: 400 - i });
  }
  Demo.prototype = {
    login: function () { return Promise.resolve(); },
    cats: function (t) { return Promise.resolve(this.c[t]); },
    list: function (t, cat) { var l = this.d[t]; return Promise.resolve(cat ? l.filter(function (x) { return x.c === cat; }) : l); },
    info: function (it) {
      var o = { plot: 'A sample title so you can try the interface. Connect your own provider in Settings to see your real library here, with artwork, descriptions and episodes.', bd: 'https://picsum.photos/seed/b' + it.t + it.id + '/1920/1080', poster: '', year: String(2015 + it.id % 11), dur: '1h 52m', genre: 'Demo', cast: '', rating: String(6 + it.id % 4), cc: [['US', 'GB', 'FR', 'JP', 'EG'][it.id % 5]] };
      if (it.t === 'series') {
        o.seasons = [1, 2, 3].map(function (s) {
          var eps = []; for (var e = 1; e <= 8; e++) eps.push({ id: it.id * 1000 + s * 100 + e, s: s, e: e, n: 'Chapter ' + e, ext: 'mp4', img: 'https://picsum.photos/seed/e' + it.id + s + e + '/520/292' });
          return { s: s, eps: eps };
        });
      }
      return Promise.resolve(o);
    },
    url: function (it, ep) { return !ep && it.t === 'live' ? HLS : MP4; },
    epg: function () { return Promise.resolve(['Morning Show', 'World Report']); }
  };

  /* ---------------- cached facade ---------------- */
  var TTL = 12 * 3600 * 1000;
  var D = L.data = {};
  D.init = function (p) {
    D.profile = p; D.pid = L.hue(JSON.stringify(p)) + ':' + (p.url || 'demo').length + ':';
    D.prov = p.type === 'xtream' ? new Xtream(p) : p.type === 'm3u' ? new M3U(p) : new Demo();
    D.mem = {}; D.full = {};
  };
  function memo(key, fn) {
    if (!D.mem[key]) { D.mem[key] = fn(); D.mem[key].catch(function () { delete D.mem[key]; }); }
    return D.mem[key];
  }
  /* stale-while-revalidate: serve the cache at once, refresh in the background */
  function cached(key, fetcher) {
    if (D.profile.type === 'demo') return fetcher();
    var k = D.pid + key;
    return L.cache.get(k).then(function (c) {
      if (c && c.v && c.v.length) {
        if (Date.now() - c.ts > TTL) fetcher().then(function (v) { if (v && v.length) L.cache.set(k, v); }).catch(function () { });
        return c.v;
      }
      return fetcher().then(function (v) { L.cache.set(k, v); return v; });
    });
  }
  D.cats = function (t) { return memo('c' + t, function () { return cached('cats:' + t, function () { return D.prov.cats(t); }); }); };
  D.all = function (t) {
    return memo('a' + t, function () {
      return cached('all:' + t, function () { return D.prov.list(t, null); }).then(function (items) {
        if (t !== 'live') items.sort(function (a, b) { return (b.a || 0) - (a.a || 0); });
        var by = {}, c;
        for (var i = 0; i < items.length; i++) { c = items[i].c; (by[c] || (by[c] = [])).push(items[i]); }
        D.full[t] = { items: items, by: by };
        return items;
      });
    });
  };
  D.list = function (t, cat) {
    if (!cat) return D.all(t);
    if (D.full[t]) return Promise.resolve(D.full[t].by[cat] || []);
    return memo('l' + t + cat, function () {
      return D.prov.list(t, cat).then(function (items) {
        if (t !== 'live') items.sort(function (a, b) { return (b.a || 0) - (a.a || 0); });
        return items;
      });
    });
  };
  D.info = function (it) {
    return memo('i' + L.key(it), function () {
      return D.prov.info(it).catch(function (e) { if (TM.key()) return meta(null); throw e; }).then(function (inf) { return TM.enrich(it, inf); });
    });
  };
  /* The same movie or series offered more than once (4K, Full HD, HD...): every copy on the server whose
     title matches once quality tags and the year are removed. Different years (remakes) are kept apart. */
  var QRANK = { '4K': 0, 'Full HD': 1, 'HD': 2, 'SD': 3 };
  function quality(n, cat) {
    var s = n + ' ' + (cat || ''), q = '';
    if (/\b(4k|uhd|2160p?)\b/i.test(s)) q = '4K';
    else if (/\b(fhd|1080p?|full ?hd)\b/i.test(s)) q = 'Full HD';
    else if (/\b(hd|720p?)\b/i.test(s)) q = 'HD';
    else if (/\b(sd|480p?)\b/i.test(s)) q = 'SD';
    if (q && /\b(hevc|h\.?265|x265)\b/i.test(n)) q += ' HEVC';
    return q;
  }
  D.versions = function (it) {
    if (it.t !== 'vod' && it.t !== 'series') return Promise.resolve([]);
    return Promise.all([D.all(it.t), D.cats(it.t).catch(function () { return []; })]).then(function (r) {
      var cats = {}, y = TM.clean(it.n).y;
      (r[1] || []).forEach(function (c) { cats[c.id] = c.name; });
      var list = (index(it.t)[TM.norm(it.n)] || []).filter(function (x) { var y2 = TM.clean(x.n).y; return !(y && y2 && y !== y2); });
      if (list.length < 2) return [];
      var out = list.map(function (x) { return { item: x, q: quality(x.n, cats[x.c]), cat: cats[x.c] || '' }; });
      out.forEach(function (o) { o.label = o.q || L.t('q_std'); });
      out.forEach(function (o) { if (out.filter(function (p) { return p.label === o.label; }).length > 1 && o.cat && o.label !== o.cat) o.label += ' · ' + o.cat; });
      function rank(o) { var k = o.q.replace(/ HEVC$/, ''); return k in QRANK ? QRANK[k] : 9; }
      return out.sort(function (a, b) { return rank(a) - rank(b); });
    }).catch(function () { return []; });
  };
  /* "For You" on the home page: titles like the ones you watched lately (and My List), only those on the server.
     Built from up to 4 recent titles with the same picks as "More Like This", one title at a time in the
     background so the TV stays responsive, and kept for 12 hours. */
  var FY_TTL = 12 * 3600 * 1000;
  D.forYou = function () {
    var seeds = [], have = {}, watched = L.prog.all();
    L.prog.list().concat(L.fav.list(false)).forEach(function (it) {
      if (it && (it.t === 'vod' || it.t === 'series') && !have[L.key(it)] && seeds.length < 4) { have[L.key(it)] = 1; seeds.push(it); }
    });
    if (!seeds.length) return Promise.resolve([]);
    var ck = D.pid + 'foryou:' + seeds.map(L.key).join(',');
    return L.cache.get(ck).then(function (c) {
      if (c && c.v && Date.now() - c.ts < FY_TTL) return c.v;
      var lists = [], p = Promise.resolve();
      seeds.forEach(function (sd) {
        p = p.then(function () { return D.info(sd).then(function (inf) { return TM.similar(sd, inf); }); })
          .then(function (l) { lists.push(l || []); }, function () { lists.push([]); });
      });
      return p.then(function () {
        /* no TMDB picks (no key, or nothing matched): newest titles from the same categories instead */
        if (!lists.some(function (l) { return l.length; })) lists = seeds.map(function (sd) { var f = D.full[sd.t]; return (f && f.by[sd.c]) || []; });
        var out = [], used = {}, names = {}, i, j;
        for (i = 0; out.length < 24 && i < 40; i++) for (j = 0; j < lists.length && out.length < 24; j++) {
          var x = lists[j][i]; if (!x) continue;
          var k = L.key(x), n = TM.norm(x.n);
          if (have[k] || watched[k] || used[k] || names[n]) continue;   /* skip what you watched and other copies of the same title */
          used[k] = 1; names[n] = 1; out.push(x);
        }
        L.cache.set(ck, out);
        return out;
      });
    }).catch(function () { return []; });
  };
  D.forgetInfo = function () { for (var k in D.mem) if (k.charAt(0) === 'i') delete D.mem[k]; };
  D.url = function (it, ep, fmt) { return D.prov.url(it, ep, fmt); };
  D.epg = function (it) { return D.prov.epg(it).catch(function () { return []; }); };
})();
