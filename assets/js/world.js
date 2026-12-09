// The 3D world: every section of the index page becomes a station in one forward-flying scene.
// Scrolling doesn't move the page, it moves a camera along the Z axis (panels are placed in CSS 3D
// space and updated with transforms only; a small canvas draws the star streaks and tunnel rings).
// Only the panels near the camera are displayed, so cost stays flat however long the page is.
(function () {
  'use strict';
  var html = document.documentElement;
  if (!html.classList.contains('w3d')) return;
  try { build(); } catch (e) { html.classList.remove('w3d'); if (window.console) console.error(e); }

  function build() {
    var P = 1000;                                   // CSS perspective, px
    var main = document.getElementById('main'), foot = document.querySelector('.u-foot');
    var world = div('world'), stage = div('stage'), fx = document.createElement('canvas'); fx.id = 'fx';
    world.appendChild(fx); world.appendChild(stage);

    // station plan: z = depth in the world, x = sideways offset, dolly/hold = scroll length in screens
    var PLAN = (window.__WORLD_PLAN && window.__WORLD_PLAN()) || [
      { id: 'hello',    el: '#hello',                z: 0,     x: 0,    dolly: 0,   hold: .7,  type: 'full', nav: 'Hello' },
      { id: 'journey',  el: '#journey',              z: 2300,  x: 0,    dolly: 1.2, hold: 7.28, type: 'full', nav: 'Journey' },
      { id: 'skills',   el: '#skills',               z: 4600,  x: 0,    dolly: 1.2, hold: 1.5, type: 'full', nav: 'Skills' },
      { id: 'projects', el: '#projects .p-head',     z: 6800,  x: 0,    dolly: 1.2, hold: .8,  type: 'card', nav: 'Projects' },
      { id: 'p1',       el: '#projects .pcard:nth-of-type(1)', z: 8000,  x: -220, dolly: 1, hold: .75, type: 'card' },
      { id: 'p2',       el: '#projects .pcard:nth-of-type(2)', z: 9200,  x: 220,  dolly: 1, hold: .75, type: 'card' },
      { id: 'p3',       el: '#projects .pcard:nth-of-type(3)', z: 10400, x: -220, dolly: 1, hold: .75, type: 'card' },
      { id: 'p4',       el: '#projects .pcard:nth-of-type(4)', z: 11600, x: 220,  dolly: 1, hold: .75, type: 'card' },
      { id: 'p5',       el: '#projects .pcard:nth-of-type(5)', z: 12800, x: -220, dolly: 1, hold: .75, type: 'card' },
      { id: 'p6',       el: '#projects .pcard:nth-of-type(6)', z: 14000, x: 220,  dolly: 1, hold: .75, type: 'card' },
      { id: 'p7',       el: '#projects .pcard:nth-of-type(7)', z: 15200, x: -220, dolly: 1, hold: .75, type: 'card' },
      { id: 'experience', el: '#experience [data-x=a]', z: 16800, x: -200, dolly: 1.2, hold: .9, type: 'card', nav: 'Experience' },
      { id: 'x2',       el: '#experience [data-x=b]', z: 18000, x: 200,  dolly: 1, hold: .8, type: 'card' },
      { id: 'x3',       el: '#experience [data-x=c]', z: 19200, x: -120, dolly: 1, hold: .7, type: 'card' },
      { id: 'ambitions', el: '#ambitions',           z: 20600, x: 0,    dolly: 1.1, hold: .8, type: 'card', nav: 'Next' },
      { id: 'beyond',   el: '#beyond',               z: 22000, x: 0,    dolly: 1,   hold: .8, type: 'card' },
      { id: 'contact',  el: '.u-foot',               z: 23600, x: 0,    dolly: 1.1, hold: .8, type: 'full', nav: 'Contact' }
    ];
    var ZMAX = PLAN[PLAN.length - 1].z + 1500; window.__worldZmax = ZMAX;

    PLAN.forEach(function (p) { p.node = p.node || document.querySelector(p.el); if (!p.node) throw new Error('missing ' + p.el); }); // look everything up before moving anything
    PLAN.forEach(function (p, i) {
      var el = p.node; el.classList.add('w-panel', p.type === 'full' ? 'w-full' : 'w-card');
      el.style.zIndex = 200 - i; stage.appendChild(el);
      [].forEach.call(el.querySelectorAll('.rv'), function (n) { n.classList.add('in'); });
      el.classList.add('in');
    });
    main.style.display = 'none';
    document.body.insertBefore(world, document.body.firstChild);
    var spacer = div('w-spacer'); document.body.appendChild(spacer);

    // ---- scroll timeline -------------------------------------------------------------------
    var VH = innerHeight, total = 0;
    function layout() {
      VH = innerHeight; var acc = 0;
      PLAN.forEach(function (p) { p.s0 = acc; p.s1 = acc + p.dolly; p.s2 = p.s1 + p.hold; acc = p.s2; });
      total = acc; spacer.style.height = Math.round((total + 1) * VH) + 'px';
    }
    layout();
    function ease(t) { return t * t * (3 - 2 * t); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function cam(s) {
      for (var i = 0; i < PLAN.length; i++) {
        var p = PLAN[i];
        if (s < p.s1 && i > 0) { var q = PLAN[i - 1], e = ease(clamp((s - p.s0) / (p.s1 - p.s0), 0, 1)); return { z: lerp(q.z, p.z, e), x: lerp(q.x, p.x, e), i: i }; }
        if (s < p.s2 || i === PLAN.length - 1) return { z: p.z, x: p.x, i: i };
      }
    }

    // ---- stars + tunnel rings --------------------------------------------------------------
    var ctx = fx.getContext('2d'), FW = 0, FH = 0, dpr = 1, stars = [];
    var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 110; i++) stars.push({ x: (rnd() - .5) * 3600, y: (rnd() - .5) * 2200, z: rnd() * ZMAX, c: rnd() < .22 ? 1 : 0 });
    function sizeFx() {
      dpr = 1; FW = innerWidth; FH = innerHeight;
      fx.width = Math.round(FW * dpr); fx.height = Math.round(FH * dpr);
    }
    sizeFx();
    var mx = 0, my = 0, mtx = 0, mty = 0;
    function drawFx(z, x, vel) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, FW, FH);
      var cx = FW * (.5 + mx * .04), cy = FH * (.5 + my * .04), i, k, rel;
      // rings: a square tunnel the panels sit inside
      ctx.lineWidth = 1;
      for (var z0 = Math.floor(z / 600) * 600; z0 < z + 4200; z0 += 600) {
        rel = z0 - z; if (rel < 80) continue;
        k = P / rel; var a = clamp((4200 - rel) / 2600, 0, 1) * clamp((rel - 80) / 500, 0, 1) * .2;
        ctx.strokeStyle = 'rgba(31,58,95,' + a.toFixed(3) + ')';
        ctx.strokeRect(cx + (-1500 - x) * k, cy - 920 * k, 3000 * k, 1840 * k);
      }
      // stars, stretched into streaks while moving
      for (i = 0; i < stars.length; i++) {
        var st = stars[i]; rel = st.z - z; if (rel < 60 || rel > 4600) continue;
        k = P / rel; var X = cx + (st.x - x) * k, Y = cy + st.y * k;
        if (X < -20 || X > FW + 20 || Y < -20 || Y > FH + 20) continue;
        var al = clamp((4600 - rel) / 1800, 0, 1) * .85;
        ctx.strokeStyle = ctx.fillStyle = (st.c ? 'rgba(180,85,58,' : 'rgba(31,58,95,') + (al * .55).toFixed(2) + ')';
        if (Math.abs(vel) > 3) {
          var k2 = P / (rel + Math.min(260, Math.abs(vel) * 4)); ctx.lineWidth = Math.max(.6, 1.4 * k);
          ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(cx + (st.x - x) * k2, cy + st.y * k2); ctx.stroke();
        } else { ctx.beginPath(); ctx.arc(X, Y, Math.max(.6, 1.5 * k), 0, 6.283); ctx.fill(); }
      }
    }

    // ---- nav ---------------------------------------------------------------------------------
    var nav = document.createElement('nav'); nav.className = 'w-nav'; nav.setAttribute('aria-label', 'Sections');
    var navStops = PLAN.filter(function (p) { return p.nav; });
    navStops.forEach(function (p) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = p.nav;
      b.addEventListener('click', function () { goto(p.id, 0); }); p.btn = b; nav.appendChild(b);
    });
    var hint = document.createElement('div'); hint.className = 'w-hint'; hint.setAttribute('aria-hidden', 'true'); hint.innerHTML = '<span class="pen">scroll to fly forward</span><svg viewBox="0 0 60 30" aria-hidden="true"><path class="sk" pathLength="1" d="M4 8C20 4 34 12 46 20M46 20l-12-1M46 20l-2-11"/></svg>';
    document.body.appendChild(nav); document.body.appendChild(hint);

    function stop(id) { for (var i = 0; i < PLAN.length; i++) if (PLAN[i].id === id) return PLAN[i]; }
    function goto(id, frac) {
      var p = stop(id); if (!p) return;
      scrollTo({ top: (p.s1 + p.hold * clamp(frac || 0, 0, 1)) * VH + (frac ? 0 : 1), behavior: 'smooth' });
    }
    window.__world = { goto: goto, kick: function () { kick(); }, plan: PLAN, vh: function () { return VH; } };
    var alias = { contact: 'contact', projects: 'projects', skills: 'skills', ambitions: 'ambitions', beyond: 'beyond', hello: 'hello', journey: 'journey', experience: 'experience', main: 'hello' };
    alias.main = PLAN[0].id;
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return;
      var hid = a.getAttribute('href').slice(1), id = alias[hid] || (stop(hid) ? hid : null); if (!id) return;
      e.preventDefault(); goto(id, 0);
    });

    // ---- frame ---------------------------------------------------------------------------------
    var fxOff = false, ctx0 = fx.getContext('2d'), FW0 = 4000, FH0 = 4000;
    var sCur = scrollY / VH, raf = 0, lastT = 0, lastZ = 0, navIdx = -1;
    function frame(now) {
      raf = 0;
      var dt = Math.min(80, now - (lastT || now)); lastT = now;
      var tgt = clamp(scrollY / VH, 0, total), d = tgt - sCur;
      sCur += Math.abs(d) < .0004 ? d : d * (1 - Math.exp(-dt / 95));
            var c = cam(sCur), vel = c.z - lastZ; lastZ = c.z;

      var covered = false;
      for (var i = 0; i < PLAN.length; i++) {
        var p = PLAN[i], rel = p.z - c.z, n = p.node;
        if (rel > 2400 || rel < -650) { if (p.keepFx) window.__fxOrbit = 0; if (p.on) { n.classList.remove('on'); p.on = false; n.style.opacity = ''; } if (p.id === 'journey' && window.__journey) window.__journey.drive(0, false); continue; }
        if (!p.on) { n.classList.add('on'); p.on = true; }
        var far = ease(clamp((2400 - rel) / 1000, 0, 1)), out = rel < 0 ? ease(clamp((rel + 650) / 650, 0, 1)) : 1, al = far * out;
        var ry = rel > 0 ? (p.x > 0 ? -1 : 1) * ease(clamp(rel / 2400, 0, 1)) * 26 : 0, ax = (p.x - c.x);
        var tf = 'translate(-50%,-50%) translate3d(' + ax.toFixed(1) + 'px,0,' + (-rel).toFixed(1) + 'px) rotateY(' + ry.toFixed(2) + 'deg)';
        if (tf !== p.tf) { p.tf = tf; n.style.transform = tf; }
        var op = al.toFixed(2); if (op !== p.op) { p.op = op; n.style.opacity = op; }
        if (p.keepFx) window.__fxOrbit = al; else if (p.type === 'full' && al > .97 && Math.abs(rel) < 40) covered = true;
        var dr = al > .85 && Math.abs(rel) < 500; if (dr !== p.dr) { p.dr = dr; n.classList.toggle('draw', dr); }
        var pe = al > .92 && Math.abs(rel) < 260 ? 'auto' : 'none'; if (pe !== p.pe) { p.pe = pe; n.style.pointerEvents = pe; }
        if (p.id === 'journey' && window.__journey) window.__journey.drive(clamp((sCur - p.s1) / p.hold, 0, 1), al > .05 && rel < 2300);
        if (p.drive) p.drive(clamp((sCur - p.s1) / p.hold, 0, 1));
      }
      if (!covered) { if (window.__fx3d) window.__fx3d.update(c.z, c.x); else { fxOff = false; drawFx(c.z, c.x, vel); } } else if (!fxOff && !window.__fx3d) { fxOff = true; ctx0.clearRect(0, 0, FW0, FH0); }

      var idx = 0; navStops.forEach(function (p, k) { if (sCur >= p.s1 - .45) idx = k; });
      if (idx !== navIdx) { navIdx = idx; navStops.forEach(function (p, k) { p.btn.classList.toggle('act', k === idx); }); }
      hint.style.opacity = sCur < .12 ? 1 : 0; if (!hint.classList.contains('draw') && sCur < .12) hint.classList.add('draw');

      if (Math.abs(d) > .0004) raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf) { lastT = 0; raf = requestAnimationFrame(frame); } }
    addEventListener('scroll', kick, { passive: true });

    var rt = 0;
    addEventListener('resize', function () {
      clearTimeout(rt); rt = setTimeout(function () {
        if (innerWidth < 900 || innerHeight < 560) { location.reload(); return; }
        layout(); sizeFx(); kick();
      }, 120);
    });
    html.classList.add('w3d-ready');
    frame(performance.now());   // show the first stations now, so scripts that load later can measure them
  }

  function div(id) { var d = document.createElement('div'); d.id = id; return d; }
})();
