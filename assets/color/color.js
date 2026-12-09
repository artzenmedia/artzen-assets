/* /color/ (Color Kit), page-only behaviour (9 Dec 2026, preview; rev 4). Runs after am-shop.js, needs nothing else.
   0. The hero: Ben's footage moving, Color Kit on the left of the line, log on the right, drawn on one canvas.
   1. Before and after (Sony, and the upright iPhone frame): drag anywhere on the frame to move the line, log on the
      left, Color Kit on the right; each row of shot names swaps its pair (a pair loads only when hovered or picked).
   2. Try it on your clip: a still or a video frame, graded in the browser with WebGL2 from the camera's preview LUT.
      A sample sets its own camera; the second link under the tool offers that camera's LUT (One camera, $39).
      Each LUT is a 17-point 3D LUT packed as a 289x17 PNG: pixel (r + 17*b, g) holds the output for input (r, g, b) / 16.
      Lookup is trilinear by hand (texelFetch, NEAREST): a bilinear r/g lookup in the two b slices, then a mix.
      The values are used as they are (sRGB-encoded in, sRGB-encoded out, no linearising). Nothing is uploaded.
   3. The buy bar steps aside while the kit table is on screen (one solid button per view).
   4. One camera ($39): the picked camera goes on its buy link (data-camera, and the link for that camera), with a
      note under the select for the two picks that need the camera maker's free LUT first. Any link with data-pick
      (Shot on iPhone, Try it) picks its camera before the page jumps to #one-camera. */
