// nature.js
//  1. Branch page transition: four sets of leafy boughs swing in from the screen edges, a green wash
//     covers the page, the page changes underneath, and the boughs swing away again.
//  2. Sideways-scrolling sections (.hs): vertical scroll slides a pinned row of cards left.
// Everything is progressive enhancement: with JS off or reduced motion the links just navigate
// and each .hs row is a normal horizontally scrollable strip.
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function store(op, k, v) { try { return op === 'get' ? sessionStorage.getItem(k) : op === 'set' ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch (e) { return null; } }

  /* ====================== 1. LEAF TRANSITION ====================== */
  var wrap = null, panels = null, busy = false;

  function rng(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // one leaf outline, length 1 along +x
  var LEAF = null, HALF = null;
  function shapes() {
    if (LEAF) return;
    LEAF = new Path2D();
    LEAF.moveTo(0, 0); LEAF.bezierCurveTo(.2, -.36, .66, -.32, 1, 0); LEAF.bezierCurveTo(.66, .32, .2, .36, 0, 0);
    HALF = new Path2D();
    HALF.moveTo(0, 0); HALF.bezierCurveTo(.66, .32, .66, .32, 1, 0); HALF.bezierCurveTo(.66, .06, .3, .02, 0, 0);
  }
  var GREENS = ['#2c4a28', '#335a31', '#3d6838', '#487745', '#58894d', '#6c9a58', '#84ab68', '#a1be7b'];

  var LIM = 1e9, LIMR = null;                      // keeps leaf tips inside the canvas: no hard clipped edge
  function leaf(ctx, x, y, ang, len, col) {
    var sn = Math.sin(ang), lim = LIM - (LIMR ? LIMR() * 34 : 0);
    if (sn > 0.05 && y + sn * len > lim) len = (lim - y) / sn;
    if (len < 26) return;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang); ctx.scale(len, len);
    ctx.fillStyle = col; ctx.fill(LEAF);
    ctx.fillStyle = 'rgba(15,30,10,.16)'; ctx.fill(HALF);
    ctx.lineWidth = 1.1 / len; ctx.strokeStyle = 'rgba(18,34,12,.38)'; ctx.stroke(LEAF);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(.9, 0);
    ctx.strokeStyle = 'rgba(235,245,200,.26)'; ctx.stroke();
    ctx.restore();
  }

  // Paint one set of branches. Local coordinates: x runs along the screen edge (0..L), y runs inward
  // (0..D). Each branch grows from the edge toward the middle of the screen; there is no solid body,
  // so you see individual boughs, twigs and leaves.
  function stem(ctx, pts, w0, w1, u) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var i = 1; i < pts.length; i++) {
      var k = i / (pts.length - 1), w = (w0 + (w1 - w0) * k) * u;
      ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.strokeStyle = '#4a321e'; ctx.lineWidth = w; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1] - w * .2); ctx.lineTo(pts[i][0], pts[i][1] - w * .2);
      ctx.strokeStyle = 'rgba(176,138,90,.5)'; ctx.lineWidth = Math.max(.8, w * .22); ctx.stroke();
    }
  }
  function branch(ctx, r, x, y, ang, len, w0, depth, u, pick, D) {
    var segs = Math.max(5, Math.round(len / (34 * u))), seg = len / segs, curve = (r() - .5) * .16, pts = [[x, y]], i;
    for (i = 0; i < segs; i++) {
      ang += curve + (r() - .5) * .14;
      x += Math.cos(ang) * seg; y += Math.sin(ang) * seg; pts.push([x, y]);
    }
    stem(ctx, pts, w0, Math.max(1.4, w0 * .22), u);
    for (i = 2; i < pts.length; i++) {
      var p = pts[i], sd = i % 2 ? 1 : -1, k = i / pts.length;
      leaf(ctx, p[0], p[1], ang + sd * (.55 + r() * .6), (46 + r() * 34) * u * (1 - k * .25), pick(.35 + k * .6));
      if (depth > 0 && i > 2 && i < pts.length - 1 && r() < .6) {
        branch(ctx, r, p[0], p[1], ang - sd * (.5 + r() * .5), len * (.28 + r() * .22), w0 * .42, depth - 1, u, pick, D);
      }
    }
    var e = pts[pts.length - 1];
    leaf(ctx, e[0], e[1], ang + (r() - .5) * .3, (62 + r() * 30) * u, pick(.95));
  }

  function paint(cv, L, D, base, seed, u) {
    var ctx = cv.getContext('2d'), r = rng(seed), i;
    shapes();
    LIM = D - 3; LIMR = r;
    ctx.setTransform(base[0], base[1], base[2], base[3], base[4], base[5]);
    function pick(k) { return GREENS[clamp(Math.floor((k * .6 + r() * .5) * GREENS.length), 0, GREENS.length - 1)]; }
    // a thick limb running along the screen edge that the boughs grow out of
    var rail = [];
    for (var x = -30; x <= L + 30; x += 40 * u) rail.push([x, 4 * u + Math.sin(x / (110 * u)) * 5 * u]);
    stem(ctx, rail, 26, 22, u);
    // boughs, evenly spread along the edge
    var n = Math.max(3, Math.round(L / (250 * u)));
    for (i = 0; i < n; i++) {
      var bx = (i + .25 + r() * .5) * (L / n);
      branch(ctx, r, bx, 8 * u, Math.PI / 2 + (r() - .5) * .7, D * (.62 + r() * .36), 15 + r() * 5, 2, u, pick, D);
    }
  }

  function build() {
    if (wrap || reduce || !window.Path2D) return;
    var vw = root.clientWidth || innerWidth, vh = root.clientHeight || innerHeight;
    var dprc = Math.min(window.devicePixelRatio || 1, 1.35);
    dprc = Math.min(dprc, 2200 / Math.max(vw, vh));
    var u = clamp(Math.min(vw, vh) / 800, .7, 1.35);
    wrap = d.createElement('div'); wrap.className = 'leaf-wrap'; wrap.setAttribute('aria-hidden', 'true');
    var fill = d.createElement('div'); fill.className = 'leaf-fill'; wrap.appendChild(fill);

    var wide = innerWidth <= 760;
    var DV = Math.round(vh * (wide ? .74 : .76)), DH = Math.round(vw * (wide ? .8 : .76));
    var defs = [
      { c: 'leaf-t', L: vw, D: DV, w: vw, h: DV, m: function (s) { return [s, 0, 0, s, 0, 0]; }, seed: 11 },
      { c: 'leaf-b', L: vw, D: DV, w: vw, h: DV, m: function (s) { return [s, 0, 0, -s, 0, DV * s]; }, seed: 29 },
      { c: 'leaf-l', L: vh, D: DH, w: DH, h: vh, m: function (s) { return [0, s, s, 0, 0, 0]; }, seed: 47 },
      { c: 'leaf-r', L: vh, D: DH, w: DH, h: vh, m: function (s) { return [0, s, -s, 0, DH * s, 0]; }, seed: 61 }
    ];
    defs.forEach(function (df) {
      var el = d.createElement('div'); el.className = 'leaf-p ' + df.c;
      var cv = d.createElement('canvas');
      cv.width = Math.round(df.w * dprc); cv.height = Math.round(df.h * dprc);
      try { paint(cv, df.L, df.D, df.m(dprc), df.seed, u); } catch (e) { /* leave the plain green body */ }
      el.appendChild(cv); wrap.appendChild(el);
    });
    return wrap;
  }

  function mount() { if (wrap && !wrap.parentNode) d.body.appendChild(wrap); }

  function cover(done) {
    build(); if (!wrap) { done(); return; }
    mount();
    wrap.classList.remove('out', 'cover', 'anim');
    wrap.classList.add('on');
    void wrap.offsetWidth;                                  // commit the off-screen start
    requestAnimationFrame(function () {
      wrap.classList.add('anim', 'cover');
      setTimeout(done, 1500);                                // 1.05s swing + 0.21s stagger + a beat
    });
  }

  function reveal() {
    build(); if (!wrap) { root.classList.remove('leaf-hold'); return; }
    wrap.classList.add('on', 'cover');                      // start fully covered, with no transition
    mount();
    root.classList.remove('leaf-hold');
    var fontsReady = (d.fonts && d.fonts.ready) ? Promise.race([d.fonts.ready, new Promise(function (r) { setTimeout(r, 700); })]) : Promise.resolve();
    fontsReady.then(function () {
      setTimeout(function () {
        requestAnimationFrame(function () {
          wrap.classList.add('anim', 'out');
          wrap.classList.remove('cover');
          setTimeout(function () { wrap.classList.remove('on', 'anim', 'out'); }, 1450);
        });
      }, 260);
    });
  }

  function idle(fn) { if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 1500 }); else setTimeout(fn, 60); }
  function norm(p) { return p.replace(/index\.html$/, '').replace(/\/$/, ''); }
  function internalTarget(a) {
    if (!a || !a.href) return null;
    if (a.target && a.target !== '_self') return null;
    if (a.hasAttribute('download')) return null;
    var u; try { u = new URL(a.href, location.href); } catch (e) { return null; }
    if (!/^(https?|file):$/.test(u.protocol) || u.protocol !== location.protocol || u.host !== location.host) return null;
    if (norm(u.pathname) === norm(location.pathname)) return null;      // same page: let the hash scroll normally
    return u;
  }

  var LEAF_TRANSITION = false;   // page-to-page leaf transition switched off
  if (LEAF_TRANSITION && !reduce && window.Path2D) {
    d.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest('a[href]');
      var u = internalTarget(a);
      if (!u) return;
      e.preventDefault();
      if (busy) return;
      busy = true;
      store('set', 'leaf-go', '1');
      cover(function () { location.href = u.href; });
    });

    // warm up: prefetch the next page and paint the leaves just before they're needed
    var warmed = {};
    function warm(e) {
      var a = e.target.closest && e.target.closest('a[href]'), u = internalTarget(a);
      if (!u) return;
      if (!wrap) { idle(build); }
      if (!warmed[u.href] && u.protocol !== 'file:') {
        warmed[u.href] = 1;
        var l = d.createElement('link'); l.rel = 'prefetch'; l.href = u.href; d.head.appendChild(l);
      }
    }
    d.addEventListener('pointerover', warm, { passive: true });
    d.addEventListener('touchstart', warm, { passive: true });
    d.addEventListener('focusin', warm);
    

    // back/forward cache: come back to a clean page
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      busy = false; root.classList.remove('leaf-hold');
      if (wrap) wrap.classList.remove('on', 'anim', 'out', 'cover');
    });

    if (store('get', 'leaf-go')) { store('del', 'leaf-go'); reveal(); }
    else root.classList.remove('leaf-hold');
  } else {
    root.classList.remove('leaf-hold');
  }

  /* ====================== 2. SIDEWAYS SCROLL SECTIONS ====================== */
  var secs = [].slice.call(d.querySelectorAll('.hs')).map(function (sec) {
    return { sec: sec, pin: sec.querySelector('.hs-pin'), track: sec.querySelector('.hs-track'), bar: sec.querySelector('.hs-bar i'), on: false, dist: 0, p: -1, vis: false };
  }).filter(function (s) { return s.pin && s.track; });

  if (secs.length) {
    var ticking = false;
    var measure = function () {
      var vw = innerWidth, vh = innerHeight, allowed = !reduce && vw >= 900 && vh >= 540;
      secs.forEach(function (s) {
        s.on = false; s.p = -1;
        s.sec.classList.remove('hs-on'); s.sec.style.height = ''; s.track.style.transform = '';
        if (!allowed) return;
        s.sec.classList.add('hs-on');
        var dist = s.track.scrollWidth - s.track.clientWidth;
        var fits = s.track.offsetHeight + 190 <= vh;           // cards must fit on one screen to pin
        if (dist < 40 || !fits) { s.sec.classList.remove('hs-on'); return; }
        s.on = true; s.dist = dist;
        s.sec.style.height = Math.round(vh + dist * 1.05) + 'px';
      });
      update();
    };
    var update = function () {
      ticking = false;
      var vh = innerHeight;
      for (var i = 0; i < secs.length; i++) {
        var s = secs[i];
        if (!s.on || !s.vis) continue;
        var r = s.sec.getBoundingClientRect();
        var p = clamp(-r.top / Math.max(1, r.height - vh), 0, 1);
        if (Math.abs(p - s.p) < .0004) continue;
        s.p = p;
        s.track.style.transform = 'translate3d(' + (-p * s.dist).toFixed(1) + 'px,0,0)';
        if (s.bar) s.bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
      }
    };
    var onScroll = function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (ens) {
        ens.forEach(function (en) { for (var i = 0; i < secs.length; i++) if (secs[i].sec === en.target) secs[i].vis = en.isIntersecting; });
        update();
      }, { rootMargin: '200px 0px' });
      secs.forEach(function (s) { io.observe(s.sec); });
    } else secs.forEach(function (s) { s.vis = true; });
    window.addEventListener('scroll', onScroll, { passive: true });
    var rt = 0;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(measure, 160); });
    window.addEventListener('load', measure);
    if (d.fonts && d.fonts.ready) d.fonts.ready.then(measure);
    measure();

    // keyboard users: focusing a card that is off to the side scrolls the page to bring it in
    secs.forEach(function (s) {
      s.pin.addEventListener('focusin', function (e) {
        if (!s.on) return;
        var c = e.target.closest('.hs-card,.hs-lead');
        s.pin.scrollLeft = 0;
        if (!c) return;
        var k = clamp((c.offsetLeft - 48) / s.dist, 0, 1), top = s.sec.getBoundingClientRect().top + scrollY;
        scrollTo(0, top + k * (s.sec.offsetHeight - innerHeight));
      });
    });
  }
})();
