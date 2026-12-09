// Reflection page -> 3D world plan (same fly-forward world as the index and project pages).
// Every block becomes a card that fits one screen; the same nodes are moved, nothing is deleted.
(function () {
  'use strict';
  var html = document.documentElement;
  if (!html.classList.contains('w3d')) return;
  window.__noFx = true;   // still background, no animated backdrop
  window.__fxColors = { ink: 0x2b4a30, rust: 0xb4553a, fog: 0xf1e8cf };

  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }

  window.__WORLD_PLAN = function () {
    var VH = innerHeight, MAXH = Math.floor(VH * .82);
    var plan = [], z = 0, side = 0;
    function add(node, o) {
      o = o || {}; node.classList.add('pstn');
      if (o.id && !node.id) node.id = o.id;
      plan.push({ id: o.id, node: node, z: z, x: o.full ? 0 : ((side++ % 2) ? 110 : -110), dolly: o.dolly == null ? 1 : o.dolly, hold: o.hold == null ? .7 : o.hold, type: o.full ? 'full' : 'card', nav: o.nav });
      z += o.gap || 1150; return node;
    }
    var meas = el('section', 'pstn w-card'); meas.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;max-height:none';
    document.body.appendChild(meas);
    function station(nodes) {
      var s = el('section', 'pstn-sec'), w = el('div', 'wrap'); s.appendChild(w);
      nodes.forEach(function (n) { w.appendChild(n); });
      return s;
    }
    function fit(node, onSelf) {                   // shrink a card that is taller than a screen
      var w = onSelf ? node : $('.wrap', node) || node;
      meas.textContent = ''; meas.appendChild(node);
      var h = meas.offsetHeight; meas.removeChild(node);
      if (h > MAXH) w.style.zoom = Math.max(.6, MAXH / h).toFixed(3);
      return node;
    }
    function row(card) { var r = el('div', 'hs-row one'); r.appendChild(card); return r; }

    var hero = $('main > section.hero'), video = $('#video'), written = $('#written'), foot = $('.u-foot');
    var lead = $('.hs-lead', written), cards = [].slice.call(written.querySelectorAll('.hs-card'));
    var tail = [].slice.call(document.querySelectorAll('main > section')).filter(function (s) { return s !== hero && s !== video && s !== written; });

    add(fit(hero, true), { id: 'intro', nav: 'Intro', hold: .8 });
    add(fit(video, true), { id: 'video', nav: 'Video', hold: .9 });
    var labels = ['What', 'So what', 'Now what', 'Connect', 'Gaps'];
    cards.forEach(function (c, i) {
      var nodes = i === 0 ? [lead, row(c)] : [row(c)];
      add(fit(station(nodes)), { id: 'written-' + (i + 1), nav: labels[i] || null, hold: .9 });
    });
    // feedback + buttons share one card
    var nodes = [];
    tail.forEach(function (s) { var w = $('.wrap', s) || s; [].slice.call(w.children).forEach(function (n) { nodes.push(n); }); });
    add(fit(station(nodes)), { id: 'feedback', nav: 'Feedback', hold: .7 });
    if (foot) add(foot, { id: 'contact', full: true, nav: 'Contact', hold: .8 });

    meas.remove();
    return plan;
  };
})();