(function () {
  'use strict';
  var root = document.documentElement;

  /* ---- a split line: press or drag anywhere on `box`; the position is a share of `frame`'s width.
     opt.start: the first position (default the middle). opt.slop: a touch only takes the line once it has moved that
     many px sideways (an upward or downward swipe stays a scroll; the handle itself takes it at once).
     opt.grab: called when a hand or a key takes the line. ---- */
  function splitter(box, frame, knob, onSet, opt) {
    opt = opt || {};
    var pos = opt.start == null ? 0.5 : opt.start, drag = null, wait = null;
    function set(p) {
      pos = Math.max(0, Math.min(1, p));
      frame.style.setProperty('--pos', (pos * 100).toFixed(3) + '%');
      if (knob) knob.setAttribute('aria-valuenow', String(Math.round(pos * 100)));
      if (onSet) onSet(pos);
    }
    function at(e) { var r = frame.getBoundingClientRect(); if (r.width) set((e.clientX - r.left) / r.width); }
    function take(e) {
      drag = e.pointerId; wait = null;
      try { box.setPointerCapture(e.pointerId); } catch (x) {}
      box.classList.add('is-live');
      if (opt.grab) opt.grab();
      at(e);
    }
    box.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || box.classList.contains('is-empty')) return;
      if (opt.slop && e.pointerType === 'touch' && !(knob && knob.contains(e.target))) { wait = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
      take(e);
      if (e.pointerType === 'mouse') e.preventDefault();
    });
    box.addEventListener('pointermove', function (e) {
      if (drag === e.pointerId) { at(e); return; }
      if (!wait || wait.id !== e.pointerId) return;
      var dx = Math.abs(e.clientX - wait.x), dy = Math.abs(e.clientY - wait.y);
      if (dx > opt.slop && dx > dy) take(e);
      else if (dy > opt.slop) wait = null;
    });
    function end(e) {
      if (wait && wait.id === e.pointerId) wait = null;
      if (drag !== e.pointerId) return;
      drag = null; box.classList.remove('is-live');
    }
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
    box.addEventListener('lostpointercapture', end);
    if (knob) knob.addEventListener('keydown', function (e) {
      var k = { ArrowLeft: -0.05, ArrowRight: 0.05, Home: -1, End: 1 }[e.key];
      if (!k) return;
      e.preventDefault();
      if (opt.grab) opt.grab();
      set(pos + k);
    });
    set(pos);
    return { get: function () { return pos; }, set: set };
  }

  function loadImg(src) {
    return new Promise(function (res, rej) {
      var i = new Image(); i.decoding = 'async';
      i.onload = function () { res(i); }; i.onerror = rej; i.src = src;
    });
  }

  /* ================= 0. the hero: Ben's footage, Color Kit on the left of the line, log on the right =================
     One side-by-side file per orientation: [Color Kit half | 16 px gutter | log half]. The video only feeds the
     canvas (it plays under the graded first frame); the canvas paints both halves from the same frame with the same
     cover-fit maths, the source kept 2 px inside each half so the gutter never shows, even at 0% and 100%. The canvas
     fades in once a real frame is on it (line at 100%, so it equals the backdrop), then the line slides in from the
     right edge to rest. Off screen or in a hidden tab the video pauses and nothing paints. */
  var hero = document.getElementById('ckHero');
  if (hero) (function () {
    var FILES = {
      wide: { src: '/assets/color/hero/ck-hero-wide.mp4', w: 1280, h: 720, log: 1296, rest: 0.78 },
      tall: { src: '/assets/color/hero/ck-hero-tall.mp4', w: 720, h: 900, log: 736, rest: 0.75 }
    };
    var EDGE = 2;                                        /* source px kept clear inside each half */
    var vid = hero.querySelector('.ckh__v'), cv = hero.querySelector('.ckh__cv'), knob = hero.querySelector('.ckh__knob');
    var labs = [].slice.call(hero.querySelectorAll('.ckh__lab')), words = hero.parentNode.querySelector('.hero__in');
    var ctx = cv.getContext && cv.getContext('2d');
    if (!ctx || !vid.canPlayType || !vid.canPlayType('video/mp4') || !window.matchMedia) return;
    var upright = matchMedia('(orientation: portrait)'), still = matchMedia('(prefers-reduced-motion: reduce)');
    var file = null, pos = 1, k = 1, bw = 0, bh = 0, cssW = 0, cssH = 0, cut = -1, geo = [];
    var shown = false, proven = false, played = false, touched = false, inView = true, dirty = false, lastT = -1;
    var raf = 0, vfcOn = false, lastVfc = 0, hasVfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype, useRaf = !hasVfc;

    var sp = splitter(hero, hero, knob, function (p) { pos = p; dirty = true; queue(); labels(); },
      { start: 1, slop: 8, grab: function () { touched = true; } });

    /* the canvas backing: its CSS size x the screen's pixel ratio (2 at most), never more pixels than the source shows */
    function size() {
      cssW = hero.clientWidth; cssH = hero.clientHeight;
      if (!file || !cssW || !cssH) return false;
      var cover = Math.max(cssW / file.w, cssH / file.h);
      k = Math.min(Math.min(window.devicePixelRatio || 1, 2), 1 / cover);
      var w = Math.max(1, Math.round(cssW * k)), h = Math.max(1, Math.round(cssH * k));
      if (w === bw && h === bh) return false;
      bw = cv.width = w; bh = cv.height = h; cut = -1;
      return true;
    }
    function measure() {
      geo = labs.map(function (l) { return [l.offsetLeft, l.offsetLeft + l.offsetWidth]; });
      /* wide screens: the handle halfway down the footage above the words, the line stopping at the rule over the
         price row (it never runs through the small print) */
      var row = words && words.querySelector('.hero__row');
      if (!upright.matches && row) {
        hero.style.setProperty('--knob-y', Math.max(60, Math.round(words.offsetTop / 2)) + 'px');
        hero.style.setProperty('--line-end', Math.max(0, Math.round(hero.getBoundingClientRect().bottom - row.getBoundingClientRect().top)) + 'px');
      } else { hero.style.removeProperty('--knob-y'); hero.style.removeProperty('--line-end'); }
      labels();
    }
    /* a label shows only while its side is 10% or more and the whole label fits on that side */
    function labels() {
      if (!cssW || !geo.length) return;
      var x = pos * cssW;
      labs.forEach(function (l, i) {
        var g = geo[i], ok = i === 0 ? pos >= 0.1 && g[1] + 12 <= x : 1 - pos >= 0.1 && g[0] - 12 >= x;
        l.classList.toggle('is-off', !ok);
      });
    }

    /* both halves, one frame: x < line from the Color Kit half, x >= line from the log half */
    function paint() {
      if (!file || !bw || vid.readyState < 2) return false;
      var s = Math.max(bw / file.w, bh / file.h);                     /* backing px per source px */
      var sw = bw / s, sh = bh / s, sx = (file.w - sw) / 2, sy = (file.h - sh) / 2;
      var x0 = Math.max(sx, EDGE), x1 = Math.min(sx + sw, file.w - EDGE);
      var d0 = (x0 - sx) * s, d1 = (x1 - sx) * s, c = Math.round(pos * bw);
      function half(off, a, b) {
        if (b <= a) return;
        ctx.save(); ctx.beginPath(); ctx.rect(a, 0, b - a, bh); ctx.clip();
        /* a crop that reaches the outer 2 px: the last clear column is stretched over that sliver */
        if (d0 > 0) ctx.drawImage(vid, off + x0, sy, 1, sh, 0, 0, Math.ceil(d0) + 1, bh);
        if (d1 < bw) ctx.drawImage(vid, off + x1 - 1, sy, 1, sh, Math.floor(d1) - 1, 0, bw - Math.floor(d1) + 1, bh);
        ctx.drawImage(vid, off + x0, sy, x1 - x0, sh, d0, 0, d1 - d0, bh);
        ctx.restore();
      }
      half(0, 0, c); half(file.log, c, bw);
      if (c !== cut) {
        /* the hairline sits on the painted boundary, snapped to the screen's pixels */
        cut = c; var r = window.devicePixelRatio || 1;
        hero.style.setProperty('--cut', (Math.round((c / k - 0.5) * r) / r).toFixed(2) + 'px');
      }
      return true;
    }
    /* the box can change size while no frame runs (a background tab): every paint checks it first */
    function draw() {
      if (hero.clientWidth !== cssW || hero.clientHeight !== cssH) size();
      if (paint() && !shown) { if (proven) reveal(); else check(); }
    }
    /* show only a real frame: every pixel of the middle row opaque, and not all black (once this browser has
       drawn one, later swaps of the file show straight away) */
    function check() {
      var d, lit = 0;
      try { d = ctx.getImageData(0, bh >> 1, bw, 1).data; } catch (e) { return; }
      for (var i = 0; i < d.length; i += 4) { if (d[i + 3] !== 255) return; if (d[i] + d[i + 1] + d[i + 2] > 24) lit++; }
      if (lit * 8 < bw) return;
      proven = true; reveal();
    }
    function reveal() {
      shown = true;
      hero.classList.remove('is-empty'); hero.classList.add('is-on');
      measure();
      if (!played) { played = true; if (still.matches) sp.set(file.rest); else intro(); }
    }
    /* the line slides in from the right edge to rest, once, after the canvas has faded in */
    function intro() {
      var t0 = 0;
      function step(now) {
        if (touched) return;
        if (!t0) t0 = now + 400;
        var t = Math.max(0, Math.min(1, (now - t0) / 1100));
        sp.set(1 + (file.rest - 1) * (1 - Math.pow(1 - t, 3)));
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    /* paint on every new frame (requestVideoFrameCallback), or each animation frame while playing where it's missing */
    function queue() { if (!raf) raf = requestAnimationFrame(tick); }
    function tick() {
      raf = 0;
      var t = vid.currentTime;
      if (dirty || (useRaf && t !== lastT)) { dirty = false; lastT = t; draw(); }
      if (useRaf && live()) queue();
    }
    function onFrame() { vfcOn = false; lastVfc = Date.now(); dirty = false; draw(); arm(); }
    function arm() {
      if (!live()) return;
      if (useRaf) queue();
      else if (!vfcOn) { vfcOn = true; vid.requestVideoFrameCallback(onFrame); }
    }
    function live() { return inView && !document.hidden && !vid.paused; }
    /* play only while the hero is on screen and the tab is visible */
    function sync() {
      if (!file) return;
      if (inView && !document.hidden) { var p = vid.play(); if (p && p.catch) p.catch(function () {}); }
      else vid.pause();
    }

    /* Loaded straight from the Cloudflare host, this MP4 stalled at metadata in WebKit (Safari's engine), while it
       played from a local server and the shop's other MP4s played from the same host (cause not found). So each
       file is fetched once in full and played from memory; if the fetch fails, the plain URL is tried. */
    function source(f, done) {
      if (f.url) return done(f.url);
      if (!window.fetch || !window.URL || !URL.createObjectURL) return done(f.src);
      fetch(f.src).then(function (r) { if (!r.ok) throw r.status; return r.blob(); })
        .then(function (b) { f.url = URL.createObjectURL(b); done(f.url); }, function () { done(f.src); });
    }
    /* the wide file, or the tall one on upright screens; swapped (same time, same line) if that changes */
    function pick() {
      var f = upright.matches ? FILES.tall : FILES.wide;
      if (f === file) return;
      var t = file ? vid.currentTime : 0;
      file = f; shown = false; bw = bh = 0;
      hero.classList.remove('is-on'); hero.classList.add('is-empty');
      if (!touched && played) sp.set(f.rest);
      vid.muted = true;
      /* drop the old file first, so none of its frames paint with the new file's layout while this one loads */
      if (vid.getAttribute('src')) { vid.removeAttribute('src'); vid.load(); }
      size();
      source(f, function (url) {
        if (file !== f) return;                                     /* swapped again while it loaded */
        if (t) vid.addEventListener('loadedmetadata', function () { try { vid.currentTime = t; } catch (e) {} }, { once: true });
        vid.src = url; sync();
      });
    }

    vid.addEventListener('loadeddata', function () { size(); draw(); });
    vid.addEventListener('seeked', draw);
    vid.addEventListener('playing', function () {
      arm();
      /* a browser that doesn't report frames for this video: fall back to animation frames */
      if (!useRaf) { var at = Date.now(); setTimeout(function () { if (!useRaf && live() && lastVfc < at) { useRaf = true; queue(); } }, 900); }
    });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { inView = es[0].isIntersecting; sync(); }).observe(hero);
    document.addEventListener('visibilitychange', sync);
    addEventListener('resize', function () { if (size()) draw(); else { dirty = true; queue(); } if (shown) measure(); });
    if (upright.addEventListener) upright.addEventListener('change', pick); else if (upright.addListener) upright.addListener(pick);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (shown) measure(); });
    pick();
  })();

  /* ================= 1. before and after (the Sony frame and the upright iPhone frame) =================
     Each .cba has its own row of shot names (.pairs[data-for=id]); its first pair is in the HTML (lazy), the rest
     load only when a name is hovered or picked */
  [].forEach.call(document.querySelectorAll('.cba'), function (ba) {
    var before = ba.querySelector('.ba__before'), after = ba.querySelector('.ba__after');
    var dir = ba.getAttribute('data-dir'), log = ba.getAttribute('data-log') || 'log footage';
    splitter(ba, ba, ba.querySelector('.ba__knob'));
    var btns = [].slice.call(document.querySelectorAll('.pairs[data-for="' + ba.id + '"] button')), cache = {}, want = null;
    btns.forEach(function (b) { if (b.getAttribute('aria-pressed') === 'true') want = b.getAttribute('data-pair'); });
    function src(n, side) { return dir + n + '-' + side + '.jpg'; }
    function warm(n) {
      if (!cache[n]) cache[n] = Promise.all([loadImg(src(n, 'before')), loadImg(src(n, 'after'))]).catch(function () {});
      return cache[n];
    }
    btns.forEach(function (b) {
      var n = b.getAttribute('data-pair'), name = b.textContent;
      ['pointerenter', 'focus', 'touchstart'].forEach(function (ev) { b.addEventListener(ev, function () { warm(n); }, { passive: true }); });
      b.addEventListener('click', function () {
        if (want === n) return;
        want = n;
        btns.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
        ba.classList.add('is-loading');
        warm(n).then(function () {
          if (want !== n) return;
          before.src = src(n, 'before'); before.alt = name + ', ' + log;
          after.src = src(n, 'after'); after.alt = name + ', with Color Kit';
          ba.classList.remove('is-loading');
        });
      });
    });
  });

  /* ================= 2. try it on your clip ================= */
  var tryEl = document.getElementById('try');
  if (tryEl) (function () {
    var BASE = '/assets/color/try/', MAX = 2048, SONY = 'lut17-sony-s-log3.png';
    var stage = document.getElementById('tryStage'), frame = stage.querySelector('.try__frame');
    var cv = document.getElementById('tryCanvas'), sel = document.getElementById('tryCam');
    var input = document.getElementById('tryFile'), pick = document.getElementById('tryPick'), msg = document.getElementById('tryMsg');
    var smps = [].slice.call(document.querySelectorAll('.try__smp'));
    var W = 0, H = 0, raf = 0, job = 0, started = false, cam = sel.value;
    /* "Only need this camera?" follows the tool's camera: the One camera pick for it (both iPhones are one LUT pack,
       both Fujifilms too) */
    var oneLink = document.getElementById('tryOne');
    var PICK = {
      'lut17-sony-s-log3.png': 'sony-slog3', 'lut17-canon-log-3.png': 'canon-log3', 'lut17-panasonic-v-log.png': 'panasonic-vlog',
      'lut17-fujifilm-f-log2.png': 'fujifilm-flog', 'lut17-fujifilm-f-log.png': 'fujifilm-flog', 'lut17-nikon-n-log.png': 'nikon-nlog',
      'lut17-dji-d-log.png': 'dji-dlog', 'lut17-iphone-15-16-pro-apple-log.png': 'iphone-applelog',
      'lut17-iphone-17-pro-apple-log-2.png': 'iphone-applelog', 'lut17-blackmagic-film-gen-5.png': 'bmd-film5',
      'lut17-arri-logc3.png': 'arri-logc3', 'lut17-red-log3g10.png': 'red-log3g10', 'lut17-rec709-no-log.png': 'rec709'
    };
    function syncCta() {
      var id = PICK[cam];
      if (!oneLink || !id) return;
      oneLink.setAttribute('data-pick', id);
      oneLink.setAttribute('data-camera', id);
    }
    var src2d = document.createElement('canvas'), ctx = src2d.getContext('2d', { willReadFrequently: true });

    function say(t) { msg.textContent = t || ''; }

    var gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) { say("Your browser can't run this preview."); stage.classList.add('is-off'); return; }

    var VS = '#version 300 es\n' +
      'void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.0, 1.0); }';
    var FS = '#version 300 es\n' +
      'precision highp float; precision highp int; precision highp sampler2D;\n' +
      'uniform sampler2D uSrc; uniform sampler2D uLut; uniform float uSplit; uniform int uH;\n' +
      'out vec4 outColor;\n' +
      'vec3 tap(int r, int g, int b) { return texelFetch(uLut, ivec2(r + 17 * b, g), 0).rgb; }\n' +
      /* bilinear in r and g inside one b slice */
      'vec3 slice(ivec2 i0, ivec2 i1, vec2 f, int b) {\n' +
      '  vec3 lo = mix(tap(i0.x, i0.y, b), tap(i1.x, i0.y, b), f.x);\n' +
      '  vec3 hi = mix(tap(i0.x, i1.y, b), tap(i1.x, i1.y, b), f.x);\n' +
      '  return mix(lo, hi, f.y);\n' +
      '}\n' +
      'vec3 lut(vec3 c) {\n' +
      '  vec3 p = clamp(c, 0.0, 1.0) * 16.0;\n' +
      '  vec3 i = min(floor(p), vec3(15.0));\n' +   /* 1.0 sits at the top of cell 15, never past the slice */
      '  vec3 f = p - i;\n' +
      '  ivec3 a = ivec3(i), b = a + 1;\n' +
      '  return mix(slice(a.xy, b.xy, f.xy, a.z), slice(a.xy, b.xy, f.xy, b.z), f.z);\n' +
      '}\n' +
      'void main() {\n' +
      '  ivec2 px = ivec2(gl_FragCoord.xy); px.y = uH - 1 - px.y;\n' +   /* the source rows are top-down */
      '  vec3 c = texelFetch(uSrc, px, 0).rgb;\n' +
      '  outColor = vec4(gl_FragCoord.x < uSplit ? c : lut(c), 1.0);\n' +
      '}';
    function shader(type, s) {
      var o = gl.createShader(type); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    }
    var prog = gl.createProgram();
    try {
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { say("Your browser can't run this preview."); if (window.console) console.error(e); return; }
    gl.useProgram(prog);
    gl.bindVertexArray(gl.createVertexArray());
    var uSplit = gl.getUniformLocation(prog, 'uSplit'), uH = gl.getUniformLocation(prog, 'uH');
    gl.uniform1i(gl.getUniformLocation(prog, 'uSrc'), 0);
    gl.uniform1i(gl.getUniformLocation(prog, 'uLut'), 1);
    /* raw values in, no colour conversion, no premultiply, rows as they come */
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    function texture(unit) {
      var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    var tSrc = texture(0), tLut = texture(1), lutReady = false;

    var split = splitter(stage, frame, frame.querySelector('.ba__knob'), function () { redraw(); });

    function draw() {
      raf = 0;
      if (!W || !lutReady) return;
      gl.viewport(0, 0, W, H);
      gl.uniform1f(uSplit, split.get() * W);
      gl.uniform1i(uH, H);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function redraw() { if (!raf) raf = requestAnimationFrame(draw); }

    /* the stage takes the picture's shape, up to most of the screen's height; the frame is the picture.
       The height cap is only re-read when the width changes, so a phone's toolbar sliding in and out can't make
       the stage jump while you scroll */
    var capH = 0, capW = -1;
    function layout() {
      if (!W) return;
      if (innerWidth !== capW) { capW = innerWidth; capH = Math.max(260, Math.min(innerHeight * 0.82, 1000)); }
      var sw = stage.clientWidth, a = W / H, h = a >= 1.76 ? sw / a : Math.min(sw / a, capH); /* 16:9 and wider always fill the width */
      stage.style.height = Math.round(h) + 'px';
      var fw = Math.min(sw, h * a);
      frame.style.width = fw.toFixed(1) + 'px'; frame.style.height = (fw / a).toFixed(1) + 'px';
    }
    addEventListener('resize', layout);

    /* ---- the LUT for the picked camera ---- */
    var luts = {}, held = null;
    function useLut(img) {
      held = null;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tLut);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      lutReady = true; redraw();
    }
    function setLut(file) {
      var my = (luts[file] = luts[file] || loadImg(BASE + file));
      return my.then(function (img) {
        if (cam !== file) return;
        /* a picture is still loading (a sample that brings its own camera): hold the LUT so both change in the same frame */
        if (stage.classList.contains('is-busy')) held = img; else useLut(img);
      }, function () { delete luts[file]; say("Can't load that camera. Try again."); });
    }
    function setCam(file) { cam = file; if (sel.value !== file) sel.value = file; syncCta(); return setLut(file); }
    sel.addEventListener('change', function () { setCam(sel.value); });
    fetch(BASE + 'cameras.json').then(function (r) { return r.json(); }).then(function (list) {
      sel.innerHTML = '';
      list.forEach(function (c) { var o = document.createElement('option'); o.value = c.file; o.textContent = c.name; sel.appendChild(o); });
      sel.value = cam;
    }).catch(function () {});

    /* ---- the picture: downscaled to 2048 px on the long side, kept on a 2D canvas, sent to the GPU as raw bytes ---- */
    function show(d, w, h) {
      if (!w || !h) throw new Error('empty');
      var s = Math.min(1, MAX / Math.max(w, h)), w2 = Math.max(1, Math.round(w * s)), h2 = Math.max(1, Math.round(h * s));
      src2d.width = w2; src2d.height = h2;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(d, 0, 0, w2, h2);
      var px = ctx.getImageData(0, 0, w2, h2).data;
      cv.width = W = w2; cv.height = H = h2;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tSrc);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w2, h2, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
      stage.classList.remove('is-empty');
      layout(); redraw();
    }
    function frameOf(url) {
      /* a video: load it hidden, seek to 1 s (or the middle of a shorter clip) and take that frame */
      return new Promise(function (res, rej) {
        var v = document.createElement('video'), done = false;
        var t = setTimeout(function () { fin(rej); }, 20000);
        function fin(cb, x) { if (done) return; done = true; clearTimeout(t); cb(x); }
        v.className = 'try__vid'; v.muted = true; v.playsInline = true; v.preload = 'auto';
        v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
        v.addEventListener('error', function () { fin(rej); v.remove(); });
        v.addEventListener('loadeddata', function () { v.currentTime = Math.min(1, (isFinite(v.duration) && v.duration ? v.duration : 2) / 2); });
        v.addEventListener('seeked', function () { fin(res, v); }, { once: true });
        document.body.appendChild(v);
        v.src = url; v.load();
      });
    }
    function load(url, isVideo) {
      var my = ++job; say(''); stage.classList.add('is-busy');
      var p = isVideo
        ? frameOf(url).then(function (v) { if (my === job) show(v, v.videoWidth, v.videoHeight); v.remove(); })
        : loadImg(url).then(function (i) { if (my === job) show(i, i.naturalWidth, i.naturalHeight); });
      return p.catch(function () { if (my === job) say("Can't open that file here. Try a JPG or PNG."); })
        .then(function () { if (my === job) { stage.classList.remove('is-busy'); if (held) useLut(held); } });
    }
    var blobUrl = null;
    function useFile(f) {
      if (!f) return;
      started = true;
      smps.forEach(function (b) { b.classList.remove('is-on'); });
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = URL.createObjectURL(f);
      load(blobUrl, /^video\//.test(f.type) || /\.(mp4|mov|m4v)$/i.test(f.name));
    }
    function useSample(b) {
      started = true;
      smps.forEach(function (o) { o.classList.toggle('is-on', o === b); });
      var want = b.getAttribute('data-cam') || SONY;   /* the Sony stills switch to Sony, the iPhone one to Apple Log 2 */
      if (cam !== want) setCam(want);
      load(BASE + b.getAttribute('data-src'), false);
    }

    pick.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () { useFile(input.files && input.files[0]); input.value = ''; });
    smps.forEach(function (b) { b.addEventListener('click', function () { useSample(b); }); });

    /* drop anywhere in the section; the stage lights up */
    var depth = 0;
    function files(e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') !== -1; }
    tryEl.addEventListener('dragenter', function (e) { if (!files(e)) return; e.preventDefault(); depth++; stage.classList.add('is-over'); });
    tryEl.addEventListener('dragover', function (e) { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    tryEl.addEventListener('dragleave', function () { if (--depth <= 0) { depth = 0; stage.classList.remove('is-over'); } });
    tryEl.addEventListener('drop', function (e) {
      if (!files(e)) return;
      e.preventDefault(); depth = 0; stage.classList.remove('is-over');
      useFile(e.dataTransfer.files && e.dataTransfer.files[0]);
    });

    /* start with the Sony LUT and the first sample once the section is near */
    function boot() { setLut(cam); if (!started && smps[0]) useSample(smps[0]); }
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); boot(); } }, { rootMargin: '600px 0px' });
      io.observe(tryEl);
    } else boot();
  })();

  /* ================= 3. one solid button per view: no buy bar over the kit table ================= */
  var tiers = document.querySelector('.tiers');
  if (tiers && 'IntersectionObserver' in window) new IntersectionObserver(function (es) {
    root.classList.toggle('is-kit', es[0].isIntersecting);
  }).observe(tiers);

  /* ================= 4. one camera: the picked camera on the $39 link, the note, the links that pick for you ================= */
  var oneSel = document.getElementById('oneCam');
  if (oneSel) (function () {
    /* each camera's own checkout: #kit placeholders until the Polar links exist (one product per camera) */
    var CHECKOUT = {
      'sony-slog3': '#kit', 'canon-log3': '#kit', 'panasonic-vlog': '#kit', 'fujifilm-flog': '#kit', 'nikon-nlog': '#kit',
      'dji-dlog': '#kit', 'iphone-applelog': '#kit', 'bmd-film5': '#kit', 'arri-logc3': '#kit', 'red-log3g10': '#kit',
      'rec709': '#kit'
    };
    var buy = document.getElementById('oneBuy'), note = document.getElementById('oneNote');
    var hold = document.querySelector('.tier__hold');
    /* the longest note holds the space under the select, so a note coming or going never moves the list */
    if (hold) hold.textContent = [].reduce.call(oneSel.options, function (t, o) {
      var n = o.getAttribute('data-note') || ''; return n.length > t.length ? n : t; }, '');
    /* the select is the truth (a browser may bring back an earlier pick on reload or Back, without a change event) */
    function sync() {
      var id = oneSel.value, o = oneSel.options[oneSel.selectedIndex], t = (o && o.getAttribute('data-note')) || '';
      if (buy && CHECKOUT.hasOwnProperty(id)) { buy.setAttribute('data-camera', id); buy.setAttribute('href', CHECKOUT[id]); }
      if (note && note.textContent !== t) note.textContent = t;
    }
    oneSel.addEventListener('change', sync);
    addEventListener('pageshow', sync);
    /* Shot on iPhone and Try it pick their camera first; the page then jumps to the picker as usual */
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[data-pick]'), id = a && a.getAttribute('data-pick');
      if (!id || !CHECKOUT.hasOwnProperty(id)) return;
      oneSel.value = id; sync();
    });
    sync();
  })();
})();
