// Journey map: Hong Kong, Vancouver and Kelowna as nodes on a dot-matrix world map.
// Click a city (or its button) to zoom in and read about it; "back" returns to the whole map.
// One 2D canvas, no libraries. The land is a simplified Natural Earth coastline (land.js), fetched only when the
// map is about to be seen. The canvas is drawn on demand (camera move, hover, resize); at rest it costs nothing.
(function () {
  'use strict';
  var root = document.getElementById('journey');
  if (!root) return;
  var still = matchMedia('(prefers-reduced-motion: reduce)');
  var canvas = document.getElementById('jmap');
  var ctx = canvas && canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  root.classList.add('on');
  var D2R = Math.PI / 180;
  var OCEAN = '#f4ecd8', LANDF = '#e9deba', COAST = 'rgba(31,58,95,.8)', DOT = '#27466e', AMBER = '#b4553a', CREAM = '#1f3a5f';

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function merc(lat) { lat = clamp(lat, -84, 84); return Math.log(Math.tan(Math.PI / 4 + lat * D2R / 2)) / D2R; }
  function unmerc(y) { return (2 * Math.atan(Math.exp(y * D2R)) - Math.PI / 2) / D2R; }
  var CITY = {
    hk:  { x: 114.17,  lat: 22.32, name: 'Hong Kong', sub: '2009 – 2024', side: 1 },
    van: { x: 236.88,  lat: 49.28, name: 'Vancouver', sub: '2024 – 2026', side: -1 },
    kel: { x: 240.50,  lat: 49.89, name: 'Kelowna',   sub: '2026 – now',  side: 1 }
  };
  var ORDER = ['hk', 'van', 'kel'];
  Object.keys(CITY).forEach(function (k) { CITY[k].y = merc(CITY[k].lat); });
  // ---- land rings (decoded once) -------------------------------------------------------------
  var rings = [];
  function decode(land) { rings = land.map(function (f) {
    var n = f.length / 2, X = new Float32Array(n), Y = new Float32Array(n), x = f[0], y = f[1], off = 0;
    X[0] = x / 20; Y[0] = merc(y / 20);
    var x0 = X[0], x1 = x0, y0 = Y[0], y1 = y0;
    for (var i = 1; i < n; i++) {
      x += f[2 * i]; y += f[2 * i + 1];
      var a = x / 20 + off, b = merc(y / 20); // keep rings that cross the antimeridian continuous
      while (a - X[i - 1] > 180) { off -= 360; a -= 360; } while (a - X[i - 1] < -180) { off += 360; a += 360; }
      X[i] = a; Y[i] = b;
      if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b;
    }
    return { X: X, Y: Y, n: n, x0: x0, x1: x1, y0: y0, y1: y1 };
  }); }

  // Okanagan Lake centre line (lon, lat): drawn as a thick stroke so Kelowna reads as a lakeside city.
  var LAKE = [[-119.59,49.49],[-119.62,49.55],[-119.66,49.62],[-119.70,49.70],[-119.73,49.77],[-119.65,49.83],[-119.53,49.875],[-119.50,49.93],[-119.51,50.02],[-119.50,50.12],[-119.43,50.21],[-119.36,50.27]]
    .map(function (p) { return [p[0] + 360, merc(p[1])]; });
  // ---- sizing ------------------------------------------------------------------------------
  var W = 0, H = 0, dpr = 1, cityS = {}, worldS = 7;
  var base = document.createElement('canvas'), bctx = base.getContext('2d', { alpha: false });
  var tile = null, pattern = null, sig = '';
  function makePattern() {
    tile = document.createElement('canvas'); tile.width = tile.height = Math.round(7 * dpr);
    var t = tile.getContext('2d'); t.fillStyle = DOT; t.beginPath(); t.arc(tile.width / 2, tile.height / 2, 1.05 * dpr, 0, 6.283); t.fill();
    pattern = bctx.createPattern(tile, 'repeat');
    try { pattern.setTransform(new DOMMatrix().scale(1 / dpr)); } catch (e) {}
  }
  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    W = w; H = h; dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    canvas.width = base.width = Math.round(W * dpr); canvas.height = base.height = Math.round(H * dpr);
    var b = clamp(Math.min(W, 1.7 * H) * .3, 240, 520);
    cityS = { hk: b * .8, van: b * .55, kel: b * .66 };
    worldS = Math.min(W / 185, H / 50);
    if (!anim) { var p = place(state); cur.x = p.x; cur.y = p.y; cur.s = p.s; }
    makePattern(); sig = ''; kick();
  }

  // ---- camera: the world view or one city, eased between them ---------------------------------------
  var state = 'world', cur = { x: 177, y: merc(36), s: 7 }, shiftCur = 0, anim = null;
  function place(c) {
    if (c === 'world') return { x: 177.3, y: merc(36), s: worldS };
    return { x: CITY[c].x, y: CITY[c].y, s: cityS[c] };
  }
  // ---- drawing -----------------------------------------------------------------------------
  var cam = { x: 0, y: 0, s: 1 }, OX = 0, OY = 0;
  function sx(X) { return OX + (X - cam.x) * cam.s; }
  function sy(Y) { return OY - (Y - cam.y) * cam.s; }

  function offsets(x0, x1) { // which 360° copies of a feature spanning [x0,x1] touch the view
    var l = cam.x - OX / cam.s - 1, r = cam.x + (W - OX) / cam.s + 1, out = [];
    for (var o = -360; o <= 720; o += 360) if (x1 + o >= l && x0 + o <= r) out.push(o);
    return out;
  }

  function drawBase() {
    var b = bctx, s = cam.s;
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    b.fillStyle = OCEAN; b.fillRect(0, 0, W, H);

    // graticule
    var step = s < 12 ? 15 : s < 60 ? 5 : s < 250 ? 1 : .5;
    var l = cam.x - OX / s, r = cam.x + (W - OX) / s, top = cam.y + OY / s, bot = cam.y - (H - OY) / s;
    b.strokeStyle = 'rgba(31,58,95,.09)'; b.lineWidth = 1; b.beginPath();
    for (var gx = Math.ceil(l / step) * step; gx <= r; gx += step) { var X = Math.round(sx(gx)) + .5; b.moveTo(X, 0); b.lineTo(X, H); }
    var la0 = unmerc(bot), la1 = unmerc(top);
    for (var gl = Math.ceil(la0 / step) * step; gl <= la1; gl += step) { var Y = Math.round(sy(merc(gl))) + .5; b.moveTo(0, Y); b.lineTo(W, Y); }
    b.stroke();

    // land
    b.beginPath();
    for (var i = 0; i < rings.length; i++) {
      var R = rings[i];
      if ((R.x1 - R.x0) * s < 1.2 && (R.y1 - R.y0) * s < 1.2) continue;
      if (R.y1 < cam.y - (H - OY) / s || R.y0 > cam.y + OY / s) continue;
      var offs = offsets(R.x0, R.x1);
      for (var k = 0; k < offs.length; k++) {
        var o = offs[k], px = sx(R.X[0] + o), py = sy(R.Y[0]);
        b.moveTo(px, py);
        for (var j = 1; j < R.n; j++) {
          var qx = sx(R.X[j] + o), qy = sy(R.Y[j]);
          if (Math.abs(qx - px) + Math.abs(qy - py) < 1.1 && j < R.n - 1) continue;
          b.lineTo(qx, qy); px = qx; py = qy;
        }
        b.closePath();
      }
    }
    b.fillStyle = LANDF; b.fill('evenodd');
    if (pattern) { b.fillStyle = pattern; b.globalAlpha = .55; b.fill('evenodd'); b.globalAlpha = 1; }
    b.strokeStyle = COAST; b.lineWidth = s > 120 ? 1.4 : 1; b.lineJoin = 'round'; b.stroke();

    // Okanagan Lake
    if (s > 60) {
      b.strokeStyle = OCEAN; b.lineCap = 'round'; b.lineJoin = 'round'; b.lineWidth = Math.max(1.5, .034 * s);
      b.beginPath();
      for (var m = 0; m < LAKE.length; m++) { var X2 = sx(LAKE[m][0]), Y2 = sy(LAKE[m][1]); m ? b.lineTo(X2, Y2) : b.moveTo(X2, Y2); }
      b.stroke(); b.lineCap = 'butt';
    }

    // ocean name, fades out as we zoom in
    if (s < 18) {
      b.globalAlpha = clamp((18 - s) / 8, 0, 1) * .5; b.fillStyle = DOT; b.textAlign = 'center';
      b.font = 'italic ' + Math.round(clamp(s * 2.6, 14, 26)) + 'px "Instrument Serif",Georgia,serif';
      try { b.letterSpacing = Math.round(clamp(s * 2.4, 6, 18)) + 'px'; } catch (e) {}
      b.fillText('PACIFIC OCEAN', sx(196), sy(merc(14)));
      try { b.letterSpacing = '0px'; } catch (e) {} b.globalAlpha = 1;
    }
    if (s > 150 && cam.y > CITY.kel.y - 2 && cam.y < CITY.kel.y + 2 && Math.abs(cam.x - CITY.kel.x) < 3) {
      b.fillStyle = 'rgba(31,58,95,.65)'; b.font = 'italic 400 ' + Math.round(clamp(s / 14, 14, 22)) + 'px "Instrument Serif",Georgia,serif'; b.textAlign = 'left';
      b.fillText('Okanagan Lake', sx(-119.75 + 360) - 40, sy(merc(49.62)));
    }
  }
  var FONT = '"Instrument Serif",Georgia,serif';
  function drawCity(key, active, hov) {
    var c = CITY[key], X = sx(c.x), Y = sy(c.y);
    c.pin.style.transform = 'translate(' + X.toFixed(1) + 'px,' + Y.toFixed(1) + 'px)';
    if (X < -80 || X > W + 80 || Y < -80 || Y > H + 80) return;
    var r = (active ? 6 : 4.5) + (hov ? 2.5 : 0);
    ctx.fillStyle = 'rgba(180,85,58,.2)'; ctx.beginPath(); ctx.arc(X, Y, r + 5, 0, 6.283); ctx.fill();
    ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.arc(X, Y, r, 0, 6.283); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = OCEAN; ctx.stroke();
    var wide = cam.s < 40, tight = wide && W < 700 && key === 'kel', tx = X + c.side * (r + 10);
    if (tight) { tx = W - 8; Y -= 32; }   // phones: Kelowna sits by the edge, so its label goes above the pin
    ctx.textAlign = c.side > 0 && !tight ? 'left' : 'right'; ctx.textBaseline = 'middle';
    ctx.fillStyle = CREAM; ctx.font = (active && !wide ? 19 : 17) + 'px ' + FONT;
    try { ctx.letterSpacing = '1.2px'; } catch (e) {}
    ctx.strokeStyle = OCEAN; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.strokeText(c.name.toUpperCase(), tx, Y - (wide ? 7 : 0)); ctx.fillText(c.name.toUpperCase(), tx, Y - (wide ? 7 : 0));
    if (wide) { ctx.fillStyle = DOT; ctx.font = 'italic 14px ' + FONT; try { ctx.letterSpacing = '.3px'; } catch (e) {} ctx.strokeText(c.sub, tx, Y + 8); ctx.fillText(c.sub, tx, Y + 8); }
    try { ctx.letterSpacing = '0px'; } catch (e) {}
  }
  // ---- cards, rail, hud -----------------------------------------------------------------------
  var cards = [].slice.call(root.querySelectorAll('.j-card'));
  var elPlace = root.querySelector('.j-place'), elCoord = root.querySelector('.j-coord');
  var railBtns = [].slice.call(root.querySelectorAll('.j-rail button')), backBtn = root.querySelector('.j-back');
  function showCard(key) {
    cards.forEach(function (c) { var on = c.dataset.city === key; c.classList.toggle('show', on); c.setAttribute('aria-hidden', on ? 'false' : 'true'); });
    railBtns.forEach(function (b, i) { var on = ORDER[i] === key; b.classList.toggle('act', on); if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    root.classList.toggle('at-city', key !== 'world');
    if (elPlace) elPlace.textContent = key === 'world' ? 'Pick a city' : CITY[key].name;
  }
  railBtns.forEach(function (b, i) { b.addEventListener('click', function () { go(ORDER[i]); }); });
  if (backBtn) backBtn.addEventListener('click', function () { go('world'); });
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && state !== 'world' && root.contains(document.activeElement)) go('world'); });

  function go(next) {
    if (next === state) return;
    var A = { x: cur.x, y: cur.y, s: cur.s, sh: shiftCur };
    state = next; showCard(next);
    anim = { A: A, B: place(next), sh1: next === 'world' ? 0 : 1, t0: performance.now(), dur: still.matches ? 1 : 1000, via: A.sh > 0 && next !== 'world' };
    kick();
  }

  // ---- pointer: hover and click a city node ---------------------------------------------------------
  var hover = null;
  function hit(ev) {
    var r = canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, best = null, bd = 30;
    ORDER.forEach(function (k) { var d = Math.hypot(sx(CITY[k].x) - mx, sy(CITY[k].y) - my); if (d < bd) { bd = d; best = k; } });
    return best;
  }
  canvas.addEventListener('pointermove', function (e) { var h = hit(e); if (h !== hover) { hover = h; canvas.style.cursor = h ? 'pointer' : ''; kick(); } });
  canvas.addEventListener('pointerleave', function () { if (hover) { hover = null; canvas.style.cursor = ''; kick(); } });
  canvas.addEventListener('click', function (e) { var h = hit(e); if (h) go(h); else if (state !== 'world') go('world'); });

  // ---- drawing on demand --------------------------------------------------------------------------
  var raf = 0, wide = true;
  function kick() { if (!raf && W) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    root.classList.toggle('moving', !!anim);
    if (anim) {
      var u = ease(clamp((now - anim.t0) / anim.dur, 0, 1)), A = anim.A, B = anim.B, S, f;
      if (anim.via) {   // city to city: pull back to the map and back in
        var l0 = Math.log(A.s), l1 = Math.log(B.s), dip = (l0 + l1) / 2 - Math.log(Math.max(6, worldS * 1.1));
        S = Math.exp(lerp(l0, l1, u) - dip * Math.sin(Math.PI * u)); f = u;
      } else {
        S = Math.exp(lerp(Math.log(A.s), Math.log(B.s), u));
        f = A.s === B.s ? u : (1 / S - 1 / A.s) / (1 / B.s - 1 / A.s);
      }
      cur.x = lerp(A.x, B.x, f); cur.y = lerp(A.y, B.y, f); cur.s = S; shiftCur = lerp(A.sh, anim.sh1, u);
      if (u >= 1) { anim = null; shiftCur = state === 'world' ? 0 : 1; root.classList.remove('moving'); }
    }
    wide = W > 900;
    OX = wide ? W * (.5 + .17 * shiftCur) : W * .5;
    OY = wide ? H * .5 : H * (.5 - .21 * shiftCur);
    cam.x = cur.x; cam.y = cur.y; cam.s = cur.s;

    var s2 = [cam.x.toFixed(3), cam.y.toFixed(3), cam.s.toFixed(2), OX | 0, OY | 0].join();
    if (s2 !== sig) { sig = s2; drawBase(); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (var ci = 0; ci < 3; ci++) drawCity(ORDER[ci], ORDER[ci] === state, ORDER[ci] === hover);

    if (elCoord) {
      var lat = unmerc(cam.y), lon = ((cam.x + 180) % 360 + 360) % 360 - 180;
      elCoord.textContent = Math.abs(lat).toFixed(2) + '°' + (lat >= 0 ? 'N' : 'S') + '  ' + Math.abs(lon).toFixed(2) + '°' + (lon >= 0 ? 'E' : 'W');
    }
    if (anim) kick();
  }

  ORDER.forEach(function (k) {
    var pin = CITY[k].pin = document.createElement('span');
    pin.className = 'j-pin'; pin.setAttribute('aria-hidden', 'true'); pin.appendChild(document.createElement('i'));
    canvas.parentNode.insertBefore(pin, canvas.nextSibling);
  });

  // the coastline is ~110 KB, so it never blocks the page: fetch it when the map is one screen away
  function loadLand() {
    var s = document.createElement('script'); s.src = 'assets/js/land.js';
    s.onload = function () { decode(window.LAND); window.LAND = null; sig = ''; kick(); };
    document.head.appendChild(s);
  }
  function idle(fn) { if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 1200 }); else setTimeout(fn, 200); }
  if ('IntersectionObserver' in window) {
    var near = new IntersectionObserver(function (en) { if (en[en.length - 1].isIntersecting) { near.disconnect(); if (document.readyState === 'complete') loadLand(); else addEventListener('load', function () { idle(loadLand); }); } }, { rootMargin: '100% 0px' });
    near.observe(root);
    new IntersectionObserver(function (en) { root.classList.toggle('live', en[en.length - 1].isIntersecting); }).observe(root);
  } else loadLand();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { sig = ''; kick(); });
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas); else addEventListener('resize', resize);
  showCard('world');
  resize();
})();
