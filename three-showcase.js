/* ============================================================
   FY3D · WebGL 3D 展柜  v2（three.js 0.186.1 程序化，零外部模型）
   ------------------------------------------------------------
   ① 汝瓷天青碗：LatheGeometry 旋转体 + 开片法线（四档）+ 天青三色
   ② 钧瓷窑变花浇：撇口长颈鼓腹圈足 + 肩部出流 + 程序化窑变釉
   ③ 唐三彩三足罐：罐身 + 三锥足 + 三彩流釉
   ④ 榫卯拆解：真燕尾榫（Shape 挤出）+ 木纹 + 分步拆装
   场景：PMREM 摄影棚环境光 + 聚光射灯 + 光池地台 + 展柜光柱
   全程离线：three.js 本地化，无 CDN、无 glTF 资源。
   ============================================================ */

var FY3D = {
  renderer: null, scene: null, camera: null, controls: null,
  rafId: null, disposables: [], modal: null,
  anims: [],
  env: null,
  resizeHandler: null,
  isMobile: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
};

/* 稳定随机（保证多次打开纹理一致） */
function f3dRnd(seed) {
  var s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ---------------- 公共：打开 / 关闭 ---------------- */

var F3D_TITLES = {
  bowl:    "汝瓷天青 · 3D 展柜",
  junci:   "钧瓷窑变 · 3D 展柜",
  sancai:  "唐三彩 · 3D 三足罐",
  mortise: "榫卯拆解 · 木作之智"
};
var F3D_BUILDERS = {
  bowl: buildBowlPanel, junci: buildJunciPanel,
  sancai: buildSancaiPanel, mortise: buildMortisePanel
};
var F3D_INITS = {
  bowl: initBowl, junci: initJunci,
  sancai: initSancai, mortise: initMortise
};

function open3DShowcase(type) {
  if (!window.THREE || !window.THREE.WebGLRenderer) {
    alert("当前浏览器不支持 WebGL，无法加载 3D 展柜。");
    return;
  }
  if (FY3D.modal) close3DShowcase();
  inject3DStyle();
  var title = F3D_TITLES[type] || F3D_TITLES.bowl;
  var body = (F3D_BUILDERS[type] || buildBowlPanel)();

  var ov = document.createElement("div");
  ov.id = "fy3d-modal";
  ov.setAttribute("role", "dialog");
  ov.setAttribute("aria-label", title);
  ov.innerHTML =
    '<div class="f3d-case">' +
      '<div class="f3d-head">' +
        '<span class="f3d-seal">3D</span>' +
        '<div class="f3d-tit">' +
          '<span class="f3d-title">' + title + '</span>' +
          '<span class="f3d-sub">数字化复原示意 · 非文物扫描</span>' +
        '</div>' +
        '<button class="f3d-x" type="button" aria-label="关闭">&#10005;</button>' +
      '</div>' +
      '<div class="f3d-body"><div class="f3d-canvas" id="f3d-canvas">' +
        '<div class="f3d-vig"></div>' +
      '</div>' + body + '</div>' +
      '<div class="f3d-foot"><span id="f3d-hud">拖拽旋转 · 滚轮缩放 · 双击复位</span>' +
        '<span class="f3d-fps" id="f3d-badge">WebGL</span></div>' +
    '</div>';
  document.body.appendChild(ov);
  FY3D.modal = ov;

  ov.addEventListener("click", function (e) {
    if (e.target === ov || e.target.closest(".f3d-x")) close3DShowcase();
  });
  document.addEventListener("keydown", f3dKey);
  requestAnimationFrame(function () { ov.classList.add("on"); });

  setTimeout(function () {
    (F3D_INITS[type] || initBowl)();
  }, 60);
}

function f3dKey(e) {
  if (e.key === "Escape" && FY3D.modal) close3DShowcase();
}

function close3DShowcase() {
  var ov = FY3D.modal;
  if (!ov) return;
  document.removeEventListener("keydown", f3dKey);
  if (FY3D.rafId) cancelAnimationFrame(FY3D.rafId);
  if (FY3D.resizeHandler) window.removeEventListener("resize", FY3D.resizeHandler);
  if (FY3D.controls) { try { FY3D.controls.dispose(); } catch (e) {} }
  FY3D.disposables.forEach(function (d) {
    try { if (d && d.dispose) d.dispose(); } catch (e) {}
  });
  FY3D.disposables = [];
  FY3D.anims = [];
  if (FY3D.renderer) {
    try {
      FY3D.renderer.dispose();
      if (FY3D.renderer.forceContextLoss) FY3D.renderer.forceContextLoss();
    } catch (e) {}
    var el = FY3D.renderer.domElement;
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
  FY3D.renderer = null; FY3D.scene = null; FY3D.camera = null;
  FY3D.controls = null; FY3D.env = null; FY3D.rafId = null;
  ov.classList.remove("on");
  setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 280);
  FY3D.modal = null;
}

/* ---------------- 环境贴图：程序化摄影棚 ---------------- */

function makeStudioEnv(renderer) {
  var THREE = window.THREE;
  var s = new THREE.Scene();
  var domeGeo = new THREE.SphereGeometry(12, 32, 20);
  var domeMat = new THREE.MeshBasicMaterial({ color: 0x1a1512, side: THREE.BackSide });
  s.add(new THREE.Mesh(domeGeo, domeMat));

  var softGeo = new THREE.PlaneGeometry(7, 5);
  var softMat = new THREE.MeshBasicMaterial({ color: 0xfff2d8, side: THREE.DoubleSide });
  var soft = new THREE.Mesh(softGeo, softMat);
  soft.position.set(0, 6.5, 0);
  soft.rotation.x = Math.PI / 2;
  s.add(soft);

  var b1g = new THREE.PlaneGeometry(6, 1.1);
  var b1m = new THREE.MeshBasicMaterial({ color: 0x9fc0e0, side: THREE.DoubleSide });
  var bar1 = new THREE.Mesh(b1g, b1m);
  bar1.position.set(-6, 2.2, 2);
  bar1.rotation.y = Math.PI / 2;
  s.add(bar1);

  var b2g = new THREE.PlaneGeometry(5, 0.9);
  var b2m = new THREE.MeshBasicMaterial({ color: 0xffcf92, side: THREE.DoubleSide });
  var bar2 = new THREE.Mesh(b2g, b2m);
  bar2.position.set(6, 2.6, -2);
  bar2.rotation.y = -Math.PI / 2;
  s.add(bar2);

  var b3g = new THREE.PlaneGeometry(4, 0.7);
  var b3m = new THREE.MeshBasicMaterial({ color: 0xbfae8c, side: THREE.DoubleSide });
  var bar3 = new THREE.Mesh(b3g, b3m);
  bar3.position.set(0, 0.6, 6);
  s.add(bar3);

  var pmrem = new THREE.PMREMGenerator(renderer);
  var rt = pmrem.fromScene(s, 0.035);
  pmrem.dispose();
  domeGeo.dispose(); domeMat.dispose();
  softGeo.dispose(); softMat.dispose();
  b1g.dispose(); b1m.dispose();
  b2g.dispose(); b2m.dispose();
  b3g.dispose(); b3m.dispose();
  return rt.texture;
}

/* 背景：纵向暗渐变 */
function makeBGTex() {
  var THREE = window.THREE;
  var cv = document.createElement("canvas");
  cv.width = 32; cv.height = 256;
  var g = cv.getContext("2d");
  var lg = g.createLinearGradient(0, 0, 0, 256);
  lg.addColorStop(0, "#171210");
  lg.addColorStop(0.45, "#0e0b09");
  lg.addColorStop(1, "#050404");
  g.fillStyle = lg;
  g.fillRect(0, 0, 32, 256);
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 光池（径向渐变） */
function makePoolTex() {
  var THREE = window.THREE;
  var S = 512;
  var cv = document.createElement("canvas");
  cv.width = cv.height = S;
  var g = cv.getContext("2d");
  var rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, "rgba(206,190,158,0.16)");
  rg.addColorStop(0.30, "rgba(168,150,116,0.07)");
  rg.addColorStop(0.62, "rgba(108,96,74,0.028)");
  rg.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------- 公共：渲染器 / 灯光 / 展台 ---------------- */

function f3dCommon(container) {
  var THREE = window.THREE;
  var w = container.clientWidth, h = container.clientHeight;
  var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  var bgTex = makeBGTex();
  scene.background = bgTex;
  scene.fog = new THREE.FogExp2(0x0d0b08, 0.042);
  FY3D.disposables.push(bgTex);

  var env = makeStudioEnv(renderer);
  scene.environment = env;
  FY3D.env = env;
  FY3D.disposables.push(env);

  var camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 100);
  camera.position.set(1.95, 1.35, 2.6);

  var spot = new THREE.SpotLight(0xffe9c8, 27, 16, Math.PI * 0.22, 0.7, 1.2);
  spot.position.set(1.1, 5.0, 1.8);
  spot.target.position.set(0, 0.4, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0007;
  spot.shadow.radius = 4;
  spot.shadow.camera.near = 1.2;
  spot.shadow.camera.far = 11;
  scene.add(spot, spot.target);

  var fill = new THREE.DirectionalLight(0x9db6ce, 0.45);
  fill.position.set(-3.6, 2.0, -2.4);
  scene.add(fill);

  var rim = new THREE.DirectionalLight(0xffc98a, 0.85);
  rim.position.set(-1.6, 1.4, -3.8);
  scene.add(rim);

  scene.add(new THREE.AmbientLight(0x3c3024, 1.25));

  var under = new THREE.PointLight(0x9a8664, 3.2, 4.5, 2);
  under.position.set(0, 0.35, 1.7);
  scene.add(under);

  var plinthMat = new THREE.MeshStandardMaterial({
    color: 0x1b1410, roughness: 0.72, metalness: 0.12, envMapIntensity: 0.55
  });
  var plinthGeo = new THREE.CylinderGeometry(1.06, 1.16, 0.15, 96);
  var plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -0.08;
  plinth.receiveShadow = true;
  scene.add(plinth);
  FY3D.disposables.push(plinthGeo, plinthMat);

  var ringMat = new THREE.MeshBasicMaterial({
    color: 0xd8b465, transparent: true, opacity: 0.5, side: THREE.DoubleSide
  });
  var ringGeo = new THREE.RingGeometry(1.045, 1.058, 128);
  var ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.001;
  scene.add(ring);
  FY3D.disposables.push(ringGeo, ringMat);

  var poolTex = makePoolTex();
  var poolGeo = new THREE.CircleGeometry(3.4, 64);
  var pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({
    map: poolTex, transparent: true, depthWrite: false, opacity: 0.7
  }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = -0.162;
  scene.add(pool);
  FY3D.disposables.push(poolGeo, pool.material, poolTex);

  var shadowGeo = new THREE.CircleGeometry(5.0, 64);
  var shadowPlane = new THREE.Mesh(shadowGeo, new THREE.ShadowMaterial({ opacity: 0.42 }));
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -0.161;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);
  FY3D.disposables.push(shadowGeo, shadowPlane.material);

  var beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe3b4, transparent: true, opacity: 0.05,
    side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false
  });
  var beamGeo = new THREE.ConeGeometry(1.46, 3.1, 64, 1, true);
  var beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = 1.46;
  scene.add(beam);
  FY3D.disposables.push(beamGeo, beamMat);

  var discGeo = new THREE.CircleGeometry(1.4, 64);
  var discMat = new THREE.MeshBasicMaterial({
    color: 0xfff0d0, transparent: true, opacity: 0.10,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  var spotDisc = new THREE.Mesh(discGeo, discMat);
  spotDisc.rotation.x = Math.PI / 2;
  spotDisc.position.y = 3.0;
  scene.add(spotDisc);
  FY3D.disposables.push(discGeo, discMat);

  FY3D.renderer = renderer;
  FY3D.scene = scene;
  FY3D.camera = camera;

  FY3D.resizeHandler = function () {
    var w2 = container.clientWidth, h2 = container.clientHeight;
    camera.aspect = w2 / h2;
    camera.updateProjectionMatrix();
    renderer.setSize(w2, h2);
  };
  window.addEventListener("resize", FY3D.resizeHandler);

  f3dLoop();
  return { renderer: renderer, scene: scene, camera: camera };
}

function f3dLoop() {
  FY3D.rafId = requestAnimationFrame(f3dLoop);
  if (FY3D.controls) FY3D.controls.update();
  for (var i = 0; i < FY3D.anims.length; i++) {
    try { FY3D.anims[i](); } catch (e) {}
  }
  if (FY3D.renderer && FY3D.scene && FY3D.camera) FY3D.renderer.render(FY3D.scene, FY3D.camera);
}

/* 相机平滑飞行 */
function f3dFlyTo(camera, controls, pos, tgt) {
  var THREE = window.THREE;
  var from = camera.position.clone();
  var fromT = controls.target.clone();
  var to = new THREE.Vector3(pos[0], pos[1], pos[2]);
  var toT = new THREE.Vector3(tgt[0], tgt[1], tgt[2]);
  var t = 0;
  var fn = function () {
    t += 0.055;
    if (t >= 1) t = 1;
    var e = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(from, to, e);
    controls.target.lerpVectors(fromT, toT, e);
    if (t >= 1) {
      var idx = FY3D.anims.indexOf(fn);
      if (idx >= 0) FY3D.anims.splice(idx, 1);
    }
  };
  FY3D.anims.push(fn);
}

/* 三个视角预设 */
function f3dBindViews(camera, controls) {
  var map = {
    front: [[0, 1.15, 4.3], [0, 0.62, 0]],
    iso:   [[2.3, 1.55, 3.1], [0, 0.55, 0]],
    top:   [[0.02, 5.2, 0.7], [0, 0.5, 0]]
  };
  var bs = document.querySelectorAll(".fp-views [data-v]");
  Array.prototype.forEach.call(bs, function (b) {
    b.addEventListener("click", function () {
      Array.prototype.forEach.call(bs, function (x) { x.classList.remove("on"); });
      b.classList.add("on");
      var v = map[b.getAttribute("data-v")];
      if (v) f3dFlyTo(camera, controls, v[0], v[1]);
    });
  });
}

/* ---------------- 纹理：钧瓷窑变釉 ---------------- */

function texJunGlaze() {
  var THREE = window.THREE;
  var S = 1024;
  var rnd = f3dRnd(20261222);
  var cv = document.createElement("canvas");
  cv.width = cv.height = S;
  var g = cv.getContext("2d");

  var lg = g.createLinearGradient(0, 0, 0, S);
  lg.addColorStop(0, "#A6C4DA");
  lg.addColorStop(0.16, "#88AECC");
  lg.addColorStop(0.44, "#6189AE");
  lg.addColorStop(0.72, "#4A6B8E");
  lg.addColorStop(1, "#3D5C7C");
  g.fillStyle = lg;
  g.fillRect(0, 0, S, S);

  /* 窑变：先铺大而淡的横向雾带（钧瓷铜红的流动感），再点小而浓的核心斑 */
  for (var i = 0; i < 7; i++) {
    var x = rnd() * S;
    var y = S * (0.20 + rnd() * 0.48);
    var r = 130 + rnd() * 150;
    var rg = g.createRadialGradient(x, y, r * 0.05, x, y, r);
    var hot = 0.15 + rnd() * 0.16;
    rg.addColorStop(0, "rgba(150,56,66," + hot.toFixed(2) + ")");
    rg.addColorStop(0.30, "rgba(126,52,78," + (hot * 0.80).toFixed(2) + ")");
    rg.addColorStop(0.60, "rgba(86,48,84," + (hot * 0.40).toFixed(2) + ")");
    rg.addColorStop(0.85, "rgba(58,42,68," + (hot * 0.12).toFixed(2) + ")");
    rg.addColorStop(1, "rgba(46,38,60,0)");
    g.fillStyle = rg;
    g.beginPath();
    g.arc(x, y, r, 0, 6.2832);
    g.fill();
  }
  for (var i2 = 0; i2 < 6; i2++) {
    var x2 = rnd() * S;
    var y2 = S * (0.24 + rnd() * 0.42);
    var r2 = 40 + rnd() * 55;
    var rg2 = g.createRadialGradient(x2, y2, r2 * 0.04, x2, y2, r2);
    var h2 = 0.26 + rnd() * 0.16;
    rg2.addColorStop(0, "rgba(164,52,52," + h2.toFixed(2) + ")");
    rg2.addColorStop(0.42, "rgba(138,50,70," + (h2 * 0.52).toFixed(2) + ")");
    rg2.addColorStop(1, "rgba(60,40,66,0)");
    g.fillStyle = rg2;
    g.beginPath();
    g.arc(x2, y2, r2, 0, 6.2832);
    g.fill();
  }

  g.lineCap = "round";
  for (var k = 0; k < 24; k++) {
    var px = rnd() * S, py = S * (0.14 + rnd() * 0.7);
    var ang = rnd() * 6.2832;
    g.beginPath();
    g.moveTo(px, py);
    var seg = 5 + Math.floor(rnd() * 5);
    for (var s2 = 0; s2 < seg; s2++) {
      ang += (rnd() - 0.5) * 1.5;
      px += Math.cos(ang) * (16 + rnd() * 34);
      py += Math.sin(ang) * (10 + rnd() * 22);
      g.lineTo(px, py);
    }
    g.strokeStyle = "rgba(58,40,36," + (0.10 + rnd() * 0.16).toFixed(2) + ")";
    g.lineWidth = 0.8 + rnd() * 1.6;
    g.stroke();
  }

  for (var j = 0; j < 9; j++) {
    var lx = rnd() * S;
    var ly = S * (0.2 + rnd() * 0.24);
    var lw = 3 + rnd() * 7;
    var lh = 40 + rnd() * 190;
    var lg2 = g.createLinearGradient(lx, ly, lx, ly + lh);
    lg2.addColorStop(0, "rgba(212,230,242,0.09)");
    lg2.addColorStop(0.6, "rgba(184,208,226,0.04)");
    lg2.addColorStop(1, "rgba(160,190,210,0)");
    g.fillStyle = lg2;
    g.beginPath();
    g.moveTo(lx, ly);
    g.quadraticCurveTo(lx + lw * 0.6, ly + lh * 0.5, lx + lw * 0.2, ly + lh);
    g.quadraticCurveTo(lx - lw * 0.4, ly + lh * 0.5, lx, ly);
    g.fill();
  }

  var rimG = g.createLinearGradient(0, 0, 0, S * 0.06);
  rimG.addColorStop(0, "rgba(228,238,244,0.55)");
  rimG.addColorStop(1, "rgba(228,238,244,0)");
  g.fillStyle = rimG;
  g.fillRect(0, 0, S, S * 0.06);

  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function texJunRough() {
  var THREE = window.THREE;
  var S = 512;
  var rnd = f3dRnd(778899);
  var cv = document.createElement("canvas");
  cv.width = cv.height = S;
  var g = cv.getContext("2d");
  g.fillStyle = "#4a4a4a";
  g.fillRect(0, 0, S, S);
  for (var i = 0; i < 320; i++) {
    var x = rnd() * S, y = rnd() * S;
    var r = 6 + rnd() * 34;
    var rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, "rgba(140,140,140,0.55)");
    rg.addColorStop(1, "rgba(140,140,140,0)");
    g.fillStyle = rg;
    g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
  }
  var tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* ---------------- 纹理：汝瓷开片 ---------------- */

function texRuCrack(level) {
  var THREE = window.THREE;
  var S = 1024;
  var rnd = f3dRnd(31415 + level * 977);
  var cv = document.createElement("canvas");
  cv.width = cv.height = S;
  var g = cv.getContext("2d");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, S, S);

  var n = [0, 300, 560, 900][level] || 0;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (var i = 0; i < n; i++) {
    var x = rnd() * S, y = rnd() * S;
    var ang = rnd() * 6.2832;
    g.beginPath();
    g.moveTo(x, y);
    var seg = 2 + Math.floor(rnd() * 3);
    for (var s = 0; s < seg; s++) {
      ang += (rnd() - 0.5) * 1.0;
      x += Math.cos(ang) * (11 + rnd() * 26);
      y += Math.sin(ang) * (11 + rnd() * 26);
      g.lineTo(x, y);
    }
    var dark = 0.30 + rnd() * 0.26;
    g.strokeStyle = "rgba(24,20,14," + dark.toFixed(2) + ")";
    g.lineWidth = level >= 3 ? 2.8 : 2.4;
    g.stroke();
  }
  if (level >= 2) {
    for (var k = 0; k < 14; k++) {
      var px = rnd() * S, py = rnd() * S, a2 = rnd() * 6.2832;
      g.beginPath(); g.moveTo(px, py);
      for (var t2 = 0; t2 < 4; t2++) {
        a2 += (rnd() - 0.5) * 0.8;
        px += Math.cos(a2) * (46 + rnd() * 62);
        py += Math.sin(a2) * (46 + rnd() * 62);
        g.lineTo(px, py);
      }
      g.strokeStyle = "rgba(24,20,14,0.50)";
      g.lineWidth = 3.4;
      g.stroke();
    }
  }
  var tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.4, 0.9);
  return tex;
}

/* ---------------- 纹理：唐三彩流釉 ---------------- */

function texSancaiGlaze() {
  var THREE = window.THREE;
  var S = 1024;
  var rnd = f3dRnd(606060);
  var cv = document.createElement("canvas");
  cv.width = cv.height = S;
  var g = cv.getContext("2d");

  var bg = g.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, "#E8DEC4");
  bg.addColorStop(0.5, "#DED2B6");
  bg.addColorStop(1, "#CFC09C");
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);

  var bands = [
    { y: 0.07, h: 0.20, c1: "#6B9370", c2: "#3D6144", a0: 0.15, a1: 1.0 },
    { y: 0.22, h: 0.15, c1: "#C49A46", c2: "#9C742E", a0: 1.0, a1: 0.1 },
    { y: 0.40, h: 0.14, c1: "#6E9878", c2: "#456A4E", a0: 0.0, a1: 1.0 },
    { y: 0.54, h: 0.34, c1: "#B4732F", c2: "#7E441A", a0: 0.9, a1: 0.85 }
  ];
  bands.forEach(function (b, bi) {
    var y0 = S * b.y;
    var hh = S * b.h;
    var ph = bi * 1.9;
    var lg = g.createLinearGradient(0, y0, 0, y0 + hh);
    lg.addColorStop(0, b.c1);
    lg.addColorStop(1, b.c2);

    var mask = g.createLinearGradient(0, 0, S, 0);
    mask.addColorStop(0, "rgba(0,0,0," + (b.a0 === undefined ? 1 : b.a0) + ")");
    mask.addColorStop(0.55, "rgba(0,0,0,1)");
    mask.addColorStop(1, "rgba(0,0,0," + (b.a1 === undefined ? 1 : b.a1) + ")");

    g.save();
    g.beginPath();
    g.moveTo(0, y0);
    for (var x = 0; x <= S; x += 6) {
      var wob = Math.sin(x * 0.017 + ph) * 26 + Math.sin(x * 0.051 + ph * 2) * 9;
      g.lineTo(x, y0 + wob);
    }
    for (var x2 = S; x2 >= 0; x2 -= 6) {
      var drip = Math.sin(x2 * 0.024 + ph) * 30 + Math.sin(x2 * 0.07 + ph) * 14 + (rnd() - 0.5) * 10;
      g.lineTo(x2, y0 + hh + drip);
    }
    g.closePath();
    g.clip();
    g.fillStyle = lg;
    g.fillRect(0, 0, S, S);
    g.fillStyle = mask;
    g.globalCompositeOperation = "destination-in";
    g.fillRect(0, 0, S, S);
    g.restore();
  });

  for (var i = 0; i < 260; i++) {
    var x3 = rnd() * S, y3 = rnd() * S;
    g.fillStyle = "rgba(255,255,255," + (0.04 + rnd() * 0.10).toFixed(2) + ")";
    g.beginPath(); g.arc(x3, y3, 1 + rnd() * 4, 0, 6.2832); g.fill();
  }
  for (var k = 0; k < 60; k++) {
    var x4 = rnd() * S, y4 = rnd() * S;
    g.fillStyle = "rgba(60,40,20," + (0.03 + rnd() * 0.07).toFixed(2) + ")";
    g.beginPath(); g.arc(x4, y4, 2 + rnd() * 9, 0, 6.2832); g.fill();
  }

  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

