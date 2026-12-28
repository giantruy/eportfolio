// Page chrome: mobile menu, "you are here" in the header, and the pencil marks that draw themselves once.
// Nothing here listens to scroll; the page works without it.
(function () {
  'use strict';
  var d = document, root = d.documentElement;

  // mobile menu
  var menu = d.getElementById('u-menu'), btn = d.getElementById('u-burger');
  function setMenu(open) {
    menu.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    root.style.overflow = open ? 'hidden' : '';
  }
  btn.addEventListener('click', function () { setMenu(!menu.classList.contains('open')); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.classList.contains('open')) { setMenu(false); btn.focus(); } });
  matchMedia('(min-width:761px)').addEventListener('change', function (e) { if (e.matches) setMenu(false); });

  // site.css skips off-screen sections for a fast first paint. Once that is done, lay the rest out one section
  // per idle moment, so links always scroll to real positions rather than estimated ones.
  var later = [].slice.call(d.querySelectorAll('#skills,#projects,#experience,#ambitions,#beyond,#contact'));
  var idle = window.requestIdleCallback ? function (fn) { requestIdleCallback(fn, { timeout: 500 }); } : function (fn) { setTimeout(fn, 60); };
  function layNext() { var s = later.shift(); if (s) { s.style.contentVisibility = 'visible'; idle(layNext); } }
  if (d.readyState === 'complete') idle(layNext); else addEventListener('load', function () { idle(layNext); });

  if (!('IntersectionObserver' in window)) return;

  // highlight the section crossing the middle of the screen
  var links = {};
  d.querySelectorAll('.u-nav a').forEach(function (a) { links[a.hash.slice(1)] = a; });
  var spy = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var a = links[e.target.id];
      if (!a) return;
      if (e.isIntersecting) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
  }, { rootMargin: '-45% 0px -54% 0px' });
  Object.keys(links).forEach(function (id) { var s = d.getElementById(id); if (s) spy.observe(s); });

  // pencil marks
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.classList.add('anim');
  var pen = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('draw'); pen.unobserve(e.target); } });
  }, { threshold: .4 });
  d.querySelectorAll('.mark,.uline').forEach(function (n) { pen.observe(n); });
})();
