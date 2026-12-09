// Cooling Darwin ePortfolio — small progressive enhancements. Site works without JS.
(function () {
  // Header height, so pinned (position:sticky) scenes sit just under the sticky header.
  var head = document.querySelector('.site-head');
  var setHead = function () {
    if (head) document.documentElement.style.setProperty('--head-h', head.offsetHeight + 'px');
  };
  setHead();
  window.addEventListener('resize', setHead);

  // Before / after sliders
  document.querySelectorAll('.ba').forEach(function (box) {
    var input = box.querySelector('input[type=range]');
    if (!input) return;
    var set = function () { box.style.setProperty('--pos', input.value + '%'); };
    input.addEventListener('input', set);
    set();
  });

  // Scroll reveal + animated bars
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fillBars = function (root) {
    root.querySelectorAll('.fill').forEach(function (f) { f.style.width = f.dataset.w + '%'; });
  };
  if (!('IntersectionObserver' in window) || reduce) {
    document.querySelectorAll('.rv').forEach(function (e) { e.classList.add('in'); });
    fillBars(document);
    return;
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      en.target.classList.add('in');
      fillBars(en.target);
      io.unobserve(en.target);
    });
  }, { threshold: 0.12 });
  document.querySelectorAll('.rv, .chart').forEach(function (e) { io.observe(e); });
})();
