// Skills as a PCB schematic: one "chip" per skill group, each skill is a labelled pin, buses run to the
// central GRANT chip. Reads the groups from the HTML (so it is still a plain list without JS).
// The sheet is drawn once to a cached canvas; only highlights and the travelling signal dots are redrawn.
(function () {
  'use strict';
  var wrap = document.getElementById('s3');
  if (!wrap) return;
  var canvas = wrap.querySelector('canvas'), ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var infoEl = document.getElementById('s3-info');

  var FONT = '"Instrument Serif",Georgia,serif';
  var PAPER = '#faf4e2', CHIP = '#f6e9b8', INK = '#1f3a5f', GRAPH = '#7a705b', RUST = '#b4553a';
  var LW = 900, LH = 540, ROW = 28, TITLE = 34;
  var CHIPS = [ // logical geometry per group index
    { x: 30,  y: 36,  w: 236, side: 'L', conn: 232 },
    { x: 634, y: 36,  w: 236, side: 'R', conn: 232 },
    { x: 30,  y: 296, w: 236, side: 'L', conn: 300 },
    { x: 634, y: 326, w: 236, side: 'R', conn: 300 }
  ];
  var CORE = { x: 340, y: 196, w: 220, h: 140 };
  var items = [], hubs = [];

  [].forEach.call(wrap.querySelectorAll('.s3-g'), function (g, gi) {
    var c = CHIPS[gi % 4], color = g.dataset.color || INK, lis = [].slice.call(g.querySelectorAll('li'));
    g.style.setProperty('--c', color);
    var hub = { type: 'hub', gi: gi, color: color, label: g.dataset.label || g.querySelector('h4').textContent, info: g.dataset.info || '', el: g, c: c,
      h: TITLE + lis.length * ROW + 12, rows: [], busX: c.side === 'L' ? c.x + c.w + 34 : c.x - 34 };
    hubs.push(hub); items.push(hub);
    hub.rect = [c.x, c.y, c.w, TITLE];
    lis.forEach(function (li, i) {
      var y = c.y + TITLE + i * ROW + ROW / 2, leaf = { type: 'leaf', gi: gi, i: i, color: color, label: li.textContent.trim(), info: li.dataset.info || '', el: li, y: y, hub: hub,
        rect: [c.x, y - ROW / 2, c.w, ROW] };
      hub.rows.push(leaf); items.push(leaf);
      li.tabIndex = 0; li.setAttribute('role', 'button');
      li.addEventListener('click', function () { select(leaf); });
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(leaf); } });
    });
    var head = g.querySelector('h4'); head.tabIndex = 0; head.setAttribute('role', 'button');
    head.addEventListener('click', function () { select(hub); });
    head.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(hub); } });
  });
  wrap.classList.add('on');

  var W = 0, H = 0, dpr = 1, sc = 1, ox = 0, oy = 0, st = document.createElement('canvas'), sx = st.getContext('2d');
  var hover = null, sel = null, focusHub = -1, visible = false, raf = 0, t0 = performance.now();

  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    W = w; H = h; dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    canvas.width = st.width = Math.round(W * dpr); canvas.height = st.height = Math.round(H * dpr);
    sc = Math.min(W / LW, H / LH); ox = (W - LW * sc) / 2; oy = (H - LH * sc) / 2;
    seed = 7; drawStatic(); start();
  }

  // ---- drawing helpers (logical coordinates) -------------------------------------------------
  var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - .5; }
  // hand-drawn strokes: each segment is drawn twice with a little wobble and overshoot
  function wob(c, a, b, j) {
    var dx = b[0] - a[0], dy = b[1] - a[1], L = Math.sqrt(dx * dx + dy * dy) || 1, n = Math.max(1, Math.round(L / 60));
    c.moveTo(a[0] + rnd() * j, a[1] + rnd() * j);
    for (var i = 1; i <= n; i++) { var t = i / n; c.lineTo(a[0] + dx * t + rnd() * j, a[1] + dy * t + rnd() * j); }
    c.lineTo(b[0] + dx / L * 2 + rnd() * j, b[1] + dy / L * 2 + rnd() * j);
  }
  function line(c, pts) { for (var k = 0; k < 2; k++) { c.beginPath(); for (var i = 1; i < pts.length; i++) wob(c, pts[i - 1], pts[i], 1.6); c.stroke(); } }
  function srect(c, x, y, w, h) { var a = [x, y], b = [x + w, y], d = [x + w, y + h], e = [x, y + h]; line(c, [a, b, d, e, a]); }
  function dot(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill(); }
  function text(c, s, x, y, size, col, align, italic) {
    c.font = (italic ? 'italic ' : '') + size + 'px ' + FONT; c.fillStyle = col; c.textAlign = align || 'left'; c.textBaseline = 'middle'; c.fillText(s, x, y);
  }
  function resistor(c, x, y, len) { // horizontal zig-zag
    var n = 6, s = len / n; c.beginPath(); c.moveTo(x, y);
    for (var i = 0; i < n; i++) c.lineTo(x + s * (i + .5), y + (i % 2 ? 5 : -5));
    c.lineTo(x + len, y); c.stroke();
  }
  function ground(c, x, y) { line(c, [[x, y], [x, y + 10]]); line(c, [[x - 12, y + 10], [x + 12, y + 10]]); line(c, [[x - 8, y + 15], [x + 8, y + 15]]); line(c, [[x - 4, y + 20], [x + 4, y + 20]]); }

  function drawStatic() {
    var c = sx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    c.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * ox, dpr * oy);
    c.lineJoin = 'round'; c.lineCap = 'round';
    // sheet + border with zone marks, like the Altium sheet
    c.fillStyle = PAPER; c.fillRect(0, 0, LW, LH);
    c.strokeStyle = 'rgba(31,58,95,.07)'; c.lineWidth = 1; c.beginPath();
    for (var gx = 20; gx < LW; gx += 20) { c.moveTo(gx, 0); c.lineTo(gx, LH); }
    for (var gy = 20; gy < LH; gy += 20) { c.moveTo(0, gy); c.lineTo(LW, gy); }
    c.stroke();
    c.strokeStyle = INK; c.lineWidth = 1.6; srect(c, 6, 6, LW - 12, LH - 12); c.lineWidth = .8; srect(c, 14, 14, LW - 28, LH - 28);
    for (var z = 0; z < 4; z++) { text(c, String(z + 1), 14 + (LW - 28) * (z + .5) / 4, 10, 9, GRAPH, 'center'); text(c, 'ABCD'[z], 10, 14 + (LH - 28) * (z + .5) / 4, 9, GRAPH, 'center'); }

    // buses
    c.strokeStyle = INK; c.lineWidth = 1.5;
    hubs.forEach(function (h) {
      var y0 = h.rows[0].y, bx = h.busX, inner = h.c.side === 'L' ? h.c.x + h.c.w : h.c.x;
      line(c, [[bx, y0], [bx, h.c.conn]]);
      line(c, [[bx, h.c.conn], [h.c.side === 'L' ? CORE.x : CORE.x + CORE.w, h.c.conn]]);
      h.rows.forEach(function (r) { line(c, [[inner, r.y], [bx, r.y]]); dot(c, bx, r.y, 2.6, INK); });
      dot(c, bx, h.c.conn, 3, INK);
      // a resistor in each trunk, like a real net
      var rx = h.c.side === 'L' ? bx + 6 : CORE.x + CORE.w + 8;
      c.fillStyle = PAPER; c.fillRect(rx - 1, h.c.conn - 8, 28, 16); resistor(c, rx, h.c.conn, 26);
      text(c, 'R' + (h.gi + 1), rx + 13, h.c.conn + 17, 9, GRAPH, 'center');
      text(c, ['SW', 'EL', 'CAD', 'AI'][h.gi] + '[0..' + (h.rows.length - 1) + ']', bx + (h.c.side === 'L' ? 8 : -8), (y0 + h.c.conn) / 2 + (h.gi === 2 ? 40 : 0), 9.5, GRAPH, h.c.side === 'L' ? 'left' : 'right', true);
    });

    // chips
    hubs.forEach(function (h) {
      var c0 = h.c;
      c.fillStyle = CHIP; c.fillRect(c0.x, c0.y, c0.w, h.h); c.strokeStyle = INK; c.lineWidth = 1.6; srect(c, c0.x, c0.y, c0.w, h.h);
      c.fillStyle = h.color; c.fillRect(c0.x, c0.y, c0.w, TITLE);
      text(c, 'U' + (h.gi + 1), c0.x + 12, c0.y + TITLE / 2, 13, '#faf4e2', 'left', true);
      text(c, h.label.replace('&amp;', '&').toUpperCase(), c0.x + c0.w / 2 + 8, c0.y + TITLE / 2 + 1, 15, '#faf4e2', 'center');
      c.strokeStyle = 'rgba(31,58,95,.22)'; c.lineWidth = .8;
      h.rows.forEach(function (r, i) {
        if (i) line(c, [[c0.x, r.y - ROW / 2], [c0.x + c0.w, r.y - ROW / 2]]);
        text(c, r.label, c0.x + 14, r.y + 1, 16, INK, 'left');
        text(c, String(i + 1), c0.side === 'L' ? c0.x + c0.w + 9 : c0.x - 9, r.y - 8, 8.5, GRAPH, 'center');
      });
    });

    // core chip
    c.fillStyle = CHIP; c.fillRect(CORE.x, CORE.y, CORE.w, CORE.h); c.strokeStyle = INK; c.lineWidth = 2; srect(c, CORE.x, CORE.y, CORE.w, CORE.h);
    text(c, 'U0', CORE.x + 12, CORE.y + 14, 13, GRAPH, 'left', true);
    text(c, 'GRANT', CORE.x + CORE.w / 2, CORE.y + 56, 34, INK, 'center');
    text(c, 'BASc Engineering · UBC Okanagan', CORE.x + CORE.w / 2, CORE.y + 88, 14, GRAPH, 'center', true);
    text(c, 'hardware + software', CORE.x + CORE.w / 2, CORE.y + 108, 14, RUST, 'center', true);
    c.strokeStyle = INK; c.lineWidth = 1.5;
    [232, 300].forEach(function (y) { [CORE.x, CORE.x + CORE.w].forEach(function (x) { srect(c, x - 4, y - 4, 8, 8); }); });
    ground(c, CORE.x + CORE.w / 2, CORE.y + CORE.h);
    text(c, 'GND', CORE.x + CORE.w / 2 + 22, CORE.y + CORE.h + 14, 9.5, GRAPH, 'left');

    // title block
    c.strokeStyle = INK; c.lineWidth = 1.2; srect(c, 590, 462, 280, 56); line(c, [[590, 484], [870, 484]]); line(c, [[730, 484], [730, 518]]);
    text(c, 'Title: Skills schematic · Grant Yiu', 598, 473, 12, INK, 'left');
    text(c, 'Sheet 1 of 1', 598, 501, 11, GRAPH, 'left'); text(c, 'Rev A · 2026', 738, 501, 11, GRAPH, 'left');
  }

  function drawDyn(now) {
    var c = ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); c.drawImage(st, 0, 0);
    c.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * ox, dpr * oy); c.lineJoin = 'round'; c.lineCap = 'round';
    var t = (now - t0) / 1000, cur = sel || hover;
    hubs.forEach(function (h) {
      var on = focusHub === h.gi || (cur && cur.gi === h.gi), bx = h.busX, y0 = h.rows[0].y, cx = h.c.side === 'L' ? CORE.x : CORE.x + CORE.w;
      if (on) { c.strokeStyle = h.color; c.lineWidth = 3; line(c, [[bx, y0], [bx, h.c.conn], [cx, h.c.conn]]); }
    });
    if (cur && cur.type === 'leaf') {
      var r = cur.rect; c.fillStyle = cur.color; c.globalAlpha = .2; c.fillRect(r[0] + 1, r[1] + 1, r[2] - 2, r[3] - 2); c.globalAlpha = 1;
      c.strokeStyle = cur.color; c.lineWidth = 1.8; srect(c, r[0] + 1, r[1] + 1, r[2] - 2, r[3] - 2);
      var inner = cur.hub.c.side === 'L' ? cur.hub.c.x + cur.hub.c.w : cur.hub.c.x; c.lineWidth = 3; line(c, [[inner, cur.y], [cur.hub.busX, cur.y]]);
      text(c, cur.label, cur.hub.c.x + 14, cur.y + 1, 16, cur.color, 'left');
    } else if (cur && cur.type === 'hub') {
      c.strokeStyle = cur.color; c.lineWidth = 3; srect(c, cur.c.x - 2, cur.c.y - 2, cur.c.w + 4, cur.h + 4);
    }
  }

  function start() { if (!raf && W) raf = requestAnimationFrame(function (n) { raf = 0; drawDyn(n); }); }

  // ---- interaction ----------------------------------------------------------------------------
  function select(n) {
    sel = n; focusHub = n.gi; paintInfo(); markUI(); start();
  }
  function markUI() {
    hubs.forEach(function (h) { h.el.classList.toggle('focus', focusHub === h.gi); h.el.classList.toggle('dim', focusHub >= 0 && focusHub !== h.gi); });
    items.forEach(function (n) { if (n.type === 'leaf') n.el.classList.toggle('sel', n === sel); });
  }
  function paintInfo() {
    if (!infoEl) return;
    var n = sel || hover;
    infoEl.innerHTML = !n ? '<b>Hover a pin</b> to trace its net. Click to pin it.' : '<i style="background:' + n.color + '"></i><b>' + n.label + '</b>' + (n.info ? '<span>' + n.info + '</span>' : '');
  }
  function pick(e) {
    var r = canvas.getBoundingClientRect(), x = (e.clientX - r.left - ox) / sc, y = (e.clientY - r.top - oy) / sc, best = null;
    items.forEach(function (n) { var q = n.rect; if (x >= q[0] && x <= q[0] + q[2] && y >= q[1] && y <= q[1] + q[3]) best = (best && best.type === 'leaf') ? best : n; });
    return best;
  }
  canvas.addEventListener('pointermove', function (e) {
    var h = pick(e); if (h !== hover) { hover = h; canvas.style.cursor = h ? 'pointer' : ''; if (!sel) paintInfo(); start(); }
  });
  canvas.addEventListener('pointerleave', function () { if (hover) { hover = null; canvas.style.cursor = ''; if (!sel) paintInfo(); start(); } });
  canvas.addEventListener('click', function (e) {
    var h = pick(e);
    if (h) select(h); else { sel = null; focusHub = -1; paintInfo(); markUI(); start(); }
  });

  paintInfo();
  if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) start(); }, { rootMargin: '80px' }).observe(canvas); else visible = true;
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas); else addEventListener('resize', resize);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (W) { seed = 7; drawStatic(); start(); } });
  resize();
})();
