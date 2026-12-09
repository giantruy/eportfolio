// Scroll-driven world-map journey: Hong Kong → Vancouver → Hong Kong → Kelowna.
// One 2D canvas, no libraries. The land is a simplified Natural Earth coastline (land.js) drawn as a
// dot-matrix Mercator map; the map layer is cached and only redrawn while the camera moves.
(function () {
  'use strict';
  var root = document.getElementById('journey');
  if (!root || !window.LAND || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  var canvas = document.getElementById('jmap');
  var ctx = canvas && canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  root.classList.add('on');
  // In the 3D world (world.js) the page drives the timeline instead of the browser's own scroll position.
  var driven = document.documentElement.classList.contains('w3d'), extP = 0;

  var TOTAL = 10.4, D2R = Math.PI / 180;
  var OCEAN = '#f4ecd8', LANDF = '#e9deba', COAST = 'rgba(31,58,95,.8)', DOT = '#27466e', AMBER = '#b4553a', CREAM = '#1f3a5f', PAPER = '#f4ecd8', RUSTA = 'rgba(180,85,58,';

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function merc(lat) { lat = clamp(lat, -84, 84); return Math.log(Math.tan(Math.PI / 4 + lat * D2R / 2)) / D2R; }
  function unmerc(y) { return (2 * Math.atan(Math.exp(y * D2R)) - Math.PI / 2) / D2R; }

  // Longitudes are "unwrapped" east of Hong Kong so the Pacific crossing is one continuous move.
  var CITY = {
    hk:  { x: 114.17,  lat: 22.32, name: 'Hong Kong', sub: '2009 – 2024', side: 1 },
    van: { x: 236.88,  lat: 49.28, name: 'Vancouver', sub: '2024 – 2026', side: -1 },
    kel: { x: 240.50,  lat: 49.89, name: 'Kelowna',   sub: '2026 – now',  side: 1 }
  };
  Object.keys(CITY).forEach(function (k) { CITY[k].y = merc(CITY[k].lat); });

  // ---- land rings (decoded once) -------------------------------------------------------------
  var rings = window.LAND.map(function (f) {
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
  });

  // Okanagan Lake centre line (lon, lat): drawn as a thick stroke so Kelowna reads as a lakeside city.
  var LAKE = [[-119.59,49.49],[-119.62,49.55],[-119.66,49.62],[-119.70,49.70],[-119.73,49.77],[-119.65,49.83],[-119.53,49.875],[-119.50,49.93],[-119.51,50.02],[-119.50,50.12],[-119.43,50.21],[-119.36,50.27]]
    .map(function (p) { return [p[0] + 360, merc(p[1])]; });

  // ---- flight paths (great circles, with a little bulge so the three legs don't overlap) --------
  function gc(a, b, n, bulge) {
    var la = a.lat * D2R, lo = a.lon * D2R, lb = b.lat * D2R, ob = b.lon * D2R;
    var A = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    var B = [Math.cos(lb) * Math.cos(ob), Math.cos(lb) * Math.sin(ob), Math.sin(lb)];
    var om = Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1)), so = Math.sin(om), prev = a.lon, out = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, s1 = Math.sin((1 - t) * om) / so, s2 = Math.sin(t * om) / so;
      var v = [A[0] * s1 + B[0] * s2, A[1] * s1 + B[1] * s2, A[2] * s1 + B[2] * s2];
      var lat = Math.asin(clamp(v[2], -1, 1)) / D2R, lon = Math.atan2(v[1], v[0]) / D2R;
      while (lon - prev > 180) lon -= 360; while (lon - prev < -180) lon += 360;
      prev = lon;
      out.push([lon, merc(lat) + bulge * Math.sin(Math.PI * t)]);
    }
    return out;
  }
  var LEGS = [
    gc({ lon: 114.17, lat: 22.32 }, { lon: -123.12, lat: 49.28 }, 160, 0),
    gc({ lon: -123.12 + 360, lat: 49.28 }, { lon: 114.17, lat: 22.32 }, 160, -5),
    gc({ lon: 114.17, lat: 22.32 }, { lon: -119.50, lat: 49.89 }, 160, 4)
  ];
  var LEGCAP = ['Sep 2024  ·  Hong Kong → Vancouver', 'Summer 2026  ·  Vancouver → Hong Kong', 'Late summer 2026  ·  Hong Kong → Kelowna'];

  // ---- timeline ----------------------------------------------------------------------------
  var SEG = [
    { a: 0,   b: .6,  k: 'hold', c: 'world' },
    { a: .6,  b: 1.3, k: 'zoom', from: 'world', to: 'hk' },
    { a: 1.3, b: 2.7, k: 'hold', c: 'hk' },
    { a: 2.7, b: 3.9, k: 'fly',  leg: 0, from: 'hk',  to: 'van' },
    { a: 3.9, b: 5.3, k: 'hold', c: 'van' },
    { a: 5.3, b: 6.5, k: 'fly',  leg: 1, from: 'van', to: 'hk' },
    { a: 6.5, b: 7.7, k: 'hold', c: 'hk' },
    { a: 7.7, b: 8.9, k: 'fly',  leg: 2, from: 'hk',  to: 'kel' },
    { a: 8.9, b: 10.4, k: 'hold', c: 'kel' }
  ];
  var STOPS = [ // rail / hud: the hold ranges
    { a: 1.3, b: 2.7, T: 2.0, name: 'Hong Kong' },
    { a: 3.9, b: 5.3, T: 4.6, name: 'Vancouver' },
    { a: 6.5, b: 7.7, T: 7.1, name: 'Hong Kong' },
    { a: 8.9, b: 99,  T: 9.7, name: 'Kelowna' }
  ];

  // ---- sizing ------------------------------------------------------------------------------
  var W = 0, H = 0, dpr = 1, cityS = {}, worldS = 7;
  var base = document.createElement('canvas'), bctx = base.getContext('2d', { alpha: false });
  var tile = null, pattern = null;
  function makePattern() {
    tile = document.createElement('canvas'); tile.width = tile.height = Math.round(7 * dpr);
    var t = tile.getContext('2d'); t.fillStyle = DOT; t.beginPath(); t.arc(tile.width / 2, tile.height / 2, 1.05 * dpr, 0, 6.283); t.fill();
    pattern = bctx.createPattern(tile, 'repeat');
    try { pattern.setTransform(new DOMMatrix().scale(1 / dpr)); } catch (e) {}
  }
  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    W = w; H = h; dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    canvas.width = base.width = Math.round(W * dpr); canvas.height = base.height = Math.round(H * dpr);
    var b = clamp(Math.min(W, 1.7 * H) * .3, 240, 520);
    cityS = { hk: b * .8, van: b * .55, kel: b * .66 };
    worldS = W / 200;
    makePattern(); sig = '';
  }

  // ---- camera ------------------------------------------------------------------------------
  function place(c) {
    if (c === 'world') return { x: 176, y: merc(36), s: worldS };
    return { x: CITY[c].x, y: CITY[c].y, s: cityS[c] };
  }
  function pathPt(leg, e) {
    var P = LEGS[leg], f = clamp(e, 0, 1) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), t = f - i;
    return { x: lerp(P[i][0], P[i + 1][0], t), y: lerp(P[i][1], P[i + 1][1], t) };
  }
  function segAt(T) {
    for (var i = 0; i < SEG.length; i++) if (T < SEG[i].b || i === SEG.length - 1) return SEG[i];
  }
  function camAt(T) {
    var sg = segAt(T), u = clamp((T - sg.a) / (sg.b - sg.a), 0, 1), A, B, e;
    if (sg.k === 'hold') {
      A = place(sg.c); return { x: A.x, y: A.y, s: A.s * (1 + .05 * Math.sin(Math.PI * u)), sg: sg, u: u };
    }
    A = place(sg.from); B = place(sg.to); e = ease(u);
    if (sg.k === 'zoom') {
      var S = Math.exp(lerp(Math.log(A.s), Math.log(B.s), e)), f = (1 / S - 1 / A.s) / (1 / B.s - 1 / A.s);
      return { x: lerp(A.x, B.x, f), y: lerp(A.y, B.y, f), s: S, sg: sg, u: u };
    }
    var p = pathPt(sg.leg, e), l0 = Math.log(A.s), l1 = Math.log(B.s), dip = (l0 + l1) / 2 - Math.log(Math.max(6, worldS * 1.1));
    return { x: p.x, y: p.y, s: Math.exp(lerp(l0, l1, e) - dip * Math.sin(Math.PI * e)), sg: sg, u: u, e: e };
  }

  // ---- cards -------------------------------------------------------------------------------
  var cards = [].map.call(root.querySelectorAll('.j-card'), function (el) {
    return { el: el, a: parseFloat(el.dataset.a), b: parseFloat(el.dataset.b), hold: el.dataset.hold !== 'no', v: -1 };
  });
  function cardVis(c, T) {
    var f = .22, v = Math.min(clamp((T - c.a) / f, 0, 1), clamp((c.b - T) / f, 0, 1));
    return v * v * (3 - 2 * v);
  }

  // ---- drawing -----------------------------------------------------------------------------
  var cam = { x: 0, y: 0, s: 1 }, OX = 0, OY = 0, sig = '';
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

  var PLANE = [[0,-12],[2,-4],[11,2],[11,4.5],[2,2.2],[1.6,8],[5,10.5],[5,12],[0,10.7],[-5,12],[-5,10.5],[-1.6,8],[-2,2.2],[-11,4.5],[-11,2],[-2,-4]];
  function drawPlane(P, e, sc) {
    var p = pathPt(P, e), q = pathPt(P, Math.min(1, e + .02)), p0 = pathPt(P, Math.max(0, e - .02));
    var X = sx(p.x), Y = sy(p.y), ang = Math.atan2(sy(q.y) - sy(p0.y), sx(q.x) - sx(p0.x)) + Math.PI / 2;
    ctx.save(); ctx.translate(X, Y); ctx.rotate(ang); ctx.scale(sc, sc);
    ctx.shadowColor = 'rgba(180,85,58,.45)'; ctx.shadowBlur = 8;
    ctx.beginPath(); PLANE.forEach(function (v, i) { i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1]); }); ctx.closePath();
    ctx.fillStyle = CREAM; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 1.2; ctx.strokeStyle = PAPER; ctx.stroke();
    ctx.restore();
  }
  function drawLeg(i, upTo, T) {
    var P = LEGS[i], n = P.length - 1, last = Math.round(clamp(upTo, 0, 1) * n);
    ctx.lineJoin = 'round';
    if (upTo < 1) { // route ahead of the plane
      ctx.setLineDash([2, 7]); ctx.strokeStyle = 'rgba(31,58,95,.5)'; ctx.lineWidth = 1.4; ctx.beginPath();
      for (var a = last; a <= n; a++) { var x = sx(P[a][0]), y = sy(P[a][1]); a === last ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.setLineDash([]); ctx.strokeStyle = RUSTA + (upTo >= 1 ? .5 : .95) + ')'; ctx.lineWidth = 2; ctx.beginPath();
    for (var b = 0; b <= last; b++) { var X = sx(P[b][0]), Y = sy(P[b][1]); b ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke();
  }
  var FONT = '"Instrument Serif",Georgia,serif';
  function drawCity(key, now, active, idx) {
    var c = CITY[key], X = sx(c.x), Y = sy(c.y);
    if (X < -80 || X > W + 80 || Y < -80 || Y > H + 80) return;
    var r = active ? 6 : 4.5, ph = ((now / 1900) + idx * .33) % 1;
    ctx.lineWidth = 1.5; ctx.strokeStyle = RUSTA + (.6 * (1 - ph)) + ')';
    ctx.beginPath(); ctx.arc(X, Y, r + ph * (active ? 30 : 17), 0, 6.283); ctx.stroke();
    ctx.fillStyle = AMBER; ctx.shadowColor = 'rgba(180,85,58,.5)'; ctx.shadowBlur = active ? 12 : 6;
    ctx.beginPath(); ctx.arc(X, Y, r, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
    ctx.lineWidth = 2; ctx.strokeStyle = OCEAN; ctx.stroke();
    var wide = cam.s < 40, tx = X + c.side * (r + 10);
    ctx.textAlign = c.side > 0 ? 'left' : 'right'; ctx.textBaseline = 'middle';
    ctx.fillStyle = CREAM; ctx.font = (active && !wide ? 19 : 17) + 'px ' + FONT;
    try { ctx.letterSpacing = '1.2px'; } catch (e) {}
    ctx.fillText(c.name.toUpperCase(), tx, Y - (wide ? 7 : 0));
    if (wide) { ctx.fillStyle = DOT; ctx.font = 'italic 14px ' + FONT; try { ctx.letterSpacing = '.3px'; } catch (e) {} ctx.fillText(c.sub, tx, Y + 8); }
    try { ctx.letterSpacing = '0px'; } catch (e) {}
  }

  // ---- hud / rail --------------------------------------------------------------------------
  var elCoord = root.querySelector('.j-coord'), elPlace = root.querySelector('.j-place'), elCap = root.querySelector('.j-cap');
  var railBtns = [].slice.call(root.querySelectorAll('.j-rail button')), curStop = -2, lastHud = 0;
  railBtns.forEach(function (btn, i) {
    btn.addEventListener('click', function () {
      if (driven && window.__world) { window.__world.goto('journey', STOPS[i].T / TOTAL); return; }
      var span = root.offsetHeight - innerHeight, top = root.getBoundingClientRect().top + pageYOffset;
      scrollTo({ top: top + span * (STOPS[i].T / TOTAL), behavior: 'smooth' });
    });
  });
  function hud(T, st, now) {
    var ri = -1; for (var i = 0; i < STOPS.length; i++) if (T >= STOPS[i].a - .2) ri = i;
    var label = st.sg.k === 'fly' ? 'In flight' : st.sg.k === 'hold' && st.sg.c !== 'world' ? STOPS[ri < 0 ? 0 : ri].name : T < 1 ? 'The Pacific' : 'Hong Kong';
    if (ri !== curStop) {
      curStop = ri; railBtns.forEach(function (b, i) { b.classList.toggle('act', i === ri); if (i === ri) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    }
    if (elPlace && elPlace.textContent !== label) elPlace.textContent = label;
    if (now - lastHud > 90) {
      lastHud = now;
      var lat = unmerc(cam.y), lon = ((cam.x + 180) % 360 + 360) % 360 - 180;
      if (elCoord) elCoord.textContent = Math.abs(lat).toFixed(2) + '°' + (lat >= 0 ? 'N' : 'S') + '  ' + Math.abs(lon).toFixed(2) + '°' + (lon >= 0 ? 'E' : 'W');
    }
    if (elCap) {
      var v = st.sg.k === 'fly' ? clamp(Math.min(st.u, 1 - st.u) * 5, 0, 1) : 0;
      if (st.sg.k === 'fly' && elCap.dataset.leg !== String(st.sg.leg)) { elCap.dataset.leg = st.sg.leg; elCap.textContent = LEGCAP[st.sg.leg]; }
      elCap.style.opacity = v.toFixed(2); elCap.style.transform = 'translate(-50%,' + ((1 - v) * 10).toFixed(1) + 'px)';
    }
  }

  // ---- main loop ---------------------------------------------------------------------------
  var visible = false, raf = 0, Tc = 0, lastT = 0, lastDraw = 0, wide = true;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(100, now - (lastT || now)); lastT = now;
    var Tt, d, moving;
    if (driven) {   // ease toward the scroll-driven time so wheel notches and key presses glide instead of stepping
      Tt = extP * TOTAL; d = Tt - Tc; moving = Math.abs(d) > .0005;
      if (moving) Tc += d * (1 - Math.exp(-dt / 150)); else Tc = Tt;
    }
    else {
      var r = root.getBoundingClientRect(), span = Math.max(1, root.offsetHeight - innerHeight);
      Tt = clamp(-r.top / span, 0, 1) * TOTAL; d = Tt - Tc; moving = Math.abs(d) > .0005;
      if (moving) Tc += d * (1 - Math.exp(-dt / 120)); else Tc = Tt;
    }
    if (!moving && now - lastDraw < 33) return; // idle: only the pulsing markers, ~30 fps
    lastDraw = now;
    if (!W) { resize(); if (!W) return; }

    var st = camAt(Tc), shift = 0;
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i], v = cardVis(c, Tc);
      if (c.hold) shift = Math.max(shift, v);
      var q = Math.round(v * 100);
      if (q !== c.v) {
        c.v = q; c.el.style.opacity = v.toFixed(2);
        c.el.style.transform = 'translateY(' + ((1 - v) * 22).toFixed(1) + 'px)';
        c.el.style.visibility = v < .01 ? 'hidden' : 'visible'; c.el.style.pointerEvents = v > .6 ? 'auto' : 'none';
      }
    }
    wide = W > 900;
    OX = wide ? W * (.5 + .17 * shift) : W * .5;
    OY = wide ? H * .5 : H * (.5 - .21 * shift);
    cam.x = st.x; cam.y = st.y; cam.s = st.s;

    var s2 = [cam.x.toFixed(3), cam.y.toFixed(3), cam.s.toFixed(2), OX | 0, OY | 0].join();
    if (s2 !== sig) { sig = s2; drawBase(); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // trails + plane
    for (var li = 0; li < 3; li++) {
      var fs = SEG.filter(function (z) { return z.k === 'fly' && z.leg === li; })[0];
      if (Tc >= fs.b) drawLeg(li, 1, Tc); else if (Tc >= fs.a) drawLeg(li, st.e || 0, Tc);
    }
    var act = st.sg.k === 'hold' ? st.sg.c : st.sg.k === 'fly' ? (st.u > .5 ? st.sg.to : st.sg.from) : st.sg.to;
    var order = ['hk', 'van', 'kel'];
    for (var ci = 0; ci < 3; ci++) drawCity(order[ci], now, order[ci] === act && st.sg.c !== 'world', ci);
    if (st.sg.k === 'fly' && st.u > .004 && st.u < .996) drawPlane(st.sg.leg, st.e, clamp(cam.s / 40, 1, 1.4) * (wide ? 1.25 : 1));

    hud(Tc, st, now);
  }

  function start() { if (!raf) { lastT = 0; raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  if (driven) {
    window.__journey = { drive: function (p, active) { extP = p; if (active !== visible) { visible = active; visible ? start() : stop(); } } };
  } else if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; visible ? start() : stop(); }, { rootMargin: '200px 0px' }).observe(root);
  } else start();
  if ('ResizeObserver' in window) new ResizeObserver(function () { resize(); sig = ''; }).observe(canvas); else addEventListener('resize', resize);
  resize();
})();
