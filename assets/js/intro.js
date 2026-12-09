// Intro: a scroll-driven 3D parallax fly-through (raw WebGL, no libraries).
// - Scroll moves the camera forward through layers of images and type.
// - Mouse (or a slow idle sway on touch screens) shifts the camera for parallax.
// - Fog fades distant layers into the page background so the scene blends into the page.
// Progressive enhancement: the <head> script only adds `intro-on` when WebGL is available
// and the visitor has not asked for reduced motion. Otherwise the page is just the hero.
(function () {
  var root = document.documentElement;
  if (!/\bintro-on\b/.test(root.className)) return;

  var section = document.getElementById('intro');
  var stage = section && section.querySelector('.intro-stage');
  var canvas = document.getElementById('introCanvas');
  if (!section || !stage || !canvas) return abort();

  function abort() { root.className = root.className.replace(/\bintro-on\b/, '').trim(); }

  // ---------- context ----------
  // alpha:true on purpose: an opaque (alpha:false) canvas inside a sticky container leaves a strip
  // unpainted while the stage scrolls away in Chromium. We still clear to an opaque colour every frame.
  var opts = { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'default', depth: false, stencil: false };
  var gl = canvas.getContext('webgl2', opts);
  var isGL2 = !!gl;
  if (!gl) gl = canvas.getContext('webgl', opts);
  if (!gl) return abort();

  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); stop(); abort(); });

  // ---------- constants ----------
  var BG = [0.929, 0.890, 0.784];            // #ede3c8, matches --bg
  var INK = "#2b2118", ACC = "#3f6b3a";
  var SANS = '"Helvetica Neue",Helvetica,Arial,sans-serif';
  var SERIF = '"Instrument Serif","Saol Display",Didot,Georgia,serif';
  var FOV_Y = 50 * Math.PI / 180;
  var F_BASE = 1 / Math.tan(FOV_Y / 2);
  var CAM_START = 5, CAM_END = -28;
  var HOLD = 0.94;                            // scroll share used for travel; the rest holds on the last frame
  var IMG = 'assets/img/';

  // ---------- scene content ----------
  // Images float left and right of the flight path; large type sits on the path itself.
  var IMAGES = [
    { src: 'overview.jpg',      cap: 'Cooling Darwin',      z: -4.5,  x: -4.6, y:  0.7, w: 3.4, yaw:  0.32, roll: -0.02 },
    { src: 'topdown.jpg',       cap: 'The city model',      z: -7.5,  x:  4.7, y: -0.5, w: 2.5, yaw: -0.34, roll:  0.025 },
    { src: 'shelter3d-a.jpg',   cap: 'Bus-stop shelter',    z: -10.5, x: -3.9, y: -0.7, w: 3.2, yaw:  0.30, roll:  0.02 },
    { src: 'park-after.jpg',    cap: 'Park, after',         z: -13.5, x:  4.3, y:  0.9, w: 3.7, yaw: -0.30, roll: -0.015 },
    { src: 'p1-model.jpg',      cap: 'First prototype',     z: -16.5, x: -4.0, y:  0.6, w: 3.1, yaw:  0.32, roll:  0.02 },
    { src: 'sk-dome.jpg',       cap: 'Sketches',            z: -18.5, x:  3.7, y: -0.9, w: 2.0, yaw: -0.34, roll: -0.03 },
    { src: 'concept-green.jpg', cap: 'Green concept',       z: -20.5, x: -3.9, y: -0.5, w: 3.3, yaw:  0.30, roll: -0.02 },
    { src: 'busstop-after.jpg', cap: 'Bus stop, after',     z: -23.0, x:  4.1, y:  0.6, w: 3.5, yaw: -0.30, roll:  0.015 }
  ];
  var PORTRAIT = { src: 'headshot.jpg', z: -32, x: 0, y: 0, w: 2.3, yaw: 0, roll: 0 };

  var TEXTS = [
    { z: 0.2,  x: 0, y: 0.1, w: 5.2, lines: [
        { s: 0.46, segs: [{ t: 'Hello, I’m', f: 'serif', c: ACC }] },
        { s: 1.0,  segs: [{ t: 'Grant.', f: 'sans', c: INK }] } ] },
    { z: -6.5, x: 0, y: 0,   w: 7.2, lines: [
        { s: 1, segs: [{ t: 'I build things that ', f: 'sans', c: INK }, { t: 'work', f: 'serif', c: ACC }, { t: '.', f: 'sans', c: INK }] } ] },
    { z: -15,  x: 0, y: 0,   w: 6.4, lines: [
        { s: 1, segs: [{ t: 'From bus stops', f: 'sans', c: INK }] },
        { s: 1, segs: [{ t: 'to home servers.', f: 'serif', c: ACC }] } ] },
    { z: -24.2, x: 0, y: 0,  w: 5.6, lines: [
        { s: 1, segs: [{ t: 'Nice to meet ', f: 'sans', c: INK }, { t: 'you.', f: 'serif', c: ACC }] } ] }
  ];

  // ---------- shaders ----------
  var VIEW = [
    'uniform vec3 uCam; uniform vec4 uRot; uniform float uF; uniform float uAspect;',
    'vec4 project(vec3 w){',
    '  vec3 v = w - uCam;',
    '  v = vec3(uRot.x*v.x - uRot.y*v.z, v.y, uRot.y*v.x + uRot.x*v.z);',
    '  v = vec3(v.x, uRot.z*v.y - uRot.w*v.z, uRot.w*v.y + uRot.z*v.z);',
    '  float d = -v.z;',
    '  return vec4(v.x*uF/uAspect, v.y*uF, d - 0.1, d);',
    '}'
  ].join('\n');

  var QUAD_VS = [
    VIEW,
    'attribute vec2 aPos;',
    'uniform vec3 uPos; uniform vec2 uSize; uniform float uYaw; uniform float uRoll;',
    'varying vec2 vUv; varying float vDist; varying float vDepth;',
    'void main(){',
    '  vec2 p = aPos*uSize;',
    '  float cr=cos(uRoll), sr=sin(uRoll);',
    '  p = vec2(p.x*cr - p.y*sr, p.x*sr + p.y*cr);',
    '  float cy=cos(uYaw), sy=sin(uYaw);',
    '  vec3 w = vec3(p.x*cy, p.y, -p.x*sy) + uPos;',
    '  vDist = length(w - uCam);',
    '  vUv = aPos + 0.5;',
    '  vec4 pr = project(w);',
    '  vDepth = pr.w;',
    '  gl_Position = pr;',
    '}'
  ].join('\n');

  var QUAD_FS = [
    'precision mediump float;',
    'uniform sampler2D uTex; uniform float uAlpha; uniform vec3 uFog; uniform float uFogDen; uniform vec2 uNear; uniform vec2 uFar;',
    'varying vec2 vUv; varying float vDist; varying float vDepth;',
    'void main(){',
    '  vec4 c = texture2D(uTex, vUv);',
    '  float f = 1.0 - exp(-pow(vDist*uFogDen, 1.6));',
    '  c *= uAlpha * smoothstep(uNear.x, uNear.y, vDepth) * (1.0 - smoothstep(uFar.x, uFar.y, vDist));',  // fade as the camera passes through a layer, and when far away
    '  c.rgb = mix(c.rgb, uFog*c.a, f);',
    '  gl_FragColor = c;',
    '}'
  ].join('\n');

  var DUST_VS = [
    VIEW,
    'attribute vec4 aP;',                              // xyz position, w seed
    'uniform float uT; uniform float uPx; uniform float uAmp;',
    'varying float vDist; varying float vA;',
    'void main(){',
    '  vec3 w = aP.xyz;',
    '  w.x += sin(uT*0.25 + aP.w*40.0)*0.35;',
    '  w.y += sin(uT*0.20 + aP.w*70.0)*0.30 + mod(uT*0.03*(0.5+aP.w), 1.0)*0.0;',
    '  vDist = length(w - uCam);',
    '  vec4 pr = project(w);',
    '  float size = 0.025 + aP.w*0.07;',
    '  gl_PointSize = clamp(size*uF*uPx/max(pr.w, 0.2), 1.0, 14.0);',
    '  vA = (0.25 + aP.w*0.5) * uAmp;',
    '  gl_Position = pr;',
    '}'
  ].join('\n');

  var DUST_FS = [
    'precision mediump float;',
    'uniform vec3 uFog; uniform float uFogDen;',
    'varying float vDist; varying float vA;',
    'void main(){',
    '  float r = length(gl_PointCoord - 0.5)*2.0;',
    '  float a = (1.0 - smoothstep(0.35, 1.0, r)) * vA;',
    '  float f = 1.0 - exp(-pow(vDist*uFogDen, 1.6));',
    '  a *= (1.0 - f) * smoothstep(0.5, 2.0, vDist);',
    '  gl_FragColor = vec4(vec3(0.50, 0.46, 0.30)*a, a);',
    '}'
  ].join('\n');

  // The city model: lit, flat-shaded triangles with depth testing. Each vertex carries its
  // "existing" and "green plan" colours; uScene (0..1) blends between them and grows the trees.
  var CITY_VS = [
    VIEW,
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aC0; attribute vec3 aC1; attribute vec4 aInfo; attribute vec3 aBase;',
    'uniform vec3 uMC; uniform float uMS; uniform vec2 uMR; uniform vec2 uMT; uniform float uScene; uniform float uT;',
    'varying vec3 vCol; varying float vLight; varying float vDist; varying float vShadow;',
    'void main(){',
    '  float type = aInfo.y;',
    '  float g = clamp((uT - aInfo.z - 0.35)/0.8, 0.0, 1.0); g = 1.0 - pow(1.0 - g, 3.0);',
    '  float k = aInfo.w;',
    '  float ts = k <= 0.0 ? 1.0 : 1.0 - pow(1.0 - clamp((uScene - k)/(1.0 - k), 0.0, 1.0), 3.0);',
    '  vec3 p = aPos;',
    '  if (type > 0.5 && type < 1.5) { p.y *= g; }',                                            // buildings rise
    '  else if (type > 1.5 && type < 2.5) { p = aBase + (p - aBase)*(ts*g); }',                // trees / shrubs grow in
    '  else if (type > 2.5 && type < 3.5) { p.xz = aBase.xz + (p.xz - aBase.xz)*g; }',        // building shadows
    '  else if (type > 3.5) { p.xz = aBase.xz + (p.xz - aBase.xz)*(ts*g); }',                 // tree shadows
    '  vec3 n = aNrm;',
    '  p = vec3(p.x*uMR.x - p.z*uMR.y, p.y, p.x*uMR.y + p.z*uMR.x);',                         // orbit (yaw)
    '  n = vec3(n.x*uMR.x - n.z*uMR.y, n.y, n.x*uMR.y + n.z*uMR.x);',
    '  p = vec3(p.x, p.y*uMT.x - p.z*uMT.y, p.y*uMT.y + p.z*uMT.x);',                         // tilt toward the viewer
    '  n = vec3(n.x, n.y*uMT.x - n.z*uMT.y, n.y*uMT.y + n.z*uMT.x);',
    '  vec3 w = uMC + p*uMS;',
    '  vDist = length(w - uCam);',
    '  vCol = mix(aC0, aC1, clamp(uScene*aInfo.x, 0.0, 1.0));',
    '  vLight = 0.58 + 0.5*max(dot(normalize(n), normalize(vec3(-0.45, 0.75, 0.5))), 0.0);',
    '  vShadow = type > 2.5 ? 1.0 : 0.0;',
    '  gl_Position = project(w);',
    '}'
  ].join('\n');

  var CITY_FS = [
    'precision mediump float;',
    'uniform vec3 uFog; uniform float uFogDen; uniform float uWash; uniform float uAlpha;',
    'varying vec3 vCol; varying float vLight; varying float vDist; varying float vShadow;',
    'void main(){',
    '  float f = clamp(uWash + (1.0 - uWash)*(1.0 - exp(-pow(vDist*uFogDen, 1.6))), 0.0, 1.0);',
    '  if (vShadow > 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.20*uAlpha*(1.0 - f*0.6)); return; }',
    '  vec3 c = mix(vCol*vLight, uFog, f);',                                                   // washed toward the page colour so it stays a backdrop
    '  gl_FragColor = vec4(c*uAlpha, uAlpha);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
    return { p: p, u: u };
  }

  var quadProg, dustProg, cityProg = null;
  try { quadProg = program(QUAD_VS, QUAD_FS); dustProg = program(DUST_VS, DUST_FS); }
  catch (err) { return abort(); }

  // city mesh (optional: the intro still works without it)
  var cityBuf = null, cityCount = 0, cityLoc = null;
  try {
    var mesh = window.IntroCityMesh && window.IntroCityMesh();
    if (mesh) {
      cityProg = program(CITY_VS, CITY_FS);
      cityBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, cityBuf);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
      cityCount = mesh.count;
      var CS = mesh.stride * 4;
      cityLoc = [['aPos', 3, 0], ['aNrm', 3, 12], ['aC0', 3, 24], ['aC1', 3, 36], ['aInfo', 4, 48], ['aBase', 3, 64]].map(function (a) {
        return { loc: gl.getAttribLocation(cityProg.p, a[0]), n: a[1], off: a[2], stride: CS };
      });
    }
  } catch (err) { cityProg = null; }


  // ---------- depth-parallax backdrop (DepthFlow-style) ----------
  // The real city-model screenshots, each with a depth map (assets/img/depth, made offline with MiDaS).
  // A fragment shader ray-marches the depth map as a height field, so near things (trees, towers) slide
  // further than far things (sky, skyline) as the "camera" moves. Scroll swaps scenes and fades
  // before -> after; the mouse / idle sway moves the camera.
  var BGSCENES = [
    { a: 'walls-before.jpg', b: 'walls-after.jpg', d: 'depth/walls.png', focus: 0.30 },
    { a: 'mall-before.jpg',  b: 'mall-after.jpg',  d: 'depth/mall.png',  focus: 0.35 },
    { a: 'overview.jpg',     b: 'overview.jpg',    d: 'depth/overview.png', focus: 0.30 }
  ];
  var BG_WASH = 0.5;                           // how far the photos are washed toward the page colour
  var BG_STRENGTH = 0.085;                     // parallax depth (UV shift at full mouse deflection)
  var BG_VS = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos + 0.5; gl_Position = vec4(aPos*2.0, 0.0, 1.0); }';
  var BG_FS = [
    'precision highp float;',
    'uniform sampler2D uA, uB, uD;',
    'uniform vec2 uOff; uniform float uStr, uFocus, uMix, uZoom, uAspect, uImgAspect, uAlpha, uWash;',
    'uniform vec3 uFog;',
    'varying vec2 vUv;',
    'vec2 cover(vec2 uv){',                    // "object-fit: cover", then a gentle dolly zoom about the centre
    '  vec2 s = uAspect > uImgAspect ? vec2(1.0, uImgAspect/uAspect) : vec2(uAspect/uImgAspect, 1.0);',
    '  return (uv - 0.5)*s/uZoom + 0.5;',
    '}',
    'void main(){',
    '  vec2 uv = cover(vUv);',
    '  vec2 dir = uOff*uStr;',
    '  const int N = 16;',
    '  float h0 = 1.0, hp = 1.0, dp = 1.0; vec2 q = uv; float found = 0.0;',
    '  float prevH = 1.0, prevD = texture2D(uD, uv + dir*(1.0-uFocus)).r;',
    '  vec2 qHit = uv;',
    '  for (int i = 0; i < N; i++){',
    '    float hl = 1.0 - float(i)/float(N-1);',
    '    vec2 qq = uv + dir*(hl - uFocus);',
    '    float d = texture2D(uD, qq).r;',
    '    if (found < 0.5 && d >= hl){',
    '      float t = (prevH - prevD)/max((prevH - prevD) - (hl - d), 1e-4);',   // linear refine between the last two samples
    '      float hh = mix(prevH, hl, clamp(t, 0.0, 1.0));',
    '      qHit = uv + dir*(hh - uFocus); found = 1.0;',
    '    }',
    '    prevH = hl; prevD = d;',
    '  }',
    '  if (found < 0.5) qHit = uv - dir*uFocus;',
    '  qHit = clamp(qHit, 0.002, 0.998);',
    '  vec3 c = mix(texture2D(uA, qHit).rgb, texture2D(uB, qHit).rgb, uMix);',
    '  vec2 e = abs(vUv - 0.5)*2.0;',
    '  float vig = 1.0 - 0.35*smoothstep(0.55, 1.35, length(e));',
    '  c = mix(c*vig, uFog, uWash);',
    '  gl_FragColor = vec4(c*uAlpha, uAlpha);',
    '}'
  ].join('\n');

  var bgProg = null, bgScenes = [], bgReady = false;
  try { bgProg = program(BG_VS, BG_FS); } catch (err) { bgProg = null; }

  // The backdrop is the expensive pass (a ray-march per pixel). It is soft and washed toward the page
  // colour anyway, so it renders into a half-resolution texture and is stretched to the canvas: ~4x cheaper.
  var BG_SCALE = 0.5;
  var BLIT_FS = 'precision mediump float; uniform sampler2D uTex; uniform float uAlpha; varying vec2 vUv; void main(){ gl_FragColor = texture2D(uTex, vUv) * uAlpha; }';
  var blitProg = null, bgFbo = null, bgTex = null, bgW = 0, bgH = 0;
  try { blitProg = program(BG_VS, BLIT_FS); } catch (err) { blitProg = null; }
  function sizeBgTarget(w, h) {
    if (!blitProg) return;
    var nw = Math.max(64, Math.round(w * BG_SCALE)), nh = Math.max(64, Math.round(h * BG_SCALE));
    if (bgFbo && nw === bgW && nh === bgH) return;
    bgW = nw; bgH = nh;
    if (!bgTex) bgTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, bgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bgW, bgH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (!bgFbo) bgFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, bgFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bgTex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.deleteFramebuffer(bgFbo); bgFbo = null; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  var quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, -.5, .5, -.5, -.5, .5, .5, .5]), gl.STATIC_DRAW);

  // dust: deterministic scatter along the flight path
  var DUST_N = window.innerWidth < 700 ? 140 : 280;
  var dust = new Float32Array(DUST_N * 4);
  (function () {
    var s = 1337;
    function r() { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) / 4294967296); }
    for (var i = 0; i < DUST_N; i++) {
      dust[i * 4]     = (r() - 0.5) * 14;
      dust[i * 4 + 1] = (r() - 0.5) * 7;
      dust[i * 4 + 2] = 7 - r() * 42;
      dust[i * 4 + 3] = r();
    }
  })();
  var dustBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf);
  gl.bufferData(gl.ARRAY_BUFFER, dust, gl.STATIC_DRAW);

  // ---------- textures ----------
  var aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  function makeTexture(src) {
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (isGL2) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    return t;
  }

  function loadImage(url) {
    return new Promise(function (resolve) {
      var im = new Image();
      im.decoding = 'async';
      im.onload = function () { resolve(im); };
      im.onerror = function () { resolve(null); };
      im.src = url;
    });
  }

  // Draw styled type into a transparent canvas. lines: [{s, segs:[{t, f, c}]}]
  function textCanvas(lines, basePx, maxW) {
    var c = document.createElement('canvas'), x = c.getContext('2d');
    function font(seg, s) {
      return seg.f === 'serif' ? 'italic 400 ' + (basePx * s * 1.05) + 'px ' + SERIF
                               : '400 ' + (basePx * s) + 'px ' + SANS;
    }
    function track(s) { if ('letterSpacing' in x) x.letterSpacing = (-0.045 * basePx * s) + 'px'; }
    var widths = [], hs = [], total = 0, maxLine = 0, i, j;
    for (i = 0; i < lines.length; i++) {
      var w = 0, L = lines[i];
      for (j = 0; j < L.segs.length; j++) { x.font = font(L.segs[j], L.s); track(L.s); w += x.measureText(L.segs[j].t).width; }
      widths.push(w); hs.push(basePx * L.s * 1.02); total += hs[i]; maxLine = Math.max(maxLine, w);
    }
    var pad = basePx * 0.28;
    var k = Math.min(1, maxW / (maxLine + pad * 2));
    c.width = Math.ceil((maxLine + pad * 2) * k);
    c.height = Math.ceil((total + pad * 2) * k);
    x.scale(k, k);
    x.textBaseline = 'alphabetic';
    var y = pad;
    for (i = 0; i < lines.length; i++) {
      var L2 = lines[i], px = (maxLine - widths[i]) / 2 + pad; // centred
      y += hs[i];
      for (j = 0; j < L2.segs.length; j++) {
        var sg = L2.segs[j];
        x.font = font(sg, L2.s); track(L2.s);
        x.fillStyle = sg.c || INK;
        x.fillText(sg.t, px, y - hs[i] * 0.2);
        px += x.measureText(sg.t).width;
      }
    }
    return c;
  }

  // ---------- build planes (after fonts + images are ready) ----------
  var planes = [];        // everything drawn as a textured quad, sorted far to near
  var hud = {
    idx: section.querySelector('.intro-idx'),
    cap: section.querySelector('.intro-cap'),
    tot: section.querySelector('.intro-tot'),
    hint: section.querySelector('.intro-hint'),
    ui: section.querySelector('.intro-ui')
  };
  var CAPS = [];          // {z, label} for the HUD

  function addPlane(tex, o) {
    planes.push({ near: o.near || [0.6, 2.4], far: o.far || [10, 21], tex: tex, x: o.x, y: o.y, z: o.z, w: o.w, h: o.h, yaw: o.yaw || 0, roll: o.roll || 0, delay: o.delay || 0, seed: Math.random() * 6.28 });
  }

  function build(imgs) {
    var i;
    for (i = 0; i < IMAGES.length; i++) {
      var it = IMAGES[i], im = imgs[i];
      if (!im) continue;
      var h = it.w * im.naturalHeight / im.naturalWidth;
      addPlane(makeTexture(im), { x: it.x, y: it.y, z: it.z, w: it.w, h: h, yaw: it.yaw, roll: it.roll, delay: i * 0.07 });
      // small caption under the image's left edge, in the image's own plane
      var cc = textCanvas([{ s: 1, segs: [
        { t: pad2(CAPS.length + 1) + '  ', f: 'sans', c: ACC },
        { t: it.cap, f: 'serif', c: INK }] }], 56, 1400);
      var cw = cc.width * 0.0030, ch = cc.height * 0.0030;
      var lx = -it.w / 2 + cw / 2, ly = -h / 2 - ch / 2 - 0.06;
      var cy = Math.cos(it.yaw), sy = Math.sin(it.yaw), cr = Math.cos(it.roll), sr = Math.sin(it.roll);
      var rx = lx * cr - ly * sr, ry = lx * sr + ly * cr;
      addPlane(makeTexture(cc), { x: it.x + rx * cy, y: it.y + ry, z: it.z - rx * sy, w: cw, h: ch, yaw: it.yaw, roll: it.roll, delay: i * 0.07 + 0.1 });
      it.hasImg = true;
      CAPS.push({ z: it.z, label: it.cap, img: i });
    }
    for (i = 0; i < TEXTS.length; i++) {
      var tx = TEXTS[i], cv = textCanvas(tx.lines, 260, 2048);
      addPlane(makeTexture(cv), { x: tx.x, y: tx.y, z: tx.z, w: tx.w, h: tx.w * cv.height / cv.width, delay: 0.1 + i * 0.05, near: [2.5, 3.9], far: [7.5, 12] });
    }
    var pim = imgs[IMAGES.length];
    if (pim) {
      var ph = PORTRAIT.w * pim.naturalHeight / pim.naturalWidth;
      addPlane(makeTexture(pim), { x: PORTRAIT.x, y: PORTRAIT.y, z: PORTRAIT.z, w: PORTRAIT.w, h: ph, delay: 0.5 });
    }
    planes.sort(function (a, b) { return a.z - b.z; });
    if (hud.tot) hud.tot.textContent = pad2(CAPS.length);
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }


  function makeLinearTexture(src) {
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);   // no mipmaps: works for non-power-of-two in WebGL1 too
    return t;
  }
  function loadBackdrop() {
    if (!bgProg) return;
    var jobs = BGSCENES.map(function (sc) {
      return Promise.all([loadImage(IMG + sc.a), sc.b === sc.a ? null : loadImage(IMG + sc.b), loadImage(IMG + sc.d)]).then(function (r) {
        if (!r[0] || !r[2]) return null;
        var gb = r[1] || r[0];
        return { a: makeLinearTexture(r[0]), b: sc.b === sc.a ? null : makeLinearTexture(gb), d: makeLinearTexture(r[2]),
                 aspect: r[0].naturalWidth / r[0].naturalHeight, focus: sc.focus };
      });
    });
    Promise.all(jobs).then(function (list) {
      bgScenes = list.map(function (o) { if (o && !o.b) o.b = o.a; return o; });
      bgReady = bgScenes.every(function (o) { return !!o; });
      bgT0 = -1;
    });
  }
  var bgT0 = -1;

  function drawBackdrop(sceneIdx, mixV, alpha, t, travelLocal, mx, my, enter) {
    var sc = bgScenes[sceneIdx], B = bgProg;
    gl.useProgram(B.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    var l = B.aPos !== undefined ? B.aPos : (B.aPos = gl.getAttribLocation(B.p, 'aPos'));
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sc.a);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sc.b);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sc.d);
    gl.uniform1i(B.u.uA, 0); gl.uniform1i(B.u.uB, 1); gl.uniform1i(B.u.uD, 2);
    // camera: mouse + slow idle sway + a lateral truck as the scene scrolls by
    var ox = mx * 0.85 + Math.sin(t * 0.33) * 0.38 + (travelLocal - 0.5) * 1.1;
    var oy = my * 0.55 + Math.sin(t * 0.27 + 1.0) * 0.20;
    gl.uniform2f(B.u.uOff, ox, oy);
    gl.uniform1f(B.u.uStr, BG_STRENGTH);
    gl.uniform1f(B.u.uFocus, sc.focus);
    gl.uniform1f(B.u.uMix, mixV);
    gl.uniform1f(B.u.uZoom, 1.10 + travelLocal * 0.06 + (1 - enter) * 0.06);   // dolly in a touch while it plays
    gl.uniform1f(B.u.uAspect, aspect);
    gl.uniform1f(B.u.uImgAspect, sc.aspect);
    gl.uniform1f(B.u.uAlpha, alpha);
    gl.uniform1f(B.u.uWash, BG_WASH);
    gl.uniform3f(B.u.uFog, BG[0], BG[1], BG[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // ---------- state ----------
  var W = 1, H = 1, dpr = 1, aspect = 1, stageH = 1, headH = 78;
  var header = document.querySelector('.site-head');
  var sp = 0, spPrev = 0, vel = 0;        // smoothed scroll progress + velocity
  var tx = 0, ty = 0, mx = 0, my = 0;     // mouse target / smoothed
  var t = 0, last = 0, raf = 0, ready = false, visible = true, started = 0;
  var hudIdx = -1;

  function resize() {
    headH = header ? header.offsetHeight : 0;
    section.style.setProperty('--head-h', headH + 'px');   // header height changes at the mobile breakpoint
    var r = stage.getBoundingClientRect();
    stageH = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1.25 : 1.5);
    W = Math.max(2, Math.round(r.width * dpr));
    H = Math.max(2, Math.round(r.height * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    aspect = W / H;
    if (gl) sizeBgTarget(W, H);
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(e0, e1, v) { var k = clamp((v - e0) / (e1 - e0), 0, 1); return k * k * (3 - 2 * k); }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    if (!started) started = now;
    t = (now - started) / 1000;

    // scroll progress through the tall section
    var r = section.getBoundingClientRect();
    var span = Math.max(1, r.height - stageH);
    var p = clamp((headH - r.top) / span, 0, 1);
    spPrev = sp;
    sp += (p - sp) * (1 - Math.exp(-dt * 6));
    vel += (((sp - spPrev) / dt) - vel) * (1 - Math.exp(-dt * 8));

    mx += (tx - mx) * (1 - Math.exp(-dt * 3.2));
    my += (ty - my) * (1 - Math.exp(-dt * 3.2));

    var enter = 1 - Math.pow(1 - clamp(t / 2.6, 0, 1), 3);
    var travel = clamp(sp / HOLD, 0, 1);
    var spread = clamp(aspect / 1.6, 0.55, 1);

    var camZ = CAM_START + (CAM_END - CAM_START) * travel + (1 - enter) * 4.5;
    var camX = Math.sin(travel * Math.PI * 2) * 0.45 * spread + mx * 0.95 * spread + Math.sin(t * 0.33) * 0.22;
    var camY = Math.sin(travel * Math.PI) * 0.12 + my * 0.55 + Math.sin(t * 0.27 + 1.0) * 0.12;
    var yaw = mx * 0.05 + Math.sin(t * 0.33) * 0.008;
    var pitch = -my * 0.03;                                       // look slightly toward the point we drifted from
    var stretch = 1 / (1 + Math.min(Math.abs(vel) * 0.5, 0.22)); // gentle "warp" while scrolling fast
    var F = F_BASE * Math.min(1, aspect / 1.2) * stretch;

    gl.viewport(0, 0, W, H);
    gl.clearColor(BG[0], BG[1], BG[2], 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    var rot = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    var fogDen = 0.047;

    // city model, far behind everything else. Scroll orbits it and turns it from the existing
    // city into the green plan; the mouse swings and tilts it; the camera drifts past it slowly.
    // depth-parallax backdrop: the real model screenshots. Scroll walks through 3 scenes and
    // fades each from "existing" to the green plan.
    var useBg = bgReady && bgProg && bgFbo && blitProg;
    if (useBg) {
      var nS = bgScenes.length, f = travel * nS, si = Math.min(nS - 1, Math.floor(f)), bl = f - si;
      if (travel >= 1) { si = nS - 1; bl = 1; }
      var bgIn = clamp((t - 0.1) / 1.4, 0, 1);
      var greenMix = smooth(0.12, 0.62, bl);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bgFbo);
      gl.viewport(0, 0, bgW, bgH);
      gl.disable(gl.BLEND);
      drawBackdrop(si, greenMix, 1, t, bl, mx, my, enter);
      if (si < nS - 1 && bl > 0.86) {                      // cross-fade into the next scene
        var k = smooth(0.86, 1.0, bl);
        gl.enable(gl.BLEND);
        drawBackdrop(si + 1, 0, k, t, 0, mx, my, enter);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      var BP = blitProg;
      gl.useProgram(BP.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      var bl2 = BP.aPos !== undefined ? BP.aPos : (BP.aPos = gl.getAttribLocation(BP.p, 'aPos'));
      gl.enableVertexAttribArray(bl2);
      gl.vertexAttribPointer(bl2, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bgTex);
      gl.uniform1i(BP.u.uTex, 0); gl.uniform1f(BP.u.uAlpha, bgIn);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    if (cityProg && !useBg) {
      var cityScene = smooth(0.10, 0.78, travel);
      var cityYaw = -0.62 + travel * 1.75 + mx * 0.34 + Math.sin(t * 0.21) * 0.05;
      var cityTilt = 0.64 + my * 0.07 - travel * 0.05;
      var cityDist = 24.5 - travel * 5;
      var C = cityProg;
      gl.useProgram(C.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, cityBuf);
      for (var ci = 0; ci < cityLoc.length; ci++) {
        var al = cityLoc[ci];
        gl.enableVertexAttribArray(al.loc);
        gl.vertexAttribPointer(al.loc, al.n, gl.FLOAT, false, al.stride, al.off);
      }
      gl.uniform3f(C.u.uCam, camX, camY, camZ);
      gl.uniform4f(C.u.uRot, rot[0], rot[1], rot[2], rot[3]);
      gl.uniform1f(C.u.uF, F);
      gl.uniform1f(C.u.uAspect, aspect);
      gl.uniform3f(C.u.uMC, camX * 0.9, camY - 1.2, camZ - cityDist);
      gl.uniform1f(C.u.uMS, 1.0);
      gl.uniform2f(C.u.uMR, Math.cos(cityYaw), Math.sin(cityYaw));
      gl.uniform2f(C.u.uMT, Math.cos(cityTilt), Math.sin(cityTilt));
      gl.uniform1f(C.u.uScene, cityScene);
      gl.uniform1f(C.u.uT, t);
      gl.uniform3f(C.u.uFog, BG[0], BG[1], BG[2]);
      gl.uniform1f(C.u.uFogDen, 0.010);
      gl.uniform1f(C.u.uWash, 0.30);
      gl.uniform1f(C.u.uAlpha, enter);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.drawArrays(gl.TRIANGLES, 0, cityCount);
      gl.disable(gl.DEPTH_TEST);
      for (ci = 0; ci < cityLoc.length; ci++) gl.disableVertexAttribArray(cityLoc[ci].loc);
    }

    // quads
    var P = quadProg;
    gl.useProgram(P.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    var loc = P.aPos !== undefined ? P.aPos : (P.aPos = gl.getAttribLocation(P.p, 'aPos'));
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3f(P.u.uCam, camX, camY, camZ);
    gl.uniform4f(P.u.uRot, rot[0], rot[1], rot[2], rot[3]);
    gl.uniform1f(P.u.uF, F);
    gl.uniform1f(P.u.uAspect, aspect);
    gl.uniform3f(P.u.uFog, BG[0], BG[1], BG[2]);
    gl.uniform1f(P.u.uFogDen, fogDen);
    gl.uniform1i(P.u.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    for (var i = 0; i < planes.length; i++) {
      var q = planes[i];
      if (q.z > camZ + 0.4) continue;                              // behind the camera
      var a = smooth(0, 1, (t - 0.15 - q.delay) / 1.1);
      if (a <= 0.001) continue;
      var bob = Math.sin(t * 0.5 + q.seed) * 0.05;
      gl.bindTexture(gl.TEXTURE_2D, q.tex);
      gl.uniform3f(P.u.uPos, q.x * spread, q.y + bob, q.z);
      gl.uniform2f(P.u.uSize, q.w, q.h);
      gl.uniform1f(P.u.uYaw, q.yaw);
      gl.uniform1f(P.u.uRoll, q.roll);
      gl.uniform1f(P.u.uAlpha, a);
      gl.uniform2f(P.u.uNear, q.near[0], q.near[1]);
      gl.uniform2f(P.u.uFar, q.far[0], q.far[1]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // dust
    var D = dustProg;
    gl.useProgram(D.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf);
    var dl = D.aP !== undefined ? D.aP : (D.aP = gl.getAttribLocation(D.p, 'aP'));
    gl.enableVertexAttribArray(dl);
    gl.vertexAttribPointer(dl, 4, gl.FLOAT, false, 0, 0);
    gl.uniform3f(D.u.uCam, camX, camY, camZ);
    gl.uniform4f(D.u.uRot, rot[0], rot[1], rot[2], rot[3]);
    gl.uniform1f(D.u.uF, F);
    gl.uniform1f(D.u.uAspect, aspect);
    gl.uniform3f(D.u.uFog, BG[0], BG[1], BG[2]);
    gl.uniform1f(D.u.uFogDen, fogDen);
    gl.uniform1f(D.u.uT, t);
    gl.uniform1f(D.u.uPx, H * 0.5);
    gl.uniform1f(D.u.uAmp, enter);
    gl.drawArrays(gl.POINTS, 0, DUST_N);
    gl.disableVertexAttribArray(dl);

    updateHud(camZ, travel);
  }

  function updateHud(camZ, travel) {
    if (!hud.idx) return;
    var idx = 0;
    for (var i = 0; i < CAPS.length; i++) if (CAPS[i].z >= camZ - 1.6) idx = i;
    if (idx !== hudIdx) {
      hudIdx = idx;
      hud.idx.textContent = pad2(idx + 1);
      if (hud.cap) hud.cap.textContent = CAPS[idx] ? CAPS[idx].label : '';
    }
    if (hud.hint) hud.hint.style.opacity = travel < 0.03 ? 1 : 0;
    if (hud.ui) hud.ui.style.opacity = travel > 0.97 ? 0 : 1;
  }

  function start() { if (!raf && ready && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

  // ---------- events ----------
  window.addEventListener('pointermove', function (e) {
    tx = (e.clientX / window.innerWidth) * 2 - 1;
    ty = -((e.clientY / window.innerHeight) * 2 - 1);
  }, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (en) {
      visible = en[0].isIntersecting;
      visible ? start() : stop();
    }, { rootMargin: '100px' }).observe(section);
  }
  document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });

  // ---------- boot ----------
  resize();
  var fontsReady = (document.fonts && document.fonts.load)
    ? Promise.all([
        document.fonts.load('italic 100px "Instrument Serif"'),
        document.fonts.load('100px "Instrument Serif"')
      ]).catch(function () {})
    : Promise.resolve();
  var urls = IMAGES.map(function (i) { return IMG + i.src; }).concat([IMG + PORTRAIT.src]);

  loadBackdrop();
  Promise.all([fontsReady, Promise.all(urls.map(loadImage))]).then(function (res) {
    try { build(res[1]); } catch (err) { return abort(); }
    ready = true;
    section.classList.add('is-ready');
    start();
  });
})();