/* ---------------- 纹理：木纹 ---------------- */

function texWood(seed, base) {
  var THREE = window.THREE;
  var W = 512, H = 512;
  var rnd = f3dRnd(seed);
  var cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  var g = cv.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  for (var i = 0; i < 46; i++) {
    var x = rnd() * W;
    g.beginPath();
    for (var y = 0; y <= H; y += 6) {
      var xx = x + Math.sin(y * 0.013 + i) * (7 + rnd() * 5) + Math.sin(y * 0.05) * 1.6;
      if (y === 0) g.moveTo(xx, y); else g.lineTo(xx, y);
    }
    g.strokeStyle = "rgba(96,58,30," + (0.05 + rnd() * 0.14).toFixed(2) + ")";
    g.lineWidth = 0.7 + rnd() * 2.2;
    g.stroke();
  }
  for (var k = 0; k < 340; k++) {
    var px = rnd() * W, py = rnd() * H;
    g.strokeStyle = "rgba(74,42,20," + (0.05 + rnd() * 0.12).toFixed(2) + ")";
    g.lineWidth = 0.6 + rnd();
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(px + (rnd() - 0.5) * 26, py + 8 + rnd() * 26);
    g.stroke();
  }
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function texWoodEnd(seed, base) {
  var THREE = window.THREE;
  var W = 512, H = 512;
  var rnd = f3dRnd(seed + 31);
  var cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  var g = cv.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);

  var cx = W * (0.34 + rnd() * 0.30);
  var cy = H * (0.38 + rnd() * 0.24);
  for (var i = 0; i < 62; i++) {
    var r = 4 + i * (2.3 + rnd() * 0.7);
    g.beginPath();
    g.ellipse(cx + Math.sin(i * 0.41) * 4.5, cy + Math.cos(i * 0.57) * 3.2,
      r, r * (0.78 + rnd() * 0.10), i * 0.012, 0, Math.PI * 2);
    g.strokeStyle = "rgba(86,52,26," + (0.06 + rnd() * 0.13).toFixed(2) + ")";
    g.lineWidth = 0.9 + rnd() * 2.0;
    g.stroke();
  }
  for (var k = 0; k < 30; k++) {
    var a = rnd() * Math.PI * 2, r0 = 60 + rnd() * 90, r1 = r0 + 40 + rnd() * 120;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    g.strokeStyle = "rgba(70,42,20," + (0.04 + rnd() * 0.08).toFixed(2) + ")";
    g.lineWidth = 0.8 + rnd() * 1.6;
    g.stroke();
  }
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function texWoodRough(seed) {
  var THREE = window.THREE;
  var W = 512, H = 512;
  var rnd = f3dRnd(seed + 7);
  var cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  var g = cv.getContext("2d");
  g.fillStyle = "#9a9a9a";
  g.fillRect(0, 0, W, H);
  for (var i = 0; i < 70; i++) {
    var x = rnd() * W;
    g.beginPath();
    for (var y = 0; y <= H; y += 8) {
      var xx = x + Math.sin(y * 0.012 + i) * 8;
      if (y === 0) g.moveTo(xx, y); else g.lineTo(xx, y);
    }
    g.strokeStyle = "rgba(210,210,210," + (0.06 + rnd() * 0.16).toFixed(2) + ")";
    g.lineWidth = 1 + rnd() * 3;
    g.stroke();
  }
  var tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* ---------------- ① 汝瓷天青碗 ---------------- */

function buildBowlPanel() {
  return '<aside class="f3d-panel">' +
    '<div class="fp-sec">' +
      '<div class="fp-h">釉色</div>' +
      '<div class="fp-colors" id="f3d-colors">' +
        '<button class="fp-chip on" data-c="tianqing" style="--chip:#A8C5C8">天青</button>' +
        '<button class="fp-chip" data-c="fenqing" style="--chip:#B8C9B0">粉青</button>' +
        '<button class="fp-chip" data-c="yuebai" style="--chip:#D8DCD0">月白</button>' +
      '</div>' +
    '</div>' +
    '<div class="fp-sec">' +
      '<div class="fp-h">开片</div>' +
      '<div class="fp-tabs" id="f3d-crack">' +
        '<button class="fp-tab" data-l="0">无</button>' +
        '<button class="fp-tab on" data-l="1">细</button>' +
        '<button class="fp-tab" data-l="2">中</button>' +
        '<button class="fp-tab" data-l="3">密</button>' +
      '</div>' +
    '</div>' +
    '<div class="fp-sec">' +
      '<div class="fp-h">视角</div>' +
      '<div class="fp-views">' +
        '<button data-v="front">正视</button>' +
        '<button data-v="iso" class="on">侧 45°</button>' +
        '<button data-v="top">俯视</button>' +
      '</div>' +
    '</div>' +
    '<div class="fp-sec fp-sec-last">' +
      '<div class="fp-h">器物档案</div>' +
      '<dl class="fp-dl">' +
        '<dt>窑口</dt><dd>汝窑 · 宝丰清凉寺</dd>' +
        '<dt>釉色</dt><dd>天青 · 雨过天青</dd>' +
        '<dt>特征</dt><dd>蟹爪纹开片 · 香灰胎</dd>' +
        '<dt>器型</dt><dd>敞口深腹圈足碗</dd>' +
      '</dl>' +
      '<p class="fp-note">汝瓷为宋代五大名窑之首，釉色天青含蓄。开片本为烧成冷却时釉层与胎体收缩差产生的应力裂纹，后被视作审美特征。本器以 LatheGeometry 沿碗壁截面曲线旋转生成，开片为程序化法线纹理。</p>' +
    '</div>' +
  '</aside>';
}

var BOWL_GLAZES = {
  tianqing: { color: 0xA6CACE, name: "天青" },
  fenqing:  { color: 0xBECFBD, name: "粉青" },
  yuebai:   { color: 0xDCE1D7, name: "月白" }
};

function initBowl() {
  var THREE = window.THREE;
  var container = document.getElementById("f3d-canvas");
  var ctx = f3dCommon(container);
  var scene = ctx.scene, camera = ctx.camera;

  var pts = [
    [0.002, 0.000], [0.20, 0.000], [0.27, 0.008], [0.302, 0.022],
    [0.308, 0.052], [0.296, 0.086], [0.318, 0.108], [0.40, 0.155],
    [0.54, 0.245], [0.70, 0.355], [0.845, 0.465], [0.928, 0.542],
    [0.952, 0.572], [0.948, 0.586],
    [0.918, 0.578], [0.902, 0.550], [0.845, 0.462], [0.705, 0.350],
    [0.565, 0.242], [0.442, 0.162], [0.352, 0.116], [0.300, 0.092],
    [0.268, 0.072], [0.262, 0.038], [0.002, 0.030]
  ].map(function (p) { return new THREE.Vector2(p[0], p[1] * 1.22); });

  var geo = new THREE.LatheGeometry(pts, 128);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  (function () {
    geo.computeBoundingBox();
    var y0 = geo.boundingBox.min.y, y1 = geo.boundingBox.max.y;
    var pa = geo.attributes.position, ua = geo.attributes.uv;
    for (var i = 0; i < pa.count; i++) {
      ua.setY(i, (pa.getY(i) - y0) / (y1 - y0));
    }
    ua.needsUpdate = true;
  })();

  var crackTex = texRuCrack(1);
  crackTex.repeat.set(1.4, 0.9);
  var mat = new THREE.MeshPhysicalMaterial({
    color: BOWL_GLAZES.tianqing.color,
    roughness: 0.20,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.09,
    ior: 1.52,
    map: crackTex,
    bumpMap: crackTex,
    bumpScale: 0.012,
    envMapIntensity: 1.15,
    side: THREE.DoubleSide
  });

  var bowl = new THREE.Mesh(geo, mat);
  bowl.position.y = 0.02;
  bowl.castShadow = true;
  bowl.receiveShadow = true;
  scene.add(bowl);

  var bowlFill = new THREE.PointLight(0xFFF2DE, 2.6, 3.8, 2);
  bowlFill.position.set(1.55, 1.12, 1.35);
  scene.add(bowlFill);
  FY3D.disposables.push(geo, mat, crackTex);



  var controls = new THREE.OrbitControls(camera, FY3D.renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.target.set(0, 0.34, 0);
  controls.minDistance = 1.5;
  controls.maxDistance = 7;
  controls.maxPolarAngle = Math.PI * 0.86;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.8;
  FY3D.controls = controls;

  var home = { pos: camera.position.clone(), tgt: controls.target.clone() };

  var chips = document.querySelectorAll("#f3d-colors .fp-chip");
  Array.prototype.forEach.call(chips, function (c) {
    c.addEventListener("click", function () {
      Array.prototype.forEach.call(chips, function (x) { x.classList.remove("on"); });
      c.classList.add("on");
      var gz = BOWL_GLAZES[c.getAttribute("data-c")];
      mat.color.setHex(gz.color);
    });
  });

  var tabs = document.querySelectorAll("#f3d-crack .fp-tab");
  var crackCache = {};
  Array.prototype.forEach.call(tabs, function (t) {
    t.addEventListener("click", function () {
      Array.prototype.forEach.call(tabs, function (x) { x.classList.remove("on"); });
      t.classList.add("on");
      var lv = parseInt(t.getAttribute("data-l"), 10);
      if (!crackCache[lv]) crackCache[lv] = texRuCrack(lv);
      mat.map = lv === 0 ? null : crackCache[lv];
      mat.bumpMap = lv === 0 ? null : crackCache[lv];
      mat.bumpScale = [0, 0.008, 0.012, 0.017][lv];
      mat.needsUpdate = true;
    });
  });

  f3dBindViews(camera, controls);

  FY3D.renderer.domElement.addEventListener("dblclick", function () {
    f3dFlyTo(camera, controls, [home.pos.x, home.pos.y, home.pos.z], [home.tgt.x, home.tgt.y, home.tgt.z]);
  });
}

/* ---------------- ② 钧瓷窑变花浇 ---------------- */

function buildJunciPanel() {
  return '<aside class="f3d-panel">' +
    '<div class="fp-sec">' +
      '<div class="fp-h">釉色</div>' +
      '<div class="fp-colors" id="f3d-colors">' +
        '<button class="fp-chip on" data-c="tianlan" style="--chip:#7FA8C9">天蓝</button>' +
        '<button class="fp-chip" data-c="yuebai" style="--chip:#D8D2B8">月白</button>' +
        '<button class="fp-chip" data-c="meigui" style="--chip:#B85C7A">玫瑰紫</button>' +
      '</div>' +
    '</div>' +
    '<div class="fp-sec">' +
      '<div class="fp-h">视角</div>' +
      '<div class="fp-views">' +
        '<button data-v="front">正视</button>' +
        '<button data-v="iso" class="on">侧 45°</button>' +
        '<button data-v="top">俯视</button>' +
      '</div>' +
    '</div>' +
    '<div class="fp-sec fp-sec-last">' +
      '<div class="fp-h">器物档案</div>' +
      '<dl class="fp-dl">' +
        '<dt>窑口</dt><dd>钧窑 · 禹州神垕</dd>' +
        '<dt>釉色</dt><dd>天蓝底 · 铜红窑变</dd>' +
        '<dt>特征</dt><dd>蚯蚓走泥纹 · 釉泪垂流</dd>' +
        '<dt>器型</dt><dd>撇口长颈鼓腹 · 肩出短流</dd>' +
      '</dl>' +
      '<p class="fp-note">钧瓷入窑一色、出窑万彩。铜红釉在还原焰中随窑温流动晕散，形成不可复制的窑变斑与蚯蚓走泥纹，故有「钧不成对，窑变无双」。本器釉面为程序化生成的流动纹理，非照片贴图。</p>' +
    '</div>' +
  '</aside>';
}

var JUNCI_GLAZES = {
  tianlan: { color: 0xFFFFFF, name: "天蓝" },
  yuebai:  { color: 0xD8D2B8, name: "月白" },
  meigui:  { color: 0xC9869C, name: "玫瑰紫" }
};

function initJunci() {
  var THREE = window.THREE;
  var container = document.getElementById("f3d-canvas");
  var ctx = f3dCommon(container);
  var scene = ctx.scene, camera = ctx.camera;

  var outer = [
    [0.34, 0.00], [0.38, 0.02], [0.36, 0.07], [0.32, 0.12],
    [0.38, 0.18], [0.50, 0.30], [0.60, 0.44], [0.64, 0.56],
    [0.62, 0.68], [0.54, 0.80], [0.42, 0.90], [0.32, 0.99],
    [0.27, 1.06], [0.265, 1.14], [0.28, 1.22], [0.315, 1.29],
    [0.355, 1.335], [0.375, 1.352]
  ];
  var innerWall = [
    [0.345, 1.345], [0.295, 1.285], [0.238, 1.195], [0.208, 1.10],
    [0.20, 1.00], [0.24, 0.90], [0.32, 0.80], [0.40, 0.70],
    [0.44, 0.58], [0.42, 0.46], [0.34, 0.34], [0.26, 0.22],
    [0.24, 0.12], [0.28, 0.06], [0.32, 0.03]
  ];
  var pts = outer.concat(innerWall).map(function (p) {
    return new THREE.Vector2(p[0], p[1]);
  });

  var geo = new THREE.LatheGeometry(pts, 128);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  /* Lathe 默认 UV 按点索引均分，内外壁会错位；改按高度归一化，让釉色沿器高连续 */
  (function () {
    geo.computeBoundingBox();
    var y0 = geo.boundingBox.min.y, y1 = geo.boundingBox.max.y;
    var pa = geo.attributes.position, ua = geo.attributes.uv;
    for (var i = 0; i < pa.count; i++) {
      ua.setY(i, (pa.getY(i) - y0) / (y1 - y0));
    }
    ua.needsUpdate = true;
  })();

  var glazeTex = texJunGlaze();
  var roughTex = texJunRough();

  var mat = new THREE.MeshPhysicalMaterial({
    color: 0xFFFFFF,
    map: glazeTex,
    roughnessMap: roughTex,
    roughness: 0.44,
    metalness: 0.0,
    clearcoat: 0.82,
    clearcoatRoughness: 0.13,
    ior: 1.52,
    bumpMap: roughTex,
    bumpScale: 0.006,
    envMapIntensity: 1.15,
    side: THREE.DoubleSide
  });

  var vase = new THREE.Mesh(geo, mat);
  vase.position.y = 0.02;
  vase.castShadow = true;
  vase.receiveShadow = true;
  scene.add(vase);
  FY3D.disposables.push(geo, mat, glazeTex, roughTex);

  var curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.14, 0.78, 0),
    new THREE.Vector3(0.52, 0.96, 0),
    new THREE.Vector3(0.68, 1.05, 0),
    new THREE.Vector3(0.76, 1.14, 0)
  ]);
  var spoutGeo = new THREE.TubeGeometry(curve, 36, 0.072, 18, false);
  var spoutMat = new THREE.MeshPhysicalMaterial({
    color: 0x7E9FBC, roughness: 0.28,
    clearcoat: 0.95, clearcoatRoughness: 0.08, envMapIntensity: 1.2, side: THREE.DoubleSide
  });
  var spout = new THREE.Mesh(spoutGeo, spoutMat);
  spout.castShadow = true;
  scene.add(spout);
  FY3D.disposables.push(spoutGeo, spoutMat);

  var controls = new THREE.OrbitControls(camera, FY3D.renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.target.set(0, 0.66, 0);
  controls.minDistance = 1.5;
  controls.maxDistance = 7.5;
  controls.maxPolarAngle = Math.PI * 0.86;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.75;
  FY3D.controls = controls;

  var home = { pos: camera.position.clone(), tgt: controls.target.clone() };

  var chips = document.querySelectorAll("#f3d-colors .fp-chip");
  Array.prototype.forEach.call(chips, function (c) {
    c.addEventListener("click", function () {
      Array.prototype.forEach.call(chips, function (x) { x.classList.remove("on"); });
      c.classList.add("on");
      var gz = JUNCI_GLAZES[c.getAttribute("data-c")];
      mat.color.setHex(gz.color);
      spoutMat.color.setHex(gz.color);
    });
  });

  f3dBindViews(camera, controls);

  FY3D.renderer.domElement.addEventListener("dblclick", function () {
    f3dFlyTo(camera, controls, [home.pos.x, home.pos.y, home.pos.z], [home.tgt.x, home.tgt.y, home.tgt.z]);
  });
}

/* ---------------- ③ 唐三彩三足罐 ---------------- */

function buildSancaiPanel() {
  return '<aside class="f3d-panel">' +
    '<div class="fp-sec">' +
      '<div class="fp-h">釉色</div>' +
      '<div class="fp-colors" id="f3d-colors">' +
        '<button class="fp-chip on" data-c="huanglv" style="--chip:#C9A84C">黄绿</button>' +
        '<button class="fp-chip" data-c="green" style="--chip:#6B9E7A">翠绿</button>' +
        '<button class="fp-chip" data-c="bai" style="--chip:#E8DCC0">乳白</button>' +
      '</div>' +
    '</div>' +
    '<div class="fp-sec">' +
      '<div class="fp-h">视角</div>' +
      '<div class="fp-views">' +
        '<button data-v="front">正视</button>' +
        '<button data-v="iso" class="on">侧 45°</button>' +
        '<button data-v="top">俯视</button>' +
      '</div>' +
    '</div>' +
    '<div class="fp-sec fp-sec-last">' +
      '<div class="fp-h">器物档案</div>' +
      '<dl class="fp-dl">' +
        '<dt>窑口</dt><dd>巩义黄冶窑 · 洛阳</dd>' +
        '<dt>釉色</dt><dd>黄 · 绿 · 白 三彩</dd>' +
        '<dt>工艺</dt><dd>低温铅釉 · 二次烧成</dd>' +
        '<dt>器型</dt><dd>敛口鼓腹 · 三锥足</dd>' +
      '</dl>' +
      '<p class="fp-note">唐三彩是唐代低温铅釉陶器，以黄、绿、白为主色，釉层在烧成中流淌交融，形成蜡泪般的垂挂边缘。洛阳、巩义一带为主要窑址，多作明器随葬。</p>' +
    '</div>' +
  '</aside>';
}

var SANCAI_GLAZES = {
  huanglv: { color: 0xFFFFFF, name: "黄绿" },
  green:   { color: 0xBFD9C2, name: "翠绿" },
  bai:     { color: 0xF2E8D2, name: "乳白" }
};

function initSancai() {
  var THREE = window.THREE;
  var container = document.getElementById("f3d-canvas");
  var ctx = f3dCommon(container);
  var scene = ctx.scene, camera = ctx.camera;

  var pts = [
    [0.002, 0.220], [0.156, 0.230], [0.213, 0.256], [0.295, 0.338],
    [0.369, 0.463], [0.414, 0.617], [0.431, 0.758], [0.414, 0.886],
    [0.373, 0.988], [0.312, 1.065], [0.261, 1.116], [0.239, 1.149],
    [0.234, 1.170],
    [0.223, 1.157], [0.226, 1.116], [0.271, 1.070], [0.326, 0.996],
    [0.371, 0.886], [0.392, 0.758], [0.379, 0.617], [0.335, 0.491],
    [0.271, 0.386], [0.215, 0.330], [0.172, 0.297], [0.123, 0.281],
    [0.002, 0.278]
  ].map(function (p) { return new THREE.Vector2(p[0], p[1]); });

  var geo = new THREE.LatheGeometry(pts, 128);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  (function () {
    geo.computeBoundingBox();
    var y0 = geo.boundingBox.min.y, y1 = geo.boundingBox.max.y;
    var pa = geo.attributes.position, ua = geo.attributes.uv;
    for (var i = 0; i < pa.count; i++) {
      ua.setY(i, (pa.getY(i) - y0) / (y1 - y0));
    }
    ua.needsUpdate = true;
  })();

  var glazeTex = texSancaiGlaze();
  var mat = new THREE.MeshPhysicalMaterial({
    color: 0xFFFFFF,
    map: glazeTex,
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    ior: 1.48,
    envMapIntensity: 1.25,
    side: THREE.DoubleSide
  });

  var jar = new THREE.Mesh(geo, mat);
  jar.position.y = 0;
  jar.castShadow = true;
  jar.receiveShadow = true;
  scene.add(jar);
  FY3D.disposables.push(geo, mat, glazeTex);

  var footMat = new THREE.MeshPhysicalMaterial({
    color: 0x8a6a44, roughness: 0.7, metalness: 0.02, clearcoat: 0.2, envMapIntensity: 0.7
  });
  for (var i = 0; i < 3; i++) {
    var ang = i * Math.PI * 2 / 3 + Math.PI / 6;
    var fg = new THREE.CylinderGeometry(0.086, 0.062, 0.30, 24);
    var foot = new THREE.Mesh(fg, footMat);
    foot.position.set(Math.cos(ang) * 0.150, 0.150, Math.sin(ang) * 0.150);
    foot.rotation.z = Math.cos(ang) * 0.06;
    foot.rotation.x = -Math.sin(ang) * 0.06;
    foot.castShadow = true;
    scene.add(foot);
    FY3D.disposables.push(fg);
  }
  FY3D.disposables.push(footMat);

  var mouthLight = new THREE.PointLight(0xffd3a0, 2.2, 0.95, 2);
  mouthLight.position.set(0, 1.06, 0);
  scene.add(mouthLight);

  var caveGeo = new THREE.SphereGeometry(0.34, 32, 20);
  var caveMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.92, metalness: 0 });
  var cave = new THREE.Mesh(caveGeo, caveMat);
  cave.position.y = 0.95;
  cave.scale.y = 0.75;
  scene.add(cave);
  FY3D.disposables.push(caveGeo, caveMat);

  var controls = new THREE.OrbitControls(camera, FY3D.renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.target.set(0, 0.66, 0);
  controls.minDistance = 1.5;
  controls.maxDistance = 7.5;
  controls.maxPolarAngle = Math.PI * 0.86;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.75;
  FY3D.controls = controls;

  var home = { pos: camera.position.clone(), tgt: controls.target.clone() };

  var chips = document.querySelectorAll("#f3d-colors .fp-chip");
  Array.prototype.forEach.call(chips, function (c) {
    c.addEventListener("click", function () {
      Array.prototype.forEach.call(chips, function (x) { x.classList.remove("on"); });
      c.classList.add("on");
      var gz = SANCAI_GLAZES[c.getAttribute("data-c")];
      mat.color.setHex(gz.color);
    });
  });

  f3dBindViews(camera, controls);

  FY3D.renderer.domElement.addEventListener("dblclick", function () {
    f3dFlyTo(camera, controls, [home.pos.x, home.pos.y, home.pos.z], [home.tgt.x, home.tgt.y, home.tgt.z]);
  });
}

