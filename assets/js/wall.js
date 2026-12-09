// Endless idea wall: a tile of concept sketches repeated in both directions.
// Drag in any direction (touch: sideways), use arrow keys, or scroll sideways to keep moving;
// scrolling the page also nudges the wall so it feels alive as you move on.
(function () {
  var wall = document.getElementById('ideaWall');
  if (!wall) return;
  var layer = wall.querySelector('.iw-layer');
  var tile = wall.querySelector('.iw-tile');
  var cards = [].slice.call(tile.querySelectorAll('.iw-card'));
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Arrange the cards into 3 columns whose heights add up equally, so the tile joins seamlessly.
  var RATIOS = [[0.75, 1.0, 0.8], [1.0, 0.8, 0.75], [0.8, 0.75, 1.0]];
  var cols = [0, 1, 2].map(function () { var c = document.createElement('div'); c.className = 'iw-col'; return c; });
  cards.forEach(function (card, i) {
    var col = i % 3, row = Math.floor(i / 3);
    card.style.height = 'calc(var(--cw) * ' + RATIOS[col][row % 3] + ')';
    cols[col].appendChild(card);
  });
  cols.forEach(function (c) { tile.appendChild(c); });


  var TW = 1, TH = 1, W = 1, H = 1;
  var px = 0, py = 0, vx = 0, vy = 0;
  var down = false, lastX = 0, lastY = 0, touched = false, hovering = false, visible = false, raf = 0, lastT = 0, lastScroll = window.pageYOffset;

  function mod(a, n) { return ((a % n) + n) % n; }

  function build() {
    // remove old clones
    [].slice.call(layer.querySelectorAll('.iw-tile.clone')).forEach(function (n) { n.remove(); });
    TW = tile.offsetWidth; TH = tile.offsetHeight;
    W = wall.clientWidth; H = wall.clientHeight;
    var nx = Math.ceil(W / TW) + 1, ny = Math.ceil(H / TH) + 1;
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var t = (i === 0 && j === 0) ? tile : tile.cloneNode(true);
      if (t !== tile) { t.classList.add('clone'); t.setAttribute('aria-hidden', 'true'); [].forEach.call(t.querySelectorAll('img'), function (im) { im.alt = ''; }); layer.appendChild(t); }
      t.style.left = (i * TW) + 'px'; t.style.top = (j * TH) + 'px';
    }
    paint();
  }

  function paint() {
    layer.style.transform = 'translate3d(' + (-mod(px, TW)).toFixed(1) + 'px,' + (-mod(py, TH)).toFixed(1) + 'px,0)';
  }
  function moved() { wall.classList.add('moved'); }

  function frame(t) {
    raf = 0;
    if (!visible) return;
    var dt = Math.min(48, t - (lastT || t)); lastT = t;
    if (!down) {
      px += vx * dt; py += vy * dt;
      var f = Math.exp(-dt / 380); vx *= f; vy *= f;
      if (Math.abs(vx) < 0.002) vx = 0;
      if (Math.abs(vy) < 0.002) vy = 0;
      if (!reduce && !touched && !hovering && !vx && !vy) px += 0.035 * dt; // slow idle drift
    }
    paint();
    raf = requestAnimationFrame(frame);
  }
  function kick() { if (visible && !raf) { lastT = 0; raf = requestAnimationFrame(frame); } }

  wall.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    down = true; touched = true; lastX = e.clientX; lastY = e.clientY; vx = vy = 0;
    wall.classList.add('drag');
    try { wall.setPointerCapture(e.pointerId); } catch (_) {}
  });
  wall.addEventListener('pointermove', function (e) {
    if (!down) return;
    var dx = e.clientX - lastX, dy = e.pointerType === 'touch' ? 0 : e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    px -= dx; py -= dy;
    vx = -dx / 16 * 0.6 + vx * 0.4; vy = -dy / 16 * 0.6 + vy * 0.4; // px per ms, smoothed
    moved();
  });
  function up() { down = false; wall.classList.remove('drag'); }
  wall.addEventListener('pointerup', up);
  wall.addEventListener('pointercancel', up);
  wall.addEventListener('mouseenter', function () { hovering = true; });
  wall.addEventListener('mouseleave', function () { hovering = false; });
  wall.addEventListener('dragstart', function (e) { e.preventDefault(); });

  // Sideways wheel / trackpad swipe moves the wall; plain vertical scroll still scrolls the page.
  wall.addEventListener('wheel', function (e) {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
      e.preventDefault();
      px += e.deltaX || e.deltaY; touched = true; moved();
    }
  }, { passive: false });

  wall.addEventListener('keydown', function (e) {
    var k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!k) return;
    e.preventDefault(); touched = true; moved();
    vx += k[0] * 0.6; vy += k[1] * 0.6; kick();
  });

  // Scrolling the page nudges the wall.
  window.addEventListener('scroll', function () {
    var y = window.pageYOffset, d = y - lastScroll; lastScroll = y;
    if (visible && !reduce) { px += d * 0.45; paint(); }
  }, { passive: true });

  window.addEventListener('resize', build);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(build);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) kick(); }, { rootMargin: '80px' }).observe(wall);
  } else { visible = true; }
  build();
  window.addEventListener('load', build);
  kick();
})();
