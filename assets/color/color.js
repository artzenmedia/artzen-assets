/* /color/ (Color Kit), page-only behaviour (9 Dec 2026, preview; rev 2). Runs after am-shop.js, needs nothing else.
   1. Before and after (Sony, and the upright iPhone frame): drag anywhere on the frame to move the line, log on the
      left, Color Kit on the right; each row of shot names swaps its pair (a pair loads only when hovered or picked).
   2. Try it on your clip: a still or a video frame, graded in the browser with WebGL2 from the camera's preview LUT.
      A sample sets its own camera; the link under the tool offers the Apple Log Kit when an Apple Log camera is picked.
      Each LUT is a 17-point 3D LUT packed as a 289x17 PNG: pixel (r + 17*b, g) holds the output for input (r, g, b) / 16.
      Lookup is trilinear by hand (texelFetch, NEAREST): a bilinear r/g lookup in the two b slices, then a mix.
      The values are used as they are (sRGB-encoded in, sRGB-encoded out, no linearising). Nothing is uploaded.
   3. The buy bar steps aside while the kit table is on screen (one solid button per view). */
(function () {
  'use strict';
  var root = document.documentElement;

  /* ---- a split line: press or drag anywhere on `box`; the position is a share of `frame`'s width ---- */
  function splitter(box, frame, knob, onSet) {
    var pos = 0.5, drag = null;
    function set(p) {
      pos = Math.max(0, Math.min(1, p));
      frame.style.setProperty('--pos', (pos * 100).toFixed(3) + '%');
      if (knob) knob.setAttribute('aria-valuenow', String(Math.round(pos * 100)));
      if (onSet) onSet(pos);
    }
    function at(e) { var r = frame.getBoundingClientRect(); if (r.width) set((e.clientX - r.left) / r.width); }
    box.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || box.classList.contains('is-empty')) return;
      drag = e.pointerId;
      try { box.setPointerCapture(e.pointerId); } catch (x) {}
      box.classList.add('is-live'); at(e);
      if (e.pointerType === 'mouse') e.preventDefault();
    });
    box.addEventListener('pointermove', function (e) { if (drag === e.pointerId) at(e); });
    function end(e) { if (drag !== e.pointerId) return; drag = null; box.classList.remove('is-live'); }
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
    box.addEventListener('lostpointercapture', end);
    if (knob) knob.addEventListener('keydown', function (e) {
      var k = { ArrowLeft: -0.05, ArrowRight: 0.05, Home: -1, End: 1 }[e.key];
      if (!k) return;
      e.preventDefault(); set(pos + k);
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
    /* the link under the tool follows the camera: either iPhone Apple Log pick offers the Apple Log Kit */
    var cta = document.getElementById('tryCta');
    var ctaBase = cta && { text: cta.textContent, product: cta.getAttribute('data-product'), value: cta.getAttribute('data-value') };
    function syncCta() {
      if (!cta) return;
      var apple = /apple-log/.test(cam);
      cta.textContent = apple ? cta.getAttribute('data-apple-text') : ctaBase.text;
      cta.setAttribute('data-product', apple ? cta.getAttribute('data-apple-product') : ctaBase.product);
      cta.setAttribute('data-value', apple ? cta.getAttribute('data-apple-value') : ctaBase.value);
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
})();