/* ExtrudeGeometry 的 UV 用世界坐标，长条板上会严重拉伸；按包围盒重算 */
function fixExtrudeUV(geo) {
  geo.computeBoundingBox();
  var bb = geo.boundingBox;
  var w = Math.max(0.001, bb.max.x - bb.min.x);
  var h = Math.max(0.001, bb.max.y - bb.min.y);
  var pa = geo.attributes.position, ua = geo.attributes.uv;
  for (var i = 0; i < pa.count; i++) {
    ua.setXY(i,
      (pa.getX(i) - bb.min.x) / w * 2.4,
      (pa.getY(i) - bb.min.y) / h * 1.1);
  }
  ua.needsUpdate = true;
}

/* ---------------- ④ 榫卯（真燕尾榫） ---------------- */

function buildMortisePanel() {
  return '<aside class="f3d-panel">' +
    '<div class="fp-sec">' +
      '<div class="fp-h">拆装</div>' +
      '<div class="fp-btns">' +
        '<button class="fp-btn" id="f3d-sep" type="button">拆&nbsp;开</button>' +
        '<button class="fp-btn fp-btn-ghost" id="f3d-reset" type="button">复&nbsp;位</button>' +
      '</div>' +
      '<div class="fp-slider"><input type="range" id="f3d-range" min="0" max="100" value="0"></div>' +
      '<div class="fp-steps" id="f3d-steps">' +
        '<span class="on">① 咬合</span><span>② 拔榫</span><span>③ 分离</span>' +
      '</div>' +
    '</div>' +
    '<div class="fp-sec">' +
      '<div class="fp-h">视角</div>' +
      '<div class="fp-views">' +
        '<button data-v="front">正视</button>' +
        '<button data-v="iso" class="on">侧 45°</button>' +
        '<button data-v="top">俯视</button>' +
      '</div>' +
    '</div>' +
    '<div class="fp-sec fp-sec-last">' +
      '<div class="fp-h">结构档案</div>' +
      '<dl class="fp-dl">' +
        '<dt>榫型</dt><dd>燕尾榫 · 明榫</dd>' +
        '<dt>受力</dt><dd>端宽根窄 · 抗拉脱</dd>' +
        '<dt>用材</dt><dd>硬木 · 顺纹受力</dd>' +
        '<dt>非遗</dt><dd>中国传统木作技艺</dd>' +
      '</dl>' +
      '<p class="fp-note">榫卯不用一钉一铆，以木件凹凸咬合。燕尾榫的榫头端部宽于根部，形成倒钩，受力越大咬合越紧，多用于抽屉、箱柜的转角。</p>' +
    '</div>' +
  '</aside>';
}

