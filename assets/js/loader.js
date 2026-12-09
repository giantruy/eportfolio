// Loading screen: shown on every page until the page, fonts and (on the 3D pages) the city model are ready.
(function () {
  var d = document, h = d.documentElement, L = d.getElementById('ld');
  if (!L) return;
  var bar = L.querySelector('.ld-bar b'), p = .04, done = false, loaded = false, t0 = Date.now();
  h.classList.add('ld-on');
  function set(v) { if (v > p) { p = Math.min(v, 1); bar.style.transform = 'scaleX(' + p.toFixed(3) + ')'; } }
  // creep forward so it never looks stuck, but stay below the next real milestone
  var creep = setInterval(function () { set(p + (Math.min(.9, loaded ? .95 : .7) - p) * .06); }, 200);
  function finish() {
    if (done) return; done = true; clearInterval(creep); set(1);
    setTimeout(function () {
      L.classList.add('done'); h.classList.remove('ld-on');
      setTimeout(function () { if (L.parentNode) L.parentNode.removeChild(L); }, 900);
    }, 250);
  }
  function check() {
    if (done || !loaded) return;
    var w3d = h.classList.contains('w3d'), needModel = !!window.__bgModel;
    var ready = (!w3d || h.classList.contains('w3d-ready')) && (!needModel || h.classList.contains('bgm') || !w3d);
    // never wait more than ~12s in total (slow network, no WebGL, model failed)
    if (ready || Date.now() - t0 > 12000) finish();
  }
  d.addEventListener('DOMContentLoaded', function () { set(.3); });
  function onLoad() {
    loaded = true; set(.75);
    var f = d.fonts && d.fonts.ready; (f ? f : Promise.resolve()).then(function () { set(.85); check(); }, check);
    setInterval(check, 150);
  }
  if (d.readyState === 'complete') onLoad(); else addEventListener('load', onLoad);
  setTimeout(function () { loaded = true; check(); }, 15000);
})();
