// Cooling Darwin — a lightweight isometric city model drawn on a 2D canvas.
// No WebGL, no libraries, no build step. It pauses when off-screen and
// respects prefers-reduced-motion.
(function () {
  var canvas = document.getElementById('cityCanvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var stage = canvas.parentNode;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- scroll-driven orbit (project page hero) ----
  // When <canvas data-orbit> sits inside .orbit > .orbit-track > .orbit-stage and the page has
  // html.scroll-fx, scrolling through the tall track turns the city 180 degrees. The stage is
  // position:sticky, so when the rotation finishes the track ends and the page scrolls on.
  var orbitEl = canvas.hasAttribute('data-orbit') ? canvas.closest('.orbit') : null;
  var orbitTrack = orbitEl && orbitEl.querySelector('.orbit-track');
  var scrollMode = !!(orbitTrack && document.documentElement.classList.contains('scroll-fx') && !reduce);
  var YAW0 = -0.62;          // starting view
  var ROT_END = 0.94;        // share of the scroll run used for the turn; the rest is a short hold at 180 degrees
  var prog = 0, progT = 0, stageTop = 0, lastP = -1;
  var degEl = orbitEl && orbitEl.querySelector('.orbit-deg');

  var PI2 = Math.PI * 2;
  var PITCH = 34 * Math.PI / 180;
  var SP = Math.sin(PITCH);
  var CP = Math.cos(PITCH);
  var G = 7.5;          // half-size of the ground plane
  var R = 11.7;         // projected radius used to fit any orbit angle (includes the compass ring)
  var MAXH = 6.0;       // tallest point, for framing

  var scene = 1;        // 0 = existing city, 1 = green plan
  var sceneTarget = 1;
  var worldYaw = -0.62; // angle controlled by drag / arrow keys
  var camYaw = worldYaw;
  var cyaw = 1, syaw = 0;
  var started = 0;
  var lastInteract = 0;
  var visible = false;
  var raf = 0, lastSig = '', lastDraw = 0;
  var scale = 1, ox = 0, oy = 0, W = 0, H = 0;
  var sky = null;

  // Palette sampled from unseen.co: dusty rose, blush, lavender shadow, pale sky, ink (+ sage for the greening).
  var INKC = '43,33,24';                     // outline ink (rgb)
  var SHADOWC = '#758e5f';                   // shadows are tinted lavender-mauve, never black
  var PAPER = '#fbf6e8';
  var BG_TOP = '#ede3c8', BG_BOT = '#e9dfc3';
  var GREEN_ROOF = '#9db58b';
  var GREEN_WALL = '#8fa883';
  var TREE_GREENS = [
    ['#6f8d6a', '#92b084', '#bcd2a6'],
    ['#76926c', '#9bb78a', '#c3d8ac'],
    ['#68856a', '#8aa87e', '#b3caa0']
  ];
  var PLT = 0.42;                            // plinth thickness (the model sits on a board)

  // ---- deterministic random ----
  function rng(seed) {
    return function () {
      seed |= 0;
      seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var rand = rng(169169);

  // ---- buildings ----
  // Reference: the Blender renders (blue glass towers, vine strips, brick gabled low-rises, tiered green terraces).
  var KIND = { glass: '#d4e1cd', brick: '#d2bd99', conc: '#f3eee0' };
  var buildings = [
    // NW twisted tower: brick podium + three stepped glass tiers + crown
    { x: -5.0, z: -4.7, w: 2.8, d: 2.2, h: 1.0, kind: 'brick', green: 0.8, flat: 1 },
    { x: -4.95, z: -4.7, w: 1.5, d: 1.3, y0: 1.0, h: 3.4, kind: 'glass', vine: 1, green: 1 },
    { x: -5.1, z: -4.65, w: 1.2, d: 1.05, y0: 3.4, h: 5.0, kind: 'glass', vine: 1, green: 1 },
    { x: -5.0, z: -4.7, w: 0.7, d: 0.62, y0: 5.0, h: 5.6, kind: 'glass', green: 1, ant: 1 },
    // second glass block
    { x: -2.4, z: -5.7, w: 1.4, d: 1.4, h: 1.7, kind: 'glass', vine: 1, green: 0.8 },
    { x: -2.4, z: -5.7, w: 1.0, d: 1.0, y0: 1.7, h: 2.7, kind: 'glass', green: 0.7, ant: 1 },
    // brick gabled low-rises
    { x: -5.9, z: -2.0, w: 1.6, d: 1.1, h: 1.0, kind: 'brick', gable: 1, green: 0.45 },
    { x: -3.5, z: -2.3, w: 1.3, d: 0.95, h: 1.15, kind: 'brick', gable: 1, green: 0.4 },
    // mall: a podium and two floating pergola terraces
    { x: 4.7, z: -4.4, w: 3.4, d: 2.6, h: 0.85, kind: 'conc', green: 1, mall: true },
    { x: 4.7, z: -4.4, w: 3.2, d: 2.3, y0: 1.45, h: 1.55, kind: 'conc', green: 1, slab: 1 },
    { x: 4.7, z: -4.4, w: 2.7, d: 1.9, y0: 2.05, h: 2.15, kind: 'conc', green: 1, slab: 1 },
    // glass blocks around the green plaza
    { x: 2.5, z: -6.1, w: 1.2, d: 1.2, h: 3.5, kind: 'glass', vine: 1, green: 0.9 },
    { x: 2.5, z: -6.1, w: 0.8, d: 0.8, y0: 3.5, h: 4.3, kind: 'glass', green: 0.8, ant: 1 },
    { x: 5.7, z: -1.5, units: 1, w: 1.2, d: 1.2, h: 2.1, kind: 'glass', vine: 1, green: 0.6 },
    { x: -6.3, z: -6.2, units: 1, solar: 1, w: 1.2, d: 1.0, h: 1.9, kind: 'glass', green: 0.5 },
    { x: 6.4, z: -6.2, units: 1, w: 0.9, d: 0.9, h: 2.8, kind: 'glass', vine: 1, green: 0.5 },
    // green-wall block (as in the render's right-hand building)
    { x: 2.2, z: 4.6, w: 1.8, d: 1.8, h: 2.5, kind: 'conc', wallgreen: 1, green: 1 },
    { x: 4.4, z: 5.9, w: 1.6, d: 1.3, h: 1.1, kind: 'brick', gable: 1, green: 0.5 },
    { x: 6.1, z: 3.4, units: 1, w: 1.2, d: 1.2, h: 2.3, kind: 'glass', green: 0.7 },
    // power plant (blue block; three stacks are added below)
    { x: 6.55, z: 6.4, units: 1, solar: 1, w: 1.6, d: 0.7, h: 0.75, kind: 'glass', green: 0.2, flat: 1 }
  ];
  buildings.forEach(function (b, i) {
    b.color = KIND[b.kind] || '#f3eee0';
    b.delay = 60 + i * 38;
    b.shrubs = b.mall
      ? [[0.12, 0.25, 0.08], [0.30, 0.60, 0.11], [0.50, 0.30, 0.09], [0.68, 0.66, 0.10], [0.86, 0.38, 0.08]]
      : (b.kind === 'glass' || b.gable || b.slab) ? [] : [[0.22, 0.30, 0.075], [0.52, 0.66, 0.10], [0.78, 0.30, 0.065]];
  });
  var oval = { x: -5.9, z: -0.25, rx: 0.8, rz: 0.55, delay: 260 };
  var stacks = [[6.0, 6.95], [6.55, 6.95], [7.1, 6.95]].map(function (p, i) { return { x: p[0], z: p[1], h: 2.3 + i * 0.15, delay: 300 + i * 60 }; });

  // The green bus stop (timber slat shelter, planted roof, solar panels, bench) is drawn by drawBusStop().
  var BS = { x0: 0.98, x1: 1.46, z0: -1.62, z1: -0.54, delay: 520 };

  // ---- trees ----
  var trees = [];
  // Species: 0 round broadleaf, 1 columnar, 2 palm, 3 branchy sapling, 4 flowering, 5 shrub
  function pickSp() {
    var r = rand();
    return r < 0.30 ? 0 : r < 0.44 ? 1 : r < 0.58 ? 2 : r < 0.78 ? 3 : r < 0.90 ? 4 : 5;
  }
  function addTree(x, z, size, k, baseY, sp) {
    sp = sp == null ? pickSp() : sp;
    trees.push({
      x: x, z: z, size: size * (0.86 + rand() * 0.34), k: k || 0, baseY: baseY || 0, sp: sp,
      tone: Math.floor(rand() * TREE_GREENS.length), hue: 0.86 + rand() * 0.3,
      lean: (rand() - 0.5) * 0.3, seed: Math.floor(rand() * 1000),
      delay: 240 + (k || 0) * 650 + rand() * 180
    });
  }

  // A few existing street and park trees.
  [[-1.05, -3.4, 0.62], [1.05, -5.7, 0.56], [-1.05, 4.4, 0.58],
   [1.05, 6.0, 0.54], [-4.3, 3.7, 0.70], [-5.6, 5.5, 0.62]]
    .forEach(function (p) { addTree(p[0], p[1], p[2], 0); });

  // The green plan adds street trees along the main road...
  for (var tz = -6.4; tz < 7; tz += 2.2) {
    if (tz < 0.1 || tz > 2.8) {
      addTree(-1.18, tz + 0.25, 0.56, 0.16, 0, 1);
      addTree(1.18, tz, 0.58, 0.20, 0, 2);
    }
  }
  // ...and along the cross street.
  for (var tx = -5.8; tx < 6; tx += 2.4) {
    addTree(tx, 2.66, 0.52, 0.26, 0, (tx * 10 | 0) % 2 ? 4 : 0);
  }
  // Park planting.
  for (var i = 0; i < 16; i++) {
    var a = rand() * PI2;
    var rr = Math.sqrt(rand()) * 2.05;
    addTree(-4.3 + Math.cos(a) * rr, 4.85 + Math.sin(a) * rr * 0.92,
      0.50 + rand() * 0.26, 0.12 + rand() * 0.28);
  }
  // Green roofs and the bus stop.
  addTree(3.9, -5.2, 0.50, 0.34, 2.4);
  addTree(4.7, -4.3, 0.55, 0.42, 2.4);
  addTree(5.6, -5.2, 0.48, 0.38, 2.4);
  addTree(2.5, -6.1, 0.42, 0.50, 3.9);
  addTree(1.62, 0.50, 0.58, 0.28);

  // Keep the street trees clear of the bus stop.
  trees.forEach(function (t) { if (t.x > 0.7 && t.x < 1.8 && t.z > -2.3 && t.z < -0.2 && !t.baseY) t.z = -2.55; });

  // Plantation grid in the park (as in the top-down plan) and filler trees on open ground.
  for (var gx2 = -3.7; gx2 < -2.1; gx2 += 0.5) for (var gz2 = 5.6; gz2 < 6.9; gz2 += 0.5) addTree(gx2, gz2, 0.26, 0.10 + rand() * 0.25, 0, 3);
  function freeAt(x, z) {
    if (Math.abs(x) < 1.5) return false;
    if (z > 0.3 && z < 2.5) return false;
    if (x < -4.7 && x > -7.1 && z > -1.3 && z < 0.5) return false;
    if (x < -1.5 && z > 2.5) return false;
    for (var q = 0; q < buildings.length; q++) {
      var bb = buildings[q];
      if (Math.abs(x - bb.x) < bb.w / 2 + 0.45 && Math.abs(z - bb.z) < bb.d / 2 + 0.45) return false;
    }
    return z < 6.7 && Math.abs(x) < 7.1 && z > -6.6;
  }
  for (var n = 0, tries = 0; n < 16 && tries < 400; tries++) {
    var fx = (rand() - 0.5) * 14.2, fz = (rand() - 0.5) * 13;
    if (!freeAt(fx, fz)) continue;
    addTree(fx, fz, 0.38 + rand() * 0.3, 0.08 + rand() * 0.4);
    n++;
  }

  // Shrub hedges around building bases.
  buildings.forEach(function (b) {
    if (b.y0 || b.slab || b.shelter) return;
    for (var q = 0; q < 3; q++) addTree(b.x + (q % 2 ? 1 : -1) * (b.w / 2 + 0.2), b.z + (rand() - 0.5) * b.d, 0.2, 0.08 + rand() * 0.2, 0, 5);
  });
  // Street lamps and cars.
  var lamps = [];
  for (var lz = -6.9; lz < 7; lz += 1.9) {
    if (lz > 0.3 && lz < 2.5) continue;
    lamps.push({ x: -1.02, z: lz, dir: 1 }); lamps.push({ x: 1.02, z: lz + 0.9, dir: -1 });
  }
  var CARC = ['#fbf6e8', '#d1b88e', '#aac39c', '#ecd08e', '#9fb083'];
  var cars = [
    { ax: 'z', f: -0.45, sp: 0.9, off: 1 }, { ax: 'z', f: -0.45, sp: 0.9, off: 8 }, { ax: 'z', f: 0.45, sp: -0.8, off: 4 },
    { ax: 'z', f: 0.45, sp: -0.8, off: 11 }, { ax: 'x', f: 1.1, sp: 0.7, off: 3 }, { ax: 'x', f: 1.7, sp: -0.75, off: 9 }
  ];
  cars.forEach(function (c, i) { c.col = CARC[i % CARC.length]; });

  // ---- colour helpers ----
  function parse(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function toHex(r, g, b) {
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }
  function shade(hex, f) {
    // flat, matte shading: darker faces drift toward lavender shadow, lighter faces toward paper white
    var c = parse(hex), s2 = parse(SHADOWC), t, o;
    if (f < 1) { t = Math.min(1, (1 - f) * 1.15); o = s2; }
    else { t = Math.min(1, (f - 1) * 1.6); o = [255, 248, 248]; }
    return 'rgb(' + Math.round(c[0] + (o[0] - c[0]) * t) + ',' + Math.round(c[1] + (o[1] - c[1]) * t) + ',' + Math.round(c[2] + (o[2] - c[2]) * t) + ')';
  }
  function mix(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    var ca = parse(a), cb = parse(b);
    return toHex(
      Math.round(ca[0] + (cb[0] - ca[0]) * t),
      Math.round(ca[1] + (cb[1] - ca[1]) * t),
      Math.round(ca[2] + (cb[2] - ca[2]) * t)
    );
  }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function easeOut(t) { t = 1 - t; return 1 - t * t * t; }

  // ---- projection ----
  function depthAt(x, y, z) {
    var rz = x * syaw + z * cyaw;
    return rz * CP - y * SP;
  }
  function proj(x, y, z) {
    var rx = x * cyaw - z * syaw;
    var rz = x * syaw + z * cyaw;
    return {
      x: ox + rx * scale,
      y: oy - (rz * SP + y * CP) * scale,
      d: rz * CP - y * SP
    };
  }
  // ---- hand-made look: wobble, misregistration, hatching ----
  // Every wobble is a function of the point's position on the model, so lines stay put as the model turns.
  function h2(a, b, c) {
    var n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  }
  var WJ = 0.02;                                // wobble, in model units
  var MRX = 0.8, MRY = 0.6;                     // fill/ink misregistration (screen px), set in layout()
  function projJ(x, y, z) {
    var xi = Math.round(x * 64), yi = Math.round(y * 64), zi = Math.round(z * 64);
    return proj(x + (h2(xi, yi, zi) - 0.5) * 2 * WJ, y + (h2(yi, zi, xi + 5) - 0.5) * WJ, z + (h2(zi, xi, yi + 9) - 0.5) * 2 * WJ);
  }
  function pathPoly(pts, mx, my) {
    mx = mx || 0; my = my || 0;
    ctx.beginPath();
    var n = pts.length, i, j, a, b, p, seg, len;
    for (i = 0; i < n; i++) {
      a = pts[i]; b = pts[(i + 1) % n];
      p = projJ(a[0], a[1], a[2]);
      if (i === 0) ctx.moveTo(p.x + mx, p.y + my); else ctx.lineTo(p.x + mx, p.y + my);
      len = Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]) + (b[2] - a[2]) * (b[2] - a[2])) * scale;
      seg = Math.min(8, Math.floor(len / 38));
      for (j = 1; j < seg; j++) {               // long edges wander a little, like a ruled-by-hand line
        p = projJ(a[0] + (b[0] - a[0]) * j / seg, a[1] + (b[1] - a[1]) * j / seg, a[2] + (b[2] - a[2]) * j / seg);
        ctx.lineTo(p.x + mx, p.y + my);
      }
    }
    ctx.closePath();
  }
  function inkA(a) { return 'rgba(' + INKC + ',' + a + ')'; }
  // Fill, then ink the outline a hair off-register (like a two-pass print).
  function inkPoly(pts, fill, lw, alpha) {
    if (fill) { pathPoly(pts, MRX, MRY); ctx.fillStyle = fill; ctx.fill(); }
    if (lw > 0) { pathPoly(pts); ctx.strokeStyle = inkA(alpha == null ? 0.62 : alpha); ctx.lineWidth = lw; ctx.stroke(); }
  }
  function groundQuad(x0, z0, x1, z1, fill, edge) {
    var q = [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]];
    pathPoly(q);
    ctx.fillStyle = fill;
    ctx.fill();
    if (edge) { ctx.strokeStyle = inkA(edge); ctx.lineWidth = 1; ctx.stroke(); }
  }
  // Pencil hatching across a parallelogram face (shaded sides of the model).
  function hatchFace(f, seed, a) {
    var span = Math.abs(f.pts[1][0] - f.pts[0][0]) + Math.abs(f.pts[1][2] - f.pts[0][2]);
    var hgt = Math.abs(f.pts[3][1] - f.pts[0][1]);
    var n = clamp(Math.round((span + hgt) * scale / 7), 3, 26), i, t, u0, v0, u1, v1, pa, pb, e = 0.05;
    ctx.beginPath();
    for (i = 1; i < n; i++) {
      t = i / n * 2;
      u0 = Math.max(0, t - 1); v0 = Math.min(1, t); u1 = Math.min(1, t); v1 = Math.max(0, t - 1);
      u0 += (h2(seed, i, 1) - 0.5) * e; u1 -= h2(seed, i, 2) * e;     // each stroke starts and stops a little differently
      pa = lerp3(f, clamp(u0, 0, 1), clamp(v0, 0, 1)); pb = lerp3(f, clamp(u1, 0, 1), clamp(v1, 0, 1));
      ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
    }
    ctx.strokeStyle = 'rgba(70,52,32,' + a + ')'; ctx.lineWidth = 0.7; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
  }
  // ---- resolution: draw at ~70% while the model is turning, full sharpness once it settles ----
  var dprFull = 1, resF = 1;
  function applyRes(f, force) {
    if (!force && f === resF) return;
    resF = f;
    var dpr = dprFull * f;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
  }
  // ---- layout ----
  var ready = false;
  function layout() {
    var rect = stage.getBoundingClientRect();
    ready = rect.width >= 40 && rect.height >= 40;   // hidden (display:none) stages measure 0: wait until shown
    if (!ready) return;
    if (scrollMode) stageTop = parseFloat(getComputedStyle(stage).top) || 0;
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    dprFull = Math.min(window.devicePixelRatio || 1, 1.5);
    applyRes(resF, true);

    var pad = Math.max(16, Math.min(W, H) * 0.055);
    scale = Math.min(
      (W - 2 * pad) / (2 * R),
      (H - 2 * pad) / (2 * R * SP + MAXH * CP)
    ) * 1.0;
    ox = W / 2;
    var contentH = (2 * R * SP + MAXH * CP) * scale;
    oy = Math.max(pad, (H - contentH) / 2) + (R * SP + MAXH * CP) * scale;

    sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, BG_TOP);
    sky.addColorStop(1, BG_BOT);

    var m = clamp(scale * 0.017, 0.5, 1.5);
    MRX = m; MRY = m * 0.75;
    ctx.lineJoin = 'round';
    stage.style.setProperty('--grain', grainURL());
  }

  // film/paper grain, built once and laid over the stage with CSS
  var grainData = '';
  function grainURL() {
    if (grainData) return grainData;
    try {
      var g = document.createElement('canvas'); g.width = g.height = 160;
      var gc = g.getContext('2d'), id = gc.createImageData(160, 160), r = rng(31), i, v;
      for (i = 0; i < 160 * 160; i++) {
        v = r() > 0.5 ? 255 : 40;
        id.data[i * 4] = v; id.data[i * 4 + 1] = v; id.data[i * 4 + 2] = v - 12; id.data[i * 4 + 3] = Math.floor(r() * 70);
      }
      gc.putImageData(id, 0, 0);
      grainData = 'url(' + g.toDataURL('image/png') + ')';
    } catch (e) { grainData = 'none'; }
    return grainData;
  }

  // ---- growth / reveal ----
  function growFor(delay, now) {
    if (reduce) return 1;
    if (!started) return 0;
    var p = (now - started - delay) / 700;
    return p <= 0 ? 0 : p >= 1 ? 1 : easeOut(p);
  }
  function treeScene(t) {
    if (t.k <= 0) return 1;
    return easeOut(clamp((scene - t.k) / (1 - t.k), 0, 1));
  }

  // ---- ground ----
  var WATER = '#cbd8b3', WATER_D = '#bfd1b4';

  // drafting-style compass ring on the table, turning with the model
  function drawRing() {
    var RR = 11.25, y = -PLT, i, a, p, q, N = 180, deg;
    ctx.beginPath();
    for (i = 0; i <= N; i++) {
      a = i / N * PI2; p = proj(Math.cos(a) * RR, y, Math.sin(a) * RR);
      if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    }
    ctx.setLineDash([1.2, 5.5]); ctx.lineCap = 'round';
    ctx.strokeStyle = inkA(0.5); ctx.lineWidth = 1.5; ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    for (i = 0; i < 36; i++) {
      deg = i * 10; a = deg * Math.PI / 180;
      var long = deg % 90 === 0, mid = deg % 30 === 0, r0 = RR - (long ? 0.5 : mid ? 0.32 : 0.18), r1 = RR + (long ? 0.5 : mid ? 0.32 : 0.18);
      p = proj(Math.cos(a) * r0, y, Math.sin(a) * r0); q = proj(Math.cos(a) * r1, y, Math.sin(a) * r1);
      ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
    }
    ctx.strokeStyle = inkA(0.55); ctx.lineWidth = 1; ctx.stroke();
    ctx.lineCap = 'butt';
    if (W > 520) {
      ctx.font = 'italic ' + (W < 800 ? 13 : 16) + 'px "Instrument Serif", Georgia, serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = inkA(0.85);
      var L = [['N', -Math.PI / 2], ['E', 0], ['S', Math.PI / 2], ['W', Math.PI]];
      for (i = 0; i < 4; i++) { p = proj(Math.cos(L[i][1]) * (RR + 1.15), y, Math.sin(L[i][1]) * (RR + 1.15)); ctx.fillText(L[i][0], p.x, p.y); }
    }
    // a small pointer marks where you are looking from
    p = proj(-syaw * (RR - 0.62), y, -cyaw * (RR - 0.62));
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 7); ctx.lineTo(p.x - 5, p.y + 3); ctx.lineTo(p.x + 5, p.y + 3); ctx.closePath();
    ctx.fillStyle = inkA(0.85); ctx.fill();
  }

  // the board the model is built on: soft shadow on the table, then four card sides
  function drawPlinth() {
    var g = G + 0.02, sh = [[-g + 0.5, -PLT, -g + 0.7], [g + 1.4, -PLT, -g + 0.7], [g + 1.4, -PLT, g + 0.9], [-g + 0.5, -PLT, g + 0.9]];
    pathPoly(sh); ctx.fillStyle = 'rgba(92,70,44,0.26)'; ctx.fill();
    var sides = [
      { pts: [[-g, -PLT, -g], [g, -PLT, -g], [g, 0, -g], [-g, 0, -g]], f: 0.66 },
      { pts: [[g, -PLT, g], [-g, -PLT, g], [-g, 0, g], [g, 0, g]], f: 0.86 },
      { pts: [[g, -PLT, -g], [g, -PLT, g], [g, 0, g], [g, 0, -g]], f: 1.0 },
      { pts: [[-g, -PLT, g], [-g, -PLT, -g], [-g, 0, -g], [-g, 0, g]], f: 0.74 }
    ];
    sides.forEach(function (sd) { sd.d = faceDepth(sd.pts); });
    sides.sort(function (a, b) { return b.d - a.d; });
    sides.forEach(function (sd, i) {
      inkPoly(sd.pts, shade('#dfd5c5', sd.f), 1.2, 0.7);
      if (sd.f < 0.9) hatchFace({ pts: sd.pts }, 40 + i, 0.22);
    });
  }

  function drawGround() {
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // a flat paper-cut sun, with a faint dashed orbit around it
    var sx0 = W * 0.7, sy0 = H * 0.19, sr = Math.min(W, H) * 0.085;
    organic(sx0, sy0, sr, sr, 77, 14, 0.015);
    ctx.fillStyle = 'rgba(251,249,244,0.8)'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(sx0, sy0, sr * 1.75, sr * 1.75, 0, 0, PI2);
    ctx.setLineDash([1.2, 6]); ctx.lineCap = 'round'; ctx.strokeStyle = inkA(0.3); ctx.lineWidth = 1.3; ctx.stroke();
    ctx.setLineDash([]); ctx.lineCap = 'butt';

    drawRing();
    drawPlinth();

    // board top: blush, picking up a little sage as the plan goes green
    var top = [[-G, 0, -G], [G, 0, -G], [G, 0, G], [-G, 0, G]];
    inkPoly(top, mix('#f3ecda', '#e8e8d3', scene * 0.6), 1.3, 0.7);

    // harbour along the north edge, with hand-drawn ripples
    groundQuad(-G, -G, G, -6.95, WATER);
    ctx.beginPath();
    for (var wr = 0; wr < 3; wr++) {
      var wz = -7.32 + wr * 0.17, off = wr * 1.3;
      for (var wx = -G + 0.4; wx < G - 0.4; wx += 0.1) {
        var wp = proj(wx, 0, wz + Math.sin(wx * 2.4 + off) * 0.03);
        if (wx < -G + 0.45) ctx.moveTo(wp.x, wp.y); else if (((wx * 10) | 0) % 9 === 0) ctx.moveTo(wp.x, wp.y); else ctx.lineTo(wp.x, wp.y);
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1; ctx.stroke();
    groundQuad(-G, -6.95, G, -6.8, '#f4eede', 0.5);

    // Park.
    groundQuad(-6.75, 2.55, -1.5, G - 0.3, mix('#e7d6c9', '#bccaa3', scene), 0.3);

    // Mall forecourt.
    groundQuad(2.8, -5.9, 6.65, -2.9, '#eae3cf', 0.25);

    // Roads and pavements.
    groundQuad(-1.2, -G, 1.2, G, '#d1c9bb');
    groundQuad(-0.82, -G, 0.82, G, '#c3bbac');
    groundQuad(-G, 0.6, G, 2.2, '#d1c9bb');
    groundQuad(-G, 0.85, G, 1.95, '#c3bbac');

    // Park path and pond.
    groundQuad(-6.5, 4.9, -1.7, 5.22, '#f3eddc', 0.3);
    var pc = proj(-5.55, 0, 3.55);
    ctx.beginPath();
    ctx.ellipse(pc.x, pc.y, 0.78 * scale, 0.78 * scale * SP, 0, 0, PI2);
    ctx.fillStyle = mix('#d7e2d0', '#cbdac2', scene);
    ctx.fill();
    ctx.strokeStyle = inkA(0.5); ctx.lineWidth = 1; ctx.stroke();

    // Lane dashes.
    for (var dz = -G + 0.6; dz < G; dz += 1.4) {
      if (dz > 0.4 && dz < 2.4) continue;
      groundQuad(-0.05, dz, 0.05, dz + 0.55, PAPER);
    }
    for (var dx = -G + 0.6; dx < G; dx += 1.4) {
      if (dx > -1.5 && dx < 1.5) continue;
      groundQuad(dx, 1.36, dx + 0.55, 1.44, PAPER);
    }

    // Crosswalks.
    for (var ix = -0.7; ix < 0.7; ix += 0.26) {
      groundQuad(ix, 0.26, ix + 0.13, 0.55, PAPER);
      groundQuad(ix, 2.25, ix + 0.13, 2.54, PAPER);
    }

    // Pads under buildings, so they sit on the ground.
    for (var i = 0; i < buildings.length; i++) {
      var b = buildings[i];
      groundQuad(b.x - b.w / 2 - 0.18, b.z - b.d / 2 - 0.18,
        b.x + b.w / 2 + 0.18, b.z + b.d / 2 + 0.18, '#e6dec7', 0.18);
    }
  }

  // ---- shadows ----
  function convexHull(points) {
    points = points.slice().sort(function (a, b) {
      return a[0] - b[0] || a[1] - b[1];
    });
    if (points.length < 3) return points;
    function cross(o, a, b) {
      return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    }
    var lower = [], upper = [], i;
    for (i = 0; i < points.length; i++) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], points[i]) <= 0) lower.pop();
      lower.push(points[i]);
    }
    for (i = points.length - 1; i >= 0; i--) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], points[i]) <= 0) upper.pop();
      upper.push(points[i]);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  function drawShadows(now) {
    for (var i = 0; i < buildings.length; i++) {
      var b = buildings[i];
      var grow = growFor(b.delay, now);
      if (grow <= 0) continue;
      var h = b.h * grow;
      var sx = h * 0.62, sz = h * 0.2;
      var x0 = b.x - b.w / 2, x1 = b.x + b.w / 2;
      var z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
      var hull = convexHull([
        [x0, z0], [x1, z0], [x1, z1], [x0, z1],
        [x0 + sx, z0 + sz], [x1 + sx, z0 + sz],
        [x1 + sx, z1 + sz], [x0 + sx, z1 + sz]
      ]);
      pathPoly(hull.map(function (p) { return [p[0], 0, p[1]]; }));
      ctx.fillStyle = 'rgba(92,70,44,0.30)';
      ctx.fill();
    }

    for (var j = 0; j < trees.length; j++) {
      var t = trees[j];
      if (t.baseY > 0.05) continue;
      var k = treeScene(t) * growFor(t.delay, now);
      if (k <= 0.02) continue;
      var p = proj(t.x, 0, t.z);
      var r = t.size * k * 1.12 * scale;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * SP, 0, 0, PI2);
      ctx.fillStyle = 'rgba(92,70,44,0.24)';
      ctx.fill();
    }
  }

  // ---- boxes ----
  function faceDepth(pts) {
    var d = 0;
    for (var i = 0; i < pts.length; i++) d += depthAt(pts[i][0], pts[i][1], pts[i][2]);
    return d / pts.length;
  }

  function drawRoofShrubs(b, y) {
    var a = clamp((scene - 0.32) / 0.68, 0, 1) * (b.green || 1);
    if (a <= 0.01 || !b.shrubs || !b.shrubs.length) return;
    var x0 = b.x - b.w / 2, z0 = b.z - b.d / 2;
    ctx.globalAlpha = a;
    for (var i = 0; i < b.shrubs.length; i++) {
      var s = b.shrubs[i];
      var p = proj(x0 + s[0] * b.w, y + 0.012, z0 + s[1] * b.d);
      var r = Math.max(1.6, s[2] * scale);
      blobInk(p.x, p.y, r, r * 0.8, 300 + i, '#8aa87e', 8, 0.2, 0.9);
      blobInk(p.x - r * 0.25, p.y - r * 0.25, r * 0.5, r * 0.4, 330 + i, '#b9cfa3', 6, 0.2, 0);
    }
    ctx.globalAlpha = 1;
  }

  function lerp3(f, u, v) {
    var p = f.pts, bx = p[0][0] + (p[1][0] - p[0][0]) * u, bz = p[0][2] + (p[1][2] - p[0][2]) * u;
    var y = p[0][1] + (p[3][1] - p[0][1]) * v;
    return proj(bx, y, bz);
  }
  function drawVines(f, g, seed) {
    var us = [0.2, 0.52, 0.8];
    for (var k = 0; k < us.length; k++) {
      var top = clamp(g * (0.62 + 0.38 * ((seed * 7 + k * 3) % 5) / 4), 0, 1), w = 0.05, pts = [], i;
      if (top < 0.03) continue;
      for (i = 0; i <= 8; i++) { var v = top * i / 8; pts.push(lerp3(f, us[k] - w + 0.025 * Math.sin(i * 1.9 + k + seed), v)); }
      for (i = 8; i >= 0; i--) { var v2 = top * i / 8; pts.push(lerp3(f, us[k] + w + 0.03 * Math.sin(i * 2.3 + k * 2 + seed), v2)); }
      ctx.beginPath(); ctx.moveTo(pts[0].x + MRX, pts[0].y + MRY);
      for (i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x + MRX, pts[i].y + MRY);
      ctx.closePath(); ctx.fillStyle = 'rgba(112,148,102,0.95)'; ctx.fill();
      ctx.strokeStyle = inkA(0.45); ctx.lineWidth = 0.7; ctx.stroke();
      // little leaf ticks along the stem
      ctx.beginPath();
      for (i = 1; i < 8; i += 2) {
        var lp = lerp3(f, us[k] + 0.03 * Math.sin(i + k), top * i / 8), lr = Math.max(1.6, 0.06 * scale), sd = (i + k) % 2 ? 1 : -1;
        ctx.moveTo(lp.x, lp.y); ctx.lineTo(lp.x + sd * lr * 1.6, lp.y - lr * 0.9);
      }
      ctx.strokeStyle = 'rgba(176,204,150,0.95)'; ctx.lineWidth = 1.4; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
    }
  }
  function drawBox(b, now) {
    var grow = growFor(b.delay, now);
    if (grow <= 0.001) return;
    var y0 = b.y0 || 0;
    var x0 = b.x - b.w / 2, x1 = b.x + b.w / 2;
    var z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
    var y1 = y0 + (b.h - y0) * grow;
    if (y1 - y0 < 0.015) return;
    var tiny = Math.min(b.w, b.d) < 0.3 || (b.h - y0) < 0.08;
    var olw = tiny ? 0.6 : 1.15, oa = tiny ? 0.42 : 0.66;

    var g = clamp(scene * (b.green || 1), 0, 1);
    var wallMix = b.vine ? g * 0.18 : g * 0.7;
    var faces = [
      { pts: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], f: 0.62, gm: wallMix * 0.75 },
      { pts: [[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]], f: 0.84, gm: wallMix * 0.75 },
      { pts: [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], f: 1.05, gm: wallMix },
      { pts: [[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]], f: 0.74, gm: wallMix }
    ];
    for (var i = 0; i < faces.length; i++) faces[i].depth = faceDepth(faces[i].pts);
    faces.sort(function (a, b2) { return b2.depth - a.depth; });
    var seed = Math.abs(Math.round(b.x * 3 + b.z * 5));

    for (var j = 0; j < faces.length; j++) {
      var face = faces[j];
      inkPoly(face.pts, shade(mix(b.color, GREEN_WALL, face.gm), face.f), olw, oa);
      var fh = y1 - y0;
      if (b.slab) continue;
      if (face.f < 0.8 && !tiny) hatchFace(face, seed * 7 + j, 0.2);
      if (!tiny && (b.kind === 'glass' || b.kind === 'brick')) {
        var isGlass = b.kind === 'glass';
        var nf = Math.max(2, Math.round(fh / (isGlass ? 0.42 : 0.3)));
        ctx.beginPath();
        for (var q = 1; q < nf; q++) {
          var vv = q / nf + (h2(seed, j, q) - 0.5) * 0.05;     // floors are not quite evenly spaced
          var pa = lerp3(face, 0, vv), pb = lerp3(face, 1, vv);
          ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y);
        }
        ctx.strokeStyle = isGlass ? 'rgba(251,246,232,0.8)' : 'rgba(105,82,66,0.28)';
        ctx.lineWidth = isGlass ? 1 : 0.7; ctx.stroke();
        if (isGlass) {
          var wide = Math.abs(face.pts[1][0] - face.pts[0][0]) + Math.abs(face.pts[1][2] - face.pts[0][2]);
          var nm = Math.max(1, Math.round(wide / 0.55));
          ctx.beginPath();
          for (q = 1; q < nm; q++) {
            var ma = lerp3(face, q / nm, 0), mb = lerp3(face, q / nm, 1);
            ctx.moveTo(ma.x, ma.y); ctx.lineTo(mb.x, mb.y);
          }
          ctx.strokeStyle = 'rgba(251,246,232,0.45)'; ctx.lineWidth = 0.8; ctx.stroke();
          // a few pale panes, picked by hand rather than a lit-window pattern
          var nf2 = Math.max(2, Math.round(fh / 0.42)), pn2 = 0;
          ctx.beginPath();
          for (var rr2 = 0; rr2 < nf2; rr2++) for (var cc = 0; cc < nm; cc++) {
            if (h2(seed + cc, j * 9 + rr2, 17) > 0.12) continue;
            var w1 = lerp3(face, (cc + 0.18) / nm, (rr2 + 0.2) / nf2), w2 = lerp3(face, (cc + 0.82) / nm, (rr2 + 0.2) / nf2);
            var w3 = lerp3(face, (cc + 0.82) / nm, (rr2 + 0.8) / nf2), w4 = lerp3(face, (cc + 0.18) / nm, (rr2 + 0.8) / nf2);
            ctx.moveTo(w1.x, w1.y); ctx.lineTo(w2.x, w2.y); ctx.lineTo(w3.x, w3.y); ctx.lineTo(w4.x, w4.y); ctx.closePath(); pn2++;
          }
          if (pn2) { ctx.fillStyle = 'rgba(255,250,246,0.7)'; ctx.fill(); }
        }
      }
      if (b.vine && g > 0.04) drawVines(face, g, seed + j);
      if (b.wallgreen && g > 0.04) {
        for (q = 0; q < 22; q++) {
          var lp = lerp3(face, ((q * 37) % 23) / 23, g * (((q * 53) % 17) / 17));
          blobInk(lp.x, lp.y, Math.max(1.6, 0.085 * scale), Math.max(1.4, 0.07 * scale), 500 + q + seed, q % 3 ? '#8aa87e' : '#bcd2a6', 6, 0.25, 0.6);
        }
      }
    }

    // Roof.
    if (b.gable) {
      var rh = Math.min(b.w, b.d) * 0.36, xc = b.x, zc = b.z, polys, longX = b.w >= b.d;
      var wallC = shade(mix(b.color, GREEN_WALL, g * 0.4), 0.8);
      var roofC = mix('#c1a87e', GREEN_ROOF, g * 0.55);
      if (longX) polys = [
        { p: [[x0, y1, z0], [x1, y1, z0], [x1, y1 + rh, zc], [x0, y1 + rh, zc]], c: shade(roofC, 0.8) },
        { p: [[x1, y1, z1], [x0, y1, z1], [x0, y1 + rh, zc], [x1, y1 + rh, zc]], c: shade(roofC, 1.05) },
        { p: [[x0, y1, z0], [x0, y1, z1], [x0, y1 + rh, zc]], c: wallC },
        { p: [[x1, y1, z1], [x1, y1, z0], [x1, y1 + rh, zc]], c: wallC }];
      else polys = [
        { p: [[x0, y1, z1], [x0, y1, z0], [xc, y1 + rh, z0], [xc, y1 + rh, z1]], c: shade(roofC, 0.8) },
        { p: [[x1, y1, z0], [x1, y1, z1], [xc, y1 + rh, z1], [xc, y1 + rh, z0]], c: shade(roofC, 1.05) },
        { p: [[x0, y1, z0], [x1, y1, z0], [xc, y1 + rh, z0]], c: wallC },
        { p: [[x1, y1, z1], [x0, y1, z1], [xc, y1 + rh, z1]], c: wallC }];
      polys.forEach(function (o) { o.d = faceDepth(o.p); });
      polys.sort(function (a, b2) { return b2.d - a.d; });
      polys.forEach(function (o) { inkPoly(o.p, o.c, 1.1, 0.62); });
    } else {
      var top = [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
      var rg = b.slab ? clamp(scene * 1.0, 0, 1) : clamp(scene * (b.green || 1) * 0.95, 0, 1);
      inkPoly(top, shade(mix(b.slab ? '#eae5d5' : b.color, GREEN_ROOF, rg), 1.06), tiny ? 0.6 : 1.2, tiny ? 0.42 : 0.7);
      if (b.slab && rg > 0.2) {
        for (var s2 = 0; s2 < 9; s2++) {
          var sp = proj(x0 + ((s2 * 0.37) % 1) * b.w, y1 + 0.02, z0 + (0.15 + ((s2 * 0.61) % 0.7)) * b.d);
          ctx.globalAlpha = rg;
          blobInk(sp.x, sp.y, Math.max(1.8, 0.1 * scale), Math.max(1.5, 0.08 * scale), 600 + s2, '#98b387', 7, 0.22, 0.7);
          ctx.globalAlpha = 1;
        }
      }
      if (b.solar) for (var pr = 0; pr < 2; pr++) for (var pc2 = 0; pc2 < 4; pc2++) {
        var qx = x0 + b.w * (0.1 + pc2 * 0.21), qz = z0 + b.d * (0.12 + pr * 0.42), qw = b.w * 0.17, qd = b.d * 0.34;
        inkPoly([[qx, y1 + 0.012, qz], [qx + qw, y1 + 0.012, qz], [qx + qw, y1 + 0.012, qz + qd], [qx, y1 + 0.012, qz + qd]], '#98b587', 0.7, 0.5);
      }
      if (b.units && grow > 0.95) {
        drawBox({ x: b.x - b.w * 0.22, z: b.z + b.d * 0.15, w: 0.22, d: 0.16, y0: y1, h: y1 + 0.1, kind: 'conc', color: '#ded9d1', delay: 0, green: 0, shrubs: [] }, now);
        drawBox({ x: b.x + b.w * 0.2, z: b.z - b.d * 0.18, w: 0.16, d: 0.16, y0: y1, h: y1 + 0.14, kind: 'conc', color: '#cbc6be', delay: 0, green: 0, shrubs: [] }, now);
      }
      if (!b.shelter && b.w > 1.1 && !b.slab && b.kind !== 'glass') drawRoofShrubs(b, y1);
    }
    // Slab columns and antennae.
    if (b.slab && grow > 0.95) {
      [[x0 + 0.1, z1 - 0.1], [x1 - 0.1, z1 - 0.1], [x1 - 0.1, z0 + 0.1], [x0 + 0.1, z0 + 0.1]].forEach(function (c) {
        var cb = proj(c[0], y0 - 0.6, c[1]), ct = proj(c[0], y0, c[1]);
        ctx.beginPath(); ctx.moveTo(cb.x, cb.y); ctx.lineTo(ct.x, ct.y);
        ctx.strokeStyle = inkA(0.5); ctx.lineWidth = Math.max(1, 0.04 * scale); ctx.stroke();
      });
    }
    if (b.ant && grow > 0.9) {
      var ab = proj(b.x, y1, b.z), at = proj(b.x, y1 + 0.45, b.z);
      ctx.beginPath(); ctx.moveTo(ab.x, ab.y); ctx.lineTo(at.x, at.y);
      ctx.strokeStyle = inkA(0.8); ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(at.x, at.y, 1.8, 0, PI2); ctx.fillStyle = inkA(0.85); ctx.fill();
    }
  }

  function drawStack(st, now) {
    var gr = growFor(st.delay, now);
    if (gr <= 0.01) return;
    var bs = proj(st.x, 0, st.z), tp = proj(st.x, st.h * gr, st.z), rr = 0.17 * scale;
    // banded (cel-shaded) body, like card painted in three flat tones
    var grad = ctx.createLinearGradient(bs.x - rr, 0, bs.x + rr, 0);
    grad.addColorStop(0, '#d7d0c5'); grad.addColorStop(0.34, '#d7d0c5');
    grad.addColorStop(0.34, '#f4f1e6'); grad.addColorStop(0.7, '#f4f1e6');
    grad.addColorStop(0.7, '#a7ba97'); grad.addColorStop(1, '#a7ba97');
    ctx.beginPath(); ctx.moveTo(bs.x - rr, bs.y); ctx.lineTo(tp.x - rr * 0.8, tp.y); ctx.lineTo(tp.x + rr * 0.8, tp.y); ctx.lineTo(bs.x + rr, bs.y);
    ctx.ellipse(bs.x, bs.y, rr, rr * SP, 0, 0, Math.PI, false); ctx.closePath();
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = inkA(0.62); ctx.lineWidth = 1.1; ctx.stroke();
    // a painted stripe near the top
    var s1 = proj(st.x, st.h * gr * 0.78, st.z), s2 = proj(st.x, st.h * gr * 0.9, st.z);
    ctx.beginPath(); ctx.moveTo(s1.x - rr * (1 - 0.2 * 0.78), s1.y); ctx.lineTo(s2.x - rr * (1 - 0.2 * 0.9), s2.y); ctx.lineTo(s2.x + rr * (1 - 0.2 * 0.9), s2.y); ctx.lineTo(s1.x + rr * (1 - 0.2 * 0.78), s1.y); ctx.closePath();
    ctx.fillStyle = 'rgba(218,201,173,0.9)'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(tp.x, tp.y, rr * 0.8, rr * 0.8 * SP, 0, 0, PI2); ctx.fillStyle = '#928874'; ctx.fill();
    ctx.strokeStyle = inkA(0.62); ctx.stroke();
  }

  // ---- trees: hand-cut shapes, two flat tones, ink outline ----
  // A closed blob whose radius wanders a little around the circle (seeded, so it never shimmers).
  function organic(cx, cy, rx, ry, seed, n, amp) {
    n = n || 9; amp = amp == null ? 0.16 : amp;
    var pts = [], i, a, k, p, q;
    for (i = 0; i < n; i++) {
      a = i / n * PI2; k = 1 + (h2(seed, i, 11) - 0.5) * 2 * amp;
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    ctx.beginPath();
    ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
    for (i = 0; i < n; i++) {
      p = pts[i]; q = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    ctx.closePath();
  }
  function blobInk(cx, cy, rx, ry, seed, fill, n, amp, lw) {
    organic(cx + MRX, cy + MRY, rx, ry, seed, n, amp);
    ctx.fillStyle = fill; ctx.fill();
    if (lw) { organic(cx, cy, rx, ry, seed, n, amp); ctx.strokeStyle = inkA(0.62); ctx.lineWidth = lw; ctx.stroke(); }
  }
  function tuft(x, y, r, seed, col) {            // a couple of quick leaf marks
    ctx.beginPath();
    for (var i = 0; i < 3; i++) {
      var a = h2(seed, i, 3) * PI2, rr = r * (0.55 + 0.45 * h2(seed, i, 4)), px = x + Math.cos(a) * rr * 0.6, py = y + Math.sin(a) * rr * 0.5;
      ctx.moveTo(px - r * 0.16, py + r * 0.06); ctx.quadraticCurveTo(px, py - r * 0.2, px + r * 0.16, py + r * 0.06);
    }
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
  }
  function drawTree(t, k) {
    if (k <= 0.004) return;
    var size = t.size * k, sp = t.sp, sd = t.seed;
    var base = proj(t.x, t.baseY, t.z);
    var hgt = sp === 2 ? 2.1 : sp === 1 ? 1.7 : sp === 5 ? 0.35 : 1.55;
    var top = proj(t.x, t.baseY + size * hgt, t.z);
    top.x += t.lean * size * scale * (sp === 2 ? 1.6 : 0.6);
    var r = Math.max(2, size * 1.05 * scale);
    var pal = TREE_GREENS[t.tone], hu = t.hue, i, a;
    var c0 = shade(pal[0], hu), c1 = shade(pal[1], hu), c2 = shade(pal[2], hu);
    var lw = r > 5 ? 1.1 : 0.8;
    ctx.beginPath(); ctx.ellipse(base.x, base.y, r * (sp === 2 ? 0.55 : 0.8), r * (sp === 2 ? 0.55 : 0.8) * SP, 0, 0, PI2); ctx.fillStyle = 'rgba(92,70,44,0.3)'; ctx.fill();
    if (sp === 5) {                        // shrub
      blobInk(base.x - r * 0.3, base.y - r * 0.3, r * 0.55, r * 0.46, sd, c0, 8, 0.2, lw);
      blobInk(base.x + r * 0.28, base.y - r * 0.28, r * 0.5, r * 0.42, sd + 1, shade(pal[0], hu * 1.08), 8, 0.2, lw);
      blobInk(base.x - r * 0.02, base.y - r * 0.52, r * 0.46, r * 0.4, sd + 2, c1, 8, 0.2, lw);
      return;
    }
    // trunk
    ctx.beginPath(); ctx.moveTo(base.x, base.y);
    ctx.quadraticCurveTo(base.x + (top.x - base.x) * 0.15, (base.y + top.y) / 2, top.x, top.y + r * 0.2);
    ctx.strokeStyle = inkA(0.7); ctx.lineWidth = Math.max(1.6, r * 0.15 + 1.2); ctx.stroke();
    ctx.strokeStyle = sp === 2 ? '#c3b295' : '#a49478'; ctx.lineWidth = Math.max(1, r * 0.15); ctx.stroke();
    var cy = top.y - r * 0.22;
    if (sp === 2) {                        // palm: leaf-shaped fronds, each inked
      var n = 8;
      for (i = 0; i < n; i++) {
        a = i / n * PI2 + (sd % 100) * 0.06;
        var ca = Math.cos(a), sa = Math.sin(a);
        var mx = top.x + ca * r * 0.8, my = top.y - r * 0.55 + sa * r * 0.2;
        var fx = top.x + ca * r * 1.25, fy = top.y + sa * r * 0.45 + r * 0.45, pw = r * 0.2;
        ctx.beginPath(); ctx.moveTo(top.x, top.y);
        ctx.quadraticCurveTo(mx - sa * pw, my + ca * pw * 0.5, fx, fy);
        ctx.quadraticCurveTo(mx + sa * pw, my - ca * pw * 0.5, top.x, top.y);
        ctx.fillStyle = i % 2 ? c0 : c1; ctx.fill();
        ctx.strokeStyle = inkA(0.6); ctx.lineWidth = 0.8; ctx.stroke();
      }
      blobInk(top.x, top.y + r * 0.1, Math.max(1.5, r * 0.15), Math.max(1.3, r * 0.13), sd + 4, '#a07656', 6, 0.15, 0.6);
      return;
    }
    if (sp === 3) {                        // branchy sapling
      for (i = 0; i < 4; i++) {
        a = -0.4 + i * 0.9 + (sd % 7) * 0.05;
        var bx = top.x + Math.cos(a * 2.2) * r * 0.85, by = cy + r * 0.05 + Math.sin(a * 3.1) * r * 0.45;
        ctx.beginPath(); ctx.moveTo(top.x, top.y + r * 0.35); ctx.lineTo(bx, by);
        ctx.strokeStyle = inkA(0.65); ctx.lineWidth = Math.max(0.8, r * 0.07); ctx.stroke();
        blobInk(bx, by, r * 0.42, r * 0.36, sd + i, c0, 7, 0.2, lw);
        blobInk(bx - r * 0.1, by - r * 0.1, r * 0.25, r * 0.2, sd + i + 9, c1, 6, 0.2, 0);
      }
      blobInk(top.x, cy - r * 0.25, r * 0.4, r * 0.34, sd + 7, c1, 7, 0.2, lw);
      return;
    }
    if (sp === 1) {                        // columnar
      blobInk(top.x, cy - r * 0.35, r * 0.6, r * 1.28, sd, c0, 10, 0.08, lw);
      blobInk(top.x - r * 0.12, cy - r * 0.5, r * 0.4, r * 1.0, sd + 1, c1, 9, 0.1, 0);
      if (r > 5) { tuft(top.x - r * 0.1, cy - r * 0.2, r, sd, shade(pal[0], 0.8)); tuft(top.x, cy - r * 0.9, r, sd + 5, shade(pal[0], 0.8)); }
      return;
    }
    // 0 round, 4 flowering (wider, with blossoms)
    var wide = sp === 4 ? 1.18 : 1;
    blobInk(top.x, cy, r * 0.98 * wide, r * 0.9, sd, c0, 11, 0.16, lw);              // shadow mass
    blobInk(top.x - r * 0.13, cy - r * 0.14, r * 0.68 * wide, r * 0.62, sd + 1, c1, 9, 0.18, 0);   // light mass
    if (r > 5) blobInk(top.x - r * 0.3, cy - r * 0.32, r * 0.3, r * 0.25, sd + 2, c2, 7, 0.2, 0);
    if (r > 6) { tuft(top.x + r * 0.35, cy + r * 0.3, r, sd, shade(pal[0], 0.78)); tuft(top.x - r * 0.1, cy + r * 0.05, r, sd + 3, shade(pal[0], 0.78)); }
    if (sp === 4) for (i = 0; i < 12; i++) {
      a = i * 1.7 + sd;
      var bx2 = top.x + Math.cos(a) * r * 0.8 * Math.sqrt((i % 5 + 1) / 5), by2 = cy + Math.sin(a * 1.3) * r * 0.62 * Math.sqrt((i % 4 + 1) / 4);
      ctx.beginPath(); ctx.arc(bx2, by2, Math.max(1.2, r * 0.095), 0, PI2); ctx.fillStyle = i % 3 ? '#d7c29d' : '#efe6cf'; ctx.fill();
    }
  }

  function drawLamp(l) {
    var p = proj(l.x, 0, l.z), tp = proj(l.x, 0.66, l.z), hd = proj(l.x + l.dir * 0.16, 0.66, l.z);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tp.x, tp.y); ctx.lineTo(hd.x, hd.y);
    ctx.strokeStyle = inkA(0.7); ctx.lineWidth = Math.max(1, 0.028 * scale); ctx.stroke();
    ctx.beginPath(); ctx.arc(hd.x, hd.y, Math.max(1.6, 0.05 * scale), 0, PI2); ctx.fillStyle = PAPER; ctx.fill();
    ctx.strokeStyle = inkA(0.7); ctx.lineWidth = 0.8; ctx.stroke();
  }
  function carPos(c, now) {
    var v = (((now * 0.00055 * c.sp + c.off) % 15) + 15) % 15 - 7.5;
    return c.ax === 'z' ? { x: c.f, z: v } : { x: v, z: c.f };
  }
  function drawCar(c, now) {
    var p = carPos(c, now), alongZ = c.ax === 'z';
    var w = alongZ ? 0.2 : 0.4, d = alongZ ? 0.4 : 0.2;
    drawBox({ x: p.x, z: p.z, w: w, d: d, y0: 0, h: 0.1, kind: 'conc', color: c.col, delay: 0, green: 0, shrubs: [] }, now + 5000);
    drawBox({ x: p.x, z: p.z, w: alongZ ? 0.17 : 0.22, d: alongZ ? 0.22 : 0.17, y0: 0.1, h: 0.17, kind: 'conc', color: '#e6ebdb', delay: 0, green: 0, shrubs: [] }, now + 5000);
  }
  function drawOval(o, now) {                 // the planter ring beside the park
    var gr = growFor(o.delay, now); if (gr <= 0.01) return;
    var N = 28, h = 0.34 * gr, segs = [], i, a0, a1;
    for (i = 0; i < N; i++) {
      a0 = i / N * PI2; a1 = (i + 1) / N * PI2;
      var pts = [[o.x + Math.cos(a0) * o.rx, 0, o.z + Math.sin(a0) * o.rz], [o.x + Math.cos(a1) * o.rx, 0, o.z + Math.sin(a1) * o.rz],
        [o.x + Math.cos(a1) * o.rx, h, o.z + Math.sin(a1) * o.rz], [o.x + Math.cos(a0) * o.rx, h, o.z + Math.sin(a0) * o.rz]];
      segs.push({ pts: pts, d: faceDepth(pts), f: 0.74 + 0.3 * Math.cos((a0 + a1) / 2 - camYaw + 0.8) });
    }
    segs.sort(function (a, b2) { return b2.d - a.d; });
    segs.forEach(function (sg) { pathPoly(sg.pts); ctx.fillStyle = shade('#d1dabe', sg.f); ctx.fill(); });
    var ring = [], inner = [];
    for (i = 0; i < N; i++) { a0 = i / N * PI2; ring.push([o.x + Math.cos(a0) * o.rx, h, o.z + Math.sin(a0) * o.rz]); inner.push([o.x + Math.cos(a0) * o.rx * 0.72, h - 0.02, o.z + Math.sin(a0) * o.rz * 0.72]); }
    inkPoly(ring, '#edf1e6', 1.1, 0.62);
    inkPoly(inner, mix('#d6dcc3', '#a9c28f', scene), 0.8, 0.5);
  }


  // ---- green bus stop (modelled on the Blender shelter: timber slats, vines, solar roof, bench) ----
  var TIMBER = '#dcbc9b', TIMBER_D = '#bb9672', PLY = '#ead4b4';
  function bsPart(list, x0, x1, y0, y1, z0, z1, color, delay, green) {
    var cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    list.push({
      b: { x: cx, z: cz, w: x1 - x0, d: z1 - z0, y0: y0, h: y1, kind: 'conc', color: color, delay: delay, green: green || 0, shrubs: [] },
      depth: depthAt(cx, (y0 + y1) / 2, cz)
    });
  }
  function leaf(x, y, z, r, i, a) {
    var p = proj(x, y, z);
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, r * scale), 0, PI2);
    ctx.fillStyle = (i % 3 ? 'rgba(124,158,112,' : 'rgba(176,204,150,') + a.toFixed(2) + ')'; ctx.fill();
  }
  function drawBusStop(now) {
    var d0 = BS.delay, gr = growFor(d0, now);
    if (gr <= 0.01) return;
    var g = clamp(scene, 0, 1), i, k, x, z;
    var x0 = BS.x0, x1 = BS.x1, z0 = BS.z0, z1 = BS.z1;

    // pavement pad, soft shadow, timber deck
    groundQuad(x0 - 0.1, z0 - 0.1, x1 + 0.12, z1 + 0.1, '#e6dfcc', 0.3);
    pathPoly([[x0 + 0.04, 0, z0 + 0.05], [x1 + 0.5, 0, z0 + 0.2], [x1 + 0.5, 0, z1 + 0.2], [x0 + 0.04, 0, z1 + 0.05]]);
    ctx.fillStyle = 'rgba(92,70,44,0.3)'; ctx.fill();

    var parts = [], R = 0.02;
    bsPart(parts, x0, x1, 0, 0.035, z0, z1, TIMBER_D, d0, 0);
    // posts
    [[x0 + 0.03, z0 + 0.03], [x0 + 0.03, z1 - 0.03], [x1 - 0.03, z0 + 0.03], [x1 - 0.03, z1 - 0.03]].forEach(function (p) {
      bsPart(parts, p[0] - R, p[0] + R, 0.035, 0.5, p[1] - R, p[1] + R, TIMBER, d0 + 40, 0);
    });
    // slatted back wall (road side is -x; the wall is on the +x side)
    var ns = 12;
    for (i = 0; i < ns; i++) {
      var sz = z0 + 0.07 + i * (z1 - z0 - 0.14) / (ns - 1);
      bsPart(parts, x1 - 0.06, x1 - 0.02, 0.035, 0.5, sz - 0.017, sz + 0.017, '#e6cfae', d0 + 70, 0);
    }
    // plywood end panel
    bsPart(parts, x0 + 0.02, x1 - 0.02, 0.035, 0.5, z0 + 0.005, z0 + 0.04, PLY, d0 + 90, 0);
    // bench with slatted front
    bsPart(parts, 1.25, 1.37, 0.12, 0.15, z0 + 0.16, z1 - 0.2, TIMBER, d0 + 120, 0);
    for (i = 0; i < 2; i++) bsPart(parts, 1.28, 1.34, 0.035, 0.12, i ? z1 - 0.24 : z0 + 0.2, i ? z1 - 0.2 : z0 + 0.24, TIMBER_D, d0 + 120, 0);
    // roof deck (turns green with the plan)
    bsPart(parts, x0 - 0.03, x1 + 0.03, 0.5, 0.54, z0 - 0.03, z1 + 0.03, TIMBER, d0 + 180, 0.55);

    parts.sort(function (a, b2) { return b2.depth - a.depth; });
    var roofDone = false;
    for (i = 0; i < parts.length; i++) {
      var pb = parts[i].b;
      drawBox(pb, now);
      if (pb.y0 === 0.5) roofDone = true;
    }

    var grown = growFor(d0 + 220, now) > 0.95;
    if (grown) {
      // vines on the wall face that points at the camera, and hanging from the roof edge
      var front = syaw > 0, wx = front ? x1 - 0.075 : x1 + 0.01, nv = Math.round(46 * g);
      for (i = 0; i < nv; i++) {
        z = z0 + 0.08 + ((i * 37) % 23) / 23 * (z1 - z0 - 0.16);
        leaf(wx, 0.08 + ((i * 53) % 17) / 17 * 0.44 * (0.4 + 0.6 * g), z, 0.03, i, 0.9);
      }
      var nh = Math.round(30 * g);
      for (i = 0; i < nh; i++) {
        var t = ((i * 41) % 29) / 29, drop = ((i * 17) % 11) / 11 * 0.12 * g;
        if (i % 2) leaf(x0 - 0.03, 0.5 - drop, z0 + t * (z1 - z0), 0.028, i, 0.9);
        else leaf(x0 + t * (x1 - x0), 0.5 - drop, z1 + 0.03, 0.028, i, 0.9);
      }
      // four stepped solar panels on the roof
      var pn = [];
      for (k = 0; k < 4; k++) {
        var pz0 = z0 + 0.02 + k * (z1 - z0 - 0.04) / 4, pz1 = pz0 + (z1 - z0 - 0.04) / 4 - 0.03;
        var q = [[x0 - 0.01, 0.585, pz0], [x1 + 0.01, 0.585, pz0], [x1 + 0.01, 0.64, pz1], [x0 - 0.01, 0.64, pz1]];
        pn.push({ q: q, d: faceDepth(q) });
      }
      pn.sort(function (a, b2) { return b2.d - a.d; });
      pn.forEach(function (o) {
        inkPoly(o.q, '#98b587', 0.7, 0.5);
        ctx.beginPath();
        for (var c = 1; c < 6; c++) {
          var u = c / 6, qa = proj(o.q[0][0] + (o.q[1][0] - o.q[0][0]) * u, o.q[0][1], o.q[0][2]),
            b2 = proj(o.q[3][0] + (o.q[2][0] - o.q[3][0]) * u, o.q[3][1], o.q[3][2]), a = qa;
          ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y);
        }
        ctx.strokeStyle = 'rgba(251,246,232,0.6)'; ctx.lineWidth = 0.6; ctx.stroke();
      });
      // roof planting between the panels
      var np = Math.round(14 * g);
      for (i = 0; i < np; i++) leaf(x0 + ((i * 37) % 13) / 13 * (x1 - x0), 0.56, z0 + ((i * 29) % 11) / 11 * (z1 - z0), 0.032, i, 0.95);
    }

    // bus-stop sign at the kerb
    if (growFor(d0 + 260, now) > 0.9) {
      var sb = proj(x0 - 0.08, 0, z1 - 0.06), st = proj(x0 - 0.08, 0.74, z1 - 0.06);
      ctx.beginPath(); ctx.moveTo(sb.x, sb.y); ctx.lineTo(st.x, st.y);
      ctx.strokeStyle = inkA(0.7); ctx.lineWidth = Math.max(1, 0.025 * scale); ctx.stroke();
      var sw = Math.max(6, 0.17 * scale), sh = sw * 1.15;
      ctx.fillStyle = '#a2bc92'; ctx.fillRect(st.x - sw / 2 + MRX, st.y - sh * 0.9 + MRY, sw, sh);
      ctx.strokeStyle = inkA(0.65); ctx.lineWidth = 0.9; ctx.strokeRect(st.x - sw / 2, st.y - sh * 0.9, sw, sh);
      ctx.fillStyle = PAPER;
      ctx.fillRect(st.x - sw * 0.28, st.y - sh * 0.7, sw * 0.56, sh * 0.34);
      ctx.fillRect(st.x - sw * 0.28, st.y - sh * 0.3, sw * 0.14, sh * 0.1);
      ctx.fillRect(st.x + sw * 0.14, st.y - sh * 0.3, sw * 0.14, sh * 0.1);
    }
  }

  function drawLabels() {
    if (W < 700) return;
    var a = clamp((scene - 0.55) / 0.45, 0, 1);
    if (a <= 0.01) return;
    var labels = [
      { x: 1.22, y: 0.66, z: -1.08, dx: 48, dy: -34, text: 'green bus stop', align: 'left' },
      { x: 4.7, y: 2.6, z: -4.4, dx: 52, dy: -34, text: 'green mall', align: 'left' },
      { x: -4.3, y: 0.45, z: 4.8, dx: -52, dy: 34, text: 'park', align: 'right' }
    ];
    ctx.font = 'italic 16px "Instrument Serif", Georgia, serif';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < labels.length; i++) {
      var l = labels[i];
      var p = proj(l.x, l.y, l.z);
      var tx = p.x + l.dx, ty = p.y + l.dy;
      ctx.globalAlpha = a;
      // hand-drawn leader: a slightly bowed line ending in a ring
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo((p.x + tx) / 2 + 5, (p.y + ty) / 2 + 7, tx, ty);
      ctx.strokeStyle = inkA(0.75); ctx.lineWidth = 1.1; ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, PI2); ctx.fillStyle = PAPER; ctx.fill(); ctx.stroke();
      // paper tag
      var tw = ctx.measureText(l.text).width + 18, th = 25;
      var bx = l.align === 'left' ? tx : tx - tw, by = ty - th / 2;
      ctx.beginPath();
      ctx.moveTo(bx + 5, by); ctx.lineTo(bx + tw - 4, by + 0.6); ctx.quadraticCurveTo(bx + tw, by + 1, bx + tw, by + 5);
      ctx.lineTo(bx + tw - 0.6, by + th - 4); ctx.quadraticCurveTo(bx + tw - 1, by + th, bx + tw - 5, by + th);
      ctx.lineTo(bx + 4, by + th - 0.6); ctx.quadraticCurveTo(bx, by + th - 1, bx, by + th - 5);
      ctx.lineTo(bx + 0.6, by + 4); ctx.quadraticCurveTo(bx + 1, by, bx + 5, by); ctx.closePath();
      ctx.fillStyle = PAPER; ctx.fill();
      ctx.strokeStyle = inkA(0.75); ctx.lineWidth = 1; ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = inkA(0.95);
      ctx.fillText(l.text, bx + 9, ty + 0.5);
      ctx.globalAlpha = 1;
    }
  }

  // ---- frame ----
  function draw(now) {
    if (!ready || window.__bgModel) return;   // the three.js model is the orbit city; the old canvas only draws on the plain (no-3D) page
    if (!W || !H) layout();
    now = now || performance.now();
    cyaw = Math.cos(camYaw);
    syaw = Math.sin(camYaw);

    drawGround();
    drawShadows(now);

    var items = [];
    var i, b, t, grow, k;
    for (i = 0; i < buildings.length; i++) {
      b = buildings[i];
      grow = growFor(b.delay, now);
      if (grow <= 0.001) continue;
      items.push({ kind: 0, b: b, grow: grow, depth: depthAt(b.x, b.h * grow * 0.5, b.z) });
    }
    for (i = 0; i < trees.length; i++) {
      t = trees[i];
      k = treeScene(t) * growFor(t.delay, now);
      if (k <= 0.004) continue;
      items.push({ kind: 1, t: t, k: k, depth: depthAt(t.x, t.baseY + t.size * k * 0.8, t.z) });
    }
    items.push({ kind: 4, o: oval, depth: depthAt(oval.x, 0.2, oval.z) });
    for (i = 0; i < lamps.length; i++) items.push({ kind: 3, l: lamps[i], depth: depthAt(lamps[i].x, 0.3, lamps[i].z) });
    for (i = 0; i < cars.length; i++) { var cp = carPos(cars[i], reduce ? 0 : now); items.push({ kind: 5, c: cars[i], depth: depthAt(cp.x, 0.1, cp.z) }); }
    for (i = 0; i < stacks.length; i++) items.push({ kind: 2, st: stacks[i], depth: depthAt(stacks[i].x, 1, stacks[i].z) });
    items.push({ kind: 6, depth: depthAt((BS.x0 + BS.x1) / 2, 0.3, (BS.z0 + BS.z1) / 2) });
    items.sort(function (a, b2) { return b2.depth - a.depth; });

    for (i = 0; i < items.length; i++) {
      if (items[i].kind === 0) drawBox(items[i].b, now);
      else if (items[i].kind === 2) drawStack(items[i].st, now);
      else if (items[i].kind === 3) drawLamp(items[i].l);
      else if (items[i].kind === 4) drawOval(items[i].o, now);
      else if (items[i].kind === 5) drawCar(items[i].c, reduce ? 0 : now);
      else if (items[i].kind === 6) drawBusStop(now);
      else drawTree(items[i].t, items[i].k);
    }

    drawLabels();
  }

  function update(now) {
    if (reduce) {
      scene = sceneTarget;
      camYaw = worldYaw;
      return;
    }
    var dt = Math.min(60, now - (update.last || now));
    update.last = now;
    var ease = 1 - Math.exp(-dt / 140);
    scene += (sceneTarget - scene) * ease;
    if (Math.abs(sceneTarget - scene) < 0.002) scene = sceneTarget;
    window.__orbitScene = scene;

    if (scrollMode) { orbitStep(dt); return; }

    var idle = now - lastInteract;
    var amp = dragging ? 0 : clamp((idle - 900) / 900, 0, 1) * 0.085;
    camYaw = worldYaw + Math.sin(now * 0.00023) * amp;
  }

  function orbitStep(dt) {
    var r = orbitTrack.getBoundingClientRect();
    var run = Math.max(1, r.height - stage.offsetHeight);
    progT = typeof window.__orbitP === 'number' ? window.__orbitP : clamp((stageTop - r.top) / run, 0, 1);
    prog += (progT - prog) * (1 - Math.exp(-dt / 110));
    if (Math.abs(progT - prog) < 0.0003) prog = progT;
    var rot = clamp(prog / ROT_END, 0, 1);
    camYaw = YAW0 + rot * Math.PI;
    if (prog !== lastP) {
      lastP = prog;
      orbitEl.style.setProperty('--p', prog.toFixed(4));
      orbitEl.style.setProperty('--rot', rot.toFixed(4));
      if (degEl) degEl.textContent = ('00' + Math.round(rot * 180)).slice(-3) + '\u00B0';
    }
  }

  var lastMove = 0;
  function frame(now) {
    raf = 0;
    if (!visible) return;
    if (!started) started = now;
    update(now);
    var sig = camYaw.toFixed(4) + '|' + scene.toFixed(3) + '|' + W + 'x' + H;
    var still = sig === lastSig;
    var settled = still && (now - started) > 4200;                // growth-in animation is over
    if (!still) lastMove = now;
    var moving = (now - lastMove) < 220 && (now - started) > 1200;
    var wantF = moving && !reduce ? 0.7 : 1;
    if (wantF !== resF) { applyRes(wantF); lastDraw = 0; }
    var gap = settled ? 48 : (moving ? 30 : 16);                  // turning: ~33 fps; idle: ~20 fps
    if (now - lastDraw >= gap) {
      draw(now); lastDraw = now; lastSig = sig;
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (reduce) {
      if (!started) started = performance.now();
      draw(performance.now());
      return;
    }
    if (!raf) {
      update.last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }
  function stop() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  // ---- interaction ----
  var dragging = false;
  var lastX = 0;

  canvas.addEventListener('pointerdown', function (e) {
    if (scrollMode) return;
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    lastX = e.clientX;
    lastInteract = performance.now();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var dx = e.clientX - lastX;
    lastX = e.clientX;
    worldYaw -= dx * 0.006;
    lastInteract = performance.now();
    if (reduce) { camYaw = worldYaw; draw(); }
  });

  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    lastInteract = performance.now();
    try {
      if (canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch (err) { /* ignore */ }
    if (reduce) { camYaw = worldYaw; draw(); }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('keydown', function (e) {
    if (scrollMode) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      worldYaw += e.key === 'ArrowLeft' ? 0.12 : -0.12;
      lastInteract = performance.now();
      if (reduce) { camYaw = worldYaw; draw(); }
    } else if (e.key === 'Home') {
      e.preventDefault();
      worldYaw = -0.62;
      lastInteract = performance.now();
      if (reduce) { camYaw = worldYaw; draw(); }
    }
  });

  // ---- scenario toggle ----
  var buttons = document.querySelectorAll('.city-toggle button');
  Array.prototype.forEach.call(buttons, function (btn) {
    btn.addEventListener('click', function () {
      sceneTarget = btn.getAttribute('data-scene') === 'after' ? 1 : 0;
      Array.prototype.forEach.call(buttons, function (b2) {
        b2.setAttribute('aria-pressed', b2 === btn ? 'true' : 'false');
      });
      lastInteract = performance.now();
      if (reduce) { scene = sceneTarget; draw(); }
    });
  });

  // ---- lifecycle ----
  if (scrollMode) {
    canvas.removeAttribute('tabindex');
    canvas.setAttribute('aria-label', 'Interactive 3D model of the Darwin city block. Scrolling turns it through 180 degrees. Use the Existing and With greening buttons to switch scenarios.');
    orbitEl.classList.add('is-live');
    camYaw = YAW0;
  }
  layout();
  draw(performance.now());

  if ('ResizeObserver' in window) {
    new ResizeObserver(function () {
      layout();
      draw(performance.now());
    }).observe(stage);
  } else {
    window.addEventListener('resize', function () {
      layout();
      draw(performance.now());
    });
  }

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) start(); else stop();
    }, { threshold: 0.02 });
    io.observe(stage);
  } else {
    visible = true;
    start();
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop();
    else if (visible) start();
  });
})();