function initMortise() {
  var THREE = window.THREE;
  var container = document.getElementById("f3d-canvas");
  var ctx = f3dCommon(container);
  var scene = ctx.scene, camera = ctx.camera;
  camera.position.set(0.50, 2.40, 2.54);

  var woodMapA = texWood(1234, "#b89468");
  var woodMapB = texWood(5678, "#8a6440");
  var roughA = texWoodRough(1234);
  var roughB = texWoodRough(5678);

  var matA = new THREE.MeshPhysicalMaterial({
    color: 0xBFA07A, map: woodMapA, roughnessMap: roughA, roughness: 0.78,
    metalness: 0.0, clearcoat: 0.03, clearcoatRoughness: 0.6, envMapIntensity: 0.7
  });
  var matAEnd = new THREE.MeshPhysicalMaterial({
    color: 0x9C7A52, map: woodMapA, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.40
  });
  var matBEnd = new THREE.MeshPhysicalMaterial({
    color: 0xA57C52, map: woodMapB, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.32
  });

  var matB = new THREE.MeshPhysicalMaterial({
    color: 0xC49A6E, map: woodMapB, roughnessMap: roughB, roughness: 0.80,
    metalness: 0.0, clearcoat: 0.03, clearcoatRoughness: 0.6, envMapIntensity: 0.32
  });

  var H = 0.42;   /* 板高 */
  var D = 0.66;   /* 板宽 */
  var TL = 0.26;  /* 榫长 */
  var TW1 = 0.24; /* 榫根宽 */
  var TW2 = 0.40; /* 榫端宽，端宽根窄即倒钩 */
  var WA = 0.62;
  var WB = 0.62;

  var BEV = { bevelEnabled: true, bevelThickness: 0.010, bevelSize: 0.010, bevelSegments: 3, curveSegments: 1 };

  /* shape 画在「板长 × 板宽」平面，厚度由 extrude 给，旋转后才是「长 × 高 × 宽」的板材 */
  var sa = new THREE.Shape();
  sa.moveTo(-WA, -D / 2);
  sa.lineTo(0, -D / 2);
  sa.lineTo(0, -TW1 / 2);
  sa.lineTo(TL, -TW2 / 2);
  sa.lineTo(TL, TW2 / 2);
  sa.lineTo(0, TW1 / 2);
  sa.lineTo(0, D / 2);
  sa.lineTo(-WA, D / 2);
  sa.closePath();

  var geoA = new THREE.ExtrudeGeometry(sa, Object.assign({ depth: H }, BEV));
  geoA.translate(0, 0, -H / 2);
  geoA.rotateX(-Math.PI / 2);
  fixExtrudeUV(geoA);
  var boardA = new THREE.Mesh(geoA, [matA, matAEnd]);
  boardA.castShadow = boardA.receiveShadow = true;
  FY3D.disposables.push(geoA, matA, matAEnd, woodMapA, roughA);

  var sb = new THREE.Shape();
  sb.moveTo(0, -D / 2);
  sb.lineTo(WB, -D / 2);
  sb.lineTo(WB, D / 2);
  sb.lineTo(0, D / 2);
  sb.lineTo(0, TW1 / 2);
  sb.lineTo(TL, TW2 / 2);
  sb.lineTo(TL, -TW2 / 2);
  sb.lineTo(0, -TW1 / 2);
  sb.closePath();

  var geoB = new THREE.ExtrudeGeometry(sb, Object.assign({ depth: H }, BEV));
  geoB.translate(0, 0, -H / 2);
  geoB.rotateX(-Math.PI / 2);
  fixExtrudeUV(geoB);
  var boardB = new THREE.Mesh(geoB, [matB, matBEnd]);
  boardB.castShadow = boardB.receiveShadow = true;
  FY3D.disposables.push(geoB, matB, matBEnd, woodMapB, roughB);

  /* 榫型棱线：俯视在板面勾出燕尾梯形 */
  function f3dSeg(a, b, tgt) {
    var g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(a[0], a[1], a[2]),
      new THREE.Vector3(b[0], b[1], b[2])
    ]);
    var m = new THREE.LineBasicMaterial({
      color: 0xFFF6E4, transparent: true, opacity: 0.72, depthWrite: false
    });
    FY3D.disposables.push(g, m);
    tgt.add(new THREE.Line(g, m));
  }

  function f3dDovetail(tgt) {
    var yt = H / 2 + 0.020;
    f3dSeg([0, yt, -TW1 / 2], [TL, yt, -TW2 / 2], tgt);
    f3dSeg([TL, yt, -TW2 / 2], [TL, yt, TW2 / 2], tgt);
    f3dSeg([TL, yt, TW2 / 2], [0, yt, TW1 / 2], tgt);
  }

  /* 结构已由「端面暗一档 + 倒角高光」表达，白描线反而添噪，故不启用 */
  void f3dDovetail;

  var joined = new THREE.Group();
  joined.add(boardA);
  joined.add(boardB);
  joined.position.set(-(WB - WA) / 2, 0.075 + H / 2, 0);
  joined.rotation.y = -0.30;
  scene.add(joined);

  /* 构件标注 */
  function f3dTag(text) {
    var c = document.createElement("canvas");
    c.width = 512; c.height = 128;
    var g = c.getContext("2d");
    var r = 20;
    g.beginPath();
    g.moveTo(r + 4, 8);
    g.lineTo(512 - r - 4, 8);
    g.quadraticCurveTo(508, 8, 508, 8 + r);
    g.lineTo(508, 120 - r);
    g.quadraticCurveTo(508, 120, 508 - r, 120);
    g.lineTo(r + 4, 120);
    g.quadraticCurveTo(4, 120, 4, 120 - r);
    g.lineTo(4, 8 + r);
    g.quadraticCurveTo(4, 8, r + 4, 8);
    g.closePath();
    g.shadowColor = "rgba(255,214,150,0.55)";
    g.shadowBlur = 10;
    g.fillStyle = "rgba(26,19,10,0.76)";
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = "rgba(226,183,108,0.55)";
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = "#F1D8AC";
    g.font = "500 52px 'Songti SC','SimSun',serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 256, 66);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    var m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false });
    var sp = new THREE.Sprite(m);
    sp.scale.set(0.34, 0.085, 1);
    FY3D.disposables.push(t, m);
    return sp;
  }

  var tagTenon = f3dTag("榫头 · 端宽根窄");
  tagTenon.position.set(TL * 1.15, H * 0.5 + 0.20, D * 0.30);
  boardA.add(tagTenon);

  var tagSlot = f3dTag("榫槽 · 同形收口");
  tagSlot.position.set(TL * 1.55, H * 0.5 + 0.17, D * 0.30);
  boardB.add(tagSlot);

  /* 咬合缝：装配态可见的细线 */
  var seamGeo = new THREE.BoxGeometry(0.005, H, D * 0.96);
  var seamMat = new THREE.MeshBasicMaterial({ color: 0x4a3018, transparent: true, opacity: 0.5 });
  var seam = new THREE.Mesh(seamGeo, seamMat);
  joined.add(seam);
  FY3D.disposables.push(seamGeo, seamMat);

  var controls = new THREE.OrbitControls(camera, FY3D.renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.target.set(-0.08, 0.33, 0);
  controls.minDistance = 1.1;
  controls.maxDistance = 9;
  controls.maxPolarAngle = Math.PI * 0.86;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.65;
  FY3D.controls = controls;

  var sep = { cur: 0.4, target: 0.4 };
  var MAXD = 0.58;
  var gGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0)
  ]);
  var gMat = new THREE.LineDashedMaterial({
    color: 0xE2B76C, dashSize: 0.045, gapSize: 0.035,
    transparent: true, opacity: 0.0
  });
  var guide = new THREE.Line(gGeo, gMat);
  guide.computeLineDistances();
  guide.visible = false;
  scene.add(guide);

  var mKey = new THREE.DirectionalLight(0xFFEACD, 1.05);
  mKey.position.set(-2.7, 2.0, 2.3);
  scene.add(mKey);
  var mRim = new THREE.DirectionalLight(0xBCCDE4, 1.15);
  mRim.position.set(2.9, 1.3, -1.7);
  scene.add(mRim);
  var mFill = new THREE.DirectionalLight(0xFFEFD8, 1.0);
  mFill.position.set(1.1, 3.1, 2.2);
  scene.add(mFill);
  var mEdge = new THREE.DirectionalLight(0xFFDCA8, 1.15);
  mEdge.position.set(-2.6, 1.5, 1.4);
  scene.add(mEdge);
  var mRim2 = new THREE.DirectionalLight(0xA8C4DC, 0.70);
  mRim2.position.set(0.6, 0.55, -3.4);
  scene.add(mRim2);

  FY3D.anims.push(function () {
    sep.cur += (sep.target - sep.cur) * 0.10;
    var d = sep.cur * MAXD;
    boardA.position.x = -d;
    boardB.position.x = d * 0.22;
    seam.visible = false;
    boardA.position.y = 0;

    var gx0 = boardA.position.x + TL;
    var gx1 = boardB.position.x;
    guide.position.set(gx0, H + 0.13 + boardA.position.y, 0);
    guide.scale.x = Math.max(0.004, gx1 - gx0);
    gMat.opacity = 0;
  });

  var range = document.getElementById("f3d-range");
  range.value = 40;
  var steps = document.querySelectorAll("#f3d-steps span");
  var setStep = function (v) {
    var idx = v < 0.12 ? 0 : (v < 0.82 ? 1 : 2);
    Array.prototype.forEach.call(steps, function (s, i) {
      s.className = i === idx ? "on" : "";
    });
  };
  range.addEventListener("input", function () {
    sep.target = range.value / 100;
    setStep(sep.target);
    document.getElementById("f3d-sep").innerHTML = sep.target > 0.95 ? "已拆开" : "拆&nbsp;开";
  });
  document.getElementById("f3d-sep").addEventListener("click", function () {
    sep.target = 1; range.value = 100; setStep(1);
    this.innerHTML = "已拆开";
  });
  document.getElementById("f3d-reset").addEventListener("click", function () {
    sep.target = 0; range.value = 0; setStep(0);
    document.getElementById("f3d-sep").innerHTML = "拆&nbsp;开";
  });
  setStep(0.4);

  f3dBindViews(camera, controls);

  FY3D.renderer.domElement.addEventListener("dblclick", function () {
    f3dFlyTo(camera, controls, [0.50, 2.40, 2.54], [-0.08, 0.33, 0]);
  });
}

