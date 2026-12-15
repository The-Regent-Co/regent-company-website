// Liquid glass: real refraction with WebGL2. One file, no libraries.
//
// A <canvas> sits behind an area and draws that area's background itself (an image scaled to
// cover, or an animated soft glow), so it knows every pixel behind the glass. Elements inside the
// area marked [data-glass] are traced each frame as rounded rectangles and drawn as curved lenses:
// the rim bends the background inward, the three colour channels bend by slightly different amounts,
// and a thin highlight follows the pointer.
//
// Usage:
//   const glass = LiquidGlass(areaElement, { background: { image: '/assets/photo.webp' } });
//   glass.set({ bend: 1.2 });   // change any option
//   glass.refresh();            // after layout changes you made yourself
//   glass.destroy();            // remove the canvas and every listener
//
// Without WebGL2 nothing is drawn and [data-glass] keeps its CSS frosted-glass style.
(function (root) {
  'use strict';

  const MAX = 12;
  const DEFAULTS = {
    rimWidth: 38,      // px over which the edge curves
    bend: 1.4,         // how far the rim bends the background
    dispersion: 0.22,  // red/blue split at the rim
    zoom: 1.06,        // magnification in the middle of the glass
    highlight: 0.9,    // strength of the edge highlight
    tint: 0,           // 0..1, mixes the glass toward the base colour so text stays readable
    shadow: 0.28,      // soft shadow under each shape
    maxDpr: 1.5,
    allowSoftware: false, // software-rendered WebGL (no GPU) is too slow for a full-area shader
    background: {
      color: '#0b0c0e',  // base colour under everything
      image: null,       // URL of an image scaled to cover; null draws an animated glow
      left: 0,           // fraction of the width where the image starts (0 = left edge)
      fade: 0,           // fraction of the image's width over which it fades in from the left
      opacity: 1,        // image opacity over the base colour
      position: [0.5, 0.5], // like background-position, as fractions
      glow: ['#c8102e', '#4b545c', '#e8edf1'], // colours of the animated glow
    },
  };

  const VERT = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uRes;      // canvas size in device px
uniform float uDpr;
uniform vec2 uSize;     // area size in CSS px
uniform sampler2D uTex;
uniform vec2 uImg;      // image size in px
uniform float uHasImg;
uniform vec4 uRegion;   // left px, fade px, opacity, unused
uniform vec2 uBgPos;
uniform vec3 uBase;
uniform vec3 uGlow[3];
uniform float uTime;
uniform int uCount;
uniform vec4 uRect[${MAX}];   // x, y, w, h in CSS px from the area's top left
uniform float uRadius[${MAX}];
uniform float uRim, uBend, uDisp, uZoom, uHi, uTint, uShadow;
uniform vec2 uLight;

float sdRound(vec2 p, vec2 b, float r){
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 background(vec2 p){
  if (uHasImg > 0.5) {
    float left = uRegion.x;
    vec2 box = vec2(uSize.x - left, uSize.y);
    float s = max(box.x / uImg.x, box.y / uImg.y);
    vec2 drawn = uImg * s;
    vec2 off = vec2(left, 0.0) + (box - drawn) * uBgPos;
    vec2 uv = clamp((p - off) / drawn, 0.0, 1.0);
    vec3 img = texture(uTex, uv).rgb;
    float a = uRegion.z;
    if (p.x < left) a = 0.0;
    else if (uRegion.y > 0.0) a *= smoothstep(0.0, 1.0, (p.x - left) / uRegion.y);
    return mix(uBase, img, a);
  }
  vec2 q = p / max(uSize.x, uSize.y);
  float t = uTime * 0.05;
  vec3 c = uBase;
  vec2 c0 = vec2(0.25 + 0.15 * sin(t * 1.3), 0.30 + 0.12 * cos(t * 1.1));
  vec2 c1 = vec2(0.75 + 0.12 * cos(t * 0.9), 0.45 + 0.15 * sin(t * 1.7));
  vec2 c2 = vec2(0.50 + 0.20 * sin(t * 0.7), 0.80 + 0.10 * cos(t * 1.3));
  c += uGlow[0] * 0.55 * exp(-pow(length(q - c0) * 3.2, 2.0));
  c += uGlow[1] * 0.45 * exp(-pow(length(q - c1) * 2.6, 2.0));
  c += uGlow[2] * 0.25 * exp(-pow(length(q - c2) * 3.0, 2.0));
  return c;
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec3 col = background(p);

  // Nearest glass shape.
  float d = 1e9; int k = -1;
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uCount) break;
    vec4 r = uRect[i];
    float di = sdRound(p - (r.xy + r.zw * 0.5), r.zw * 0.5, uRadius[i]);
    if (di < d) { d = di; k = i; }
  }
  if (k < 0) { outColor = vec4(col, 1.0); return; }

  vec4 R = uRect[0]; float rad = uRadius[0];
  for (int i = 0; i < ${MAX}; i++) { if (i == k) { R = uRect[i]; rad = uRadius[i]; } }
  vec2 hb = R.zw * 0.5;
  vec2 c = R.xy + hb;

  // Soft shadow just below the shape.
  float ds = sdRound(p - c - vec2(0.0, 8.0), hb, rad);
  col *= 1.0 - uShadow * (1.0 - smoothstep(-6.0, 20.0, ds)) * step(0.0, d);

  if (d < 1.0) {
    vec2 local = p - c;
    // Edge profile: 1 at the rim, 0 by rimWidth, like a curved lens.
    float t = clamp(-d / uRim, 0.0, 1.0);
    float m = 1.0 - sqrt(1.0 - (1.0 - t) * (1.0 - t));
    // Edge direction from a slightly rounder copy, so the bend flows around corners.
    float r2 = min(rad + uRim * 0.5, min(hb.x, hb.y));
    float e = 1.0;
    vec2 n = vec2(
      sdRound(local + vec2(e, 0.0), hb, r2) - sdRound(local - vec2(e, 0.0), hb, r2),
      sdRound(local + vec2(0.0, e), hb, r2) - sdRound(local - vec2(0.0, e), hb, r2));
    n = length(n) > 1e-5 ? normalize(n) : vec2(0.0);
    vec2 bendOff = -n * m * uRim * uBend;
    vec2 base = c + local / uZoom;
    vec3 g;
    g.r = background(base + bendOff * (1.0 - uDisp)).r;
    g.g = background(base + bendOff).g;
    g.b = background(base + bendOff * (1.0 + uDisp)).b;
    // Keep bright spots under text in check.
    g -= max(g - 0.58, 0.0) * 0.7;
    g = mix(g, uBase, uTint);
    // Highlight on the edge facing the light, fainter on the opposite edge.
    vec2 L = normalize(uLight - c + vec2(1e-3));
    float edge = 1.0 - smoothstep(0.0, 2.5, -d);
    float hi = pow(max(dot(n, L), 0.0), 5.0) + 0.35 * pow(max(dot(n, -L), 0.0), 5.0);
    g += edge * hi * uHi;
    // Anti-alias the outline over 1px.
    float a = clamp(0.5 - d, 0.0, 1.0);
    col = mix(col, g, a);
  }
  outColor = vec4(col, 1.0);
}`;

  const hex = value => {
    const v = String(value).replace('#', '');
    const n = parseInt(v.length === 3 ? v.split('').map(x => x + x).join('') : v, 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  };

  function LiquidGlass(area, options = {}) {
    let opts = merge(DEFAULTS, options);
    const canvas = document.createElement('canvas');
    canvas.className = 'lg-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false });
    const noop = { set() {}, refresh() {}, destroy() {}, supported: false };
    if (!gl) return noop;
    if (!opts.allowSoftware && isSoftware(gl)) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return noop; }

    const program = link(gl, VERT, FRAG);
    if (!program) return noop;
    const loc = name => gl.getUniformLocation(program, name);
    const U = {};
    ['uRes', 'uDpr', 'uSize', 'uTex', 'uImg', 'uHasImg', 'uRegion', 'uBgPos', 'uBase', 'uGlow', 'uTime', 'uCount',
      'uRect', 'uRadius', 'uRim', 'uBend', 'uDisp', 'uZoom', 'uHi', 'uTint', 'uShadow', 'uLight'].forEach(n => { U[n] = loc(n); });

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const texture = gl.createTexture();

    area.classList.add('lg-area');
    area.prepend(canvas);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let image = null, imageSize = [1, 1], visible = true, dirty = true, frame = 0, last = '', live = false;
    let light = null, dpr = 1, size = [1, 1];
    const rects = new Float32Array(MAX * 4), radii = new Float32Array(MAX);
    const start = performance.now();

    const loadImage = src => {
      image = null;
      if (!src) { dirty = true; return; }
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      img.decode().then(() => {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        image = img; imageSize = [img.naturalWidth, img.naturalHeight]; dirty = true;
      }).catch(() => { image = null; dirty = true; });
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, opts.maxDpr);
      size = [area.clientWidth, area.clientHeight];
      canvas.width = Math.max(1, Math.round(size[0] * dpr));
      canvas.height = Math.max(1, Math.round(size[1] * dpr));
      dirty = true;
    };

    const radiusOf = (el, w, h) => {
      const raw = getComputedStyle(el).borderTopLeftRadius;
      const v = parseFloat(raw) || 0;
      const r = raw.trim().endsWith('%') ? v / 100 * Math.min(w, h) : v;
      return Math.min(r, w / 2, h / 2);
    };

    const measure = () => {
      const box = area.getBoundingClientRect();
      const els = [...area.querySelectorAll('[data-glass]')].slice(0, MAX);
      let sig = `${size[0]}x${size[1]}`;
      let count = 0;
      els.forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const x = r.left - box.left, y = r.top - box.top;
        rects.set([x, y, r.width, r.height], count * 4);
        radii[count] = radiusOf(el, r.width, r.height);
        sig += `|${x.toFixed(1)},${y.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)},${radii[count]}`;
        count += 1;
      });
      return { count, sig, box };
    };

    const draw = now => {
      frame = requestAnimationFrame(draw);
      if (!visible || document.hidden) return;
      const { count, sig } = measure();
      const L = light || [size[0] * 0.2, -size[1] * 0.4];
      const key = `${sig}|${Math.round(L[0])},${Math.round(L[1])}`;
      const animated = !opts.background.image && !reduceMotion.matches;
      if (!dirty && !animated && key === last) return;
      if (opts.background.image && !image) return; // keep the CSS fallback until the image is ready
      last = key; dirty = false;

      const bg = opts.background;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform1f(U.uDpr, dpr);
      gl.uniform2f(U.uSize, size[0], size[1]);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(U.uTex, 0);
      gl.uniform2f(U.uImg, imageSize[0], imageSize[1]);
      gl.uniform1f(U.uHasImg, image ? 1 : 0);
      const left = bg.left * size[0];
      gl.uniform4f(U.uRegion, left, bg.fade * (size[0] - left), bg.opacity, 0);
      gl.uniform2f(U.uBgPos, bg.position[0], bg.position[1]);
      gl.uniform3fv(U.uBase, hex(bg.color));
      gl.uniform3fv(U.uGlow, bg.glow.slice(0, 3).flatMap(hex));
      gl.uniform1f(U.uTime, reduceMotion.matches ? 0 : (now - start) / 1000);
      gl.uniform1i(U.uCount, count);
      gl.uniform4fv(U.uRect, rects);
      gl.uniform1fv(U.uRadius, radii);
      gl.uniform1f(U.uRim, opts.rimWidth);
      gl.uniform1f(U.uBend, opts.bend);
      gl.uniform1f(U.uDisp, opts.dispersion);
      gl.uniform1f(U.uZoom, opts.zoom);
      gl.uniform1f(U.uHi, opts.highlight);
      gl.uniform1f(U.uTint, opts.tint);
      gl.uniform1f(U.uShadow, opts.shadow);
      gl.uniform2f(U.uLight, L[0], L[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!live) { live = true; area.classList.add('lg-live'); }
    };

    const onPointer = event => {
      const box = area.getBoundingClientRect();
      light = [event.clientX - box.left, event.clientY - box.top];
    };
    const onVisibility = () => { dirty = true; };
    const onLost = event => { event.preventDefault(); teardown(); };
    const resizer = new ResizeObserver(resize);
    const watcher = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; if (visible) dirty = true; });
    resizer.observe(area);
    watcher.observe(area);
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    canvas.addEventListener('webglcontextlost', onLost);

    resize();
    loadImage(opts.background.image);
    frame = requestAnimationFrame(draw);

    function teardown() {
      cancelAnimationFrame(frame);
      resizer.disconnect();
      watcher.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.remove();
      area.classList.remove('lg-area', 'lg-live');
      live = false;
    }

    return {
      supported: true,
      set(next = {}) {
        const before = opts.background.image;
        opts = merge(opts, next);
        if (opts.background.image !== before) loadImage(opts.background.image);
        dirty = true;
      },
      refresh() { resize(); },
      destroy() {
        teardown();
        gl.deleteTexture(texture); gl.deleteBuffer(buffer); gl.deleteProgram(program);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
  }

  function isSoftware(gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  }

  function merge(base, extra) {
    const out = { ...base, ...extra };
    out.background = { ...base.background, ...(extra.background || {}) };
    return out;
  }

  function link(gl, vs, fs) {
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
      return s;
    };
    const v = make(gl.VERTEX_SHADER, vs), f = make(gl.FRAGMENT_SHADER, fs);
    if (!v || !f) return null;
    const p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return null; }
    return p;
  }

  root.LiquidGlass = LiquidGlass;
})(window);
