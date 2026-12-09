// Small enhancements for the about page: 3D tilt on project cards (pointer only, one rAF per move).
(function () {
  if (document.documentElement.classList.contains('w3d') || !matchMedia('(hover:hover)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.pcard').forEach(function (c) {
    var pend = 0, rx = 0, ry = 0;
    function set() { pend = 0; c.style.setProperty('--rx', rx.toFixed(2) + 'deg'); c.style.setProperty('--ry', ry.toFixed(2) + 'deg'); }
    c.addEventListener('pointermove', function (e) {
      var r = c.getBoundingClientRect(), k = c.classList.contains('hot') ? 2.2 : 5;
      ry = ((e.clientX - r.left) / r.width - .5) * k * 2; rx = -((e.clientY - r.top) / r.height - .5) * k * 2;
      if (!pend) pend = requestAnimationFrame(set);
    });
    c.addEventListener('pointerleave', function () { rx = ry = 0; if (!pend) pend = requestAnimationFrame(set); });
  });
})();

// Scribble / pen animations: set path lengths for the sketch SVGs, and (outside the 3D world) reveal them on scroll.
(function () {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var h = document.documentElement;
  [].forEach.call(document.querySelectorAll('.sk-draw'), function (g) {
    [].forEach.call(g.querySelectorAll('path,rect,circle,line'), function (n) { n.setAttribute('pathLength', '1'); });
  });
  h.classList.add('anim');
  if (h.classList.contains('w3d') || !('IntersectionObserver' in window)) { if (!h.classList.contains('w3d')) h.classList.remove('anim'); return; }
  var io = new IntersectionObserver(function (en) {
    en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('draw'); io.unobserve(e.target); } });
  }, { threshold: .25 });
  [].forEach.call(document.querySelectorAll('section, .w-card, .pcard'), function (n) { io.observe(n); });
})();
