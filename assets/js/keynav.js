/* Arrow keys glide to the next / previous panel (index.html and project.html).
   Down / Right = next, Up / Left = previous. One press = one panel, eased. */
(function () {
  'use strict';
  var root = document.documentElement, anim = null, target = null;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function maxScroll() { return Math.max(0, root.scrollHeight - innerHeight); }

  // every place a key press can land, as scrollY values, ascending
  function stops() {
    var vh = innerHeight, out = [0], W = window.__world;
    if (W && W.plan && W.plan.length && W.vh) {
      var u = W.vh();
      W.plan.forEach(function (p) {
        var n = p.hold >= 2 ? Math.ceil(p.hold / 1.2) : 1;       // long stations (the orbit) get a few steps
        for (var i = 0; i < n; i++) out.push((p.s1 + p.hold * (i + .5) / n) * u);
      });
    } else {
      var hdr = document.querySelector('header,.site-header,nav'), off = hdr ? hdr.getBoundingClientRect().height : 0;
      document.querySelectorAll('main > section, body > section, section[id], footer').forEach(function (s) {
        var top = s.getBoundingClientRect().top + scrollY - off, h = s.offsetHeight;
        out.push(top);
        for (var y = top + vh * .85; y < top + h - vh * .5; y += vh * .85) out.push(y);   // tall / pinned sections
      });
    }
    out.push(maxScroll());
    out = out.map(function (y) { return Math.max(0, Math.min(maxScroll(), Math.round(y))); }).sort(function (a, b) { return a - b; });
    return out.filter(function (y, i) { return i === 0 || y - out[i - 1] > vh * .15; });
  }

  function glide(to) {
    var from = scrollY; target = to;
    if (anim) cancelAnimationFrame(anim);
    if (reduce || Math.abs(to - from) < 2) { scrollTo({ top: to, behavior: 'instant' }); anim = null; target = null; return; }
    var dur = Math.min(1100, 520 + Math.abs(to - from) * .22), t0 = performance.now();
    (function step(now) {
      var t = Math.min(1, (now - t0) / dur), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      scrollTo({ top: from + (to - from) * e, behavior: 'instant' });
      if (t < 1) anim = requestAnimationFrame(step); else { anim = null; target = null; }
    })(t0);
  }
  function stop() { if (anim) { cancelAnimationFrame(anim); anim = null; target = null; } }
  ['touchstart', 'mousedown'].forEach(function (ev) { addEventListener(ev, function () { stop(); wstop(); }, { passive: true }); });

  /* Mouse wheel: eased, so a notch glides instead of jumping (project and index pages). */
  var wgoal = 0, wraf = null;
  function wstop() { if (wraf) { cancelAnimationFrame(wraf); wraf = null; } }
  function wloop() {
    var d = wgoal - scrollY;
    if (Math.abs(d) < .5) { scrollTo({ top: wgoal, behavior: 'instant' }); wraf = null; return; }
    scrollTo({ top: scrollY + d * .14, behavior: 'instant' });
    wraf = requestAnimationFrame(wloop);
  }
  if (/(project|index|reflection)(\.html)?$|\/$/.test(location.pathname) && !reduce) {
    addEventListener('wheel', function (e) {
      if (e.ctrlKey || e.defaultPrevented) return;                      // pinch-zoom / handled elsewhere
      var t = e.target;
      if (t && t.closest && t.closest('textarea,select,[data-wheel],.hs-track,.lens-stage')) return;
      e.preventDefault(); stop();
      var dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
      if (!wraf) wgoal = scrollY;
      wgoal = Math.max(0, Math.min(maxScroll(), wgoal + Math.max(-480, Math.min(480, dy))));
      if (!wraf) wraf = requestAnimationFrame(wloop);
    }, { passive: false });
  }

  addEventListener('keydown', function (e) {
    var dir = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!dir || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    var t = e.target;
    if (t && t !== document.body && t !== root && t.closest &&
        t.closest('input,textarea,select,[contenteditable],[tabindex],[role=slider],[role=application],canvas,video,audio')) return;
    var s = stops(), cur = target !== null ? target : scrollY, to = null, i;
    if (dir > 0) { for (i = 0; i < s.length; i++) if (s[i] > cur + 12) { to = s[i]; break; } }
    else { for (i = s.length - 1; i >= 0; i--) if (s[i] < cur - 12) { to = s[i]; break; } }
    if (to === null) return;
    e.preventDefault(); wstop(); glide(to);
  });
})();
