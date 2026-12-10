// motion layer — owned by the motion agent
// No dependency, no network. Every block fails safe: if anything here throws or is
// unsupported, the page stays fully visible (motion.css never hides content on its own).
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduce = !!(mq && mq.matches);
  var hasIO = 'IntersectionObserver' in window;
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function el(tag, cls) { var n = doc.createElement(tag); if (cls) n.className = cls; return n; }
  function guard(fn) { try { fn(); } catch (e) {} }

  /* 1 · Title: split into words, revealed line by line. Screen readers keep one plain sentence. */
  guard(function () {
    var h = doc.querySelector('.hero .display');
    if (!h || reduce || h.querySelector('.m-w')) return;
    var running = h.getAnimations ? h.getAnimations() : [];
    if (running.length && running[0].currentTime > 150) return; // too late: keep the plain rise
    var text = h.textContent.replace(/[ \n\t]+/g, ' ').trim();
    var vis = el('span');
    while (h.firstChild) vis.appendChild(h.firstChild);
    var words = [];
    var walker = doc.createTreeWalker(vis, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function (node) {
      var frag = doc.createDocumentFragment();
      node.nodeValue.split(/([ \n\t]+)/).forEach(function (part) {
        if (!part) return;
        if (/^[ \n\t]+$/.test(part)) { frag.appendChild(doc.createTextNode(' ')); return; }
        var w = el('span', 'm-w'), wi = el('span', 'm-wi');
        wi.textContent = part; w.appendChild(wi); frag.appendChild(w); words.push(w);
      });
      node.parentNode.replaceChild(frag, node);
    });
    if (!words.length) { while (vis.firstChild) h.appendChild(vis.firstChild); return; }
    // one plain sentence for assistive tech; the text itself is not duplicated in the page
    while (vis.firstChild) h.appendChild(vis.firstChild);
    if (!h.hasAttribute('aria-label')) h.setAttribute('aria-label', text);
    h.classList.add('m-split');
    var top = null, line = -1, k = 0, last = 0;
    words.forEach(function (w) {
      var t = w.offsetTop;
      if (top === null || Math.abs(t - top) > 4) { top = t; line++; k = 0; }
      last = 120 + Math.min(line, 4) * 90 + Math.min(k, 6) * 22;
      w.firstChild.style.animationDelay = last + 'ms';
      k++;
    });
    setTimeout(function () { h.classList.add('m-split--done'); }, last + 900);
  });

  /* 2 · Scroll reveals, one rhythm per kind of block. Only blocks still below the fold are
         hidden; anything already on screen (or above) is left alone. */
  var KINDS = [
    ['.h2, .section__lede', 'head', 0],
    ['.feature', 'rise', 70],
    ['.shot', 'shot', 120],
    ['.video__frame, .coffee__panel, .prompt', 'panel', 0],
    ['.steps > li, .agent-steps > li', 'step', 150],
    ['.qa', 'qa', 45],
    ['.video__text, .agents > li', 'rise', 40]
  ];
  var STEP = { head: 0, rise: 70, shot: 120, panel: 0, step: 150, qa: 45 };
  function show(node, delay) {
    if (!node.hasAttribute('data-m') || node.classList.contains('m-in')) return;
    node.style.setProperty('--m-d', (delay || 0) + 'ms');
    node.classList.add('m-in');
    setTimeout(function () { // hand the element back clean, so hover transitions are its own
      node.removeAttribute('data-m'); node.removeAttribute('data-m-frame');
      node.classList.remove('m-in'); node.style.removeProperty('--m-d');
    }, (delay || 0) + 1400);
  }
  guard(function () {
    if (reduce || !hasIO) return;
    var sections = $$('[data-reveal]');
    if (!sections.length) return;
    var vh = window.innerHeight || root.clientHeight;
    var items = [];
    sections.forEach(function (sec) {
      var found = [];
      KINDS.forEach(function (k) {
        $$(k[0], sec).forEach(function (node) {
          if (node.closest('[data-m]') || found.some(function (f) { return f.contains(node) || node.contains(f); })) return;
          node.setAttribute('data-m', k[1]); found.push(node);
        });
      });
      if (!found.length) { // unknown section shape: reveal its direct children
        $$(':scope > *', sec).forEach(function (node) { node.setAttribute('data-m', 'rise'); found.push(node); });
      }
      found.forEach(function (node) {
        if (node.getBoundingClientRect().top < vh) { node.removeAttribute('data-m'); return; }
        if (node.getAttribute('data-m') === 'shot') {
          var img = node.querySelector('img');
          if (img && /hidden|clip/.test(getComputedStyle(img.parentNode).overflow)) node.setAttribute('data-m-frame', '');
        }
        items.push(node);
      });
    });
    root.classList.add('m-on');
    var io = new IntersectionObserver(function (entries) {
      var batch = entries.filter(function (e) { return e.isIntersecting; }).map(function (e) { return e.target; });
      batch.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; });
      var delay = 0;
      batch.forEach(function (node, i) {
        var kind = node.getAttribute('data-m');
        if (i) delay += Math.max(STEP[kind] || 60, batch[i - 1].getAttribute('data-m') === 'head' ? 90 : 0);
        show(node, Math.min(delay, 600));
        io.unobserve(node);
      });
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0.01 });
    items.forEach(function (node) { io.observe(node); });
    // never leave something hidden that the visitor reaches another way
    function showAll() { $$('[data-m]').forEach(function (node) { show(node, 0); }); }
    doc.addEventListener('focusin', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-m]') : null;
      if (t) show(t, 0);
    });
    window.addEventListener('beforeprint', showAll);
    if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (mq.matches) showAll(); });
  });

  var icoDecos = [];
  /* 3a · Download button: the arrow sits in its own box so it can drop into the tray */
  guard(function () {
    $$('[data-download]').forEach(function (a) {
      var svg = a.querySelector('svg');
      if (!svg || a.querySelector('.m-ico') || getComputedStyle(svg).display === 'none') return;
      var wrap = el('span', 'm-ico');
      wrap.setAttribute('aria-hidden', 'true');
      svg.parentNode.insertBefore(wrap, svg);
      wrap.appendChild(svg);
    });
  });

  /* 3b · FAQ and other <details>: height eases open and shut (expo-out), reversible mid-way */
  guard(function () {
    if (!Element.prototype.animate) return;
    $$('details').forEach(function (d) {
      var s = d.querySelector('summary'), anim = null;
      if (!s) return;
      s.addEventListener('click', function (e) {
        if (mq && mq.matches) return;
        e.preventDefault();
        var from = d.offsetHeight, to, closing = d.open && !d.classList.contains('m-closing');
        if (anim) { anim.onfinish = anim.oncancel = null; anim.cancel(); }
        if (closing) {
          d.open = false; to = d.offsetHeight; d.open = true;
          d.classList.add('m-closing');
        } else {
          d.classList.remove('m-closing');
          d.open = true; to = d.offsetHeight;
        }
        d.classList.add('m-sizing');
        anim = d.animate({ height: [from + 'px', to + 'px'] }, { duration: closing ? 300 : 420, easing: 'cubic-bezier(.16,1,.3,1)' });
        anim.onfinish = anim.oncancel = function () {
          if (closing) d.open = false;
          d.classList.remove('m-closing', 'm-sizing');
          anim = null;
        };
      });
    });
  });

  /* 3c · "Copied" pop */
  guard(function () {
    $$('[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.classList.remove('m-pop'); void b.offsetWidth; b.classList.add('m-pop');
      });
    });
  });

  /* 4 · Looping brand motifs: the multitrack tape (hero), the talking symbol (section titles, coffee).
         Each one runs only while on screen and while the tab is visible. */
  var meters = [];
  // the brand symbol on its 24-unit grid: five pills, tracks 1 and 3 speak in turn with the middle one
  function symbol(cls) {
    var s = el('div', 'm-sym m-sym--talk' + (cls ? ' ' + cls : ''));
    for (var i = 0; i < 5; i++) s.appendChild(el('i'));
    return s;
  }
  guard(function () {
    var decos = [];
    // hero: a conversation on three lanes, in the symbol's units (pill 4.5 high, lanes 6.75 apart, dot = 4.5)
    var stage = doc.querySelector('.hero__visual');
    if (stage) {
      var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      var L = 720, pills = [], t = 6, lane = 0;
      while (t < L - 30) {
        var next = Math.floor(rnd() * 3); lane = next === lane ? (lane + 1 + Math.floor(rnd() * 2)) % 3 : next;
        var len = rnd() < 0.22 ? 4.5 : Math.round(10 + rnd() * 26);
        if (t + len > L - 8) break;
        pills.push([lane, t, len]);
        if (len > 18 && rnd() < 0.45) pills.push([(lane + 1 + Math.floor(rnd() * 2)) % 3, t + Math.round(len * (0.3 + rnd() * 0.3)), 4.5]); // a short "mm-hm" from someone else
        t += len + 5.5 + Math.round(rnd() * 4);
      }
      var tape = el('div', 'm-tape m-deco');
      tape.setAttribute('aria-hidden', 'true');
      tape.style.setProperty('--L', String(L));
      ['base', 'lit'].forEach(function (kind) {
        var layer = el('div', 'm-tape__layer m-tape__' + kind), strip = el('div', 'm-strip');
        [0, L].forEach(function (off) {
          pills.forEach(function (p) {
            var i = el('i', 'm-l' + p[0]);
            i.style.cssText = 'left:calc(var(--u) * ' + (p[1] + off) + ');width:calc(var(--u) * ' + p[2] + ');top:calc(var(--u) * ' + (p[0] * 6.75) + ')';
            strip.appendChild(i);
          });
        });
        layer.appendChild(strip); tape.appendChild(layer);
      });
      tape.appendChild(el('div', 'm-tape__head'));
      stage.insertBefore(tape, stage.firstChild);
      decos.push(tape);
    }
    // the talking symbol above each section title
    $$('[data-reveal] > .h2, .section > .h2').forEach(function (h) {
      if (h.querySelector('.m-meter')) return;
      var m = el('span', 'm-meter m-deco');
      m.setAttribute('aria-hidden', 'true');
      if (getComputedStyle(h).textAlign === 'center') m.classList.add('m-meter--c');
      m.appendChild(symbol());
      h.classList.add('m-has-meter'); h.appendChild(m);
      decos.push(m);
    });
    // the coffee block: the same symbol, large
    var panel = doc.querySelector('.coffee__panel');
    if (panel && !panel.querySelector('.m-wave')) {
      var wave = el('div', 'm-wave m-deco');
      wave.setAttribute('aria-hidden', 'true');
      wave.appendChild(symbol());
      panel.classList.add('m-has-wave'); panel.appendChild(wave);
      decos.push(wave);
    }
    var cup = doc.querySelector('.coffee__icon');
    if (cup) { cup.classList.add('m-deco'); decos.push(cup); }
    decos = decos.concat(icoDecos);
    if (reduce) return;
    function run(node, on) {
      node.classList.toggle('m-run', on);
      if (node._anims) node._anims.forEach(function (x) { on && !doc.hidden ? x.play() : x.pause(); });
    }
    if (hasIO) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { run(e.target, e.isIntersecting); });
      }, { rootMargin: '40px' });
      decos.forEach(function (d) { io.observe(d); });
    } else {
      decos.forEach(function (d) { run(d, true); });
    }
    doc.addEventListener('visibilitychange', function () {
      root.classList.toggle('m-tab-hidden', doc.hidden);
      meters.forEach(function (m) { run(m, m.classList.contains('m-run')); });
    });
    if (mq && mq.addEventListener) mq.addEventListener('change', function () {
      if (mq.matches) meters.forEach(function (m) { m._anims.forEach(function (x) { x.cancel(); }); });
    });
  });
})();
