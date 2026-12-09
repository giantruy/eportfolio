// three.js layer for the 3D world: a real WebGL scene (tunnel rings, rails, starfield and floating wireframe
// sketches) that sits behind the DOM panels and shares the same camera as the CSS 3D world.
// Loaded lazily after the page is interactive; if WebGL or the import fails, world.js keeps its 2D canvas.
(function () {
  'use strict';
  var html = document.documentElement, world = document.getElementById('world');
  if (!world || !html.classList.contains('w3d')) return;
  var P = 1000, ZMAX = window.__worldZmax || 22700, FXC = window.__fxColors || {};

  function boot() {
    import('./vendor/three.module.min.js').then(function (THREE) {
      var canvas = document.createElement('canvas'); canvas.id = 'fx3'; canvas.setAttribute('aria-hidden', 'true');
      var renderer;
      try { renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: false, powerPreference: 'low-power' }); } catch (e) { return; }
      renderer.setClearColor(0x000000, 0);
      var scene = new THREE.Scene(), INK = FXC.ink || 0x1f3a5f, RUST = FXC.rust || 0xb4553a, FOG = FXC.fog || 0xf1e8cf;
      scene.fog = new THREE.Fog(FOG, 900, 5600);
      var camera = new THREE.PerspectiveCamera(50, 1, 40, 7000);

      var seed = 11; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      function mat(col, op) { return new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op }); }

      // tunnel: rectangular rings every 600 units + four long rails
      var HW = 1500, HH = 920, seg = [], z;
      for (z = 0; z <= ZMAX; z += 600) {
        var zz = -z;
        seg.push(-HW, -HH, zz, HW, -HH, zz, HW, -HH, zz, HW, HH, zz, HW, HH, zz, -HW, HH, zz, -HW, HH, zz, -HW, -HH, zz);
      }
      [[-HW, -HH], [HW, -HH], [HW, HH], [-HW, HH]].forEach(function (c) { seg.push(c[0], c[1], 0, c[0], c[1], -ZMAX); });
      var tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
      scene.add(new THREE.LineSegments(tg, mat(INK, .2)));

      // stars
      var N = Math.round(520 * ZMAX / 22700), pos = new Float32Array(N * 3), col = new Float32Array(N * 3), ci = new THREE.Color(INK), cr = new THREE.Color(RUST);
      for (var i = 0; i < N; i++) {
        pos[i * 3] = (rnd() - .5) * 3400; pos[i * 3 + 1] = (rnd() - .5) * 2000; pos[i * 3 + 2] = -rnd() * ZMAX;
        var c = rnd() < .2 ? cr : ci; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 5, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: .7, depthWrite: false })));

      // sketch objects (outline only, static)
      function lineLoop(pts, color, op) { var g = new THREE.BufferGeometry().setFromPoints(pts); return new THREE.LineLoop(g, mat(color, op)); }
      function gear(r, teeth, color) {
        var g = new THREE.Group(), pts = [], k;
        for (k = 0; k < teeth * 4; k++) { var a = k * Math.PI / (teeth * 2), rr = r * ((k % 4 === 1 || k % 4 === 2) ? 1.2 : 1); pts.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, 0)); }
        g.add(lineLoop(pts, color, .55));
        var ring = [], ring2 = []; for (k = 0; k < 28; k++) { var b = k / 28 * Math.PI * 2; ring.push(new THREE.Vector3(Math.cos(b) * r * .4, Math.sin(b) * r * .4, 0)); ring2.push(new THREE.Vector3(Math.cos(b) * r * .12, Math.sin(b) * r * .12, 0)); }
        g.add(lineLoop(ring, color, .5)); g.add(lineLoop(ring2, color, .5)); return g;
      }
      function edges(geo, color, op) { return new THREE.LineSegments(new THREE.EdgesGeometry(geo), mat(color, op)); }
      function chip(w, h, color) {
        var g = new THREE.Group(), s = [], i2;
        g.add(lineLoop([new THREE.Vector3(-w, -h, 0), new THREE.Vector3(w, -h, 0), new THREE.Vector3(w, h, 0), new THREE.Vector3(-w, h, 0)], color, .6));
        for (i2 = 0; i2 < 6; i2++) { var x = -w + (i2 + .5) * (w * 2 / 6); s.push(x, h, 0, x, h + 40, 0, x, -h, 0, x, -h - 40, 0); }
        var pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(s, 3)); g.add(new THREE.LineSegments(pg, mat(color, .5))); return g;
      }
      function zig(len, color) {
        var pts = [new THREE.Vector3(-len, 0, 0)], n = 7, i2;
        for (i2 = 0; i2 < n; i2++) pts.push(new THREE.Vector3(-len + len * 2 * (i2 + .5) / n, i2 % 2 ? 30 : -30, 0));
        pts.push(new THREE.Vector3(len, 0, 0)); return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat(color, .55));
      }
      var items = [
        [gear(150, 12, INK), -1180, 380, 1700, 0, .3], [edges(new THREE.BoxGeometry(260, 260, 260), INK, .55), 1250, -330, 2900, .5, .6],
        [chip(190, 110, RUST), 1200, 420, 4100, .1, -.4], [edges(new THREE.IcosahedronGeometry(190, 0), INK, .55), -1250, -300, 5200, .3, .2],
        [zig(240, RUST), -1150, -420, 6400, 0, .2], [gear(110, 9, RUST), 1250, 330, 7400, 0, -.5], [edges(new THREE.OctahedronGeometry(210, 0), INK, .55), -1200, 360, 8600, .4, .5],
        [chip(160, 100, INK), 1180, -380, 9700, .2, .5], [edges(new THREE.BoxGeometry(220, 220, 220), RUST, .5), -1250, -340, 10900, .6, .3],
        [gear(170, 14, INK), 1220, 400, 12100, 0, -.2], [zig(200, INK), -1180, 400, 13300, 0, -.3], [edges(new THREE.DodecahedronGeometry(200, 0), INK, .55), 1220, -300, 14500, .2, .4],
        [chip(200, 120, RUST), -1180, 360, 15700, -.1, .4], [gear(130, 10, RUST), 1240, -380, 16900, 0, .3], [edges(new THREE.BoxGeometry(240, 240, 240), INK, .55), -1230, -330, 18200, .5, -.4],
        [edges(new THREE.IcosahedronGeometry(170, 0), RUST, .5), 1210, 380, 19500, .3, .2], [gear(150, 11, INK), -1200, 340, 20700, 0, .2]
      ];
      var base = items.slice(); for (var rep = 1; rep * 22700 < ZMAX; rep++) base.forEach(function (it) { var o = it[0].clone(); items.push([o, -it[1], it[2], it[3] + rep * 22700, it[4], it[5]]); });
      items.forEach(function (it) { var o = it[0]; o.position.set(it[1], it[2], -it[3]); o.rotation.set(it[4], it[5], 0); scene.add(o); });

      var last = { z: 0, x: 0 }, ptx = 0, pty = 0, pcx = 0, pcy = 0;
      function place() {
        camera.position.x = last.x + pcx * 70; camera.position.y = -pcy * 45;
      }
      function frameNow() { camera.position.z = P - last.z; place(); renderer.render(scene, camera); }
      var pq = 0;
      addEventListener('pointermove', function (e) {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        ptx = e.clientX / innerWidth - .5; pty = e.clientY / innerHeight - .5;
        if (!pq) pq = requestAnimationFrame(function () { pq = 0; pcx += (ptx - pcx) * .5; pcy += (pty - pcy) * .5; if (window.__fx3dOn) frameNow(); });
      }, { passive: true });

      var W = 0, H = 0;
      function size() {
        W = innerWidth; H = innerHeight; var dpr = Math.min(devicePixelRatio || 1, 1.5);
        renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
        camera.aspect = W / H; camera.fov = 2 * Math.atan(H / 2 / P) * 180 / Math.PI; camera.updateProjectionMatrix();
      }
      size(); addEventListener('resize', function () { clearTimeout(size.t); size.t = setTimeout(function () { size(); if (window.__world && window.__world.kick) window.__world.kick(); }, 140); });

      // same camera as the CSS world: the eye sits P in front of the z = 0 plane
      window.__fx3d = {
        update: function (cz, cx) { last.z = cz; last.x = cx; window.__fx3dOn = true; frameNow(); }
      };
      var old = document.getElementById('fx');
      world.insertBefore(canvas, old ? old.nextSibling : world.firstChild);
      if (old) old.style.display = 'none';
      if (window.__world && window.__world.kick) window.__world.kick();
    }).catch(function () { /* keep the 2D canvas */ });
  }
  function idle(fn) { if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 2500 }); else setTimeout(fn, 400); }
  if (document.readyState === 'complete') idle(boot); else addEventListener('load', function () { idle(boot); });
})();
