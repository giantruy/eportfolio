// Cooling Darwin as real 3D geometry, for the background of the intro (see intro.js).
// This reuses the exact same layout data and random seed as city.js, so it is the same city
// as the interactive model on the project page, just built as triangles instead of 2D polygons.
//
// IntroCityMesh() returns { data: Float32Array, count } where each vertex is 19 floats:
//   pos(3) normal(3) colourExisting(3) colourGreen(3) info(4) base(3)
//   info = [unused, type, delaySeconds, k]
//   type: 0 ground, 1 building (grows up), 2 tree/shrub (scales in), 3 building shadow, 4 tree shadow
//   k: the scene value (0 = existing city, 1 = green plan) at which a tree starts to appear
(function () {
  var PI2 = Math.PI * 2;

  function rng(seed) {
    return function () {
      seed |= 0;
      seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function hex(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  function mixc(a, b, t) {
    t = clamp(t, 0, 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function mul(c, f) { return [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)]; }

  // Lighter palette than city.js (that one is for a dark page); same structure.
  var PALETTE = ['#aa9e92', '#b6aa9c', '#9a8f85', '#bfb2a3', '#958c79'].map(hex);
  var GREEN_ROOF = hex('#4f8a5b'), GREEN_WALL = hex('#4d8059');
  var TREE_GREENS = [['#3d7650', '#58915d'], ['#427e4c', '#66a066'], ['#37704a', '#4f8a56']].map(function (a) { return a.map(hex); });
  var TRUNK = hex('#5a4636');
  var C = {
    ground: hex('#ede3c8'), slab: hex('#cbbb94'),
    parkA: hex('#c6c3a8'), parkB: hex('#9dbb8c'),
    forecourt: hex('#cdbfb4'), road: hex('#a59e93'), pave: hex('#d1cabd'),
    path: hex('#bba993'), pondA: hex('#afb7ab'), pondB: hex('#95b384'),
    mark: hex('#f6efe8'), pad: hex('#c7bfb2')
  };
  var G = 7.5;

  window.IntroCityMesh = function () {
    var rand = rng(169169);          // same stream/order as city.js
    var V = [];
    var STRIDE = 19;

    function vert(p, n, c0, c1, info, base) {
      V.push(p[0], p[1], p[2], n[0], n[1], n[2],
        c0[0], c0[1], c0[2], c1[0], c1[1], c1[2],
        info[0], info[1], info[2], info[3], base[0], base[1], base[2]);
    }
    function tri(a, b, c, n, c0, c1, info, base) {
      vert(a, n, c0, c1, info, base); vert(b, n, c0, c1, info, base); vert(c, n, c0, c1, info, base);
    }
    function faceNormal(a, b, c) {
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      return [nx / l, ny / l, nz / l];
    }
    var ZERO = [0, 0, 0];
    var STATIC = [0, 0, 0, 0];
    var UP = [0, 1, 0];

    function groundQuad(y, x0, z0, x1, z1, c0, c1, mixw) {
      var info = [mixw || 0, 0, 0, 0], cc = c1 || c0;
      var a = [x0, y, z0], b = [x1, y, z0], c = [x1, y, z1], d = [x0, y, z1];
      tri(a, b, c, UP, c0, cc, info, ZERO); tri(a, c, d, UP, c0, cc, info, ZERO);
      // mixw is applied through info[0] in the shader
    }
    function groundPoly(y, pts, c0, c1, info, base) {
      for (var i = 1; i < pts.length - 1; i++) {
        tri([pts[0][0], y, pts[0][1]], [pts[i][0], y, pts[i][1]], [pts[i + 1][0], y, pts[i + 1][1]], UP, c0, c1 || c0, info, base || ZERO);
      }
    }
    function boxSides(x0, y0, y1, x1, z0, z1, col) {
      var n;
      tri([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [0, 0, -1], col, col, STATIC, ZERO);
      tri([x0, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], col, col, STATIC, ZERO);
      tri([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [0, 0, 1], col, col, STATIC, ZERO);
      tri([x1, y0, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, 1], col, col, STATIC, ZERO);
      tri([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [1, 0, 0], col, col, STATIC, ZERO);
      tri([x1, y0, z0], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], col, col, STATIC, ZERO);
      tri([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [-1, 0, 0], col, col, STATIC, ZERO);
      tri([x0, y0, z1], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0], col, col, STATIC, ZERO);
    }

    // ---------- data (copied from city.js) ----------
    var buildings = [
      { x: -5.0, z: -4.7, w: 2.8, d: 2.2, h: 3.2, c: 0, green: 0.80 },
      { x: -2.4, z: -5.7, w: 1.4, d: 1.4, h: 2.0, c: 2, green: 0.55 },
      { x: -5.9, z: -2.0, w: 1.6, d: 1.2, h: 1.5, c: 3, green: 0.45 },
      { x: 4.7, z: -4.4, w: 3.4, d: 2.6, h: 2.4, c: 1, green: 1.0, mall: true },
      { x: 2.5, z: -6.1, w: 1.2, d: 1.2, h: 3.9, c: 4, green: 0.90 },
      { x: 5.7, z: -1.5, w: 1.2, d: 1.2, h: 2.1, c: 0, green: 0.60 },
      { x: 2.2, z: 4.6, w: 1.8, d: 1.8, h: 2.7, c: 2, green: 0.75 },
      { x: 4.4, z: 5.9, w: 1.6, d: 1.4, h: 1.9, c: 3, green: 0.50 },
      { x: 6.1, z: 3.4, w: 1.2, d: 1.2, h: 2.3, c: 1, green: 0.70 }
    ];
    buildings.forEach(function (b, i) {
      b.color = PALETTE[b.c % PALETTE.length];
      b.delay = (60 + i * 55) / 1000;
      b.shrubs = b.mall
        ? [[0.12, 0.25, 0.08], [0.30, 0.60, 0.11], [0.50, 0.30, 0.09], [0.68, 0.66, 0.10], [0.86, 0.38, 0.08]]
        : [[0.22, 0.30, 0.075], [0.52, 0.66, 0.10], [0.78, 0.30, 0.065]];
    });
    buildings.push({ x: 1.05, z: 1.15, w: 0.95, d: 0.62, h: 0.5, c: 2, green: 1, shelter: true, color: PALETTE[2], delay: 0.52, shrubs: [] });

    var trees = [];
    function addTree(x, z, size, k, baseY) {
      trees.push({ x: x, z: z, size: size, k: k || 0, baseY: baseY || 0,
        tone: Math.floor(rand() * TREE_GREENS.length),
        delay: (240 + (k || 0) * 650 + rand() * 180) / 1000 });
    }
    [[-1.05, -3.4, 0.62], [1.05, -5.7, 0.56], [-1.05, 4.4, 0.58], [1.05, 6.0, 0.54], [-4.3, 3.7, 0.70], [-5.6, 5.5, 0.62]]
      .forEach(function (p) { addTree(p[0], p[1], p[2], 0); });
    for (var tz = -6.4; tz < 7; tz += 2.2) {
      if (tz < 0.1 || tz > 2.8) { addTree(-1.18, tz + 0.25, 0.56, 0.16); addTree(1.18, tz, 0.58, 0.20); }
    }
    for (var tx = -5.8; tx < 6; tx += 2.4) addTree(tx, 2.66, 0.52, 0.26);
    for (var i = 0; i < 16; i++) {
      var a = rand() * PI2, rr = Math.sqrt(rand()) * 2.05;
      addTree(-4.3 + Math.cos(a) * rr, 4.85 + Math.sin(a) * rr * 0.92, 0.50 + rand() * 0.26, 0.12 + rand() * 0.28);
    }
    addTree(3.9, -5.2, 0.50, 0.34, 2.4);
    addTree(4.7, -4.3, 0.55, 0.42, 2.4);
    addTree(5.6, -5.2, 0.48, 0.38, 2.4);
    addTree(2.5, -6.1, 0.42, 0.50, 3.9);
    addTree(1.62, 0.50, 0.58, 0.28);

    // ---------- ground (painter's order -> increasing height) ----------
    groundQuad(0, -G, -G, G, G, C.ground);
    boxSides(-G, -0.55, 0, G, -G, G, C.slab);
    groundQuad(0.006, -6.75, 2.55, -1.5, G - 0.3, C.parkA, C.parkB, 1);   // park
    groundQuad(0.006, 2.8, -5.9, 6.65, -2.9, C.forecourt);                // mall forecourt
    groundQuad(0.012, -1.2, -G, 1.2, G, C.road);                          // main road
    groundQuad(0.016, -0.82, -G, 0.82, G, C.pave);
    groundQuad(0.020, -G, 0.6, G, 2.2, C.road);                           // cross street
    groundQuad(0.024, -G, 0.85, G, 1.95, C.pave);
    groundQuad(0.028, -6.5, 4.9, -1.7, 5.22, C.path);                     // park path
    var pond = [];
    for (var s = 0; s < 28; s++) { var an = s / 28 * PI2; pond.push([-5.55 + Math.cos(an) * 0.78, 3.55 + Math.sin(an) * 0.78]); }
    groundPoly(0.032, pond, C.pondA, C.pondB, [1, 0, 0, 0]);
    for (var dz = -G + 0.6; dz < G; dz += 1.4) {                          // lane dashes
      if (dz > 0.4 && dz < 2.4) continue;
      groundQuad(0.036, -0.05, dz, 0.05, dz + 0.55, C.mark);
    }
    for (var dx = -G + 0.6; dx < G; dx += 1.4) {
      if (dx > -1.5 && dx < 1.5) continue;
      groundQuad(0.036, dx, 1.36, dx + 0.55, 1.44, C.mark);
    }
    for (var ix = -0.7; ix < 0.7; ix += 0.26) {                           // crosswalks
      groundQuad(0.036, ix, 0.26, ix + 0.13, 0.55, C.mark);
      groundQuad(0.036, ix, 2.25, ix + 0.13, 2.54, C.mark);
    }
    buildings.forEach(function (b) {                                       // pads under buildings
      groundQuad(0.040, b.x - b.w / 2 - 0.18, b.z - b.d / 2 - 0.18, b.x + b.w / 2 + 0.18, b.z + b.d / 2 + 0.18, C.pad);
    });

    // ---------- shadows ----------
    function convexHull(points) {
      points = points.slice().sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; });
      if (points.length < 3) return points;
      function cross(o, p, q) { return (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]); }
      var lo = [], up = [], k;
      for (k = 0; k < points.length; k++) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], points[k]) <= 0) lo.pop(); lo.push(points[k]); }
      for (k = points.length - 1; k >= 0; k--) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], points[k]) <= 0) up.pop(); up.push(points[k]); }
      lo.pop(); up.pop();
      return lo.concat(up);
    }
    var BLACK = [0, 0, 0];
    buildings.forEach(function (b) {
      var h = b.h, sx = h * 0.50, sz = h * 0.18;
      var x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
      var hull = convexHull([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0 + sx, z0 + sz], [x1 + sx, z0 + sz], [x1 + sx, z1 + sz], [x0 + sx, z1 + sz]]);
      groundPoly(0.046, hull, BLACK, BLACK, [0, 3, b.delay, 0], [b.x, 0, b.z]);
    });
    trees.forEach(function (t) {
      if (t.baseY > 0.05) return;
      var disc = [];
      for (var q = 0; q < 14; q++) { var an2 = q / 14 * PI2; disc.push([t.x + Math.cos(an2) * t.size * 1.05 + t.size * 0.25, t.z + Math.sin(an2) * t.size * 1.05 + t.size * 0.08]); }
      groundPoly(0.048, disc, BLACK, BLACK, [0, 4, t.delay, t.k], [t.x, 0, t.z]);
    });

    // ---------- buildings ----------
    buildings.forEach(function (b) {
      var x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, h = b.h;
      var g = clamp(b.green * 0.86, 0, 1);
      var info = [1, 1, b.delay, 0], base = [b.x, 0, b.z];
      var wall = function (f) { return mixc(b.color, GREEN_WALL, g * f); };
      function quad(p, q, r, s, n, c0, c1) { tri(p, q, r, n, c0, c1, info, base); tri(p, r, s, n, c0, c1, info, base); }
      quad([x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0], [0, 0, -1], mul(b.color, 0.94), mul(wall(0.75), 0.94));
      quad([x1, 0, z1], [x0, 0, z1], [x0, h, z1], [x1, h, z1], [0, 0, 1], b.color, wall(0.75));
      quad([x1, 0, z0], [x1, 0, z1], [x1, h, z1], [x1, h, z0], [1, 0, 0], b.color, wall(1));
      quad([x0, 0, z1], [x0, 0, z0], [x0, h, z0], [x0, h, z1], [-1, 0, 0], b.color, wall(1));
      quad([x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1], UP, mul(b.color, 1.06), mul(mixc(b.color, GREEN_ROOF, b.green * 0.95), 1.04));
    });

    // ---------- trees and roof shrubs (low-poly blobs) ----------
    var ico = (function () {
      var t = (1 + Math.sqrt(5)) / 2, v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
        .map(function (p) { var l = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]); return [p[0] / l, p[1] / l, p[2] / l]; });
      var f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
      return { v: v, f: f };
    })();
    var jit = rng(7)
    function blob(cx, cy, cz, rx, ry, c0, info, base) {
      for (var i = 0; i < ico.f.length; i++) {
        var f = ico.f[i];
        var p = f.map(function (k) { return [cx + ico.v[k][0] * rx, cy + ico.v[k][1] * ry, cz + ico.v[k][2] * rx]; });
        var n = faceNormal(p[0], p[1], p[2]);
        var col = mul(c0, 0.9 + jit() * 0.2);
        tri(p[0], p[1], p[2], n, col, col, info, base);
      }
    }
    trees.forEach(function (t) {
      var info = [0, 2, t.delay, t.k], base = [t.x, t.baseY, t.z];
      var s = t.size, hw = s * 0.07, th = s * 1.55;
      boxSides(t.x - hw, t.baseY, t.baseY + th, t.x + hw, t.z - hw, t.z + hw, TRUNK);
      // boxSides writes STATIC info; re-tag the last 24 vertices as tree vertices so they scale in with the tree
      var n = V.length / STRIDE;
      for (var q = n - 24; q < n; q++) { V[q * STRIDE + 13] = 2; V[q * STRIDE + 14] = t.delay; V[q * STRIDE + 15] = t.k; V[q * STRIDE + 16] = base[0]; V[q * STRIDE + 17] = base[1]; V[q * STRIDE + 18] = base[2]; }
      blob(t.x, t.baseY + s * 1.78, t.z, s * 0.98, s * 0.88, TREE_GREENS[t.tone][t.k > 0.3 ? 1 : 0], info, base);
    });
    buildings.forEach(function (b) {
      if (b.shelter || b.w <= 1.1) return;
      var x0 = b.x - b.w / 2, z0 = b.z - b.d / 2;
      b.shrubs.forEach(function (sh) {
        var px = x0 + sh[0] * b.w, pz = z0 + sh[1] * b.d, r = sh[2] * 1.5;
        blob(px, b.h + r * 0.35, pz, r, r * 0.7, hex('#5d9a62'), [0, 2, b.delay + 0.9, 0.32], [px, b.h, pz]);
      });
    });

    return { data: new Float32Array(V), count: V.length / STRIDE, stride: STRIDE };
  };
})();
