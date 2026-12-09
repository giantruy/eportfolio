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

      // optional background city (project page): a tiny clustered mesh from the Blender OBJ, tilted like a
      // diorama and moved at a fraction of the camera speed, plus pointer parallax.
      var city = null, cityMesh = null, cityOff = null, cmix = null, CITY_D = 4600, last = { z: 0, x: 0 }, ptx = 0, pty = 0, pcx = 0, pcy = 0;
      if (window.__bgModel) {
        scene.children.slice().forEach(function (o) { scene.remove(o); });   // model replaces tunnel, stars, wireframes
        scene.fog = new THREE.Fog(0xd6e4dc, 3400, 8200);   // haze toward the sky colour at the horizon
        camera.near = 500; camera.far = 9500; camera.updateProjectionMatrix();   // only the far-away model is drawn: a tight depth range stops stacked ground layers z-fighting
        scene.add(new THREE.HemisphereLight(0xfff6e0, 0x8a9a74, 1.15));
        var sun = new THREE.DirectionalLight(0xffffff, .9); sun.position.set(-1, 2, 1.2); scene.add(sun);
        Promise.all([fetch(window.__bgModel + '.json').then(function (r) { return r.json(); }), fetch(window.__bgModel + '.bin').then(function (r) { return r.arrayBuffer(); })]).then(function (res) {
          var m = res[0], buf = res[1], n = m.verts;
          var pos = new Uint16Array(buf, 0, n * 3), cl = new Uint8Array(buf, n * 6, m.rgb ? n * 3 : n);
          var ioff = n * 6 + (m.rgb ? n * 3 : n) + m.pad, idx = m.wide ? new Uint32Array(buf, ioff, m.tris * 3) : new Uint16Array(buf, ioff, m.tris * 3);
          var ex = m.max[0] - m.min[0], ey = m.max[1] - m.min[1], ez = m.max[2] - m.min[2], k = 5400 / Math.max(ex, ez);
          var PAL = [[.86, .82, .70], [.34, .62, .26], [.72, .58, .40], [.30, .36, .30]], colA = new Float32Array(n * 3), LIN = new Float32Array(256);
          for (var li = 0; li < 256; li++) LIN[li] = Math.pow(li / 255, 2.2);   // sRGB bytes from the .blend textures -> linear
          for (var v = 0; v < n; v++) {
            var h = .85 + .25 * pos[v * 3 + 1] / 65535;
            if (m.rgb) { colA[v * 3] = LIN[cl[v * 3]] * h; colA[v * 3 + 1] = LIN[cl[v * 3 + 1]] * h; colA[v * 3 + 2] = LIN[cl[v * 3 + 2]] * h; }
            else { var c = PAL[cl[v]] || PAL[0]; colA[v * 3] = c[0] * h; colA[v * 3 + 1] = c[1] * h; colA[v * 3 + 2] = c[2] * h; }
          }
          var colE = new Float32Array(colA.length), colG = colA.slice();   // existing city: foliage/ground go dusty
          for (var ci = 0; ci < n; ci++) {
            var cr = colA[ci * 3], cg = colA[ci * 3 + 1], cb = colA[ci * 3 + 2], greenish = cg > cr * 1.12 && cg > cb * 1.25, lum = .3 * cr + .59 * cg + .11 * cb;
            colE[ci * 3] = greenish ? lum * 1.12 + .05 : cr; colE[ci * 3 + 1] = greenish ? lum * .96 + .04 : cg; colE[ci * 3 + 2] = greenish ? lum * .72 + .02 : cb;
          }
          cmix = { a: colG, b: colE, cur: -1 };
          var g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(pos, 3, true)); g.setAttribute('color', new THREE.BufferAttribute(colA, 3));
          g.setIndex(new THREE.BufferAttribute(idx, 1));
          // most of the OBJ's bounding box is empty ground: centre and size on the middle 98% of the vertices instead
          var xs = new Float32Array(n), zs = new Float32Array(n);
          for (var q = 0; q < n; q++) { xs[q] = pos[q * 3] / 65535; zs[q] = pos[q * 3 + 2] / 65535; }
          xs.sort(); zs.sort();
          var x0 = xs[Math.floor(n * .01)], x1 = xs[Math.floor(n * .99)], z0 = zs[Math.floor(n * .01)], z1 = zs[Math.floor(n * .99)];
          k = 4600 / Math.max((x1 - x0) * ex, (z1 - z0) * ez);
          var offx = -(x0 + x1) / 2 * ex * k, offz = -(z0 + z1) / 2 * ez * k;   // (cannot translate a normalised Uint16 attribute: offset on the mesh)   // normalised 0..1 box; scaled on the mesh (cannot scale a normalised Uint16 attribute)
          var mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
          mesh.scale.set(ex * k, ey * k * .8, ez * k); mesh.position.set(offx, 0, offz); mesh.frustumCulled = false;
          // the road is a texture in the Blender file, not geometry: lay a flat strip along the avenue (in the mesh's normalised 0..1 space)
          function strip(w, col, dy) {
            var r = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ color: col, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
            r.rotation.x = -Math.PI / 2; r.scale.set(w / 730.46, 1, 1); r.position.set(.7020, .1058 + dy, .5); r.frustumCulled = false; mesh.add(r);
          }
          strip(9, 0x3b3f43, .002); strip(.5, 0xe6e3d2, .003);
          cityMesh = mesh; cityOff = { x: offx, z: offz, sx: -.7020 * ex * k, sz: -.5931 * ez * k };   // sx/sz: the middle of the street between the green mall and the bus stop to stand on in the orbit
          city = new THREE.Group(); city.add(mesh); scene.add(city); html.classList.add('bgm'); place(); if (window.__world && window.__world.kick) window.__world.kick();
        }).catch(function (e) { console.warn('bg model', e); });
      }
      var lerp = function (a, b, t) { return a + (b - a) * t; };
      function place() {
        var f = Math.min(1, last.z / ZMAX), cx = camera.position.x, cz = camera.position.z;
        camera.position.x = last.x + pcx * 70; camera.position.y = -pcy * 45;
        if (!city) return;
        var o = window.__fxOrbit || 0, op = typeof window.__orbitP === 'number' ? window.__orbitP : 0;
        // street pose (flying through) <-> orbit pose (camera stands inside the city and turns on the spot, driven by the first scroll stretch)
        var d = lerp(3700 - 900 * f, 0, o);
        city.scale.setScalar(1);
        city.position.set(lerp(last.x * .4 + pcx * -160, pcx * -40, o), lerp(-430 + pcy * 50, -170, o), cz - d);
        cityMesh.position.set(lerp(cityOff.x, cityOff.sx, o), 0, lerp(cityOff.z, cityOff.sz, o));
        city.rotation.set(lerp(.1 + pcy * .03, .05 + pcy * .02, o), lerp(-.2 + .5 * f + pcx * .05, 3.14 + op * Math.PI * -1, o), 0);   // orbit starts facing the mall
        var nr = Math.round(lerp(500, 90, o) / 10) * 10; if (nr !== camera.near) { camera.near = nr; camera.updateProjectionMatrix(); }
        if (cmix) {                                                                   // Existing / With greening cross-fade
          var sc = typeof window.__orbitScene === 'number' ? window.__orbitScene : 1;
          if (Math.abs(sc - cmix.cur) > .004) {
            cmix.cur = sc; var arr = city.children[0].geometry.attributes.color, A = cmix.a, B = cmix.b, V = arr.array, m = V.length;
            for (var q = 0; q < m; q++) V[q] = B[q] + (A[q] - B[q]) * sc;
            arr.needsUpdate = true;
          }
        }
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
