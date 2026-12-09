// Project page -> 3D world plan. world.js flies a camera through "stations"; this file turns the long case
// study into stations: the orbit model, then every section is cut into cards that each fit one screen.
// Blocks are measured at the real card width and packed greedily; a block that is taller than a screen is
// shrunk to fit (CSS zoom). Nothing is deleted: the same nodes are just moved into the cards.
(function () {
  'use strict';
  var html = document.documentElement;
  if (!html.classList.contains('w3d')) return;
  window.__bgModel = 'assets/model/city';
  window.__fxColors = { ink: 0x2b4a30, rust: 0xb4553a, fog: 0xf1e8cf };

  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }

  window.__WORLD_PLAN = function () {
    var VH = innerHeight, MAXH = Math.floor(VH * .82), main = $('#main');
    var plan = [], z = 0, side = 0;
    function add(node, o) {
      o = o || {}; node.classList.add('pstn');
      if (o.id && !node.id) node.id = o.id;
      var st = { id: o.id || node.id || ('s' + plan.length), node: node, z: z, x: o.full ? 0 : ((side++ % 2) ? 110 : -110), dolly: o.dolly == null ? 1 : o.dolly, hold: o.hold == null ? .6 : o.hold, type: o.full ? 'full' : 'card', nav: o.nav, drive: o.drive, keepFx: o.keepFx };
      plan.push(st); z += o.gap || 1150; return st;
    }
    var meas = el('section', 'pstn w-card'); meas.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;max-height:none';
    document.body.appendChild(meas);
    function station(nodes, zoom) {
      var s = el('section', 'pstn-sec'), w = el('div', 'wrap'); s.appendChild(w);
      nodes.forEach(function (n) { w.appendChild(n); });
      if (zoom && zoom < 1) w.style.zoom = zoom.toFixed(3);
      return s;
    }
    // split a block list into units (a heading stays with what follows, a caption with what precedes)
    function units(blocks) {
      var out = [], i, b;
      for (i = 0; i < blocks.length; i++) {
        b = blocks[i];
        if (b.classList.contains('sec-head') && blocks[i + 1] && !blocks[i + 1].classList.contains('sec-head')) { out.push([b, blocks[++i]]); continue; }
        if (b.matches('p.small') && out.length) { out[out.length - 1].push(b); continue; }
        out.push([b]);
      }
      return out;
    }
    function fit(node, onSelf) {                   // shrink a card that is taller than a screen
      var w = onSelf ? node : $('.wrap', node) || node;
      meas.textContent = ''; meas.appendChild(node);
      var h = meas.offsetHeight; meas.removeChild(node);
      if (h > MAXH) w.style.zoom = Math.max(.62, MAXH / h).toFixed(3);
      return node;
    }
    // pack one section's blocks into cards; returns the new card elements
    function pack(section) {
      var root = $(':scope > .wrap', section) || $(':scope > .cs-wrap', section) || section;
      var us = units([].slice.call(root.children)), cards = [], cur = [];
      function flush(zoom) { if (cur.length) { var nodes = []; cur.forEach(function (u) { nodes = nodes.concat(u); }); cards.push(station(nodes, zoom)); } cur = []; meas.textContent = ''; }
      us.forEach(function (u) {
        u.forEach(function (n) { meas.appendChild(n); });
        var h = meas.offsetHeight;
        if (h > MAXH && cur.length) {              // doesn't fit with the others: close the card, restart with this unit
          u.forEach(function (n) { if (n.parentNode === meas) meas.removeChild(n); });
          flush(); u.forEach(function (n) { meas.appendChild(n); }); h = meas.offsetHeight;
        }
        cur.push(u);
        if (h > MAXH) flush(Math.max(.62, MAXH / h));   // a single block taller than the screen: shrink it
      });
      flush();
      return cards;
    }

    var sec = {};
    ['orbit', 'hero-text', 'short', 'journey', 'problem', 'selection', 'p1', 'p2', 'p3', 'results', 'role'].forEach(function (id) { sec[id] = document.getElementById(id); });
    var splits = [].slice.call(document.querySelectorAll('main > section.cs-split'));
    var toc = $('nav.toc'), video = $('main > section.alt:not([id])'), dark = $('main > section.dark'), foot = $('.u-foot');
    var heroFig = $('figure.cs-hero-img', sec['hero-text']), heroWrap = $('.cs-wrap', sec['hero-text']);

    // 1. the 3D city, turned by scrolling
    var orbit = add(sec.orbit, { id: 'orbit', full: true, dolly: 0, hold: 3, nav: 'Model', keepFx: true, gap: 1500, drive: function (p) { window.__orbitP = p; } });
    // 2. overview, hero picture, objectives, results, contents, video
    var ov = fit(station([heroWrap])); add(ov, { id: 'overview', nav: 'Overview', hold: .9 });
    var fig = fit(station([heroFig])); add(fig, { id: 'overview-img' });
    splits.forEach(function (s, i) { fit(s, true); add(s, { id: i ? 'results-brief' : 'objectives' }); });
    if (toc) add(toc, { id: 'contents' });
    if (video) fit(video, true); if (video) add(video, { id: 'video', hold: .8 });
    // 3. "short version": lead + three cards in one row
    var sh = sec.short, lead = $('.hs-lead', sh), cardsS = [].slice.call(sh.querySelectorAll('.hs-card'));
    var row = el('div', 'hs-row'); cardsS.forEach(function (c) { row.appendChild(c); });
    add(fit(station([lead, row])), { id: 'short', nav: 'Summary' });
    // 4. design evolution: lead, then two rows of three
    var jn = sec.journey, jl = $('.hs-lead', jn), jc = [].slice.call(jn.querySelectorAll('.hs-card'));
    var r1 = el('div', 'hs-row'), r2 = el('div', 'hs-row');
    jc.forEach(function (c, i) { (i < 3 ? r1 : r2).appendChild(c); });
    add(fit(station([jl, r1])), { id: 'journey', nav: 'Evolution' });
    add(fit(station([r2])), { id: 'journey2' });
    // 5. the long sections, packed
    [['problem', 'Problem'], ['selection', 'Ideas'], ['p1', 'Proto 1'], ['p2', 'Proto 2'], ['p3', 'Proto 3'], ['results', 'Results'], ['role', 'My role']].forEach(function (pair) {
      pack(sec[pair[0]]).forEach(function (c, i) { add(c, { id: i ? pair[0] + '-' + (i + 1) : pair[0], nav: i ? null : pair[1] }); });
    });
    // 6. closing
    if (dark) fit(dark, true); if (dark) add(dark, { id: 'next', hold: .5 });
    if (foot) add(foot, { id: 'contact', full: true, nav: 'Contact', hold: .8 });

    meas.remove();
    // the sections that were emptied or re-homed are hidden with main by world.js
    return plan;
  };
})();
