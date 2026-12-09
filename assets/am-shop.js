/* Artzen Media shop: page behaviour for the Arthouse-look pages (restyle pilot on /text, 9 Dec 2026).
   The header ruler (scroll moves the playhead and the timecode, dragging the ruler scrubs the page), lazy autoplay
   loops, the hero "Text" animation (from the live page), the YouTube facade, the Properties panel replica, the footer
   wordmark fit, "show all reviews", the buy bar, ?s= channel tagging and the Polar checkout modal.
   window.amTrackCheckout is defined in the page head (Meta Pixel). No dependencies. */
(function () {
  'use strict';
  var root = document.documentElement;
  var REDUCE = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- the header ruler is the page's timeline: scrolling moves the blue playhead, timecode next to the name.
     Press or drag anywhere on the ruler and the page scrubs to that point (same as Arthouse) ---- */
  var track = document.querySelector('.ruler__track'), head = document.querySelector('.ruler__head');
  var ruler = document.querySelector('.ruler'), tc = document.querySelector('.tc-read'), scrub = null;
  var FPS = 24, LENGTH = 90; // the page is a 90 s timeline at 24 fps
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function maxScroll() { return Math.max(1, document.documentElement.scrollHeight - innerHeight); }
  function place(p) { if (head && track) head.style.transform = 'translateX(' + (p * track.clientWidth).toFixed(1) + 'px)'; }
  function frame() {
    var p = Math.min(1, Math.max(0, scrollY / maxScroll()));
    if (scrub === null) place(p);
    if (tc) { var f = Math.round(p * LENGTH * FPS), s = Math.floor(f / FPS); tc.textContent = '00:' + pad(Math.floor(s / 60)) + ':' + pad(s % 60) + ':' + pad(f % FPS); }
  }
  var ticking = false;
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { ticking = false; frame(); }); } }, { passive: true });
  addEventListener('resize', frame);
  frame();
  if (ruler && track) {
    var scrubAt = function (x) {
      var r = track.getBoundingClientRect(), p = Math.min(1, Math.max(0, (x - r.left) / r.width));
      place(p);
      window.scrollTo({ top: Math.round(p * maxScroll()), behavior: 'instant' });
    };
    var endScrub = function (e) { if (scrub === null || (e && e.pointerId !== scrub)) return; scrub = null; root.classList.remove('is-scrubbing'); frame(); };
    ruler.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      scrub = e.pointerId;
      try { ruler.setPointerCapture(e.pointerId); } catch (x) {}
      root.classList.add('is-scrubbing'); scrubAt(e.clientX); e.preventDefault();
    });
    ruler.addEventListener('pointermove', function (e) { if (scrub === e.pointerId) scrubAt(e.clientX); });
    ruler.addEventListener('pointerup', endScrub);
    ruler.addEventListener('pointercancel', endScrub);
    ruler.addEventListener('lostpointercapture', endScrub);
  }

  /* ---- lazy autoplay: loops marked data-autoplay only download once they're displayed and near the screen,
     so the hero cut a device doesn't show never loads ---- */
  var vids = [].slice.call(document.querySelectorAll('video[data-autoplay]'));
  function start(v) {
    v.setAttribute('data-inview', '');
    v.preload = 'auto'; v.muted = true; v.playsInline = true;
    var p = v.play(); if (p && p.catch) p.catch(function () {});
  }
  if (!('IntersectionObserver' in window)) vids.forEach(start);
  else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); start(e.target); } });
    }, { rootMargin: '600px 0px' });
    vids.forEach(function (v) { io.observe(v); });
  }
  document.querySelectorAll('.hero__v').forEach(function (v) {
    v.addEventListener('playing', function () { v.classList.add('is-on'); }, { once: true });
  });
  function kick() {
    document.querySelectorAll('video[data-inview]').forEach(function (v) {
      if (!v.paused || !v.offsetParent) return;
      v.muted = true; var p = v.play(); if (p && p.catch) p.catch(function () {});
    });
  }
  ['touchstart', 'click', 'scroll'].forEach(function (ev) { addEventListener(ev, kick, { once: true, passive: true }); });

  /* ---- hero "Text": real text effects on the word, cycling (the live page's animation). Each letter gets its own
     hand font with a small tilt and a wiggle; scramble, blur, slide, scale, drop, shake, then again ---- */
  var fxWord = document.getElementById('heroFx');
  if (fxWord) (function () {
    var TEXT = 'Text', SCRAMBLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@#$%&';
    var HAND = ['Caveat', 'Indie Flower', 'Nothing You Could Do', 'Reenie Beanie', 'Shadows Into Light'];
    function rnd(s) { var x = Math.sin(s) * 10000; return x - Math.floor(x); }
    var SEED = 1 + Math.floor(Math.random() * 9999), fonts = [], prev = null;
    for (var i = 0; i < TEXT.length; i++) {
      var avail = HAND.filter(function (f) { return f !== prev; });
      fonts.push(prev = avail[Math.floor(rnd(SEED + i) * avail.length)] || HAND[0]);
    }
    function build() {
      fxWord.innerHTML = '';
      return TEXT.split('').map(function (ch, i) {
        var outer = document.createElement('span'), ink = document.createElement('span');
        outer.className = 'fx-char'; outer.style.animationDelay = (i * 0.07) + 's';
        ink.className = 'fx-ink'; ink.style.fontFamily = '"' + fonts[i] + '", cursive';
        ink.style.setProperty('--rot', (rnd(SEED + i * 3) * 11 - 5.5).toFixed(2) + 'deg');
        ink.style.setProperty('--wd', (rnd(SEED + i * 7) * -2.6).toFixed(2) + 's');
        ink.textContent = ch; outer.appendChild(ink); fxWord.appendChild(outer);
        return { outer: outer, ink: ink };
      });
    }
    /* lock the word's width in its hand fonts so the scramble never moves the line */
    function lock() { fxWord.style.width = 'auto'; build(); fxWord.style.width = (Math.ceil(fxWord.getBoundingClientRect().width) + 6) + 'px'; }
    lock();
    addEventListener('resize', lock);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(lock);
    if (REDUCE) return; // reduced motion: the word in its hand fonts, still
    function preset(name, done) {
      var s = build(); void fxWord.offsetWidth;
      s.forEach(function (x) { x.outer.classList.add(name); });
      setTimeout(done, TEXT.length * 70 + 700);
    }
    function scramble(done) {
      var s = build(), steps = 20, step = 0;
      var iv = setInterval(function () {
        var p = step / steps;
        s.forEach(function (x, i) { x.ink.textContent = p * TEXT.length > i ? TEXT[i] : SCRAMBLE[Math.floor(Math.random() * SCRAMBLE.length)]; });
        if (++step > steps) { clearInterval(iv); s.forEach(function (x, i) { x.ink.textContent = TEXT[i]; }); done(); }
      }, 45);
    }
    var cycle = [scramble, function (d) { preset('blur', d); }, function (d) { preset('slide', d); }, function (d) { preset('scale', d); },
      function (d) { preset('drop', d); }, function (d) { preset('shake', d); }], ci = 0;
    (function loop() { var fn = cycle[ci]; ci = (ci + 1) % cycle.length; fn(function () { setTimeout(loop, 1500); }); })();
  })();

  /* ---- sales video: the poster swaps for the YouTube player on click (nothing from YouTube loads before) ---- */
  var vsl = document.getElementById('vslFrame');
  if (vsl) {
    var poster = document.getElementById('vslPoster'), loaded = false;
    if (poster) poster.addEventListener('error', function () { poster.style.display = 'none'; });
    var play = function () {
      var id = vsl.getAttribute('data-yt');
      if (loaded || !id) return;
      loaded = true;
      vsl.classList.add('playing');
      var f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
      f.title = vsl.getAttribute('data-title') || 'Video';
      f.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture';
      f.allowFullscreen = true;
      vsl.appendChild(f);
      if (poster) poster.style.display = 'none';
    };
    vsl.addEventListener('click', play);
    vsl.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(); } });
  }

  /* ---- keep the channel tag (?s=story etc.) on links to the other shop pages ---- */
  try {
    var tag = new URLSearchParams(location.search).get('s');
    if (tag) document.querySelectorAll('a[href^="/text"], a[href^="/sfx"], a[href^="/bundle"]').forEach(function (a) {
      var u = new URL(a.getAttribute('href'), location.origin); u.searchParams.set('s', tag);
      a.setAttribute('href', u.pathname + u.search + u.hash);
    });
  } catch (e) {}

  /* ---- Properties panel replica: sections open, dropdowns show the real option lists ---- */
  document.querySelectorAll('.egp-head').forEach(function (h) {
    h.addEventListener('click', function () {
      var open = h.closest('.egp-sec').classList.toggle('open');
      h.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  });
  function closeDrops() {
    document.querySelectorAll('.egp-drop.open').forEach(function (o) {
      o.classList.remove('open');
      o.querySelector('.egp-field').setAttribute('aria-expanded', 'false');
    });
  }
  document.querySelectorAll('.egp-drop').forEach(function (d) {
    var btn = d.querySelector('.egp-field'), cur = d.querySelector('.egp-cur'), menu = d.querySelector('.egp-menu');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var was = d.classList.contains('open');
      closeDrops();
      if (!was) {
        d.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
        var sel = menu.querySelector('.is-sel'); if (sel) menu.scrollTop = sel.offsetTop - 60;
      }
    });
    menu.querySelectorAll('li').forEach(function (li) {
      li.addEventListener('click', function (e) {
        e.stopPropagation();
        menu.querySelectorAll('li').forEach(function (x) { x.classList.remove('is-sel'); });
        li.classList.add('is-sel'); cur.textContent = li.textContent;
        d.classList.remove('open'); btn.setAttribute('aria-expanded', 'false');
      });
    });
  });
  document.addEventListener('click', closeDrops);

  /* ---- footer wordmark: sized to fill the footer's width exactly, whatever font the device has ---- */
  var mark = document.querySelector('.foot__mark'), markIn = mark && mark.querySelector('span');
  if (markIn) {
    var fit = function () {
      markIn.style.fontSize = '100px';
      var cs = getComputedStyle(mark), room = mark.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      /* negative tracking also trails the last letter, so the ink runs past the box by that much: add it back */
      var ink = markIn.getBoundingClientRect().width - Math.min(0, parseFloat(getComputedStyle(markIn).letterSpacing) || 0);
      markIn.style.fontSize = (100 * room / ink).toFixed(2) + 'px';
    };
    fit(); addEventListener('resize', fit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  }

  /* ---- reviews: the rest show on click ---- */
  var more = document.getElementById('moreReviews');
  if (more) more.addEventListener('click', function () {
    document.querySelectorAll('.rv[hidden]').forEach(function (q) { q.hidden = false; });
    (more.closest('.rvs__more') || more).remove();
  });

  /* ---- /sfx: hear it first. Each row plays its sample; the waveform is the real peaks, played bars go white and a
     blue playhead runs across. One sample at a time; click the waveform to seek ---- */
  (function () {
    var rows = [].slice.call(document.querySelectorAll('.smp__row')); if (!rows.length) return;
    var PLAY = '<path d="M3 1.5v13l11-6.5z"/>', PAUSE = '<path d="M3 1.5h3.5v13H3zM9.5 1.5H13v13H9.5z"/>', cur = null;
    function stop(st) { if (!st) return; cancelAnimationFrame(st.raf); st.audio.pause(); st.audio.currentTime = 0; st.paint(0); st.row.classList.remove('is-on'); st.btn.querySelector('svg').innerHTML = PLAY; st.btn.setAttribute('aria-label', 'Play ' + st.name); }
    rows.forEach(function (row) {
      var btn = row.querySelector('.smp__play'), wave = row.querySelector('.smp__wave'), head = row.querySelector('.smp__head');
      var peaks = (row.getAttribute('data-peaks') || '').split(',').map(Number).filter(function (n) { return !isNaN(n); });
      var bars = peaks.map(function (p) { var b = document.createElement('i'); b.style.height = Math.max(8, p * 100) + '%'; wave.insertBefore(b, head); return b; });
      var audio = new Audio(row.getAttribute('data-src')); audio.preload = 'none';
      var st = { row: row, btn: btn, audio: audio, raf: 0, name: (row.querySelector('.smp__name') || {}).textContent || 'sample',
        paint: function (f) { var n = Math.round(f * bars.length); bars.forEach(function (b, i) { b.classList.toggle('played', i < n); }); head.style.left = (f * 100).toFixed(2) + '%'; } };
      function start() {
        stop(cur); cur = st; row.classList.add('is-on'); btn.querySelector('svg').innerHTML = PAUSE; btn.setAttribute('aria-label', 'Stop ' + st.name);
        var p = audio.play(); if (p && p.catch) p.catch(function () {});
        (function tick() { if (audio.duration) st.paint(audio.currentTime / audio.duration); st.raf = requestAnimationFrame(tick); })();
      }
      btn.addEventListener('click', function () { if (cur === st) { stop(st); cur = null; } else start(); });
      wave.addEventListener('click', function (e) {
        var r = wave.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        if (cur !== st) start();
        st.paint(f);
        if (audio.duration) audio.currentTime = f * audio.duration;
        else audio.addEventListener('loadedmetadata', function () { audio.currentTime = f * audio.duration; }, { once: true });
      });
      audio.addEventListener('ended', function () { if (cur === st) { stop(st); cur = null; } });
    });
  })();

  /* ---- /sfx: before / after. Drag anywhere to compare; grabbing the handle also turns the sound on, and you hear
     whichever side fills more of the frame. Resets once it leaves the screen ---- */
  (function () {
    var ba = document.getElementById('ba'); if (!ba) return;
    var before = ba.querySelector('.ba__before'), after = ba.querySelector('.ba__after'), knob = ba.querySelector('.ba__knob');
    var pos = 50, drag = null, live = false, armed = false, side = null, started = false;
    function play() { if (started) return; started = true; [before, after].forEach(function (v) { v.preload = 'auto'; var p = v.play(); if (p && p.catch) p.catch(function () {}); }); }
    function sound() {
      if (!live) { before.muted = after.muted = true; return; }
      var s = pos < 50 ? 'after' : 'before'; if (s === side) return; side = s;
      if (s === 'after') { after.currentTime = before.currentTime; before.muted = true; after.muted = false; }
      else { before.currentTime = after.currentTime; after.muted = true; before.muted = false; }
    }
    function set(p) { pos = Math.max(0, Math.min(100, p)); ba.style.setProperty('--pos', pos + '%'); knob.setAttribute('aria-valuenow', String(Math.round(pos))); sound(); }
    function at(e) { var r = ba.getBoundingClientRect(); set((e.clientX - r.left) / r.width * 100); }
    function sync() { var t = (side === 'after' ? after : before).currentTime; before.currentTime = after.currentTime = t; [before, after].forEach(function (v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }); }
    knob.addEventListener('pointerdown', function (e) {
      e.stopPropagation(); drag = e.pointerId; play(); try { ba.setPointerCapture(e.pointerId); } catch (x) {}
      /* a finger touching down is not yet a tap to the browser: unmuting now would freeze the clip, so the
         drag plays muted and the sound comes on when the finger lifts */
      if (!live) { if (e.pointerType === 'touch') armed = true; else { live = true; ba.classList.add('is-live'); } }
      if (live) sync(); at(e);
    });
    ba.addEventListener('pointerdown', function (e) { drag = e.pointerId; play(); try { ba.setPointerCapture(e.pointerId); } catch (x) {} if (live) sync(); at(e); });
    ba.addEventListener('pointermove', function (e) { if (drag === e.pointerId) at(e); });
    ba.addEventListener('pointercancel', function () { drag = null; armed = false; });
    ba.addEventListener('pointerup', function () {
      drag = null;
      if (armed) { armed = false; live = true; ba.classList.add('is-live'); side = null; sound(); }
      if (!live) return;
      /* if a browser still paused a clip on unmute, the lift is a real tap: start it again */
      [before, after].forEach(function (v) { if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } });
    });
    /* the two cuts drift apart a little while they loop; pull the silent one back to the one you hear */
    [before, after].forEach(function (v) { v.addEventListener('timeupdate', function () {
      var lead = side === 'after' ? after : before, other = lead === after ? before : after;
      if (v === lead && Math.abs(other.currentTime - lead.currentTime) > .12) other.currentTime = lead.currentTime;
    }); });
    knob.addEventListener('keydown', function (e) {
      var k = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0; if (!k) return;
      e.preventDefault(); play(); if (!live) { live = true; ba.classList.add('is-live'); sync(); } set(pos + k);
    });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) return;
      drag = null; live = false; armed = false; started = false; side = null; ba.classList.remove('is-live');
      [before, after].forEach(function (v) { v.muted = true; try { v.pause(); v.currentTime = 0; } catch (x) {} });
      set(50);
    }, { rootMargin: '-60px 0px' }).observe(ba);
  })();

  /* ---- /sfx: look inside a folder. Hover (mouse) or tap shows that folder's contents in a square panel ---- */
  (function () {
    var items = [].slice.call(document.querySelectorAll('[data-inside]')); if (!items.length) return;
    var hover = matchMedia('(hover: hover)').matches, peek = document.createElement('div'), img = new Image(), cur = null, mx = 0, my = 0, mouse = false, y0 = 0;
    peek.className = 'peek'; peek.setAttribute('aria-hidden', 'true'); img.alt = ''; peek.appendChild(img); document.body.appendChild(peek);
    var warm = function () { items.forEach(function (f) { new Image().src = f.getAttribute('data-inside'); }); };
    if ('IntersectionObserver' in window) { var wo = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { wo.disconnect(); warm(); } }, { rootMargin: '800px 0px' }); items.forEach(function (f) { wo.observe(f); }); } else warm();
    function place() {
      if (!cur) return;
      var w = peek.offsetWidth, h = peek.offsetHeight, l, t;
      if (mouse && !cur.classList.contains('bonus__peek')) { l = mx + 14; t = my + 14; if (l + w > innerWidth - 12) l = mx - w - 14; if (t + h > innerHeight - 12) t = my - h - 14; }
      else {
        /* above the folder if it fits, else below, else wherever it covers least */
        var r = cur.getBoundingClientRect(); l = r.left + r.width / 2 - w / 2; t = r.top - h - 12;
        if (t < 80) t = r.bottom + 12 + h <= innerHeight - 12 ? r.bottom + 12 : Math.min(r.top - h - 12, innerHeight - h - 12);
      }
      peek.style.left = Math.max(12, Math.min(l, innerWidth - w - 12)) + 'px'; peek.style.top = Math.max(80, Math.min(t, innerHeight - h - 12)) + 'px';
    }
    function show(f) {
      if (cur) cur.classList.remove('is-open'); cur = f; f.classList.add('is-open'); y0 = scrollY;
      var src = f.getAttribute('data-inside');
      if (img.getAttribute('src') === src && img.complete) { peek.classList.add('show'); place(); return; }
      peek.classList.remove('show'); img.onload = function () { if (cur === f) { peek.classList.add('show'); place(); } }; img.src = src;
    }
    function hide() { if (cur) cur.classList.remove('is-open'); cur = null; peek.classList.remove('show'); }
    items.forEach(function (f) {
      if (hover) {
        f.addEventListener('mouseenter', function (e) { mouse = true; mx = e.clientX; my = e.clientY; show(f); });
        f.addEventListener('mousemove', function (e) { mouse = true; mx = e.clientX; my = e.clientY; place(); });
        f.addEventListener('mouseleave', hide);
      }
      f.addEventListener('click', function (e) { e.stopPropagation(); if (!e.detail) mouse = false; if (cur === f && peek.classList.contains('show')) hide(); else show(f); });
    });
    document.addEventListener('click', hide);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    /* a panel pinned to its folder (tap, keyboard, the bonus) would float off it on scroll, so it closes */
    addEventListener('scroll', function () { if (cur && (!mouse || cur.classList.contains('bonus__peek')) && Math.abs(scrollY - y0) > 40) hide(); }, { passive: true });
  })();

  /* ---- /sfx: the reels play muted; "Sound on" unmutes one (and mutes the other); off again once it leaves the screen ---- */
  (function () {
    var btns = [].slice.call(document.querySelectorAll('.reel__snd')); if (!btns.length) return;
    function label(b, on) { b.textContent = on ? 'Sound off' : 'Sound on'; b.setAttribute('aria-pressed', String(on)); }
    btns.forEach(function (b) {
      var v = b.closest('.reel').querySelector('video');
      b.addEventListener('click', function () {
        var on = v.muted;
        btns.forEach(function (o) { if (o !== b) { o.closest('.reel').querySelector('video').muted = true; label(o, false); } });
        v.muted = !on; label(b, on);
        if (on) { v.setAttribute('data-inview', ''); var p = v.play(); if (p && p.catch) p.catch(function () {}); }
      });
      if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { if (es[0].intersectionRatio < .5 && !v.muted) { v.muted = true; label(b, false); } }, { threshold: [0, .5, 1] }).observe(v);
    });
  })();

  /* ---- buy bar: on once the hero has scrolled past (it never sits on the video), off again at the closing buy box ---- */
  var bar = document.getElementById('bar'), heroA = document.querySelector('.hero') || document.getElementById('heroActions'), finA = document.getElementById('finalActions');
  if (bar && heroA && finA && 'IntersectionObserver' in window) {
    var heroIn = true, finIn = false;
    var set = function () {
      var on = !heroIn && !finIn;
      bar.classList.toggle('show', on); bar.setAttribute('aria-hidden', String(!on));
      bar.querySelector('a').tabIndex = on ? 0 : -1;
    };
    new IntersectionObserver(function (es) { heroIn = es[0].isIntersecting || es[0].boundingClientRect.top > 0; set(); }).observe(heroA);
    new IntersectionObserver(function (es) { finIn = es[0].isIntersecting; set(); }).observe(finA);
  }

  /* ---- channel tagging: ?s=story / ?s=ads / ?s=email swap each buy button to the Polar checkout link tagged for
     that channel, matched per product so an upsell never inherits another product's price. No param = site default. ---- */
  var LINKS = {
    story: {
      'sfx-collection':  'https://buy.polar.sh/polar_cl_EvTRzGNvWlZsVQvIh5w6lfqXsmY5SRFVB24oW4As7Cg',
      'text-animations': 'https://buy.polar.sh/polar_cl_XGugAaoqfHYcabzIUGyyTFEaT1p9Jvj1pUG4j2OJlLj',
      'text-sfx-bundle': 'https://buy.polar.sh/polar_cl_xt2AKiW4WDtjDIYlFOHtss9cIUQceVFqdei8540ijLL'
    },
    ads: {
      'sfx-collection':  'https://buy.polar.sh/polar_cl_eb9Ys1fl191ews67dpVHdz0svKSHdHUU8ehZC0oWog4',
      'text-animations': 'https://buy.polar.sh/polar_cl_5KdbIXLbRzUDVWUiAif1FdWRfg9uppDUoqrVH00y1Dt',
      'text-sfx-bundle': 'https://buy.polar.sh/polar_cl_vKrjLcCn1VCRi0fZOT5uNoKEhQQih3byKWusN2wm8Cb'
    },
    email: {
      'sfx-collection':  'https://buy.polar.sh/polar_cl_fJNOHKFjenbLuGV9uq60yPuThyrWx9vuq6AS93yvIzw',
      'text-animations': 'https://buy.polar.sh/polar_cl_3UIa4rtE4c2LTW9isA2bWBmAPJiE40xSCUmDe1CIL5X',
      'text-sfx-bundle': 'https://buy.polar.sh/polar_cl_1fknhbjKLHXIv2xXgjINwPtHBQ6COt2ozkmqk2Jrdh7'
    }
  };
  try {
    var map = LINKS[new URLSearchParams(location.search).get('s')];
    if (map) document.querySelectorAll('a[href*="buy.polar.sh"][data-product-id]').forEach(function (a) {
      var t = map[a.getAttribute('data-product-id')]; if (t) a.href = t;
    });
  } catch (e) {}

  /* ---- Polar checkout in a modal (square, like the rest) ---- */
  var modal, box, frameEl, spinner;
  function build() {
    modal = document.createElement('div');
    modal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:99999;align-items:center;justify-content:center;opacity:0;transition:opacity .25s ease;';
    box = document.createElement('div');
    box.style.cssText = 'position:relative;width:92%;max-width:480px;height:85vh;background:#141414;border:1px solid rgba(242,241,237,.14);overflow:hidden;';
    var close = document.createElement('button');
    close.setAttribute('aria-label', 'Close checkout');
    close.innerHTML = '<svg viewBox="0 0 18 18" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 4l10 10M14 4 4 14"/></svg>';
    close.style.cssText = 'position:absolute;top:8px;right:8px;display:grid;place-items:center;width:36px;height:36px;padding:0;background:#0C0C0C;border:1px solid rgba(242,241,237,.14);border-radius:0;color:#F2F1ED;cursor:pointer;z-index:10;';
    spinner = document.createElement('div');
    spinner.style.cssText = 'position:absolute;top:50%;left:50%;width:28px;height:28px;margin:-14px 0 0 -14px;border:1px solid rgba(242,241,237,.17);border-top-color:#F2F1ED;border-radius:50%;animation:amspin .7s linear infinite;z-index:5;';
    var st = document.createElement('style'); st.textContent = '@keyframes amspin{to{transform:rotate(360deg)}}'; document.head.appendChild(st);
    frameEl = document.createElement('iframe'); frameEl.allow = 'payment *'; frameEl.title = 'Checkout';
    frameEl.style.cssText = 'width:100%;height:100%;border:none;position:relative;z-index:6;';
    frameEl.onload = function () { if (frameEl.src) spinner.style.display = 'none'; };
    box.appendChild(spinner); box.appendChild(close); box.appendChild(frameEl); modal.appendChild(box); document.body.appendChild(modal);
    close.onclick = hide;
    modal.addEventListener('click', function (e) { if (e.target === modal) hide(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modal.style.display === 'flex') hide(); });
  }
  function open(url) { if (!modal) build(); spinner.style.display = 'block'; frameEl.src = url; modal.style.display = 'flex'; requestAnimationFrame(function () { modal.style.opacity = '1'; }); }
  function hide() { modal.style.opacity = '0'; setTimeout(function () { modal.style.display = 'none'; frameEl.src = ''; }, 250); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a');
    if (a && a.href && a.href.indexOf('buy.polar.sh') !== -1) {
      if (window.amTrackCheckout) window.amTrackCheckout(a);
      e.preventDefault(); open(a.href);
    }
  }, true);
})();
