/* Podcast Scraper site — the live demo of the app in the hero, and the small level meters in the features.
   It only plays what the app really shows while recording: the timer, the level of each voice, the size of
   each file, and a tag dropped on the exact second when a tag button is pressed.
   Fails safe: without this file the demo is a still picture of the same screen. */
(function () {
  'use strict';

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var demo = document.querySelector('[data-demo]');

  // The picture of the call: if the file is not there, the neutral tiles under it stay visible.
  document.querySelectorAll('.demo-meet-shot').forEach(function (img) {
    var missing = function () { img.classList.add('is-missing'); };
    if (img.complete && !img.naturalWidth) missing();
    img.addEventListener('error', missing);
  });

  // ---------- Same formatters as the app ----------
  function pad(n) { return String(n).padStart ? String(n).padStart(2, '0') : (n < 10 ? '0' + n : String(n)); }
  function clock(ms) {
    var s = Math.max(0, Math.floor((ms || 0) / 1000));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    return h ? h + ':' + pad(m) + ':' + pad(s % 60) : pad(m) + ':' + pad(s % 60);
  }
  function size(bytes) {
    var b = Number(bytes) || 0;
    var fr = function (n, d) { return n.toFixed(d).replace('.', ','); };
    if (b < 1e6) return fr(Math.round(b / 1e3), 0) + ' Ko';
    if (b < 1e9) return fr(b / 1e6, 1) + ' Mo';
    return fr(b / 1e9, 1) + ' Go';
  }

  // ---------- A conversation: one voice at a time, short pauses, the others nearly silent ----------
  var voices = ['a', 'b', 'c'];
  var speaker = 0;
  var turnEnds = 0;
  var levels = { a: 0, b: 0, c: 0 };
  var goals = { a: 0, b: 0, c: 0 };
  var nextGoalAt = 0;
  function stepVoices(now) {
    if (now >= turnEnds) {
      var next = Math.floor(Math.random() * voices.length);
      speaker = next === speaker ? (next + 1) % voices.length : next;
      turnEnds = now + 2200 + Math.random() * 3800;
    }
    if (now >= nextGoalAt) {
      nextGoalAt = now + 90;
      voices.forEach(function (v, i) {
        var talking = i === speaker && turnEnds - now > 350; // a breath between two people
        goals[v] = talking ? 0.5 + Math.random() * 0.36 : (Math.random() < 0.08 ? 0.22 : 0.04);
      });
    }
    voices.forEach(function (v) {
      levels[v] += (goals[v] - levels[v]) * (goals[v] > levels[v] ? 0.45 : 0.12); // the app's own smoothing
    });
  }

  var groups = []; // { root, meters: [{ node, voice }], visible }
  function addGroup(root) {
    var meters = [];
    root.querySelectorAll('[data-voice]').forEach(function (node) {
      meters.push({ node: node, voice: node.getAttribute('data-voice') });
    });
    var group = { root: root, meters: meters, visible: !('IntersectionObserver' in window) };
    groups.push(group);
    return group;
  }
  var demoGroup = demo ? addGroup(demo) : null;
  document.querySelectorAll('[data-meters]').forEach(addGroup);

  // ---------- The demo's own clock, sizes and tags ----------
  var START_MS = 767000; // the demo opens 12 min 47 s into the recording
  var elapsed = START_MS;
  var timerNode = demo && demo.querySelector('[data-demo-timer]');
  var sizeNodes = [];
  if (demo) {
    demo.querySelectorAll('[data-rate]').forEach(function (node) {
      sizeNodes.push({ node: node, rate: Number(node.getAttribute('data-rate')) || 0 }); // bytes per second
    });
  }
  var shownSecond = -1;
  function paintClock() {
    var second = Math.floor(elapsed / 1000);
    if (second === shownSecond) return;
    shownSecond = second;
    if (timerNode) timerNode.textContent = clock(elapsed);
    sizeNodes.forEach(function (s) { s.node.textContent = size(s.rate * elapsed / 1000); });
  }

  var list = demo && demo.querySelector('[data-demo-tags]');
  var countNode = demo && demo.querySelector('[data-demo-count]');
  var toastNode = demo && demo.querySelector('[data-demo-toast]');
  var toastTimer = 0;
  var touched = false;
  var MAX_ROWS = 40;

  function dropTag(button) {
    if (!list) return;
    var label = button.getAttribute('data-label');
    var color = button.getAttribute('data-color');
    var time = clock(elapsed);

    // Exactly the row the app draws: dot, name, time.
    var row = document.createElement('li');
    row.className = 'tag-row is-new';
    row.style.setProperty('--tag', color);
    var dot = document.createElement('span');
    dot.className = 'tag-dot';
    dot.setAttribute('aria-hidden', 'true');
    var name = document.createElement('span');
    name.className = 'tag-row-name';
    name.textContent = label;
    var at = document.createElement('span');
    at.className = 'tag-row-time';
    at.textContent = time;
    row.append ? row.append(dot, name, at) : (row.appendChild(dot), row.appendChild(name), row.appendChild(at));
    list.appendChild(row);
    while (list.children.length > MAX_ROWS) list.removeChild(list.firstChild);
    list.scrollTop = list.scrollHeight;
    if (countNode) countNode.textContent = String(list.children.length);

    if (toastNode) {
      toastNode.textContent = label + ' · ' + time;
      toastNode.classList.add('is-shown');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastNode.classList.remove('is-shown'); }, 2600);
    }
    button.classList.remove('is-hit');
    void button.offsetWidth; // restart the ring
    button.classList.add('is-hit');
  }

  if (demo) {
    demo.querySelectorAll('button.tag-btn').forEach(function (button) {
      button.addEventListener('click', function () { touched = true; dropTag(button); });
    });
  }

  // ---------- The loop: runs only while something it drives is on screen and the tab is in front ----------
  var running = false;
  var last = 0;
  var lastPaint = 0;
  var autoAt = 0; // once, a first tag drops by itself so the visitor sees what the buttons do

  function anyVisible() { return groups.some(function (g) { return g.visible; }); }
  function frame(now) {
    if (!running) return;
    var dt = Math.min(now - last, 1000);
    last = now;
    if (demoGroup && demoGroup.visible) {
      elapsed += dt;
      paintClock();
      if (autoAt && !touched && now >= autoAt) {
        autoAt = 0;
        var second = demo.querySelector('button.tag-btn[data-auto]');
        if (second) dropTag(second);
      }
    }
    if (!reduce && now - lastPaint >= 33) {
      lastPaint = now;
      stepVoices(now);
      groups.forEach(function (g) {
        if (!g.visible) return;
        g.meters.forEach(function (m) { m.node.style.setProperty('--lvl', levels[m.voice].toFixed(3)); });
      });
    }
    requestAnimationFrame(frame);
  }
  function sync() {
    var should = !document.hidden && anyVisible();
    groups.forEach(function (g) { g.root.classList.toggle('is-paused', !(g.visible && !document.hidden)); });
    if (should && !running) {
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    } else if (!should) {
      running = false;
    }
  }

  if (!groups.length || !window.requestAnimationFrame) return;
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        groups.forEach(function (g) {
          if (g.root !== e.target) return;
          g.visible = e.isIntersecting;
          if (g === demoGroup && g.visible && !reduce && !touched && autoAt === 0 && list && list.children.length < 3) {
            autoAt = performance.now() + 3200;
          }
        });
      });
      sync();
    }, { threshold: 0.2 });
    groups.forEach(function (g) { io.observe(g.root); });
  } else {
    sync();
  }
  document.addEventListener('visibilitychange', sync);
})();