/* ---------------- 样式 ---------------- */

function inject3DStyle() {
  if (document.getElementById("f3d-style")) return;
  var st = document.createElement("style");
  st.id = "f3d-style";
  st.textContent =
    "#fy3d-modal{position:fixed;inset:0;z-index:3200;display:flex;align-items:center;justify-content:center;" +
    "background:rgba(8,6,4,.88);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;transition:opacity .26s}" +
    "#fy3d-modal.on{opacity:1}" +
    ".f3d-case{width:min(1180px,95vw);height:min(760px,92vh);background:linear-gradient(162deg,#1e1710,#191310 58%,#120d0a);" +
    "border:1px solid rgba(208,178,112,.34);border-radius:16px;box-shadow:0 30px 90px rgba(0,0,0,.72),0 0 0 1px rgba(0,0,0,.4);" +
    "display:flex;flex-direction:column;overflow:hidden;transform:translateY(14px) scale(.99);transition:transform .26s}" +
    "#fy3d-modal.on .f3d-case{transform:none}" +
    ".f3d-head{display:flex;align-items:center;gap:13px;padding:13px 20px 13px 18px;border-bottom:1px solid rgba(208,178,112,.16)}" +
    ".f3d-seal{flex:none;width:32px;height:32px;border-radius:5px;background:linear-gradient(145deg,#c2341d,#8f1d10);" +
    "color:#f7ecd8;font:700 13px/32px 'Noto Serif SC',serif;text-align:center;letter-spacing:.06em;" +
    "box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}" +
    ".f3d-tit{display:flex;flex-direction:column;gap:3px;min-width:0}" +
    ".f3d-title{font:700 clamp(15px,1.9vw,20px)/1.15 'Noto Serif SC',serif;color:#f2e6c8;letter-spacing:.1em}" +
    ".f3d-sub{font:400 10px/1 'Noto Sans SC',sans-serif;color:rgba(196,178,140,.55);letter-spacing:.16em}" +
    ".f3d-x{margin-left:auto;width:30px;height:30px;border-radius:50%;border:1px solid rgba(208,178,112,.32);" +
    "background:rgba(255,255,255,.03);color:#d8c8a8;font-size:15px;line-height:28px;cursor:pointer;transition:.2s}" +
    ".f3d-x:hover{background:rgba(194,52,29,.8);border-color:transparent;color:#fff}" +
    ".f3d-body{flex:1;min-height:0;display:flex}" +
    ".f3d-canvas{flex:1;min-width:0;position:relative;background:#0c0a08}" +
    ".f3d-canvas canvas{display:block;width:100%;height:100%}" +
    ".f3d-vig{position:absolute;inset:0;pointer-events:none;" +
    "background:radial-gradient(ellipse at 50% 44%,rgba(0,0,0,0) 46%,rgba(0,0,0,.26) 80%,rgba(0,0,0,.52) 100%)}" +
    ".f3d-foot{display:flex;align-items:center;justify-content:space-between;padding:8px 20px;" +
    "border-top:1px solid rgba(208,178,112,.13);font:400 10.5px/1 'Noto Sans SC',sans-serif;" +
    "color:rgba(180,164,132,.62);letter-spacing:.08em}" +
    ".f3d-fps{color:rgba(232,201,106,.7);letter-spacing:.16em}" +
    ".f3d-panel{flex:none;width:300px;padding:0;overflow-y:auto;" +
    "border-left:1px solid rgba(208,178,112,.14);background:linear-gradient(180deg,rgba(24,18,13,.9),rgba(16,12,9,.92))}" +
    ".fp-sec{padding:15px 18px;border-bottom:1px solid rgba(208,178,112,.10)}" +
    ".fp-sec-last{border-bottom:0}" +
    ".fp-h{font:600 10px/1 'Noto Sans SC',sans-serif;color:rgba(196,172,120,.72);" +
    "letter-spacing:.26em;margin-bottom:10px}" +
    ".fp-colors{display:flex;gap:6px}" +
    ".fp-chip{flex:1;padding:8px 0;border-radius:6px;border:1px solid rgba(208,178,112,.22);" +
    "background:rgba(255,255,255,.03);color:#c2b59a;font:400 12px/1 'Noto Sans SC',sans-serif;cursor:pointer;transition:.18s}" +
    ".fp-chip::before{content:'';display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--chip);" +
    "margin-right:5px;vertical-align:middle;box-shadow:0 0 0 1px rgba(0,0,0,.35)}" +
    ".fp-chip:hover{border-color:rgba(232,201,106,.6)}" +
    ".fp-chip.on{background:rgba(232,201,106,.14);border-color:rgba(232,201,106,.85);color:#f3e8cb}" +
    ".fp-tabs{display:flex;gap:4px;background:rgba(0,0,0,.28);border-radius:6px;padding:3px}" +
    ".fp-tab{flex:1;padding:6px 0;border:0;border-radius:4px;background:transparent;color:#9e927a;" +
    "font:400 11.5px/1 'Noto Sans SC',sans-serif;cursor:pointer;transition:.16s}" +
    ".fp-tab.on{background:rgba(232,201,106,.18);color:#f2e2ba}" +
    ".fp-views{display:flex;gap:4px}" +
    ".fp-views button{flex:1;padding:7px 0;border-radius:5px;border:1px solid rgba(208,178,112,.2);" +
    "background:transparent;color:#a99c82;font:400 11.5px/1 'Noto Sans SC',sans-serif;cursor:pointer;transition:.16s}" +
    ".fp-views button:hover{border-color:rgba(232,201,106,.55);color:#e2d3ae}" +
    ".fp-views button.on{background:rgba(232,201,106,.14);border-color:rgba(232,201,106,.7);color:#f2e2ba}" +
    ".fp-dl{margin:0;display:grid;grid-template-columns:56px 1fr;gap:5px 10px;font-size:11.5px}" +
    ".fp-dl dt{color:rgba(160,146,120,.72);font-weight:400}" +
    ".fp-dl dd{margin:0;color:#d8c8a6;text-align:right;letter-spacing:.02em}" +
    ".fp-note{margin:11px 0 0;padding-top:10px;border-top:1px dashed rgba(208,178,112,.16);" +
    "font:400 11px/1.78 'Noto Sans SC',sans-serif;color:#94876c}" +
    ".fp-btns{display:flex;gap:8px;margin-bottom:10px}" +
    ".fp-btn{flex:1;padding:9px 0;border-radius:6px;border:1px solid rgba(194,52,29,.6);" +
    "background:linear-gradient(145deg,rgba(194,52,29,.9),rgba(143,29,16,.94));color:#f7ecd8;" +
    "font:600 12.5px/1 'Noto Serif SC',serif;letter-spacing:.18em;cursor:pointer;transition:.2s}" +
    ".fp-btn:hover{filter:brightness(1.16)}" +
    ".fp-btn-ghost{background:transparent;color:#c0b092;border-color:rgba(208,178,112,.3)}" +
    ".fp-btn-ghost:hover{background:rgba(255,255,255,.05);filter:none}" +
    ".fp-slider{margin:0 0 10px}" +
    ".fp-slider input{width:100%;accent-color:#e8c96a;height:2px}" +
    ".fp-steps{display:flex;gap:4px;font:400 10px/1 'Noto Sans SC',sans-serif;color:#6f6452}" +
    ".fp-steps span{flex:1;text-align:center;padding:5px 0;border-radius:4px;background:rgba(255,255,255,.02)}" +
    ".fp-steps span.on{color:#f0dfb4;background:rgba(232,201,106,.12)}" +
    "@media(max-width:820px){.f3d-case{height:94vh}.f3d-body{flex-direction:column}" +
    ".f3d-panel{width:auto;flex:none;max-height:44%;border-left:0;border-top:1px solid rgba(208,178,112,.16)}}";
  document.head.appendChild(st);
}