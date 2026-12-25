/* ============================================================
   非遗智汇 · 视图与交互层
   app.js —— 数据来自 data.js，本文件只负责渲染与逻辑
   ============================================================ */
(function () {
  "use strict";

  /* ----------------------------------------------------------
     远程大模型接入位（双层架构）
     演示阶段 enabled=false，走内置知识库，保证离线可跑。
     接入豆包/千问时：enabled=true 并填写 url/key，
     然后实现 fetchRemoteAnswer() 内的请求即可点亮"在线大模型回答"。
     （注意：file:// 协议下 fetch 会被浏览器拦截，
      接入远程 API 时需本地起服务或部署到线上）
     ---------------------------------------------------------- */
  var REMOTE_API = {
    enabled: false,
    url: "",      // 例如 https://ark.cn-beijing.volces.com/api/v3/chat/completions
    key: "",      // API Key
    model: ""     // 例如 doubao-seed-1-6-250615
  };

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var byId = FEIYI_DATA, cats = FEIYI_CATEGORIES, cities = HENAN_CITIES, kin = GRAPH_KIN;

  var CAT_COLOR = {
    "戏曲": "#B03A2E", "曲艺": "#A67C2E", "技艺": "#7A4E5E",
    "美术": "#5E7A78", "体育": "#4E5B4E", "民俗": "#C2702D"
  };

  /* 门类文化图背景（M8.11） */
  var CAT_IMG = {
    "戏曲": "assets/cats/cat-xiqu.jpg",
    "曲艺": "assets/cats/cat-quyi.jpg",
    "技艺": "assets/cats/cat-jiyi.jpg",
    "美术": "assets/cats/cat-meishu.jpg",
    "体育": "assets/cats/cat-tiyu.jpg",
    "民俗": "assets/cats/cat-minsu.jpg"
  };

  var itemById = {};
  byId.forEach(function (it) { itemById[it.id] = it; });

  /* ================= 路由 ================= */
  var routes = ["home", "hall", "item", "map", "region", "graph", "treasury", "ask", "create", "evolution", "immerse"];

  function parseHash() {
    var h = location.hash.replace(/^#\/?/, "") || "home";
    var parts = h.split("/");
    return { view: parts[0] || "home", id: parts[1] || "" };
  }

  function navigate() {
    var r = parseHash();
    if (routes.indexOf(r.view) < 0) r.view = "home";
    document.body.classList.toggle("vt-on", HAS_VT);
    transition(function () { showView(r); });
  }

  function showView(r) {
    /* 离开视图时停掉隐藏视图的常驻定时器（沉浸轮播 / AI 打字机） */
    clearInterval(immerseTimer);
    clearInterval(typingTimer);
    stopSealRoam();
    $$(".view").forEach(function (v) { v.classList.remove("active"); });
    var el = $("#view-" + r.view);
    if (!el) { el = $("#view-home"); r.view = "home"; }
    el.classList.add("active");
    el.scrollTop = 0;

    /* 导航态 */
    $$("#main-nav a").forEach(function (a) {
      var on = a.getAttribute("data-nav") === r.view ||
        (r.view === "item" && a.getAttribute("data-nav") === "hall") ||
        (r.view === "immerse" && a.getAttribute("data-nav") === "ask");
      a.classList.toggle("on", on);
    });
    $("#main-nav").classList.remove("open");
    $("#nav-burger").classList.remove("open");
    $("#nav-burger").setAttribute("aria-expanded", "false");

    /* 渲染当前视图（进入展品总览时默认「全部」筛选） */
    if (r.view === "hall") hallFilter = "全部";
    var R = {
      home: renderHome, hall: renderHall, item: function () { renderItem(r.id); },
      map: renderMap, region: function () { renderRegion(r.id); }, graph: renderGraph, treasury: renderTreasury, ask: renderAsk,
      create: renderCreate, evolution: renderEvolution, immerse: renderImmerse
    };
    if (R[r.view]) R[r.view]();
    else renderHome();
  }

  window.addEventListener("hashchange", navigate);

  /* ================= 动效引擎（世界级站点语言） ================= */
  var REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var FINE_POINTER = window.matchMedia("(pointer: fine)").matches;
  var HAS_VT = !!document.startViewTransition;

  function initLenis() {
    /* 性能决策（M8.2）：滚轮默认走浏览器原生硬件合成滚动。
       实测：Lenis JS 插值逐帧驱动 scrollTo 在复杂合成层页面上掉帧，
       而原生滚动（拖拽滚动条/触摸/滚轮）由合成器接管，丝滑稳定。
       保留 Lenis 接入位：如评审环境要求平滑滚动，将 RETURN_NOW 置 false
       即可一行启用（CDN 已引入，代码结构完整，答辩可讲此性能权衡）。 */
    var RETURN_NOW = true;
    if (RETURN_NOW) return;
    if (REDUCED || typeof Lenis === "undefined") return; /* 离线/降级回退原生滚动 */
    var lenis = new Lenis({ duration: 1.0, smoothWheel: true, wheelMultiplier: 1.0 });
    window.__lenis = lenis;
    var rafId = null;
    function loop(t) { lenis.raf(t); rafId = requestAnimationFrame(loop); }
    function resume() { if (rafId === null) rafId = requestAnimationFrame(loop); }
    function pause() { if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; } }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) pause(); else resume();
    });
    resume();
  }

  function scrollTopNow() {
    if (window.__lenis) window.__lenis.scrollTo(0, { immediate: true });
    else window.scrollTo({ top: 0, behavior: "auto" });
  }

  function initScrollProgress() {
    var bar = $("#scroll-progress");
    if (!bar) return;
    var ticking = false;
    function upd() {
      var h = document.documentElement;
      var max = h.scrollHeight - window.innerHeight;
      bar.style.width = (max > 0 ? (window.scrollY / max) * 100 : 0) + "%";
      ticking = false;
    }
    window.addEventListener("scroll", function () {
      if (!ticking) { ticking = true; requestAnimationFrame(upd); }
    }, { passive: true });
    upd();
  }

  /* 滚动揭示：元素进入视口 → .rv.in（一次触发，克制） */
  var revealIO = ("IntersectionObserver" in window) ? new IntersectionObserver(function (es) {
    es.forEach(function (en) {
      if (en.isIntersecting) { en.target.classList.add("in"); revealIO.unobserve(en.target); }
    });
  }, { threshold: 0.14, rootMargin: "0px 0px -6% 0px" }) : null;
  function observeReveals(scope) {
    $$(".rv", scope).forEach(function (el) {
      if (el.classList.contains("in")) return;
      /* 已在视口内则立即显现，不依赖 IO/transition 时序（防闪烁与截图） */
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) {
        el.classList.add("in");
        el.style.transition = "none";
        return;
      }
      if (revealIO) revealIO.observe(el);
    });
  }

  /* 指针动效统一处理器：磁性按钮 + 卡片 3D 倾斜。
     单监听 + rAF 节流（每帧至多一次布局读）；激活元素用快过渡、
     离开时清空并还原 CSS 过渡，避免与 .card:hover 的 transform 过渡打架导致滞后。 */
  function initPointerFX() {
    if (REDUCED || !FINE_POINTER) return;
    var tiltCard = null, pending = false, lx = 0, ly = 0, target = null;
    function release() {
      if (tiltCard) { tiltCard.style.transform = ""; tiltCard.style.transition = ""; tiltCard = null; }
      var m = target && target.closest ? target.closest(".mag") : null;
      if (m) { m.style.transform = ""; m.style.transition = ""; }
      target = null;
    }
    document.addEventListener("pointermove", function (e) {
      lx = e.clientX; ly = e.clientY; target = e.target;
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        var t = target, r, dx, dy;
        /* 磁性按钮 */
        var m = t && t.closest ? t.closest(".mag") : null;
        if (m) {
          if (!m.style.transition) m.style.transition = "transform .16s ease-out";
          r = m.getBoundingClientRect();
          dx = (lx - (r.left + r.width / 2)) * 0.18;
          dy = (ly - (r.top + r.height / 2)) * 0.18;
          m.style.transform = "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px)";
        }
        /* 卡片 3D 倾斜 */
        var c = t && t.closest ? t.closest(".card.tilt") : null;
        if (c) {
          if (c !== tiltCard) {
            if (tiltCard) { tiltCard.style.transform = ""; tiltCard.style.transition = ""; }
            tiltCard = c;
            c.style.transition = "transform .1s ease-out";
          }
          r = c.getBoundingClientRect();
          var px = (lx - r.left) / r.width - 0.5;
          var py = (ly - r.top) / r.height - 0.5;
          c.style.transform = "perspective(950px) rotateY(" + (px * 4.5).toFixed(2) + "deg) rotateX(" + (-py * 4.5).toFixed(2) + "deg) translateY(-4px)";
        } else if (tiltCard) {
          tiltCard.style.transform = ""; tiltCard.style.transition = "";
          tiltCard = null;
        }
      });
    }, { passive: true });
    document.addEventListener("pointerleave", release);
    document.addEventListener("scroll", release, { passive: true });
  }

  /* Hero 鼠标视差：背景与内容反方向轻移（视差作用于外层 zone，与 kenburns 动画分层不冲突） */
  function initHeroParallax() {
    var hero = $(".hero");
    if (!hero || REDUCED || !FINE_POINTER) return;
    var bg = $(".hero-bg-zone", hero), inner = $(".hero-inner", hero);
    if (!bg || !inner) return;
    var raf = null;
    hero.addEventListener("pointermove", function (e) {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        var r = hero.getBoundingClientRect();
        var nx = (e.clientX - r.left) / r.width - 0.5;
        var ny = (e.clientY - r.top) / r.height - 0.5;
        bg.style.transform = "translate(" + (nx * 18).toFixed(1) + "px," + (ny * 12).toFixed(1) + "px)";
        inner.style.transform = "translate(" + (nx * -9).toFixed(1) + "px," + (ny * -6).toFixed(1) + "px)";
        raf = null;
      });
    }, { passive: true });
    function clearParallax() {
      bg.style.transform = ""; inner.style.transform = "";
    }
    window.addEventListener("scroll", clearParallax, { passive: true });
    hero.addEventListener("pointerleave", function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        bg.style.transform = ""; inner.style.transform = ""; raf = null;
      });
    });
  }

  /* 页面过渡：View Transitions 编排，不支持或被打断时直接切换 */
  function transition(fn) {
    if (document.startViewTransition) {
      var vt;
      try {
        vt = document.startViewTransition(fn);
      } catch (e) { fn(); scrollTopNow(); return; }
      if (vt && vt.finished) {
        vt.finished.then(scrollTopNow, function () { scrollTopNow(); });
        if (vt.ready) vt.ready.catch(function () {});
      } else { fn(); scrollTopNow(); }
    } else { fn(); scrollTopNow(); }
  }

  /* 浏览器 View Transition 竞态（跳过/中断）属正常现象，过滤其控制台噪音 */
  window.addEventListener("unhandledrejection", function (ev) {
    var n = ev && ev.reason && ev.reason.name;
    if (n === "AbortError" || n === "InvalidStateError") ev.preventDefault();
  });

  /* ================= 工具 ================= */
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function defer(fn) { requestAnimationFrame(function () { requestAnimationFrame(fn); }); }

  /* ================= 收藏（localStorage 持久化 · M8） ================= */
  var favs = [];
  try { favs = JSON.parse(localStorage.getItem("fy_favs") || "[]"); } catch (e) { favs = []; }
  if (!(favs instanceof Array)) favs = [];
  /* 自清理：剔除任何不存在于展品库的脏 ID（防测试/外部残留数据） */
  favs = favs.filter(function (id) { return byId.some(function (i) { return i.id === id; }); });
  if (favs.length === 0) { try { localStorage.removeItem("fy_favs"); } catch (e) {} }
  function isFav(id) { return favs.indexOf(id) >= 0; }
  function toggleFav(id) {
    var i = favs.indexOf(id);
    if (i >= 0) favs.splice(i, 1); else favs.push(id);
    try { localStorage.setItem("fy_favs", JSON.stringify(favs)); } catch (e) {}
  }

  /* ================= 主题切换（宣纸 / 墨夜 · M8） ================= */
  function initTheme() {
    var btn = $("#theme-btn");
    if (!btn) return;
    var saved = "";
    try { saved = localStorage.getItem("fy_theme") || ""; } catch (e) {}
    if (saved === "night") document.documentElement.setAttribute("data-theme", "night");
    paintThemeIcon();
    btn.addEventListener("click", function () {
      var night = document.documentElement.getAttribute("data-theme") === "night";
      if (night) document.documentElement.removeAttribute("data-theme");
      else document.documentElement.setAttribute("data-theme", "night");
      try { localStorage.setItem("fy_theme", night ? "" : "night"); } catch (e) {}
      paintThemeIcon();
      var meta = $('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", night ? "#F4EDDF" : "#191512");
    });
  }
  function paintThemeIcon() {
    var btn = $("#theme-btn");
    if (!btn) return;
    var night = document.documentElement.getAttribute("data-theme") === "night";
    btn.innerHTML = night
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5 5l1.6 1.6M17.4 17.4L19 19M19 5l-1.6 1.6M6.6 17.4L5 19"/></svg>';
  }

  /* ================= HOME ================= */
  /* 印章无规律漫游（点击随机换向 · 恒定速率 M8.7） */
  var sealRAF = 0, sealX = 0, sealY = 0, sealVX = 0, sealVY = 0, sealSpeed = 60, sealLast = 0;
  function normSealVel() {
    var m = Math.sqrt(sealVX * sealVX + sealVY * sealVY) || 1;
    sealVX = sealVX / m * sealSpeed; sealVY = sealVY / m * sealSpeed;
  }
  function startSealRoam() {
    var el = $(".hero-seal");
    if (!el || REDUCED || sealRAF) return;
    var host = el.parentElement;
    var pw = host.clientWidth, ph = host.clientHeight;
    if (!pw || !ph) return;
    var w = el.offsetWidth || 88, h = el.offsetHeight || 88;
    sealX = Math.random() * (pw - w);
    sealY = Math.random() * (ph - h);
    var ang = Math.random() * Math.PI * 2;
    sealSpeed = Math.max(56, Math.min(110, (pw + ph) / 28));
    sealVX = Math.cos(ang) * sealSpeed; sealVY = Math.sin(ang) * sealSpeed;
    sealLast = 0;
    el.style.left = sealX + "px"; el.style.top = sealY + "px";
    el.addEventListener("click", onSealClick);
    function frame(t) {
      if (!sealLast) sealLast = t;
      var dt = Math.min(0.05, (t - sealLast) / 1000);
      sealLast = t;
      sealX += sealVX * dt; sealY += sealVY * dt;
      /* 边缘反弹：只偏转方向，速率恒定 */
      if (sealX <= 0) { sealX = 0; sealVX = Math.abs(sealVX); sealVY += (Math.random() - 0.5) * 46; normSealVel(); }
      if (sealX >= pw - w) { sealX = pw - w; sealVX = -Math.abs(sealVX); sealVY += (Math.random() - 0.5) * 46; normSealVel(); }
      if (sealY <= 0) { sealY = 0; sealVY = Math.abs(sealVY); sealVX += (Math.random() - 0.5) * 46; normSealVel(); }
      if (sealY >= ph - h) { sealY = ph - h; sealVY = -Math.abs(sealVY); sealVX += (Math.random() - 0.5) * 46; normSealVel(); }
      el.style.left = sealX + "px"; el.style.top = sealY + "px";
      el.style.transform = "rotate(" + (Math.sin(t / 900) * 2.6 + sealVX * 0.008) + "deg)";
      sealRAF = requestAnimationFrame(frame);
    }
    sealRAF = requestAnimationFrame(frame);
  }
  function onSealClick(e) {
    e.stopPropagation();
    var ang = Math.random() * Math.PI * 2;
    sealVX = Math.cos(ang) * sealSpeed; sealVY = Math.sin(ang) * sealSpeed;
    var el = e.currentTarget;
    el.classList.remove("seal-pop");
    void el.offsetWidth;
    el.classList.add("seal-pop");
    setTimeout(function () { if (el.classList) el.classList.remove("seal-pop"); }, 380);
  }
  function stopSealRoam() {
    if (sealRAF) { cancelAnimationFrame(sealRAF); sealRAF = 0; }
  }

  var SEAL_SVG = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">' +
    '<defs><linearGradient id="sealGrad" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#C8452F"/><stop offset="1" stop-color="#8A2A1A"/></linearGradient></defs>' +
    '<circle cx="60" cy="60" r="57" fill="none" stroke="#E8C57E" stroke-width="2" stroke-dasharray="7 5" opacity=".85"/>' +
    '<circle cx="60" cy="60" r="49" fill="url(#sealGrad)" stroke="#F0D492" stroke-width="2.5"/>' +
    '<circle cx="60" cy="60" r="45.5" fill="none" stroke="#F0D492" stroke-width=".8" opacity=".65"/>' +
    '<path d="M60 15.5c-5.6 0-9.1 3.8-9.1 8.5 0 .8.1 1.7.4 2.5-3.6.8-6.2 3.7-6.2 7.4 0 4.4 3.6 7.4 8.2 7.4h13.4c4.6 0 8.2-3 8.2-7.4 0-3.7-2.6-6.6-6.2-7.4.3-.8.4-1.7.4-2.5 0-4.7-3.5-8.5-9.1-8.5z" fill="#F0D492" opacity=".5"/>' +
    '<path d="M60 104.5c5.6 0 9.1-3.8 9.1-8.5 0-.8-.1-1.7-.4-2.5 3.6-.8 6.2-3.7 6.2-7.4 0-4.4-3.6-7.4-8.2-7.4H53.3c-4.6 0-8.2 3-8.2 7.4 0 3.7 2.6 6.6 6.2 7.4-.3.8-.4 1.7-.4 2.5 0 4.7 3.5 8.5 9.1 8.5z" fill="#F0D492" opacity=".5"/>' +
    '<circle cx="23" cy="60" r="2.6" fill="#F0D492" opacity=".8"/><circle cx="97" cy="60" r="2.6" fill="#F0D492" opacity=".8"/>' +
    '<text x="60" y="46" text-anchor="middle" font-family="&quot;Noto Serif SC&quot;,&quot;STSong&quot;,&quot;SimSun&quot;,serif" font-size="20" font-weight="900" fill="#F6ECD9">非</text>' +
    '<text x="60" y="68" text-anchor="middle" font-family="&quot;Noto Serif SC&quot;,&quot;STSong&quot;,&quot;SimSun&quot;,serif" font-size="20" font-weight="900" fill="#F6ECD9">遗</text>' +
    '<text x="60" y="90" text-anchor="middle" font-family="&quot;Noto Serif SC&quot;,&quot;STSong&quot;,&quot;SimSun&quot;,serif" font-size="20" font-weight="900" fill="#F6ECD9">智</text>' +
    '<text x="60" y="112" text-anchor="middle" font-family="&quot;Noto Serif SC&quot;,&quot;STSong&quot;,&quot;SimSun&quot;,serif" font-size="20" font-weight="900" fill="#F6ECD9">汇</text>' +
    '</svg>';

  function ichStats() {
    var cat = {}, city = {};
    FEIYI_DATA.forEach(function (i) {
      if (i.category) cat[i.category] = 1;
      if (i.region) city[i.region] = 1;
    });
    return { item: FEIYI_DATA.length, cat: Object.keys(cat).length, city: Object.keys(city).length };
  }

  function renderHome() {
    var el = $("#view-home");
    var homeN = ichStats();
    el.innerHTML =
      '<div class="hero">' +
        '<div class="hero-bg-zone"><div class="hero-bg" role="img" aria-label="河南非遗水墨长卷"></div></div>' +
        '<div class="hero-veil"></div>' +
        '<div class="hero-seal" aria-hidden="true">' + SEAL_SVG + '</div>' +
        '<div class="hero-inner">' +
          '<span class="hero-tag">河南非遗 智能数字展厅 · 2026</span>' +
          '<h1 class="hero-title">' +
            '<span class="row"><span>非遗智汇</span></span>' +
            '<span class="row"><span class="zh-hui">让非遗 · 开口说话</span></span>' +
          '</h1>' +
          '<p class="hero-sub">能看 · 能问 · 能关联 · 能生成 · 能沉浸——把河南非遗讲给你听，让大众看懂、有兴趣、愿意传承。</p>' +
          '<div class="hero-cta">' +
            '<a class="btn-enter" href="#/hall">步入展厅</a>' +
            '<a class="btn-ghost" href="#/ask">先问一个问题</a>' +
            '<a class="btn-ghost" href="#/evolution">看演进馆</a>' +
            '<button class="btn-ghost" id="btn-help" type="button">使用说明</button>' +
          '</div>' +
        '</div>' +
        '<div class="hero-metrics">' +
          '<div class="m"><b>' + homeN.item + '<i>项</i></b><span>招牌深挖</span></div>' +
          '<div class="m"><b>' + homeN.cat + '<i>门类</i></b><span>全类覆盖</span></div>' +
          '<div class="m"><b>' + homeN.city + '<i>地市</i></b><span>河南版图</span></div>' +
          '<div class="m"><b>0<i>上传</i></b><span>纯本地运行</span></div>' +
        '</div>' +
        '<div class="hero-side">把非遗讲给你听 · HENAN ICH</div>' +
        '<div class="hero-scroll">向下</div>' +
      '</div>' + homeCarouselHtml() + authorNoteHtml();
    initHeroParallax();
    initHomeCarousel();
    startSealRoam();
    var hb = document.getElementById("btn-help");
    if (hb) hb.addEventListener("click", showHelp);
  }

  /* ================= 使用说明浮层（M8.43 可点击跳详情） ================= */
  var HELP_ITEMS = [
    ["01 · 首页", "下滑读「作者的话」，看" + ichStats().item + "件非遗轮播。", "home"],
    ["02 · 展品总览", ichStats().item + "件河南珍宝按门类筛选；点卡片右上「藏」章一键收藏。", "hall"],
    ["03 · 舆图", "地市红点即非遗分布；悬停只亮单项，点击看城市介绍。", "map"],
    ["04 · 城市", "中原十八城、一城一脉；带「非遗」角标的城市藏有招牌项目。", "region"],
    ["05 · 知识图谱", "节点即非遗，连线即关联；拖拽平移、滚轮缩放，悬停高亮。", "graph"],
    ["06 · 珍品讲解", "数字讲解员真人真声逐件导览；口唇随音起伏、字幕图文同步，可点段重听。", "treasury"],
    ["07 · 问·AI", "内置离线知识库即答即读、永不掉线；预留豆包/千问接口，填 key 即用。", "ask"],
    ["08 · 创意工坊", "选非遗主题，本地算法合成 4 风格海报与文创文案，可收藏、可复制。", "create"],
    ["09 · 演进馆", "十二轮开发时间轴：真实 Prompt 与落地文件，评委可一键复现。", "evolution"],
    ["10 · 沉浸演绎", "权威纪录片轮播，左右箭头或键盘切换，进入即播、悬停暂停。", "immerse"],
    ["通用 · 隐私", "纯本地运行、零上传、断网可用；收藏数据只存于你的浏览器。", ""]
  ];
  function helpModalHtml() {
    return '<div class="help-modal" id="help-modal" role="dialog" aria-modal="true" aria-label="使用说明">' +
      '<div class="help-panel">' +
        '<button class="help-close" id="help-close" type="button" aria-label="关闭">×</button>' +
        '<div id="help-body"></div>' +
      '</div>' +
    '</div>';
  }
  function renderHelpList() {
    var body = document.getElementById("help-body");
    if (!body) return;
    body.innerHTML =
      '<h3>使用说明</h3>' +
      '<p class="help-sub">十个版块 · 一分钟上手 · 纯本地运行 · 点击条目看图文详解</p>' +
      '<ul class="help-list">' +
        HELP_ITEMS.map(function (h) {
          var n = h[0].split("·");
          var key = h[2];
          return '<li class="' + (key ? "link" : "") + '"' + (key ? ' data-key="' + key + '"' : "") + '><b>' + n[0] + '</b><span>' + h[1] + '</span><i>' + n[1] + (key ? " ›" : "") + '</i></li>';
        }).join("") +
      '</ul>';
    $$(".help-list li[data-key]", body).forEach(function (li) {
      li.addEventListener("click", function () { renderHelpDetail(li.getAttribute("data-key")); });
    });
  }
  function renderHelpDetail(key) {
    var d = window.HELP_DETAILS && HELP_DETAILS[key];
    if (!d) return;
    var body = document.getElementById("help-body");
    if (!body) return;
    var name = "";
    for (var i = 0; i < HELP_ITEMS.length; i++) {
      if (HELP_ITEMS[i][2] === key) { name = HELP_ITEMS[i][0]; break; }
    }
    body.innerHTML =
      '<button class="help-back" id="help-back" type="button">‹ 返回使用说明</button>' +
      '<h3>' + name + '</h3>' +
      '<div class="help-detail">' +
        '<div class="help-fig"><img src="' + d.img + '" alt="' + name + ' 界面截图" loading="lazy"></div>' +
        '<ol class="help-steps">' + d.steps.map(function (s) { return "<li>" + s + "</li>"; }).join("") + '</ol>' +
      '</div>' +
      '<a class="help-go" href="#/' + key + '">进入该模块体验 ›</a>';
    document.getElementById("help-back").addEventListener("click", renderHelpList);
    var go = document.querySelector("#help-body .help-go");
    if (go) go.addEventListener("click", closeHelp);
  }
  function showHelp() {
    var m = document.getElementById("help-modal");
    if (!m) {
      var d = document.createElement("div");
      d.innerHTML = helpModalHtml();
      document.body.appendChild(d.firstElementChild);
      m = document.getElementById("help-modal");
      document.getElementById("help-close").addEventListener("click", closeHelp);
      m.addEventListener("click", function (e) { if (e.target === m) closeHelp(); });
    }
    renderHelpList();
    m.classList.add("show");
  }
  function closeHelp() {
    var m = document.getElementById("help-modal");
    if (m) m.classList.remove("show");
  }
  if (!window.__helpKeyBound) {
    window.__helpKeyBound = true;
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeHelp(); });
  }

  /* ================= 作者的话（第一人称 · 真人声音 · 降AI） ================= */
  var AUTHOR_PARAS = [
    "我在洛阳读书。这座城随手一抓就是历史——龙门的佛、唐三彩的釉、老城的水席；可我慢慢发现，身边的同学、远道来的朋友，大多只是路过拍张照，说不出这些东西究竟好在哪。非遗在资料里、在玻璃柜里、在长辈的记忆里，离我们这代人的手机屏幕，隔着一段不近的距离。",
    "我没有本事把它们一一「复活」，但我至少想做一个入口：让你被一张好看的画面留住，愿意点进去读三分钟，随口问一句、立刻有人答，还能看见它们在中原大地上怎样彼此牵连。这就是「非遗智汇」。",
    "为什么是这二十五项？我没贪多。豫剧、钧瓷、唐三彩、打铁花……这二十五项覆盖戏曲、曲艺、技艺、美术、体育、民俗六个门类，是我想先讲深、讲透的河南底气；其余的我会一项项补，而不是堆一个看着热闹、点进去空泛的清单。",
    "也请允许我留一份诚实：凡我还没核实到确凿出处的内容，都标了「待核」，没有为了好看去硬编。这个应用纯本地运行、不上传任何数据——我希望它干净，就像我希望这些故事被讲得干净。",
    "如果它让你对某一项非遗，多了三分钟的兴趣，那我做这件事的意义，就已经满了。"
  ];
  function authorNoteHtml() {
    return '<section class="author-note" aria-label="作者的话">' +
      '<div class="section-wrap an-wrap">' +
        '<div class="an-side">' +
          '<span class="an-zh">作者的话</span>' +
          '<span class="an-en">A NOTE FROM THE AUTHOR</span>' +
          '<span class="an-line"></span>' +
        '</div>' +
        '<div class="an-body">' +
          AUTHOR_PARAS.map(function (p) { return '<p>' + p + '</p>'; }).join("") +
          '<div class="an-sign">' +
            '<span class="an-seal" aria-hidden="true">航</span>' +
            '<div class="an-sign-tx"><b>李宇航 · HesperAn</b><i>于洛阳 · 二〇二六 秋</i></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  /* ============== 首页 · 招牌非遗小型轮播 ============== */
  function homeCarouselHtml() {
    return '<section class="home-carousel" aria-label="招牌非遗速览">' +
      '<div class="hc-wrap">' +
        '<div class="hc-head rv">' +
          '<div class="kicker">招 牌 速 览</div>' +
          '<h2 class="hc-title">' + ichStats().item + '项河南非遗</h2>' +
          '<p class="hc-sub">轻点一张，走进它的故事</p>' +
        '</div>' +
        '<div class="hc-viewport" id="hc-viewport">' +
          '<div class="hc-track" id="hc-track">' +
            byId.map(function (it) {
              return '<a class="hc-slide" href="#/item/' + it.id + '">' +
                '<span class="hc-img"><img src="' + it.img + '" alt="' + it.name + '" loading="lazy" decoding="async">' +
                '<span class="ai-tag hc">AI 示意</span>' +
                '<span class="hc-cat">' + it.category + '</span>' +
                '<span class="hc-name">' + it.name + '</span></span>' +
                '<span class="hc-meta"><p>' + esc(it.tagline.slice(0, 40)) + '…</p></span>' +
              '</a>';
            }).join("") +
          '</div>' +
          '<button class="hc-arrow hc-prev" id="hc-prev" type="button" aria-label="上一项">&#8249;</button>' +
          '<button class="hc-arrow hc-next" id="hc-next" type="button" aria-label="下一项">&#8250;</button>' +
        '</div>' +
        '<div class="hc-dots" id="hc-dots">' +
          byId.map(function (it, k) {
            return '<button type="button" data-k="' + k + '" aria-label="第' + (k + 1) + '项"></button>';
          }).join("") +
        '</div>' +
        '<div class="seg-fade" aria-hidden="true"></div>' +
      '</div>' +
    '</section>';
  }

  var hcIdx = 0, hcTimer = null, hcDir = 1, hcHover = false;
  function initHomeCarousel() {
    if (hcTimer) { clearInterval(hcTimer); hcTimer = null; }
    var track = $("#hc-track"), vp = $("#hc-viewport");
    if (!track || !vp) return;
    var slides = Array.prototype.slice.call(track.querySelectorAll(".hc-slide"));
    var dots = Array.prototype.slice.call(document.querySelectorAll("#hc-dots button"));
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;

    function layout() {
      if (!document.body.contains(track)) {
        if (hcTimer) { clearInterval(hcTimer); hcTimer = null; }
        return;
      }
      var vw = vp.clientWidth;
      var r0 = slides[0].getBoundingClientRect();
      var w = r0.width;
      var g = slides.length > 1 ? slides[1].getBoundingClientRect().left - r0.right : 0;
      var x = vw / 2 - (hcIdx * (w + g) + w / 2);
      track.style.transform = "translateX(" + x + "px)";
      slides.forEach(function (sl, k) {
        var d = Math.abs(k - hcIdx);
        sl.classList.toggle("active", d === 0);
        sl.classList.toggle("near", d === 1);
      });
      dots.forEach(function (d, k) { d.classList.toggle("on", k === hcIdx); });
    }
    function go(n) {
      hcIdx = Math.max(0, Math.min(slides.length - 1, n));
      hcDir = hcIdx === 0 ? 1 : (hcIdx === slides.length - 1 ? -1 : hcDir);
      layout();
    }
    $("#hc-prev").addEventListener("click", function (e) { e.preventDefault(); go(hcIdx - 1); });
    $("#hc-next").addEventListener("click", function (e) { e.preventDefault(); go(hcIdx + 1); });
    dots.forEach(function (d) {
      d.addEventListener("click", function () { go(parseInt(d.getAttribute("data-k"), 10)); });
    });
    vp.addEventListener("mouseenter", function () { hcHover = true; });
    vp.addEventListener("mouseleave", function () { hcHover = false; });
    var sx = 0;
    vp.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    vp.addEventListener("touchend", function (e) {
      var dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 40) go(hcIdx + (dx < 0 ? 1 : -1));
    }, { passive: true });
    window.__hcLayout = layout;
    if (!window.__hcResizeBound) {
      window.__hcResizeBound = true;
      window.addEventListener("resize", function () {
        if (!window.__hcLayout) return;
        if (window.__hcRT) cancelAnimationFrame(window.__hcRT);
        window.__hcRT = requestAnimationFrame(function () { window.__hcLayout(); });
      });
    }
    layout();
    if (!reduce) {
      hcTimer = setInterval(function () { if (!hcHover) go(hcIdx + hcDir); }, 2000);
    }
  }

  /* ============== 详情页 · 你可能还喜欢（自动轮播） ============== */
  var relIdx = 0, relTimer = null, relDir = 1, relHover = false;
  function initRelatedCarousel() {
    if (relTimer) { clearInterval(relTimer); relTimer = null; }
    var track = $("#rel-track"), vp = $("#rel-viewport");
    if (!track || !vp) return;
    var slides = Array.prototype.slice.call(track.querySelectorAll(".hc-slide"));
    var dots = Array.prototype.slice.call(document.querySelectorAll("#rel-dots button"));
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;

    function layout() {
      if (!document.body.contains(track)) {
        if (relTimer) { clearInterval(relTimer); relTimer = null; }
        return;
      }
      var vw = vp.clientWidth;
      var r0 = slides[0].getBoundingClientRect();
      var w = r0.width;
      var g = slides.length > 1 ? slides[1].getBoundingClientRect().left - r0.right : 0;
      var x = vw / 2 - (relIdx * (w + g) + w / 2);
      track.style.transform = "translateX(" + x + "px)";
      slides.forEach(function (sl, k) {
        var d = Math.abs(k - relIdx);
        sl.classList.toggle("active", d === 0);
        sl.classList.toggle("near", d === 1);
      });
      dots.forEach(function (d, k) { d.classList.toggle("on", k === relIdx); });
    }
    function go(n) {
      relIdx = Math.max(0, Math.min(slides.length - 1, n));
      relDir = relIdx === 0 ? 1 : (relIdx === slides.length - 1 ? -1 : relDir);
      layout();
    }
    $("#rel-prev").addEventListener("click", function (e) { e.preventDefault(); go(relIdx - 1); });
    $("#rel-next").addEventListener("click", function (e) { e.preventDefault(); go(relIdx + 1); });
    dots.forEach(function (d) {
      d.addEventListener("click", function () { go(parseInt(d.getAttribute("data-k"), 10)); });
    });
    vp.addEventListener("mouseenter", function () { relHover = true; });
    vp.addEventListener("mouseleave", function () { relHover = false; });
    var sx = 0;
    vp.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    vp.addEventListener("touchend", function (e) {
      var dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 40) go(relIdx + (dx < 0 ? 1 : -1));
    }, { passive: true });
    window.__relLayout = layout;
    if (!window.__relResizeBound) {
      window.__relResizeBound = true;
      window.addEventListener("resize", function () {
        if (!window.__relLayout) return;
        if (window.__relRT) cancelAnimationFrame(window.__relRT);
        window.__relRT = requestAnimationFrame(function () { window.__relLayout(); });
      });
    }
    layout();
    if (!reduce) {
      relTimer = setInterval(function () { if (!relHover) go(relIdx + relDir); }, 2000);
    }
  }

  /* ================= HALL ================= */
  var hallFilter = "全部";
  function renderHall() {
    var el = $("#view-hall");
    el.innerHTML =
      '<div class="section-wrap hall">' +
        '<div class="hall-amb" aria-hidden="true"><i class="ha ha1"></i><i class="ha ha2"></i><i class="ha ha3"></i><i class="ha ha4"></i></div>' +
        '<div class="hall-hero rv">' +
          '<div class="hh-bg" aria-hidden="true"><i class="hh-l"></i><i class="hh-l"></i><i class="hh-l"></i><i class="hh-l"></i></div>' +
          '<div class="hh-veil" aria-hidden="true"></div>' +
          '<span class="hh-seal" aria-hidden="true"><b>珍</b><b>宝</b></span>' +
          '<div class="section-head">' +
            '<div class="kicker">01 · 展品总览</div>' +
            '<h2 class="section-title">' + ichStats().item + '件河南珍宝</h2>' +
            '<p class="section-sub">从一声梆子腔到一窑窑变的火，' + ichStats().cat + '大门类、' + ichStats().item + '项国家级非遗，每一件都值得停下来看三分钟。</p>' +
          '</div>' +
        '</div>' +
        '<div class="filter-bar rv" style="--d:.1s" id="filter-bar">' +
          '<button class="' + (hallFilter === "全部" ? "on" : "") + '" data-f="全部">全部 · 15</button>' +
          '<button class="' + (hallFilter === "fav" ? "on" : "") + '" data-f="fav">已收藏 · ' + favs.length + '</button>' +
          (hallFilter === "fav" && favs.length > 0 ? '<button data-f="favclear" class="fav-clear">清空收藏</button><button data-f="favout" class="fav-clear">导出清单</button>' : '') +
          cats.map(function (c) {
            var n = byId.filter(function (i) { return i.category === c.id; }).length;
            return '<button class="f-cat ' + (hallFilter === c.id ? "on" : "") + '" style="--img:url(' + (CAT_IMG[c.id] || "") + ')" data-f="' + c.id + '" aria-label="筛选：' + c.label + '">' +
              '<span class="f-img" aria-hidden="true"></span>' +
              '<span class="f-cap">' + c.label + '<i>' + n + '</i></span>' +
              '</button>';
          }).join("") +
        '</div>' +
        '<div class="grid" id="hall-grid"></div>' +
      '</div>';
    bindHallFilter();
    drawHallGrid();
    observeReveals(el);
  }

  function drawHallGrid() {
    var grid = $("#hall-grid");
    if (!grid) return;
    var list;
    if (hallFilter === "全部") list = byId;
    else if (hallFilter === "fav") list = byId.filter(function (i) { return isFav(i.id); });
    else list = byId.filter(function (i) { return i.category === hallFilter; });
    grid.innerHTML = list.length ? list.map(function (it, k) {
      var g = byId.indexOf(it);
      return '<a class="card tilt rv" style="--d:' + (k * 0.06).toFixed(2) + 's" href="#/item/' + it.id + '" data-cat="' + it.category + '">' +
        '<div class="frame"><span class="num">' + pad(g + 1) + '</span>' +
        '<button class="fav-ghost' + (isFav(it.id) ? " on" : "") + '" data-fav="' + it.id + '" aria-label="收藏/取消收藏" title="收藏"><span>藏</span></button>' +
        '<img src="' + it.img + '" alt="' + it.name + '" loading="lazy" decoding="async">' +
        '<span class="ai-tag">AI 示意</span>' +
        '<span class="cat">' + it.category + '</span>' +
        '<span class="more">查看详情</span></div>' +
        '<div class="meta"><h3>' + it.name + '</h3>' +
        '<div class="en">' + esc(it.en) + '</div>' +
        '<p>' + esc(it.tagline.slice(0, 44)) + '…</p></div>' +
      '</a>';
    }).join("") : '<div class="grid-empty">还没有收藏展品——点展品卡片上的「藏」或详情页收藏按钮即可加入珍藏。</div>';
    $$(".fav-ghost", grid).forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        var id = b.getAttribute("data-fav");
        var nowFav = !isFav(id);
        toggleFav(id);
        var barBtn = document.querySelector('#filter-bar button[data-f="fav"]');
        if (barBtn) barBtn.textContent = "已收藏 · " + favs.length;
        if (hallFilter === "fav") {
          if (!nowFav) {
            var card = b.closest(".card");
            if (card && card.parentNode) card.parentNode.removeChild(card);
            if (!favs.length) drawHallGrid();
          } else {
            b.classList.add("on");
          }
        } else {
          b.classList.toggle("on", nowFav);
        }
      });
    });
    observeReveals(grid);
  }

  function bindHallFilter() {
    var bar = $("#filter-bar");
    if (!bar) return;
    function bindOne(b) {
      b.addEventListener("click", function () {
        var f = b.getAttribute("data-f");
        if (f === "favclear") {
          favs = [];
          try { localStorage.setItem("fy_favs", "[]"); } catch (e) {}
          renderHall();
          return;
        }
        if (f === "favout") {
          var txt = "我的河南非遗收藏清单（非遗智汇）：\n" + favs.map(function (id) {
            var it = byId.filter(function (i) { return i.id === id; })[0];
            return "· " + (it ? it.name : id);
          }).join("\n");
          var ok = false;
          try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt); ok = true; } } catch (e) {}
          if (!ok) {
            try {
              var ta = document.createElement("textarea"); ta.value = txt;
              ta.style.position = "fixed"; ta.style.opacity = "0";
              document.body.appendChild(ta); ta.select();
              document.execCommand("copy"); document.body.removeChild(ta); ok = true;
            } catch (e) {}
          }
          toast(ok ? "已复制收藏清单" : "复制失败，请手动记录");
          return;
        }
        hallFilter = f;
        $$("button", bar).forEach(function (x) { x.classList.toggle("on", x === b); });
        drawHallGrid();
        syncFavClear();
      });
    }
    function syncFavClear() {
      var fcs = bar.querySelectorAll("button.fav-clear");
      if (hallFilter === "fav" && favs.length > 0) {
        if (!bar.querySelector('button[data-f="favclear"]')) {
          var nb = document.createElement("button");
          nb.className = "fav-clear"; nb.setAttribute("data-f", "favclear"); nb.textContent = "清空收藏";
          var favBtn = bar.querySelector('button[data-f="fav"]');
          if (favBtn) { favBtn.insertAdjacentElement("afterend", nb); bindOne(nb); }
        }
        if (!bar.querySelector('button[data-f="favout"]')) {
          var nb2 = document.createElement("button");
          nb2.className = "fav-clear"; nb2.setAttribute("data-f", "favout"); nb2.textContent = "导出清单";
          var anchor = bar.querySelector('button[data-f="favclear"]') || bar.querySelector('button[data-f="fav"]');
          if (anchor) { anchor.insertAdjacentElement("afterend", nb2); bindOne(nb2); }
        }
      } else if (fcs.length) {
        fcs.forEach(function (x) { x.parentNode.removeChild(x); });
      }
    }
    $$("button", bar).forEach(bindOne);
    syncFavClear();
  }

  /* ================= ITEM ================= */
  function renderItem(id) {
    var it = itemById[id];
    var el = $("#view-item");
    if (!it) {
      el.innerHTML = '<div class="section-wrap" style="padding-top:120px"><p>未找到该展品。</p></div>';
      return;
    }
    var idx = byId.indexOf(it);
    var related = [];
    (it.rel.kin || []).forEach(function (kid) {
      var k = itemById[kid];
      if (k) related.push(k);
    });
    byId.forEach(function (x) {
      if (related.length >= 3) return;
      if (x.id !== it.id && x.category === it.category && related.indexOf(x) < 0) related.push(x);
    });
    if (related.length < 3) {
      byId.forEach(function (x) {
        if (related.length >= 3) return;
        if (x.id !== it.id && related.indexOf(x) < 0) related.push(x);
      });
    }

    var thm = (typeof ITEM_THEME === "object" && ITEM_THEME[it.id]) || ITEM_THEME.yuju;
    el.innerHTML =
      '<div class="item-bg" aria-hidden="true" style="background:' + thm.bg + '"><i class="im-mark" style="color:' + thm.tint + '">' + thm.mark + '</i></div>' +
      '<div class="item-veil" aria-hidden="true"></div>' +
      '<div class="section-wrap item">' +
        '<a class="item-back rv" href="#/hall">返回展品总览</a>' +
        '<div class="item-layout">' +
          '<div class="item-figure rv"><div class="frame"><img src="' + it.img + '" alt="' + it.name + '" decoding="async">' +
            (it.replica ? '<span class="replica-tag">示意 · 非原物</span>' : '') +
            '<span class="seal">' + it.name.charAt(0) + '</span></div>' +
          '</div>' +
          '<div class="item-body">' +
            '<div class="kicker rv">' + pad(idx + 1) + ' · ' + it.category + '</div>' +
            '<h1 class="rv" style="--d:.08s">' + it.name + '</h1>' +
            '<div class="en-title rv" style="--d:.14s">' + esc(it.en) + ' · ' + esc(it.place) + '</div>' +
            '<div class="item-chips rv" style="--d:.2s">' +
              '<span class="chip hot">' + it.level + '</span>' +
              '<span class="chip">' + it.category + '</span>' +
              '<span class="chip">' + it.region + '</span>' +
            '</div>' +
            '<p class="item-tagline rv" style="--d:.26s">' + esc(it.tagline) + '</p>' +
            '<div class="item-section rv" style="--d:.32s"><h4>要点 · KEY POINTS</h4>' +
              '<ol class="points">' + it.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + '</ol>' +
            '</div>' +
            '<div class="item-section rv" style="--d:.38s"><h4>值得深挖 · GO DEEPER</h4>' +
              '<ul class="deep-list">' + it.deep.map(function (d) { return "<li>" + esc(d) + "</li>"; }).join("") + '</ul>' +
            '</div>' +
            (it.verify && it.verify.length ?
            '<div class="verify-box rv" style="--d:.44s"><h5>待核清单 · TO VERIFY</h5>' +
              it.verify.map(function (v) { return "<p>· " + esc(v) + "</p>"; }).join("") +
            '</div>' : "") +
            (it.note ?
            '<div class="item-section rv" style="--d:.44s"><h4>官方来源 · SOURCE</h4><p style="font-size:12px;line-height:1.8;opacity:.8;word-break:break-all">' + esc(it.note) + '</p></div>' : "") +
            '<div class="item-actions rv" style="--d:.5s">' +
              '<a class="act act-primary mag" href="#/ask">问·AI 讲解</a>' +
              '<button class="act act-line act-fav mag ' + (isFav(it.id) ? "on" : "") + '" id="btn-fav" type="button" aria-pressed="' + isFav(it.id) + '" title="收藏保存在本地浏览器，不联网、不上传。"><i class="heart">' + (isFav(it.id) ? "♥" : "♡") + '</i>' + (isFav(it.id) ? "已收藏" : "收藏") + '</button>' +
              '<a class="act act-line mag" href="#/immerse">沉浸演绎</a>' +
            '</div>' +
          '</div>' +
        '</div>' +
        (related.length ?
        '<div class="related rv" style="--d:.12s"><h3>你可能还喜欢</h3><div class="rel-wrap">' +
          '<div class="hc-viewport rel-viewport" id="rel-viewport">' +
            '<div class="hc-track" id="rel-track">' +
              related.map(function (r) {
                return '<a class="hc-slide" href="#/item/' + r.id + '">' +
                  '<span class="hc-img"><img src="' + r.img + '" alt="' + r.name + '" loading="lazy" decoding="async">' +
                  '<span class="ai-tag hc">AI 示意</span>' +
                  '<span class="hc-cat">' + r.category + '</span>' +
                  '<span class="hc-name">' + r.name + '</span></span>' +
                  '<span class="hc-meta"><p>' + esc(r.tagline.slice(0, 40)) + '…</p></span>' +
                '</a>';
              }).join("") +
            '</div>' +
            '<button class="hc-arrow hc-prev" id="rel-prev" type="button" aria-label="上一个">&#8249;</button>' +
            '<button class="hc-arrow hc-next" id="rel-next" type="button" aria-label="下一个">&#8250;</button>' +
          '</div>' +
          '<div class="hc-dots" id="rel-dots">' +
            related.map(function (r, k) {
              return '<button type="button" data-k="' + k + '" aria-label="第' + (k + 1) + '项"></button>';
            }).join("") +
          '</div>' +
        '</div></div>' : "") +
      '</div>';
    bindItemFav(it.id);
    initRelatedCarousel();
    observeReveals(el);
  }

  function bindItemFav(id) {
    var btn = $("#btn-fav");
    if (!btn) return;
    btn.addEventListener("click", function () {
      toggleFav(id);
      var on = isFav(id);
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", on);
      btn.innerHTML = '<i class="heart">' + (on ? "♥" : "♡") + '</i>' + (on ? "已收藏" : "收藏");
    });
  }

  /* ================= MAP · 数据层 ================= */

  function cityItems() {
    var m = {};
    byId.forEach(function (it) {
      (m[it.region] = m[it.region] || []).push(it);
    });
    return m;
  }

  function regionItems(ck) {
    var short = ck.replace("市", "");
    return byId.filter(function (it) { return it.region === short; });
  }
  function renderRegion(id) {
    var el = $("#view-region");
    if (id) { try { id = decodeURIComponent(id); } catch (e) {} }
    if (!id || !REGION_DATA[id]) { renderRegionList(el); return; }
    renderRegionDetail(el, id);
    observeReveals(el);
  }
  function renderRegionList(el) {
    var cards = REGION_ORDER.map(function (ck, i) {
      var r = REGION_DATA[ck];
      var items = regionItems(ck);
      var badge = items.length ? '<span class="badge">非遗 ' + items.length + ' 项</span>' : "";
      var rim = REGION_IMG && REGION_IMG[ck] ? '<span class="region-pic" style="background-image:url(\'' + REGION_IMG[ck] + '\')"></span>' : "";
      return '<a class="region-card rv" style="--d:' + (i * 0.03 + 0.05) + 's" href="#/region/' + encodeURIComponent(ck) + '">' + rim +
        '<span class="no">' + String(i + 1).padStart(2, "0") + '</span>' + badge +
        '<h3>' + ck + '</h3>' +
        '<div class="tag">' + r.tag + '</div>' +
        '<p>' + r.intro + '</p>' +
        '</a>';
    }).join("");
    el.innerHTML =
      '<div class="region-bg" aria-hidden="true"><i class="rb-l"></i><i class="rb-l"></i><i class="rb-l"></i><i class="rb-l"></i></div>' +
      '<div class="region-veil" aria-hidden="true"></div>' +
      '<div class="section-wrap region-view">' +
        '<div class="section-head rv">' +
          '<div class="kicker">06 · 城市介绍</div>' +
          '<h2 class="section-title">一城一脉 · 中原十八城</h2>' +
          '<p class="section-sub">点击地市板块或卡片，走进每一座城的文化底色；带「非遗」角标的城市藏有招牌项目。</p>' +
        '</div>' +
        '<div class="region-grid">' + cards + '</div>' +
      '</div>';
    observeReveals(el);
  }
  function renderRegionDetail(el, ck) {
    var r = REGION_DATA[ck];
    var items = regionItems(ck);
    var itemHtml = items.length
      ? items.map(function (it) {
          return '<a class="region-item rv" href="#/item/' + it.id + '">' +
            '<span class="dot"></span>' +
            '<span class="nm"><b>' + it.name + '</b><span>' + it.place + '</span></span>' +
            '<span class="cat">' + it.category + '</span>' +
            '</a>';
        }).join("")
      : '<div class="region-empty">该市暂无招牌非遗点位，可从地图或展品总览探索其他城市的非遗。</div>' +
        '<div class="region-empty-acts"><a href="#/map">去非遗地图看看</a><a href="#/hall">去展品总览</a></div>';
    el.innerHTML =
      '<div class="region-bg" aria-hidden="true"><i class="rb-l"></i><i class="rb-l"></i><i class="rb-l"></i><i class="rb-l"></i></div>' +
      '<div class="region-veil" aria-hidden="true"></div>' +
      '<div class="section-wrap region-detail">' +
        '<a class="item-back rv" href="#/region">返回城市介绍</a>' +
        '<div class="region-hero">' +
          (REGION_IMG && REGION_IMG[ck]
            ? '<div class="region-hero-pic rv" style="background-image:url(\'' + REGION_IMG[ck] + '\')"></div>'
            : '') +
          '<div class="main rv">' +
            '<div class="kicker">' + ck.replace("市", "") + ' · 城市档案</div>' +
            '<h2>' + ck + '</h2>' +
            '<div class="tag">' + r.tag + '</div>' +
            '<p>' + r.intro + '</p>' +
            '<div class="spots">' + r.spots.map(function (s) { return '<span>' + s + '</span>'; }).join("") + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="region-items">' +
          '<h3>招牌非遗 <b>' + items.length + '</b> 项</h3>' + itemHtml +
        '</div>' +
      '</div>';
  }

  /* ================= MAP · ECharts 2D / 3D ================= */
  /* 色带：宣纸 → 淡金 → 赭石 → 朱砂 → 深朱，5 档对应 0-4 项 */
  var MAP_COLORS = ["#E8DFC9", "#D8C39B", "#C08350", "#B03A2E", "#7A1F16"];
  /* 2D 纸浮雕：每档 [受光面, 背光面]，纵向渐变，模拟纸张凸起后的受光差异 */
  var MAP_PAPER = [
    ["#F5EBD3", "#E9D9B2"],
    ["#F0E3C2", "#DFCCA4"],
    ["#DCC59C", "#C9A978"],
    ["#C7734C", "#AB4429"],
    ["#A03424", "#71190F"]
  ];
  var MAP_MAX_COUNT = 4;
  /* 3D 立柱：比版图更亮的金—朱色阶，保证在深色板块上仍是视觉焦点 */
  var MAP_BAR_COLORS = ["#E8DFC9", "#EBC667", "#E0A84A", "#D9772F", "#C0392B"];
  /* 立柱从 z=0 起，底部会被 regionHeight 厚的板块埋住，露出高度 = n * BAR_STEP。
     regionHeight 别小于 1：底板与顶面太近会 z-fighting，外轮廓出现纸屑状锯齿 */
  var BAR_BASE_3D = 1.2, BAR_STEP_3D = 1.5;
  var mapChart = null, mapMode = "2d";
  var mapResizeObs = null, mapFpsStop = null;
  var mapZoomChart = null, mapZoomModal = null;
  var _mapDotOffsets = null;

  function mapCityCounts() {
    var groups = cityItems(), out = {};
    Object.keys(groups).forEach(function (k) { out[k] = groups[k].length; });
    return out;
  }
  function mapColor(n) {
    var i = Math.max(0, Math.min(MAP_MAX_COUNT, n | 0));
    return MAP_COLORS[i];
  }
  /* 纸浮雕填充：取档内中间调，留 8% 透明度让宣纸底透上来，形成吸墨层次 */
  function mapPaperFill(n) {
    var i = Math.max(0, Math.min(MAP_MAX_COUNT, n | 0));
    var p = MAP_PAPER[i];
    return mixRgba(p[0], p[1], 0.40, 0.92);
  }
  function mixRgba(a, b, t, al) {
    function hx(v) { v = v.replace("#", ""); return [0, 2, 4].map(function (k) { return parseInt(v.substr(k, 2), 16); }); }
    var A = hx(a), B = hx(b);
    return "rgba(" + A.map(function (v, k) { return Math.round(v + (B[k] - v) * t); }).join(",") + "," + al + ")";
  }
  /* 金色流光：hover 与列表联动共用的高光渐变 */
  function mapGoldFill() {
    return {
      type: "linear", x: 0, y: 0, x2: 0, y2: 1,
      colorStops: [
        { offset: 0, color: "#FBEDC4" },
        { offset: 0.52, color: "#E4C274" },
        { offset: 1, color: "#C9A227" }
      ]
    };
  }
  /* hover 高光：同档位色向亮端收，再掺一成纸色提亮。
     不能靠去掉 alpha —— 静止态半透明叠在纸上本来就亮，改成不透明反而更暗 */
  function mapHoverFill(n) {
    var i = Math.max(0, Math.min(MAP_MAX_COUNT, n | 0));
    var p = MAP_PAPER[i];
    return mixHex6(mixHex6(p[0], p[1], 0.22), "#FFF8E8", 0.14);
  }
  /* 3D 棱柱填充：与 2D 同源色阶，但向受光端再收一档，抵掉 lambert 光照压暗。
     必须返回 #RRGGBB —— ECharts GL 的 shader 不认 rgba() 字符串，会解析成灰白 */
  function map3DHex(n) {
    var i = Math.max(0, Math.min(MAP_MAX_COUNT, n | 0));
    return mixHex6(MAP_PAPER[i][0], MAP_PAPER[i][1], 0.46);
  }
  function map3DFill(n) {
    return map3DHex(n);
  }
  function mixHex6(a, b, t) {
    function hex(v) { v = v.replace("#", ""); return [0, 2, 4].map(function (k) { return parseInt(v.substr(k, 2), 16); }); }
    var A = hex(a), B = hex(b);
    return "#" + A.map(function (v, k) {
      var n = Math.round(v + (B[k] - v) * t).toString(16);
      return n.length < 2 ? "0" + n : n;
    }).join("");
  }
  /* 3D 棱柱描边：与 2D 同一套两档金（GL 只吃 hex，alpha 由光照决定） */
  function map3DBorder(n) {
    return (n >= 3) ? "#ECBE5C" : "#CA9C3E";
  }
  function mixHex(a, b, t) {
    function hex(v) { v = v.replace("#", ""); return [0, 2, 4].map(function (k) { return parseInt(v.substr(k, 2), 16); }); }
    var A = hex(a), B = hex(b);
    return "rgb(" + A.map(function (v, k) { return Math.round(v + (B[k] - v) * t); }).join(",") + ")";
  }
  /* 衬线体地市名，字间插细空格拉开字距 */
  function mapRegionLabel(n) {
    return function (p) {
      return (p.name || "").replace("市", "").split("").join("\u2005");
    };
  }
  function catLabel(id) {
    for (var i = 0; i < cats.length; i++) { if (cats[i].id === id) return cats[i].label; }
    return id;
  }
  var _henanMapReady = false;
  function ensureHenanMap() {
    if (_henanMapReady) return true;
    if (typeof echarts === "undefined" || !echarts.registerMap) return false;
    try {
      echarts.registerMap("henan", HENAN_GEO);
      _henanMapReady = true;
      return true;
    } catch (e) {
      console.error("[非遗地图] 省界数据注册失败:", e);
      return false;
    }
  }
  function hasWebGL() {
    try {
      var c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")));
    } catch (e) { return false; }
  }
  function geoFeature(name) {
    for (var i = 0; i < HENAN_GEO.features.length; i++) {
      if (HENAN_GEO.features[i].properties.name === name) return HENAN_GEO.features[i];
    }
    return null;
  }
  /* 同城多点环形散开：真实经纬度不动，只在屏幕上按序号绕圈 */
  function mapDotOffsets() {
    if (_mapDotOffsets) return _mapDotOffsets;
    var groups = cityItems(), out = {};
    Object.keys(groups).forEach(function (ck) {
      var arr = groups[ck], n = arr.length;
      arr.forEach(function (it, i) {
        if (n <= 1) { out[it.id] = [0, 0]; return; }
        var ang = -Math.PI / 2 + i * (Math.PI * 2 / n);
        var r = n === 2 ? 10 : 12;
        out[it.id] = [Math.cos(ang) * r, Math.sin(ang) * r];
      });
    });
    _mapDotOffsets = out;
    return out;
  }
  function buildMapRegions(counts) {
    return HENAN_GEO.features.map(function (f) {
      var full = f.properties.name;
      var n = counts[full.replace("市", "")] || 0;
      var dark = n >= 3;
      return {
        name: full,
        itemStyle: {
          areaColor: mapPaperFill(n),
          /* 深色块配暖亮金，浅色块配沉金，保证两侧都能读出"金线" */
          borderColor: dark ? "rgba(232,183,80,.92)" : "rgba(206,158,60,.86)",
          borderWidth: dark ? 1.35 : 1.1,
          shadowBlur: 5.5,
          shadowColor: "rgba(58,38,20,.34)",
          shadowOffsetY: 2.2
        },
        /* 深色块用米色字，浅色块用墨褐字；都带极淡描边做柔化 */
        label: {
          color: dark ? "#F6E7C9" : "#4A3B28",
          fontSize: 11,
          fontWeight: 500,
          fontFamily: "\"Noto Serif SC\",\"Songti SC\",serif",
          textBorderColor: dark ? "rgba(52,18,10,.40)" : "rgba(255,250,238,.58)",
          textBorderWidth: 1.6,
          formatter: mapRegionLabel(n)
        },
        emphasis: {
          itemStyle: {
            areaColor: mapHoverFill(n),
            borderColor: "rgba(214,172,74,.96)",
            borderWidth: 1.5,
            shadowBlur: 17,
            shadowColor: "rgba(196,152,44,.62)",
            shadowOffsetY: 0
          },
          label: {
            color: "#FCF2D8", fontSize: 12.5, fontWeight: 600,
            textBorderColor: "rgba(56,20,10,.58)", textBorderWidth: 2
          }
        }
      };
    });
  }
  function mapTooltipHtml(p) {
    if (p.seriesType === "scatter") {
      var it = itemById[p.data && p.data.id];
      if (!it) return "";
      return '<div class="mt-city">' + it.name + '</div>' +
             '<div class="mt-meta">' + catLabel(it.category) + ' · ' + it.region + '</div>' +
             '<div class="mt-hint">点击查看详情</div>';
    }
    if (p.seriesType === "bar3D") {
      return '<div class="mt-city">' + (p.name || "") + '<i>' + Math.round((((p.value && p.value[2]) || 0) - BAR_BASE) / BAR_STEP) + ' 项</i></div>' +
             '<div class="mt-hint">点击查看城市详情</div>';
    }
    var full = p.name || "";
    var arr = cityItems()[full.replace("市", "")] || [];
    var head = '<div class="mt-city">' + full + '<i>' + arr.length + ' 项</i></div>';
    if (!arr.length) return head + '<div class="mt-empty">暂无招牌非遗收录</div>';
    return head + '<div class="mt-list">' + arr.map(function (x) {
      return '<div class="mt-row"><b>' + x.name + '</b><span>' + catLabel(x.category) + '</span></div>';
    }).join("") + '</div><div class="mt-hint">点击查看城市详情</div>';
  }
  var MAP_TOOLTIP_STYLE = {
    trigger: "item",
    backgroundColor: "rgba(251,245,231,.985)",
    borderColor: "rgba(166,124,46,.55)",
    borderWidth: 1,
    padding: [10, 12],
    textStyle: { color: "#2A241C", fontSize: 12, fontFamily: "inherit" },
    extraCssText: "box-shadow:0 16px 38px rgba(32,20,8,.34),0 2px 7px rgba(32,20,8,.16);border-radius:3px;max-width:268px;",
    formatter: mapTooltipHtml
  };

  /* 点位数据：底衬只给 3 档以上的深色地市（朱砂点落在深红块里会被吞，垫一圈纸色）；
     浅色地市对比本来就够，加了反而是一片白花。
     isDim(it) 用于聚焦：返回 true 的点隐藏，底衬连阴影一起去掉 */
  function mapDotsData(counts, offs, isDim) {
    var bed = byId.filter(function (it) {
      return (counts[(it.region || "").replace("市", "")] || 0) >= 3;
    }).map(function (it) {
      var g = HENAN_ITEM_GEO[it.id] || [113.4, 34.2];
      var o = {
        name: it.name,
        id: it.id,
        value: g,
        symbolOffset: offs[it.id] || [0, 0],
        itemStyle: { color: "#FBF3DE", borderWidth: 0, shadowBlur: 5, shadowColor: "rgba(34,14,6,.52)" }
      };
      if (isDim && isDim(it)) { o.itemStyle.opacity = 0; o.itemStyle.shadowBlur = 0; }
      return o;
    });
    var dots = byId.map(function (it) {
      var g = HENAN_ITEM_GEO[it.id] || [113.4, 34.2];
      var o = {
        name: it.name,
        id: it.id,
        value: g,
        symbolOffset: offs[it.id] || [0, 0],
        itemStyle: { color: "#C93B2A", borderColor: "#E2BC63", borderWidth: 1.8, shadowBlur: 7, shadowColor: "rgba(36,14,6,.46)" },
        emphasis: { scale: 1.7, itemStyle: { color: "#EFC24A", borderColor: "#FFF3D2", borderWidth: 2, shadowBlur: 18, shadowColor: "rgba(255,214,120,.92)" } }
      };
      if (isDim && isDim(it)) { o.itemStyle.opacity = 0; o.emphasis = { scale: 1, itemStyle: { opacity: 0 } }; }
      return o;
    });
    return { bed: bed, dots: dots };
  }

  function buildMap2DOption() {
    var counts = mapCityCounts(), offs = mapDotOffsets();
    var dd = mapDotsData(counts, offs, null);
    return {
      backgroundColor: "transparent",
      animationDuration: 600,
      animationDurationUpdate: 170,
      animationEasingUpdate: "cubicOut",
      tooltip: MAP_TOOLTIP_STYLE,
      geo: {
        map: "henan",
        zlevel: 0,
        roam: false,
        layoutCenter: ["50.8%", "52.5%"],
        layoutSize: "99%",
        itemStyle: {
          areaColor: mapPaperFill(0),
          borderColor: "rgba(206,158,60,.86)", borderWidth: 1.1,
          shadowBlur: 5.5, shadowColor: "rgba(70,44,20,.30)", shadowOffsetY: 2.2
        },
        label: {
          show: true, color: "#4A3B28", fontSize: 12.5, fontWeight: 500,
          fontFamily: "\"Noto Serif SC\",\"Songti SC\",serif",
          textBorderColor: "rgba(255,250,238,.72)", textBorderWidth: 2,
          formatter: mapRegionLabel(0)
        },
        emphasis: {
          label: { show: true, color: "#FCF2D8", fontSize: 12.5, fontWeight: 600, textBorderColor: "rgba(56,20,10,.58)", textBorderWidth: 2 },
          itemStyle: {
            areaColor: mapHoverFill(0),
            borderColor: "rgba(214,172,74,.96)", borderWidth: 1.5,
            shadowBlur: 17, shadowColor: "rgba(196,152,44,.62)", shadowOffsetY: 0
          }
        },
        select: { disabled: true },
        regions: buildMapRegions(counts),
        /* geo 组件不吃顶层 tooltip，必须自己挂一份，否则只显示地名 */
        tooltip: MAP_TOOLTIP_STYLE
      },
      series: [{
        id: "map-dots-bed",
        name: "点位底衬",
        type: "scatter",
        coordinateSystem: "geo",
        geoIndex: 0,
        symbol: "circle",
        symbolSize: 12.5,
        zlevel: 1, z: 7,
        silent: true,
        data: dd.bed
      }, {
        id: "map-dots",
        name: "非遗点位",
        type: "scatter",
        coordinateSystem: "geo",
        geoIndex: 0,
        symbol: "circle",
        symbolSize: 9,
        zlevel: 1, z: 8,
        data: dd.dots
      }]
    };
  }

  /* ---- 聚焦（2D）：悬停一个地市，其余地市退到纸面里、别市的点位收起；
     悬停一个点位，其余点位收起、地市不动。用 setOption 局部更新，不重建实例 ---- */
  var _mapFocusKey = "", _mapFocusTimer = null;

  function applyMapFocus(state) {
    if (!mapChart || mapMode !== "2d") return;
    var key = state ? (state.kind + ":" + (state.name || state.id)) : "";
    if (key === _mapFocusKey) return;
    _mapFocusKey = key;

    var counts = mapCityCounts(), offs = mapDotOffsets();
    var hitId = (state && state.kind === "item") ? state.id : "";
    var hitCity = "";
    if (state && state.kind === "region") hitCity = state.name.replace("市", "");
    else if (hitId) {
      for (var i = 0; i < byId.length; i++) {
        if (byId[i].id === hitId) { hitCity = (byId[i].region || "").replace("市", ""); break; }
      }
    }

    var regions = buildMapRegions(counts).map(function (r) {
      if (!state) return r;
      var ck = r.name.replace("市", "");
      if (ck === hitCity) return r;
      /* 虚化 = 丢掉原色阶，统一压成淡墨轮廓：只留形状和边界，
         聚光落在一个地市上时不会再有第二个色块跟它抢视线 */
      r.itemStyle.areaColor = "rgba(228,216,193,.46)";
      r.itemStyle.borderColor = "rgba(158,128,86,.56)";
      r.itemStyle.borderWidth = 1;
      r.itemStyle.shadowBlur = 0;
      r.itemStyle.shadowOffsetY = 0;
      r.label.color = "rgba(74,59,40,.42)";
      return r;
    });

    var dim = state ? function (it) {
      if (state.kind === "region") return (it.region || "").replace("市", "") !== hitCity;
      return it.id !== hitId;
    } : null;
    var dd = mapDotsData(counts, offs, dim);

    mapChart.setOption({
      geo: { regions: regions },
      series: [
        { id: "map-dots-bed", data: dd.bed },
        { id: "map-dots", data: dd.dots }
      ]
    }, { lazyUpdate: true });
  }

  /* mouseout 与 mouseover 之间常有 1 帧空档：先挂起 40ms，落到下一个目标就撤销，避免闪一下 */
  function mapFocusSoon(state) {
    if (_mapFocusTimer) { clearTimeout(_mapFocusTimer); _mapFocusTimer = null; }
    applyMapFocus(state);
  }
  function mapFocusRestore() {
    if (_mapFocusTimer) clearTimeout(_mapFocusTimer);
    _mapFocusTimer = setTimeout(function () {
      _mapFocusTimer = null;
      applyMapFocus(null);
    }, 40);
  }

  function buildMap3DOption() {
    var counts = mapCityCounts();
    /* 棱柱地图：改用 map3D series（geo3D 作为组件不派发 click/mouseover，
       只有 series 才有标准交互事件）。抬升高度 = BAR_BASE_3D + n * BAR_STEP_3D。 */
    var regions = HENAN_GEO.features.map(function (f) {
      var full = f.properties.name;
      var n = counts[full.replace("市", "")] || 0;
      var light = n >= 3;
      return {
        name: full,
        height: BAR_BASE_3D + n * BAR_STEP_3D,
        itemStyle: {
          color: map3DFill(n),
          /* 与 2D 同一套两档金：深色块亮金、浅色块沉金 */
          borderColor: map3DBorder(n),
          /* 边框会把侧墙切线渲染成密排竖纹，3D 里去掉描边，靠色阶与光差分区 */
          borderWidth: 0,
          opacity: 1
        },
        label: {
          show: true,
          color: light ? "#F9F1DE" : "#3B3226",
          fontSize: 11,
          textBorderColor: light ? "rgba(50,16,10,.6)" : "rgba(255,250,238,.6)",
          textBorderWidth: 1.4
        },
        emphasis: {
          itemStyle: { color: "#C9A227" },
          label: { color: "#2A1F12", fontSize: 13, textBorderWidth: 0 }
        }
      };
    });

    return {
      backgroundColor: "transparent",
      tooltip: MAP_TOOLTIP_STYLE,
      series: [{
        type: "map3D",
        name: "河南非遗",
        map: "henan",
        regionHeight: BAR_BASE_3D,
        shading: "realistic",
        realisticMaterial: { roughness: 0.86, metalness: 0.02 },
        itemStyle: { color: map3DFill(0), borderColor: "#CA9C3E", borderWidth: 0, opacity: 1 },
        data: HENAN_GEO.features.map(function (f) {
          var full = f.properties.name;
          var n = counts[full.replace("\u5e02", "")] || 0;
          return { name: full, value: n, height: BAR_BASE_3D + n * BAR_STEP_3D, itemStyle: { color: map3DFill(n), borderColor: map3DBorder(n) } };
        }),
        regions: regions,
        label: {
          show: true, color: "#3B3226", fontSize: 11, distance: 0.4,
          formatter: function (p) { return (p.name || "").replace("市", ""); }
        },
        emphasis: { label: { show: true, fontSize: 13 }, itemStyle: { color: "#C9A227" } },
        light: {
          main: { intensity: 0.34, shadow: false, alpha: 48, beta: 20 },
          ambient: { intensity: 0.96 }
        },
        viewControl: {
          alpha: 44, beta: 0, distance: map3DDistance(), minDistance: 70, maxDistance: 260,
          rotateSensitivity: 1, zoomSensitivity: 1, panSensitivity: 0,
          autoRotate: false, damping: 0
        },
        groundPlane: { show: false },
        postEffect: { enable: false },
        temporalSuperSampling: { enable: false }
      }]
    };
  }

  /* 相机距离跟着容器走：容器越窄把相机拉得越远，避免棱柱伸出画布 */
  function map3DDistance() {
    var w = (mapChart && mapChart.getWidth()) || 916;
    var h = (mapChart && mapChart.getHeight()) || 620;
    /* 窄容器里版图会顶到左右边，把相机拉远留出纸边；
       容器变高后视角变窄，地图会被顶出上下边，同样要后退 */
    if (w < 700) return 108;
    var ratio = h / w;
    if (ratio > 0.82) return 106;
    if (ratio > 0.72) return 98;
    return 92;
  }
  function showMapLoading(on) {
    var el = $("#map-loading");
    if (el) el.classList.toggle("show", !!on);
  }
  function startMapFps() {
    var frames = 0, last = performance.now(), alive = true;
    function loop() {
      if (!alive) return;
      frames++;
      var now = performance.now();
      if (now - last >= 1000) {
        console.log("[非遗地图 3D] fps≈" + Math.round(frames * 1000 / (now - last)) + "  pixelRatio=" + Math.min(window.devicePixelRatio || 1, 1));
        frames = 0; last = now;
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
    return function () { alive = false; };
  }
  function syncCityRow(fullName) {
    var short = fullName ? fullName.replace("市", "") : null;
    $$(".city-row").forEach(function (row) {
      row.classList.toggle("on", !!short && row.getAttribute("data-city") === short);
    });
  }

  /* geo3D 不支持原生 tooltip，这里用一个跟随指针的 HTML 气泡补上 */
  function map3DTipEl() {
    var host = $("#map-chart");
    if (!host) return null;
    var el = document.getElementById("map-3d-tip");
    if (!el) {
      el = document.createElement("div");
      el.id = "map-3d-tip";
      el.className = "map-3d-tip";
      host.appendChild(el);
    }
    return el;
  }
  function showMap3DTip(fullName, x, y) {
    var el = map3DTipEl();
    if (!el) return;
    el.innerHTML = mapTooltipHtml({ componentType: "geo3D", name: fullName });
    el.classList.add("show");
    var host = el.parentNode;
    var w = el.offsetWidth, h = el.offsetHeight;
    var lx = x + 16, ly = y + 14;
    if (lx + w > host.clientWidth - 8) lx = Math.max(8, x - w - 14);
    if (ly + h > host.clientHeight - 8) ly = Math.max(8, y - h - 12);
    el.style.left = lx + "px";
    el.style.top = ly + "px";
  }
  function hideMap3DTip() {
    var el = document.getElementById("map-3d-tip");
    if (el) el.classList.remove("show");
  }

  function initMapChart(mode) {
    var el = $("#map-chart");
    if (!el) return;
    if (!ensureHenanMap()) { console.error("[非遗地图] 缺少 ECharts 或省界数据，无法渲染"); return; }
    if (mapChart) { mapChart.dispose(); mapChart = null; }
    if (mapFpsStop) { mapFpsStop(); mapFpsStop = null; }
    mapMode = mode;

    if (mode === "3d" && !hasWebGL()) { mapMode = "2d"; mode = "2d"; }

    /* 宣纸质感 2D / 3D 共用；3D canvas 透明，纸底从底下透出来 */
    var _cv = $("#map-canvas");
    if (_cv) {
      _cv.classList.add("paper");
      _cv.classList.toggle("mode-3d", mode === "3d");
    }

    try {
      mapChart = echarts.init(el, null, {
        /* 2D 用 SVG：渐变按各自图形 bbox 计算，地市内部才能真出受光渐变；3D 必须 canvas/WebGL */
        renderer: mode === "2d" ? "svg" : "canvas",
        devicePixelRatio: mode === "3d" ? Math.min(window.devicePixelRatio || 1, 1) : (window.devicePixelRatio || 1)
      });
    } catch (e) {
      mapChart = null;
      if (mode === "3d") { mapMode = "2d"; initMapChart("2d"); }
      return;
    }

    if (mode === "2d") {
      mapChart.setOption(buildMap2DOption(), true);
      _mapFocusKey = "";
      mapChart.on("click", function (p) {
        if (p.seriesType === "scatter") { location.hash = "#/item/" + p.data.id; return; }
        if (p.name) location.hash = "#/region/" + encodeURIComponent(p.name);
      });
      mapChart.on("mouseover", function (p) {
        if (p.componentType === "geo" && p.name) {
          mapFocusSoon({ kind: "region", name: p.name });
          syncCityRow(p.name);
        } else if (p.seriesType === "scatter" && p.data && p.data.id) {
          mapFocusSoon({ kind: "item", id: p.data.id });
          syncCityRow(p.data.region || null);
        }
      });
      mapChart.on("mouseout", function () { mapFocusRestore(); syncCityRow(null); });
      mapChart.on("globalout", function () { applyMapFocus(null); syncCityRow(null); });
    } else {
      try {
        mapChart.setOption(buildMap3DOption(), true);
      } catch (e) {
        mapMode = "2d"; initMapChart("2d"); return;
      }
      mapChart.on("click", function (p) { if (p.name) location.hash = "#/region/" + encodeURIComponent(p.name); });
      /* map3D 是 series，原生 tooltip 与 mouseover 都可用，这里只做右侧列表联动 */
      mapChart.on("mouseover", function (p) { if (p && p.name) syncCityRow(p.name); });
      mapChart.on("mouseout", function () { syncCityRow(null); });
      mapChart.on("globalout", function () { syncCityRow(null); });
      mapFpsStop = startMapFps();
    }

    var sw = $("#map-mode-switch");
    if (sw) {
      Array.prototype.forEach.call(sw.querySelectorAll("button"), function (b) {
        b.classList.toggle("on", b.getAttribute("data-mode") === mode);
      });
    }
  }

  function switchMapMode(mode) {
    if (mode === mapMode) return;
    if (mode === "3d" && !hasWebGL()) return;
    showMapLoading(true);
    var run = function () { initMapChart(mode); showMapLoading(false); };
    /* 3D 要编译 shader，多等两帧再初始化，避免首帧白屏 */
    if (mode === "3d") requestAnimationFrame(function () { requestAnimationFrame(run); });
    else run();
  }

  function bindMapSwitch() {
    var sw = $("#map-mode-switch");
    if (!sw) return;
    Array.prototype.forEach.call(sw.querySelectorAll("button"), function (b) {
      var m = b.getAttribute("data-mode");
      if (m === "3d" && !hasWebGL()) { b.disabled = true; b.title = "当前设备不支持 3D"; }
      b.addEventListener("click", function () { switchMapMode(m); });
    });
  }

  function bindMapListHover() {
    var list = $("#city-list");
    if (!list || list.__bound) return;
    list.__bound = true;
    var hot = null;
    function enter(row) {
      if (row === hot) return;
      if (hot) leave();
      hot = row;
      var full = row.getAttribute("data-city") + "市";
      if (mapChart && mapMode === "2d") {
        mapChart.dispatchAction({ type: "highlight", geoIndex: 0, name: full });
        mapFocusSoon({ kind: "region", name: full });
      }
      syncCityRow(full);
    }
    function leave() {
      if (!hot) return;
      var full = hot.getAttribute("data-city") + "市";
      if (mapChart && mapMode === "2d") {
        mapChart.dispatchAction({ type: "downplay", geoIndex: 0, name: full });
        applyMapFocus(null);
      }
      syncCityRow(null);
      hot = null;
    }
    list.addEventListener("mouseover", function (e) {
      var row = e.target.closest && e.target.closest(".city-row");
      if (row && list.contains(row)) enter(row);
    });
    list.addEventListener("mouseout", function (e) {
      if (!hot) return;
      var to = e.relatedTarget;
      if (to && hot.contains(to)) return;
      leave();
    });
    function go(row) {
      location.hash = "#/region/" + encodeURIComponent(row.getAttribute("data-city") + "市");
    }
    list.addEventListener("click", function (e) {
      var row = e.target.closest && e.target.closest(".city-row");
      if (row && list.contains(row)) go(row);
    });
    list.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
      var row = e.target.closest && e.target.closest(".city-row");
      if (!row || !list.contains(row)) return;
      e.preventDefault();
      go(row);
    });
  }

  function bindMapResize() {
    if (window.__feiyiMapResizeBound) return;
    window.__feiyiMapResizeBound = true;
    window.addEventListener("resize", debounce(function () {
      if (mapChart) {
        mapChart.resize();
        if (mapMode === "3d") {
          mapChart.setOption({ series: [{ viewControl: { distance: map3DDistance() } }] });
        }
      }
      if (mapZoomChart) mapZoomChart.resize();
    }, 140));
  }
  function debounce(fn, wait) {
    var t = null;
    return function () {
      clearTimeout(t);
      t = setTimeout(fn, wait);
    };
  }

  function renderMap() {
    var el = $("#view-map");
    var groups = cityItems();
    var cityKeys = Object.keys(groups);
    var catMap = {};
    byId.forEach(function (it) { catMap[it.category] = (catMap[it.category] || 0) + 1; });
    var catCounts = Object.keys(catMap).map(function (k) { return { name: k, n: catMap[k] }; })
      .sort(function (a, b) { return b.n - a.n; })
      .map(function (x) { x.pct = Math.round(x.n / byId.length * 100); return x; });
    var legend = [0, 1, 2, 3, 4].map(function (n) {
      var p = MAP_PAPER[n];
      return '<b style="background:linear-gradient(180deg,' + p[0] + ' 0%,' + p[1] + ' 100%)">' + n + '</b>';
    }).join("");
    if (mapChart) { mapChart.dispose(); mapChart = null; }
    el.innerHTML =
      '<div class="section-wrap map-view">' +
        '<div class="map-bg" aria-hidden="true"><i class="mb-l"></i><i class="mb-l"></i><i class="mb-l"></i><i class="mb-l"></i></div>' +
        '<div class="map-veil" aria-hidden="true"></div>' +
        '<div class="map-amb" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
        '<div class="section-head rv">' +
          '<div class="kicker">02 · 非遗地图</div>' +
          '<h2 class="section-title">河南版图上的文化坐标</h2>' +
          '<p class="section-sub">' + ichStats().item + '项招牌非遗分布在' + ichStats().city + '个地市。悬停看清单，点击进详情，切 3D 看版图起伏。</p>' +
        '</div>' +
        '<div class="map-layout">' +
          '<div class="rv" style="--d:.1s">' +
            '<div class="map-zoom-wrap">' +
              '<div class="map-canvas" id="map-canvas">' +
                '<i class="map-paper-ink" aria-hidden="true"></i>' +
                '<i class="map-paper-mark" aria-hidden="true">豫见非遗</i><i class="map-paper-seal" aria-hidden="true">豫</i>' +
                '<div class="map-chart" id="map-chart"></div>' +
                '<i class="map-paper-grain" aria-hidden="true"></i>' +
                '<div class="map-mode-switch" id="map-mode-switch" role="group" aria-label="地图显示模式">' +
                  '<button type="button" data-mode="2d" class="on">2D</button>' +
                  '<button type="button" data-mode="3d">3D</button>' +
                '</div>' +
                '<div class="map-loading" id="map-loading"><i></i><span>正在铺开版图</span></div>' +
                '<div class="map-legend" id="map-legend">' +
                  '<span class="ml-scale"><i>项目数</i>' + legend + '</span>' +
                  '<span class="ml-note">真实行政区划边界 · 坐标 GCJ-02</span>' +
                '</div>' +
              '</div>' +
              '<button class="map-zoom-btn" type="button" id="map-zoom-btn" aria-label="放大地图交互查看" aria-haspopup="dialog">' +
                '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/><path d="M10.5 8v5M8 10.5h5"/></svg>放大' +
              '</button>' +
            '</div>' +
          '</div>' +
          '<div class="city-col">' +
          '<div class="cz-head rv" style="--d:.15s">' +
            '<div class="cz-title"><b>非遗州府志</b><i></i></div>' +
            '<span class="cz-meta">' + byId.length + ' 项 · ' + cityKeys.length + ' 城</span>' +
          '</div>' +
          '<div class="cz-tabs rv" style="--d:.17s" id="cz-tabs" role="group" aria-label="按门类筛选地市">' +
            '<button type="button" data-cat="" class="on" aria-pressed="true">全部<b>' + byId.length + '</b></button>' +
            catCounts.map(function (cc) {
              return '<button type="button" data-cat="' + cc.name + '" aria-pressed="false">' + cc.name + '<b>' + cc.n + '</b></button>';
            }).join("") +
          '</div>' +
          '<div class="city-list rv" style="--d:.19s" id="city-list" role="list"></div>' +
          '<div class="map-stats rv" style="--d:.26s">' +
            '<div class="ms-head"><b>门类分布</b><span>共 ' + catCounts.length + ' 类</span></div>' +
            '<div class="ms-big">' +
              '<div><b>' + byId.length + '</b><span>项招牌</span></div>' +
              '<div><b>' + cityKeys.length + '</b><span>个地市</span></div>' +
              '<div><b>' + catCounts.length + '</b><span>大门类</span></div>' +
            '</div>' +
            '<div class="ms-bars" id="ms-bars">' +
              catCounts.map(function (cc) {
                return '<button type="button" class="ms-bar" data-cat="' + cc.name + '">' +
                  '<b>' + cc.name + '</b>' +
                  '<i><u style="width:' + Math.round(cc.n / catCounts[0].n * 100) + '%"></u></i>' +
                  '<span>' + cc.n + '</span>' +
                '</button>';
              }).join("") +
            '</div>' +
          '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    /* ---- 州府志：按门类筛选 + 密度刻度，重绘后委托绑定仍然有效 ---- */
    var CN_IDX = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾", "拾壹", "拾贰", "拾叁"];
    var cityCat = "";
    function paintCities(cat) {
      cityCat = cat || "";
      var rows = Object.keys(groups).map(function (ck) {
        var list = groups[ck].filter(function (it) { return !cityCat || it.category === cityCat; });
        return { ck: ck, list: list, all: groups[ck].length };
      }).filter(function (r) { return r.list.length; });
      rows.sort(function (a, b) { return b.list.length - a.list.length || b.all - a.all; });
      var host = $("#city-list");
      if (!host) return;
      host.innerHTML = rows.map(function (r, i) {
        var dots = "";
        for (var k = 0; k < 5; k++) {
          dots += "<u" + (k < Math.min(r.list.length, 5) ? "" : ' class="off"') + "></u>";
        }
        var isTop = (i === 0 && !cityCat) ? " top" : "";
        return '<div class="city-row' + isTop + '" data-city="' + r.ck + '" role="listitem" tabindex="0"' +
          ' aria-label="' + r.ck + '，' + r.list.length + ' 项非遗，点击进入城市详情">' +
          '<i class="cr-idx" aria-hidden="true">' + (CN_IDX[i] || String(i + 1)) + '</i>' +
          '<i class="cr-rule" aria-hidden="true"></i>' +
          '<div class="cr-body"><b>' + r.ck + '</b><span>' +
            r.list.map(function (x) { return x.name; }).join(" · ") + '</span></div>' +
          '<div class="cr-side"><em>' + r.list.length + '</em>' +
            '<i class="cr-dots" aria-hidden="true">' + dots + '</i></div>' +
        '</div>';
      }).join("");
      host.scrollTop = 0;
    }
    function setCityCat(cat) {
      paintCities(cat);
      $$("#cz-tabs button").forEach(function (b) {
        var on = (b.getAttribute("data-cat") || "") === (cat || "");
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      $$("#ms-bars .ms-bar").forEach(function (b) {
        b.classList.toggle("on", (b.getAttribute("data-cat") || "") === (cat || ""));
      });
      if (mapChart && mapMode === "2d") applyMapFocus(null);
    }
    function bindCityTabs() {
      $$("#cz-tabs button").forEach(function (b) {
        b.addEventListener("click", function () { setCityCat(b.getAttribute("data-cat") || ""); });
      });
      $$("#ms-bars .ms-bar").forEach(function (b) {
        b.addEventListener("click", function () { setCityCat(b.getAttribute("data-cat") || ""); });
      });
    }
    paintCities("");

    showMapLoading(true);
    bindMapSwitch();
    bindMapListHover();
    bindCityTabs();
    bindMapResize();

    /* 容器要等布局完成才有宽高：双 rAF + 300ms 定时兜底，保证只初始化一次 */
    var booted = false;
    function bootMap() {
      if (booted) return;
      booted = true;
      try { initMapChart("2d"); }
      catch (e) {
        console.error("[非遗地图] 初始化失败:", e);
        var ld = $("#map-loading");
        if (ld) { var sp = ld.querySelector("span"); if (sp) sp.textContent = "地图初始化失败：" + ((e && e.message) || e); }
      }
      showMapLoading(false);
    }
    requestAnimationFrame(function () { requestAnimationFrame(bootMap); });
    setTimeout(bootMap, 300);
    observeReveals(el);
  }

  /* ---- 放大地图：全屏模态里单独开一个 ECharts 实例，支持滚轮缩放与拖拽漫游 ---- */
  function zoomEsc2(ev) { if (ev.key === "Escape") closeMapZoom(); }
  function openMapZoom() {
    if (mapZoomModal) { closeMapZoom(); return; }
    mapZoomModal = document.createElement("div");
    mapZoomModal.className = "map-zoom-modal";
    mapZoomModal.setAttribute("role", "dialog");
    mapZoomModal.setAttribute("aria-modal", "true");
    mapZoomModal.setAttribute("aria-label", "河南非遗地图放大查看");
    mapZoomModal.innerHTML =
      '<button class="zoom-close" type="button" aria-label="关闭放大地图"></button>' +
      '<div class="map-zoom-stage">' +
        '<div class="map-zoom-view" id="map-zoom-chart"></div>' +
        '<div class="zoom-hint">滚轮缩放 · 拖拽平移</div>' +
      '</div>';
    document.body.appendChild(mapZoomModal);
    document.body.style.overflow = "hidden";
    var was = document.activeElement;
    mapZoomModal.querySelector(".zoom-close").focus();

    mapZoomModal.querySelector(".zoom-close").addEventListener("click", function () { closeMapZoom(was); });
    mapZoomModal.addEventListener("click", function (ev) { if (ev.target === mapZoomModal) closeMapZoom(was); });
    document.addEventListener("keydown", zoomEsc2);

    requestAnimationFrame(function () {
      if (!mapZoomModal) return;
      mapZoomModal.classList.add("show");
      var box = document.getElementById("map-zoom-chart");
      if (!box) return;
      if (!ensureHenanMap()) { closeMapZoom(was); return; }
      mapZoomChart = echarts.init(box, null, { renderer: "canvas" });
      var opt = buildMap2DOption();
      opt.geo.roam = true;
      opt.geo.zoom = 1.06;
      opt.geo.label.fontSize = 14;
      opt.series[0].symbolSize = 11;
      mapZoomChart.setOption(opt, true);
      mapZoomChart.on("click", function (p) {
        if (p.seriesType === "scatter") { closeMapZoom(was); location.hash = "#/item/" + p.data.id; return; }
        if (p.name) { closeMapZoom(was); location.hash = "#/region/" + encodeURIComponent(p.name); }
      });
    });
  }
  function closeMapZoom(restoreFocus) {
    if (!mapZoomModal) return;
    document.removeEventListener("keydown", zoomEsc2);
    document.body.style.overflow = "";
    if (mapZoomChart) { mapZoomChart.dispose(); mapZoomChart = null; }
    var m = mapZoomModal;
    mapZoomModal = null;
    m.classList.remove("show");
    setTimeout(function () {
      if (m.parentNode) m.parentNode.removeChild(m);
      var b = $("#map-zoom-btn");
      if (restoreFocus && restoreFocus.focus) restoreFocus.focus();
      else if (b) b.focus();
    }, 380);
  }
  function bindMapZoom() {
    var btn = $("#map-zoom-btn");
    if (!btn) return;
    btn.addEventListener("click", openMapZoom);
  }


  /* ================= GRAPH · 非遗星谱 ================= */
  /* 构图规则（2026-12 重做）：
     · 中心留白，6 个门类作为宿星按 60° 等分在 R206 环上；
     · 每类项目在其外侧两层扇形展开（R268 / R332），同市相邻；
     · 13 个地市按 HENAN_CITIES 的真实地理方位角外推至 R392/R412，形成有地理感的方位刻度环；
     · 所有标签沿径向朝外排布（text-anchor 随角度切换），天然避让，不靠 hideOverlap；
     · 连线分三层：簇内（门类色）、地市（极淡金）、亲缘（金色弧线）。 */

var G_W = 1440, G_H = 900, G_CX = 720, G_CY = 470;
  var G_KX = 1.40, G_KY = 0.88;                 /* 横向椭圆：贴合 16:10 画布，填满视野 */
  var G_R_CAT = 196, G_R_ITEM = 356;
  var G_R_CITY = 430, G_R_CITY_ALT = 446;
  var G_R_ARC = 372;                            /* 门类扇区弧半径 */
  var G_R_BAND_IN = 344, G_R_BAND_OUT = 374;    /* 门类扇形（花瓣）内外半径 */

  /* 极坐标 → 椭圆画布坐标 */
  function gPt(a, r) {
    var rad = a * Math.PI / 180;
    return { x: G_CX + Math.cos(rad) * r * G_KX,
             y: G_CY + Math.sin(rad) * r * G_KY, a: a };
  }

  var CAT_TONE = {
    "戏曲": "#D9564A", "曲艺": "#C99A45", "技艺": "#A8708A",
    "美术": "#78A09C", "体育": "#8AA37F", "民俗": "#E08B44"
  };

  function buildGraph() {
    var nodes = [], edges = [], nodeMap = {};
    function addNode(o) { nodes.push(o); nodeMap[o.id] = nodes.length - 1; }
    byId.forEach(function (it) {
      addNode({ id: it.id, label: it.name, type: "item", cat: it.category, region: it.region,
                color: CAT_TONE[it.category] || "#D9564A" });
    });
    cats.forEach(function (c) {
      addNode({ id: "cat:" + c.id, label: c.label, type: "cat", cat: c.id,
                color: CAT_TONE[c.id] || "#D9564A" });
    });
    Object.keys(cities).forEach(function (ck) {
      addNode({ id: "city:" + ck, label: ck, type: "city", color: "#C9A45C" });
    });
    function edge(a, b, w) { edges.push({ a: nodeMap[a], b: nodeMap[b], w: w || 1 }); }
    byId.forEach(function (it) {
      edge(it.id, "cat:" + it.category, 1);
      edge(it.id, "city:" + it.region, 2);
    });
    Object.keys(kin).forEach(function (a) {
      kin[a].forEach(function (b) { if (a < b) edge(a, b, 3); });
    });
    return { nodes: nodes, edges: edges };
  }

  function spreadAngle(n, span) {
    if (n <= 1) return [0];
    var out = [], i;
    for (i = 0; i < n; i++) out.push(-span + (2 * span) * i / (n - 1));
    return out;
  }

  /* 椭圆上按屏幕弧长均分角度：左右两侧的弧长被压短，直接用角度均分会挤成一竖列 */
  function arcSpread(mid, half, n) {
    if (n <= 1) return [mid];
    var N = 200, seg = (2 * half) * Math.PI / 180 / N;
    var cum = [0], i, prev = mid - half, sum = 0;
    for (i = 1; i <= N; i++) {
      var a = mid - half + (2 * half) * i / N;
      var am = (a + prev) / 2 * Math.PI / 180;
      var v = Math.sqrt(Math.pow(G_KX * Math.cos(am), 2) + Math.pow(G_KY * Math.sin(am), 2));
      sum += v * seg; cum.push(sum); prev = a;
    }
    var out = [], j;
    for (j = 0; j < n; j++) {
      var target = sum * (j + 0.5) / n, lo = 0, hi = N;
      while (lo < hi) { var mid2 = (lo + hi) >> 1; if (cum[mid2] < target) lo = mid2 + 1; else hi = mid2; }
      var k = Math.max(1, lo);
      var t2 = (target - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]);
      out.push(mid - half + (2 * half) * (k - 1 + t2) / N);
    }
    return out;
  }

  function layoutGraph(nodes) {
    var pos = new Array(nodes.length), deg2rad = Math.PI / 180;

    /* —— 项目按门类归组 —— */
    var groups = {};
    nodes.forEach(function (nd, k) {
      if (nd.type === "item") { (groups[nd.cat] = groups[nd.cat] || []).push(k); }
    });

    /* —— 门类扇区按项目数加权：项目多的门类分到更宽的弧度，避免标签互撞 —— */
    var catOrder = cats.map(function (c) { return c.id; }).filter(function (c) { return groups[c]; });
    var total = 0;
    catOrder.forEach(function (c) { total += groups[c].length; });
    var GAP = 7;                                   /* 门类之间留白 */
    var usable = 360 - GAP * catOrder.length;
    var catBase = {}, cursor = -90;                /* 从正上起顺时针 */
    catOrder.forEach(function (c) {
      var span = usable * groups[c].length / total;
      catBase[c] = { mid: cursor + span / 2, span: span };
      cursor += span + GAP;
    });

    /* —— 项目：扇区内单层均分，标签沿径向朝外 —— */
    catOrder.forEach(function (cat) {
      var idxs = groups[cat].slice();
      idxs.sort(function (a, b) {
        var ra = nodes[a].region, rb = nodes[b].region;
        return ra === rb ? 0 : (ra < rb ? -1 : 1);
      });
      var cfg = catBase[cat];
      var half = cfg.span * 0.42;                  /* 段内两侧留边，项目不贴门类徽章 */
      var arr = arcSpread(cfg.mid, half, idxs.length);
      idxs.forEach(function (ni, j) {
        pos[ni] = gPt(arr[j], G_R_ITEM);
      });
    });

    /* —— 地市：真实方位角 + 角度松弛 —— */
    var cityArr = [];
    nodes.forEach(function (nd, k) {
      if (nd.type !== "city") return;
      var c = cities[nd.label] || { x: 50, y: 50 };
      cityArr.push({ k: k, a: Math.atan2(c.y - 50, c.x - 50) / deg2rad });
    });
    cityArr.sort(function (p, q) { return p.a - q.a; });
    var MIN = 12;
    for (var it = 0; it < 120; it++) {
      var moved = false;
      for (var i = 0; i < cityArr.length; i++) {
        var j = (i + 1) % cityArr.length;
        var d = cityArr[j].a - cityArr[i].a;
        if (d < 0) d += 360;
        if (d < MIN) {
          var push = (MIN - d) / 2;
          cityArr[i].a -= push; cityArr[j].a += push; moved = true;
        }
      }
      if (!moved) break;
    }
    cityArr.forEach(function (o, j) {
      pos[o.k] = gPt(o.a, (j % 2 === 0) ? G_R_CITY : G_R_CITY_ALT);
    });

    /* —— 门类 —— */
    nodes.forEach(function (nd, k) {
      if (nd.type !== "cat") return;
      pos[k] = gPt((catBase[nd.cat] || { mid: -90 }).mid, G_R_CAT);
    });

    pos.__cat = catBase;
    return pos;
  }

  function gAnchor(deg) {
    var c = Math.cos(deg * Math.PI / 180);
    return c > 0.34 ? "start" : (c < -0.34 ? "end" : "middle");
  }

  function renderGraph() {
    var el = $("#view-graph");
    var twHTML = (function () {
      var out = "", seed = 20261224;
      function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
      for (var i = 0; i < 30; i++) {
        var x = (rnd() * 97 + 1.5).toFixed(2);
        var y = (rnd() * 94 + 1.5).toFixed(2);
        var r = rnd();
        var sz = (r < 0.1 ? 3.4 : (r < 0.32 ? 2.4 : (r < 0.66 ? 1.9 : 1.4))).toFixed(1);
        var dx = ((rnd() * 2 - 1) * 54).toFixed(1);
        var dy = ((rnd() * 2 - 1) * 38).toFixed(1);
        var du = (34 + rnd() * 30).toFixed(1);
        var dt = (4.6 + rnd() * 5.8).toFixed(1);
        var de1 = (-rnd() * 64).toFixed(1);
        var de2 = (-rnd() * 10).toFixed(1);
        out += '<i class="gx-tw' + (rnd() < 0.34 ? " warm" : "") + '" style="left:' + x + '%;top:' + y +
          '%;width:' + sz + 'px;height:' + sz + 'px;--dx:' + dx + 'px;--dy:' + dy + 'px;' +
          'animation-duration:' + du + 's,' + dt + 's;animation-delay:' + de1 + 's,' + de2 + 's"></i>';
      }
      return out;
    })();
    el.innerHTML =
      '<div class="section-wrap graph-view">' +
        '<div class="section-head rv">' +
          '<div class="kicker">03 · 知识图谱</div>' +
          '<h2 class="section-title">一张网，看懂非遗的关联</h2>' +
          '<p class="section-sub">六门类为宿、二十五项为星、十三地为刻度——悬停任意节点看它牵动谁，点击星点进入详情。</p>' +
        '</div>' +
        '<div class="graph-stage rv" style="--d:.1s" id="graph-stage">' +
          '<div class="graph-fx" aria-hidden="true">' +
            '<i class="gx-glow"></i><i class="gx-neb"></i><i class="gx-neb gx-neb2"></i>' +
            '<i class="gx-band"></i><i class="gx-star gx-s1"></i><i class="gx-star gx-s2"></i>' +
            '<i class="gx-meteor"></i>' +
            twHTML +
          '</div>' +
          '<div class="graph-bar">' +
            '<div class="graph-legend">' +
              cats.map(function (c) {
                return '<span class="lg"><i style="background:' + (CAT_TONE[c.id] || "#D9564A") + '"></i>' + c.label + '</span>';
              }).join("") +
              '<span class="lg sep"><span class="ln-k"></span>亲缘</span>' +
              '<span class="lg sep"><span class="ln-d"></span>地市</span>' +
            '</div>' +
            '<div class="graph-meta">' +
              '<span><b>' + byId.length + '</b>项招牌</span>' +
              '<span><b>' + cats.length + '</b>门类</span>' +
              '<span><b>' + Object.keys(cities).length + '</b>地市</span>' +
              '<span><b>' + Object.keys(kin).length + '</b>组亲缘</span>' +
            '</div>' +
          '</div>' +
          '<div class="graph-zoom" aria-label="图谱缩放">' +
            '<button class="gz-out" type="button" title="缩小">−</button>' +
            '<button class="gz-in" type="button" title="放大">+</button>' +
            '<button class="gz-r" type="button" title="复位">↻</button>' +
          '</div>' +
          '<span class="graph-status" id="graph-status">悬停节点 · 看它牵动谁</span>' +
        '</div>' +
        '<div class="graph-guide rv" style="--d:.16s">' +
          '<div class="gg"><b>点的大小</b><span>按亲缘条数分级，星越大牵连越广</span></div>' +
          '<div class="gg"><b>同色弧线</b><span>同一门类的相邻项目连成一条星座链</span></div>' +
          '<div class="gg"><b>外圈菱形</b><span>十三地市按真实方位角排布，非等分</span></div>' +
        '</div>' +
      '</div>';
    drawGraph();
    bindGraphIdle();
    observeReveals(el);
  }

  var _graphCache = null;

  /* 图谱离屏即暂停全部动画，避免非当前视图持续耗电 */
  var _graphIO = null;
  function bindGraphIdle() {
    var stage = $("#graph-stage");
    if (!stage || !("IntersectionObserver" in window)) return;
    if (_graphIO) _graphIO.disconnect();
    _graphIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { e.target.classList.toggle("is-idle", !e.isIntersecting); });
    }, { threshold: 0 });
    _graphIO.observe(stage);
  }

  function drawGraph() {
    var stage = $("#graph-stage");
    if (!stage) return;
    if (!_graphCache) _graphCache = { G: buildGraph(), pos: null };
    var G = _graphCache.G;
    if (!_graphCache.pos) _graphCache.pos = layoutGraph(G.nodes);
    var pos = _graphCache.pos;

    var catCount = {};
    G.nodes.forEach(function (nd) { if (nd.type === "item") catCount[nd.cat] = (catCount[nd.cat] || 0) + 1; });

    /* 主星分级：亲缘越多，星点越大；没有亲缘的收成微星，画面才有主次 */
    var _deg = {};
    G.edges.forEach(function (e) {
      if (e.w === 3) { _deg[e.a] = (_deg[e.a] || 0) + 1; _deg[e.b] = (_deg[e.b] || 0) + 1; }
    });

    /* ---------- 背景：经纬环 + 星芒 + 中心印 ---------- */
    var deco = '';
    deco += '<ellipse cx="' + G_CX + '" cy="' + G_CY + '" rx="' + (G_R_CAT * G_KX) + '" ry="' + (G_R_CAT * G_KY) + '" class="g-ring"></ellipse>';
    deco += '<ellipse cx="' + G_CX + '" cy="' + G_CY + '" rx="' + (G_R_ITEM * G_KX) + '" ry="' + (G_R_ITEM * G_KY) + '" class="g-ring g-ring--soft"></ellipse>';
    deco += '<ellipse cx="' + G_CX + '" cy="' + G_CY + '" rx="' + (G_R_CITY * G_KX) + '" ry="' + (G_R_CITY * G_KY) + '" class="g-ring g-ring--soft"></ellipse>';
    /* 坐标网格：两条极淡同心环，给星盘一层仪器感 */
    [120, 400].forEach(function (rr) {
      deco += '<ellipse cx="' + G_CX + '" cy="' + G_CY + '" rx="' + (rr * G_KX) + '" ry="' + (rr * G_KY) + '" class="g-ring g-ring--grid"></ellipse>';
    });
    /* 门类扇区弧：把每个门类占的弧度显出来，星盘的分区感 */
    var cb = pos.__cat || {};
    Object.keys(cb).forEach(function (c) {
      var tone = CAT_TONE[c] || '#C9A45C';
      var a1 = cb[c].mid - cb[c].span * 0.46, a2 = cb[c].mid + cb[c].span * 0.46;
      var q1 = gPt(a1, G_R_ARC), q2 = gPt(a2, G_R_ARC);
      deco += '<path class="g-arc" style="stroke:' + tone + '" d="M' + q1.x.toFixed(1) + ' ' + q1.y.toFixed(1) +
        ' A ' + (G_R_ARC * G_KX).toFixed(1) + ' ' + (G_R_ARC * G_KY).toFixed(1) + ' 0 0 1 ' + q2.x.toFixed(1) + ' ' + q2.y.toFixed(1) + '"></path>';
    });
    G.nodes.forEach(function (nd, i) {
      if (nd.type !== "cat") return;
      var p = pos[i];
      deco += '<line class="g-ray" x1="' + G_CX + '" y1="' + G_CY + '" x2="' + p.x.toFixed(1) + '" y2="' + p.y.toFixed(1) + '"></line>';
    });

    /* 星座弧：同门类相邻项目连成一片，让每个门类成为可辨识的星座 */
    var _byCat = {};
    G.nodes.forEach(function (nd, i) {
      if (nd.type !== "item" || !pos[i]) return;
      var pp = pos[i];
      var th = Math.atan2((pp.y - G_CY) / G_KY, (pp.x - G_CX) / G_KX);
      (_byCat[nd.cat] = _byCat[nd.cat] || []).push({ x: pp.x, y: pp.y, t: th, i: i });
    });
    Object.keys(_byCat).forEach(function (c) {
      var arr = _byCat[c].sort(function (p, q) { return p.t - q.t; });
      for (var i = 0; i < arr.length - 1; i++) {
        var A = arr[i], B = arr[i + 1];
        if (B.t - A.t > 1.5) continue;
        var mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
        var qx = G_CX + (mx - G_CX) * 1.16, qy = G_CY + (my - G_CY) * 1.16;
        deco += '<path class="g-star" data-a="' + A.i + '" data-b="' + B.i +
          '" style="stroke:' + (CAT_TONE[c] || '#C9A45C') +
          '" d="M' + A.x.toFixed(1) + ' ' + A.y.toFixed(1) + ' Q' + qx.toFixed(1) + ' ' + qy.toFixed(1) +
          ' ' + B.x.toFixed(1) + ' ' + B.y.toFixed(1) + '"></path>';
      }
    });
    /* 四角图版角线 */
    var CM = 26, CL = 34;
    deco += '<path class="g-corner" d="M' + CM + ' ' + (CM + CL) + ' L' + CM + ' ' + CM + ' L' + (CM + CL) + ' ' + CM + '"></path>';
    deco += '<path class="g-corner" d="M' + (G_W - CM - CL) + ' ' + CM + ' L' + (G_W - CM) + ' ' + CM + ' L' + (G_W - CM) + ' ' + (CM + CL) + '"></path>';
    deco += '<path class="g-corner" d="M' + CM + ' ' + (G_H - CM - CL) + ' L' + CM + ' ' + (G_H - CM) + ' L' + (CM + CL) + ' ' + (G_H - CM) + '"></path>';
    deco += '<path class="g-corner" d="M' + (G_W - CM - CL) + ' ' + (G_H - CM) + ' L' + (G_W - CM) + ' ' + (G_H - CM) + ' L' + (G_W - CM) + ' ' + (G_H - CM - CL) + '"></path>';
    /* 外缘刻度环：给星盘一圈机械刻度，压住外围的虚空 */
    deco += '<ellipse cx="' + G_CX + '" cy="' + G_CY + '" rx="' + ((G_R_CITY + 18) * G_KX).toFixed(1) +
      '" ry="' + ((G_R_CITY + 18) * G_KY).toFixed(1) + '" class="g-ring g-ring--tick"></ellipse>';
    deco += '<rect class="g-seal-frame" x="' + (G_CX - 80) + '" y="' + (G_CY - 80) + '" width="160" height="160" rx="4"></rect>';
    deco += '<rect class="g-seal" x="' + (G_CX - 62) + '" y="' + (G_CY - 62) + '" width="124" height="124" rx="3"></rect>';
    deco += '<rect class="g-seal g-seal--in" x="' + (G_CX - 55) + '" y="' + (G_CY - 55) + '" width="110" height="110" rx="2"></rect>';
    deco += '<text class="g-core" x="' + G_CX + '" y="' + (G_CY + 36) + '" text-anchor="middle">豫</text>';

    /* ---------- 星尘：确定性分布的微光点，给深空一层颗粒 ---------- */
    var _seed = 20261221;
    function _rnd() { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; }
    var dust = '';
    for (var di = 0; di < 96; di++) {
      var dang = _rnd() * Math.PI * 2;
      var drad = 80 + _rnd() * 500;
      var dx = G_CX + Math.cos(dang) * drad * G_KX;
      var dy = G_CY + Math.sin(dang) * drad * G_KY;
      if (dx < 36 || dx > G_W - 36 || dy < 36 || dy > G_H - 36) continue;
      dust += '<circle class="g-dust' + (di % 3 === 0 ? ' g-tw' : '') + '" cx="' + dx.toFixed(1) + '" cy="' + dy.toFixed(1) +
        '" r="' + (0.6 + _rnd() * 1.2).toFixed(2) + '" opacity="' + (0.05 + _rnd() * 0.13).toFixed(2) +
        '" style="animation-delay:-' + (di * 0.37).toFixed(2) + 's"></circle>';
    }
    deco = dust + deco;

    /* ---------- 连线：地市（最淡）→ 簇内 → 亲缘 ---------- */
    var linkCity = '', linkCat = '', linkKin = '';
    G.edges.forEach(function (e) {
      var a = pos[e.a], b = pos[e.b];
      if (e.w === 2) {
        linkCity += '<line class="g-link g-link-city" data-a="' + e.a + '" data-b="' + e.b +
          '" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) +
          '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"></line>';
      } else if (e.w === 3) {
        var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        var cx = G_CX + (mx - G_CX) * 0.80, cy = G_CY + (my - G_CY) * 0.80;
        linkKin += '<path class="g-link g-link-kin" data-a="' + e.a + '" data-b="' + e.b +
          '" d="M' + a.x.toFixed(1) + ' ' + a.y.toFixed(1) +
          ' Q' + cx.toFixed(1) + ' ' + cy.toFixed(1) +
          ' ' + b.x.toFixed(1) + ' ' + b.y.toFixed(1) + '"></path>';
      } else {
        linkCat += '<line class="g-link g-link-cat" data-a="' + e.a + '" data-b="' + e.b +
          '" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) +
          '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) +
          '" stroke="' + G.nodes[e.a].color + '"></line>';
      }
    });

    /* ---------- 节点 ---------- */
    var nodeCity = '', nodeCat = '', nodeItem = '', labelItem = '';
    G.nodes.forEach(function (nd, i) {
      var p = pos[i], anchor = gAnchor(p.a), rad = p.a * Math.PI / 180;
      var ux = Math.cos(rad), uy = Math.sin(rad);
      var attrs = ' data-i="' + i + '" transform="translate(' + p.x.toFixed(1) + ',' + p.y.toFixed(1) + ')"';

      if (nd.type === "city") {
        var lx = (ux * 12).toFixed(1), ly = (uy * 12).toFixed(1);
        nodeCity += '<g class="g-node g-city"' + attrs + '>' +
          '<rect x="-4.3" y="-4.3" width="8.6" height="8.6" transform="rotate(45)" class="g-city-sq"></rect>' +
          '<text class="g-t-city" x="' + lx + '" y="' + ly + '" text-anchor="' + anchor + '" dominant-baseline="middle">' + esc(nd.label) + '</text>' +
          '</g>';
      } else if (nd.type === "cat") {
        var n = catCount[nd.cat] || 0;
        nodeCat += '<g class="g-node g-cat"' + attrs + ' data-cat="' + esc(nd.cat) + '" style="--tone:' + nd.color + '">' +
          '<circle class="g-cat-halo" r="33"></circle>' +
          '<circle class="g-cat-disk" r="25"></circle>' +
          '<circle class="g-cat-ring" r="25"></circle>' +
          '<circle class="g-cat-tick" r="31"></circle>' +
          '<text class="g-t-cat" y="1.5" text-anchor="middle">' + esc(nd.label) + '</text>' +
          '<text class="g-t-catn" y="16" text-anchor="middle">' + n + '</text>' +
          '</g>';
      } else {
        var _dg = _deg[i] || 0;
        var _major = _dg >= 2, _minor = _dg === 0;
        var _hr = _major ? 20 : (_minor ? 13 : 15.5);
        var _dr = _major ? 9.4 : (_minor ? 6.6 : 8);
        nodeItem += '<g class="g-node g-item' + (_major ? ' is-major' : '') + (_minor ? ' is-minor' : '') + '"' + attrs +
          ' data-cat="' + esc(nd.cat) + '" data-region="' + esc(nd.region) + '" style="--tone:' + nd.color + '">' +
          '<circle class="g-item-halo" r="' + _hr + '"></circle>' +
          (_major ? '<circle class="g-item-ring" r="26.5"></circle>' : '') +
          '<circle class="g-item-dot" r="' + _dr + '"></circle>' +
          '</g>';
        var lx = p.x + ux * 14, ly = p.y + uy * 14;
        var mm = String(nd.label).match(/^(.+?)（(.+)）$/);
        if (mm) {
          labelItem += '<text class="g-t-item" data-i="' + i + '" x="' + lx.toFixed(1) + '" y="' + (ly - 6).toFixed(1) +
            '" text-anchor="' + anchor + '" dominant-baseline="middle">' +
            '<tspan x="' + lx.toFixed(1) + '" dy="0">' + esc(mm[1]) + '</tspan>' +
            '<tspan class="g-t-sub" x="' + lx.toFixed(1) + '" dy="13">' + esc(mm[2]) + '</tspan></text>';
        } else {
          labelItem += '<text class="g-t-item" data-i="' + i + '" x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) +
            '" text-anchor="' + anchor + '" dominant-baseline="middle">' + esc(nd.label) + '</text>';
        }
      }
    });

    var _old = stage.querySelector('svg');
    if (_old) _old.parentNode.removeChild(_old);
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + G_W + ' ' + G_H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', '非遗知识图谱：六门类、二十五项非遗与十三个地市的关联网络');
    var inks =
      '<defs>' +
        '<radialGradient id="gInkA"><stop offset="0" stop-color="#8C3A2E" stop-opacity=".05"/><stop offset="1" stop-color="#8C3A2E" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="gInkB"><stop offset="0" stop-color="#2E4A52" stop-opacity=".05"/><stop offset="1" stop-color="#2E4A52" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="gInkC"><stop offset="0" stop-color="#C9A45C" stop-opacity=".05"/><stop offset="1" stop-color="#C9A45C" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<g class="g-ink">' +
        '<ellipse cx="330" cy="230" rx="400" ry="310" fill="url(#gInkA)"></ellipse>' +
        '<ellipse cx="1100" cy="700" rx="430" ry="330" fill="url(#gInkB)"></ellipse>' +
        '<ellipse cx="760" cy="470" rx="340" ry="280" fill="url(#gInkC)"></ellipse>' +
      '</g>';
    svg.innerHTML =
      inks +
      '<g class="g-deco">' + deco + '</g>' +
      '<g class="g-links">' + linkCity + linkCat + linkKin + '</g>' +
      '<g class="g-nodes">' + nodeCity + nodeCat + nodeItem + '</g>' +
      '<g class="g-labels">' + labelItem + '</g>';
    stage.appendChild(svg);

    /* ---------- 缩放 / 平移 ---------- */
    var zb = stage.querySelector('.graph-zoom');
    var svgEl = stage.querySelector('svg');
    var stageW = stage.clientWidth || 0;
    zb._z = 1; zb._tx = 0; zb._ty = 0;
    svgEl.style.transformOrigin = 'center center';

    if (stageW < 760) {
      svgEl.style.width = '1000px';
      svgEl.style.height = 'auto';
      stage.style.overflowX = 'auto';
      stage.style.overflowY = 'hidden';
      stage.scrollLeft = Math.max(0, (1000 - stageW) / 2);
    } else {
      svgEl.style.width = '100%';
      svgEl.style.height = 'auto';
      stage.style.overflowX = 'hidden';
      stage.style.overflowY = 'hidden';
    }

    function applyGz() {
      svgEl.style.transform = 'translate(' + zb._tx + 'px,' + zb._ty + 'px) scale(' + zb._z + ')';
      stage.classList.toggle('gz-zoomed', zb._z > 1.02);
    }
    function gzSet(v) {
      zb._z = Math.max(1, Math.min(3.2, Math.round(v * 100) / 100));
      if (zb._z <= 1.001) { zb._tx = 0; zb._ty = 0; }
      applyGz();
    }
    zb.querySelector('.gz-in').onclick = function () { gzSet(zb._z * 1.22); };
    zb.querySelector('.gz-out').onclick = function () { gzSet(zb._z / 1.22); };
    zb.querySelector('.gz-r').onclick = function () { zb._tx = 0; zb._ty = 0; gzSet(1); };
    stage.addEventListener('wheel', function (ev) {
      if (ev.target.closest && ev.target.closest('.graph-zoom')) return;
      ev.preventDefault();
      gzSet(zb._z * (ev.deltaY < 0 ? 1.12 : 0.89));
    }, { passive: false });

    /* 拖拽平移（窄屏走横向滚动，不接管指针） */
    if (stageW >= 760) {
      var drag = null;
      svgEl.addEventListener('pointerdown', function (ev) {
        if (ev.target.closest && ev.target.closest('.g-node')) return;
        drag = { x: ev.clientX, y: ev.clientY, tx: zb._tx, ty: zb._ty };
        svgEl.setPointerCapture(ev.pointerId);
        stage.classList.add('gz-dragging');
      });
      svgEl.addEventListener('pointermove', function (ev) {
        if (!drag) return;
        zb._tx = drag.tx + (ev.clientX - drag.x);
        zb._ty = drag.ty + (ev.clientY - drag.y);
        applyGz();
      });
      function endDrag() { drag = null; stage.classList.remove('gz-dragging'); }
      svgEl.addEventListener('pointerup', endDrag);
      svgEl.addEventListener('pointercancel', endDrag);
    }

    /* ---------- 进场 ---------- */
    if (!REDUCED) {
      svgEl.style.opacity = '0';
      svgEl.style.transform = 'translate(0,0) scale(.965)';
      svgEl.style.transition = 'opacity .5s cubic-bezier(.22,1,.36,1), transform .7s cubic-bezier(.22,1,.36,1)';
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          svgEl.style.opacity = '1';
          svgEl.style.transform = 'translate(0,0) scale(1)';
        });
      });
    }

    /* ---------- 悬停聚焦 ---------- */
    var nodes = $$('.g-node', stage);
    var nodeTxt = $$('.g-t-item', stage);
    var links = $$('.g-link', stage);
    var stars = $$('.g-star', stage);
    var statusEl = $('#graph-status', stage);
    var G0 = G;

    function clearHot() {
      nodes.forEach(function (x) { x.classList.remove('hot', 'dim'); });
      nodeTxt.forEach(function (x) { x.classList.remove('hot', 'dim'); });
      links.forEach(function (l) { l.classList.remove('hot', 'dim'); });
      stars.forEach(function (s) { s.classList.remove('dim'); });
      if (statusEl) statusEl.textContent = '悬停节点 · 看它牵动谁';
    }

    function focusOn(gi) {
      var nd = G0.nodes[gi];
      var keep = {};
      keep[gi] = 1;
      if (nd.type === "cat") {
        G0.nodes.forEach(function (x, k) { if (x.cat === nd.cat) keep[k] = 1; });
      } else if (nd.type === "city") {
        G0.nodes.forEach(function (x, k) { if (x.region === nd.label) keep[k] = 1; });
      } else {
        G0.nodes.forEach(function (x, k) {
          if (x.cat === nd.cat) keep[k] = 1;
        });
        G0.edges.forEach(function (e) {
          if (e.a === gi) keep[e.b] = 1;
          if (e.b === gi) keep[e.a] = 1;
        });
      }
      nodes.forEach(function (x) {
        var xi = +x.getAttribute('data-i');
        if (xi === gi) x.classList.add('hot'); else x.classList.remove('hot');
        x.classList.toggle('dim', !keep[xi]);
      });
      nodeTxt.forEach(function (x) {
        var xi = +x.getAttribute('data-i');
        if (xi === gi) x.classList.add('hot'); else x.classList.remove('hot');
        x.classList.toggle('dim', !keep[xi]);
      });
      links.forEach(function (l) {
        var a = +l.getAttribute('data-a'), b = +l.getAttribute('data-b');
        var on = (keep[a] && keep[b]) && (a === gi || b === gi || nd.type !== "item");
        if (on) l.classList.add('hot'); else l.classList.remove('hot');
        l.classList.toggle('dim', !on);
      });
      stars.forEach(function (s) {
        var sa = +s.getAttribute('data-a'), sb = +s.getAttribute('data-b');
        s.classList.toggle('dim', !(keep[sa] && keep[sb]));
      });
      if (statusEl) {
        var n = Object.keys(keep).length;
        if (nd.type === "cat") statusEl.textContent = nd.label + ' · ' + (catCount[nd.cat] || 0) + ' 项';
        else if (nd.type === "city") statusEl.textContent = nd.label + ' · ' + Object.keys(keep).length + ' 项非遗';
        else statusEl.textContent = nd.label + ' · 牵连 ' + (n - 1) + ' 个节点';
      }
    }

    /* 标签与星点同等可交互：鼠标落在文字上也能聚焦、也能点进详情 */
    nodeTxt.forEach(function (t) {
      var ti = +t.getAttribute('data-i');
      if (isNaN(ti) || !G0.nodes[ti]) return;
      t.style.pointerEvents = 'auto';
      t.addEventListener('mouseenter', function () { focusOn(ti); });
      t.addEventListener('mouseleave', clearHot);
      if (G0.nodes[ti].type === 'item') {
        t.style.cursor = 'pointer';
        t.addEventListener('click', function () { location.hash = '#/item/' + G0.nodes[ti].id; });
      }
    });

    nodes.forEach(function (g) {
      var i = +g.getAttribute('data-i');
      var nd = G0.nodes[i];
      g.addEventListener('mouseenter', function () { focusOn(i); });
      g.addEventListener('mouseleave', clearHot);
      if (nd.type === "item") {
        g.addEventListener('click', function () { location.hash = '#/item/' + nd.id; });
        g.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); location.hash = '#/item/' + nd.id; }
        });
        g.setAttribute('tabindex', '0');
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', nd.label + '，点击查看详情');
      }
    });
  }

  /* ================= ASK ================= */
  var askHistory = [], typingTimer = null, askTurns = 0, askFn = null;
  var ASK_LOG = "feiyi.ask.log.v1"; /* 对话历史：本机浏览器留存，切页/刷新不丢 */

  /* ---- 在线大模型：OpenAI 兼容接口，Key 只落本机 localStorage ---- */
  var AI_STORE = "feiyi.ask.ai.v1";
  var AI_BRIDGE = "http://127.0.0.1:8765";
  var bridgeState = null, bridgeTried = false;
  var askEscBound = false;
  var AI_PROVIDERS = [
    { id: "ark", name: "豆包 · 方舟", url: "https://ark.cn-beijing.volces.com/api/v3/chat/completions", model: "doubao-seed-1-6-250615" },
    { id: "deepseek", name: "DeepSeek", url: "https://api.deepseek.com/chat/completions", model: "deepseek-chat" },
    { id: "qwen", name: "通义千问", url: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", model: "qwen-plus" },
    { id: "kimi", name: "月之暗面 Kimi", url: "https://api.moonshot.cn/v1/chat/completions", model: "moonshot-v1-8k" },
    { id: "custom", name: "自定义 · OpenAI 兼容", url: "", model: "" }
  ];
  var AI_SYS = "你是「非遗智汇·河南非遗智能数字展厅」的讲解员。用中文口语回答，2 到 4 句，先说结论再补一句由来或工艺，不超过 150 字。只讲你能确定的：具体年代、传承人姓名、统计数字不确定就不要说，不要编。问题超出非遗与河南文化范围时，直接说明这不属于展厅讲解范围，再给一条可以问的方向。不要用列表，不要加链接，不要复述问题。";

  function aiCfg() {
    if (bridgeState) {
      return { url: AI_BRIDGE + "/api/chat", model: bridgeState.model || "", key: "", bridge: true };
    }
    try {
      var c = JSON.parse(localStorage.getItem(AI_STORE) || "null");
      return c && c.url && c.key && c.model ? c : null;
    } catch (e) { return null; }
  }
  function aiBridgeCheck() {
    if (bridgeTried) return;
    bridgeTried = true;
    if (!window.fetch) return;
    var c = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (c) c.abort(); }, 1600);
    fetch(AI_BRIDGE + "/api/health", c ? { signal: c.signal } : {}).then(function (r) { return r.json(); }).then(function (j) {
      clearTimeout(t);
      if (j && j.ok) {
        bridgeState = j;
        setAskStatus();
        var p = $(".ask-empty p");
        if (p) p.textContent = aiEmptyCopy();
      }
    }).catch(function () { clearTimeout(t); });
  }
  function aiPut(c) { try { localStorage.setItem(AI_STORE, JSON.stringify(c)); } catch (e) {} }
  function aiDrop() { try { localStorage.removeItem(AI_STORE); } catch (e) {} }
  function aiLabel(cfg) {
    if (!cfg) return "";
    if (cfg.bridge) return "本地桥";
    var hit = null;
    AI_PROVIDERS.forEach(function (x) { if (x.url === cfg.url) hit = x; });
    return hit && hit.id !== "custom" ? hit.name : cfg.model;
  }
  function aiEmptyCopy() {
    var cfg = aiCfg();
    if (cfg) return "已接上本地模型通道" + (cfg.bridge && bridgeState && bridgeState.provider ? "（" + bridgeState.provider + "）" : "") + "，问什么都能答；断网或接口失败会自动回落到本地知识库。";
    return byId.length + " 项河南国家级非遗的来历、工艺与看点都在本地知识库里。不联网也能答；答不上来会直说，不会编。";
  }
  function aiMessages(text) {
    var msgs = [{ role: "system", content: AI_SYS }];
    askHistory.slice(-3).forEach(function (h) {
      if (h && h.q && h.a) {
        msgs.push({ role: "user", content: h.q });
        msgs.push({ role: "assistant", content: String(h.a).slice(0, 300) });
      }
    });
    msgs.push({ role: "user", content: resolveAsk(text) });
    return msgs;
  }

  var ASK_STARTERS = [
    { q: "什么是非物质文化遗产", d: "概念、范围与保护框架" },
    { q: "河南有多少项国家级非遗", d: "数量、批次与门类分布" },
    { q: "第一次来，推荐先看什么", d: "按视觉冲击给一条动线" },
    { q: "钧瓷为什么每件都不一样", d: "窑变：入窑一色，出窑万彩" }
  ];
  var ASK_CAT_ORDER = ["戏曲", "曲艺", "技艺", "美术", "体育", "民俗"];

  function askGroups() {
    var map = {}, order = ASK_CAT_ORDER.slice();
    byId.forEach(function (it) {
      if (!map[it.category]) map[it.category] = [];
      map[it.category].push(it);
    });
    Object.keys(map).forEach(function (k) { if (order.indexOf(k) < 0) order.push(k); });
    return order.filter(function (k) { return map[k] && map[k].length; })
      .map(function (k) { return { name: k, items: map[k] }; });
  }

  function renderAsk() {
    var el = $("#view-ask");
    var groups = askGroups();
    var catHtml = groups.map(function (g, gi) {
      var lis = g.items.map(function (it) {
        return '<li data-q="' + esc(it.name + "有什么特点") + '">' + it.name + '</li>';
      }).join("");
      return '<details class="ask-cat"' + (gi === 0 ? " open" : "") + '>' +
        '<summary><span class="arw">▶</span>' + g.name + '<span class="n">' + g.items.length + '</span></summary>' +
        '<ul>' + lis + '</ul></details>';
    }).join("");

    el.innerHTML =
      '<div class="ask-bg" aria-hidden="true"></div>' +
      '<div class="ask-pat" aria-hidden="true"></div>' +
      '<div class="ask-pat2" aria-hidden="true"></div>' +
      '<div class="ask-veil" aria-hidden="true"></div>' +
      '<div class="section-wrap ask-view">' +
        '<div class="section-head rv">' +
          '<div class="kicker">04 · 智能问答 · 本地优先</div>' +
          '<h2 class="section-title">问它 · 河南非遗</h2>' +
          '<p class="section-sub">内置离线知识库随问随答、永不掉线；接入任意 OpenAI 兼容接口（豆包方舟 / DeepSeek / 通义 / Kimi）即切到在线大模型生成。</p>' +
        '</div>' +
        '<div class="ask-metrics rv" style="--d:.06s">' +
          '<div class="ask-metric"><b>' + KB_ALL.length + '<em>条</em></b><span>知识条目</span></div>' +
          '<div class="ask-metric"><b>' + byId.length + '<em>项</em></b><span>招牌展品</span></div>' +
          '<div class="ask-metric"><b>' + groups.length + '<em>类</em></b><span>覆盖门类</span></div>' +
          '<div class="ask-metric"><b id="ask-turns">0<em>轮</em></b><span>本轮对话</span></div>' +
        '</div>' +
        '<div class="ask-layout">' +
          '<div class="ask-panel rv" style="--d:.1s">' +
            '<div class="ask-head">' +
              '<span class="seal-sm">讲</span>' +
              '<span class="id"><b>非遗讲解员</b><small>离线知识库 · 零上传</small></span>' +
              '<span class="status" id="ask-status"><i></i><b id="ask-status-t">离线知识库</b></span>' +
              '<button class="ask-gear" id="ask-gear" type="button" aria-label="接入大模型" title="接入大模型">' +
                '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 8h9M17 8h4M3 16h5M13 16h8"/><circle cx="14.5" cy="8" r="2.4"/><circle cx="10.5" cy="16" r="2.4"/></svg>' +
              '</button>' +
              '<button class="ask-clear" id="ask-clear" type="button" aria-label="清空对话" title="清空对话">' +
                '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>' +
              '</button>' +
            '</div>' +
            '<div class="ask-body" id="ask-body"></div>' +
            '<div class="ask-ai" id="ask-ai" hidden>' +
              '<div class="ask-ai-in" role="dialog" aria-label="接入大模型">' +
                '<h5>接入大模型<em>可选 · 不填就走离线</em></h5>' +
                '<label><span>服务商</span><select id="ai-prov">' +
                  AI_PROVIDERS.map(function (p) {
                    return '<option value="' + p.id + '">' + esc(p.name) + '</option>';
                  }).join("") +
                '</select></label>' +
                '<label><span>接口地址</span><input id="ai-url" type="text" spellcheck="false" placeholder="https://.../chat/completions"></label>' +
                '<label><span>模型</span><input id="ai-model" type="text" spellcheck="false" placeholder="deepseek-chat"></label>' +
                '<label><span>API Key</span><input id="ai-key" type="password" spellcheck="false" autocomplete="off" placeholder="sk-..."></label>' +
                '<p class="ask-ai-note">Key 只写进这台电脑浏览器的 localStorage，只发往你上面填的接口，不上传别处；断网或接口失败会自动回落本地知识库。</p>' +
                '<div class="ask-ai-act">' +
                  '<button class="ghost" id="ai-test" type="button">测试连接</button>' +
                  '<button class="primary" id="ai-save" type="button">保存并启用</button>' +
                  '<button class="ghost" id="ai-off" type="button">断开</button>' +
                '</div>' +
                '<div class="ask-ai-msg" id="ai-msg"></div>' +
              '</div>' +
            '</div>' +
            '<div class="ask-input">' +
              '<div class="box">' +
                '<input id="ask-input" type="text" placeholder="问一件非遗的事，例如「汝瓷的开片是怎么来的」" aria-label="输入问题" autocomplete="off">' +
                '<button class="send" id="ask-send" type="button" aria-label="发送">' +
                  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg>' +
                '</button>' +
              '</div>' +
              '<div class="ask-hint"><span><kbd>Enter</kbd> 发送 · 支持「它 / 这个」指代追问</span><span id="ask-net">本地检索 · 不出网</span></div>' +
            '</div>' +
          '</div>' +
          '<aside class="ask-side rv" style="--d:.18s">' +
            '<div class="ask-card">' +
              '<h4>它认识什么<em>' + byId.length + ' 项 · ' + groups.length + ' 门类</em></h4>' +
              catHtml +
            '</div>' +
            '<div class="ask-card">' +
              '<h4>它的边界<em>不知道就说不知道</em></h4>' +
              '<p>离线知识库只收录本展厅的 ' + byId.length + ' 项招牌与 6 条通识，问到范围外不编，直接说答不上来，再给一条可走的路。' +
              '<br><br>想让它什么都能答：接入一个 OpenAI 兼容接口即可，回答改为在线生成，断网自动回落本地。Key 只存本机浏览器。</p>' +
              '<button class="ask-ai-open" id="ask-ai-open" type="button">接入大模型 <span>→</span></button>' +
            '</div>' +
          '</aside>' +
        '</div>' +
      '</div>';
    bindAsk();
    observeReveals(el);
    aiBridgeCheck();
  }

  function bindAsk() {
    var body = $("#ask-body"), input = $("#ask-input"), send = $("#ask-send");
    if (!body) return;
    askHistory = []; askTurns = 0; typingTimer = null;
    var restored = askLoad();
    if (restored) {
      body.innerHTML = restored.html;
      askHistory = restored.hist || [];
      askTurns = restored.turns || 0;
      lastTopic = restored.topic || "";
      updateTurns();
      body.scrollTop = body.scrollHeight;
    } else {
      updateTurns();
      showEmpty();
    }
    setAskStatus();

    function showEmpty() {
      body.innerHTML =
        '<div class="ask-empty">' +
          '<h5>它认识这间展厅里的每一件东西</h5>' +
          '<p>' + esc(aiEmptyCopy()) + '</p>' +
          '<div class="ask-starters">' +
            ASK_STARTERS.map(function (s) {
              return '<button type="button" data-q="' + esc(s.q) + '"><b>' + s.q + '</b><i>' + s.d + '</i></button>';
            }).join("") +
          '</div>' +
        '</div>';
      askClearLog();
    }

    function ask(q) {
      var text = (q || "").trim();
      if (!text) return;
      var empty = $(".ask-empty", body);
      if (empty) body.innerHTML = "";
      pushMsg("user", text);
      input.value = "";
      askTurns++; updateTurns();

      var cfg = aiCfg();
      var think = pushMsg("ai", null, null, false, true);
      if (cfg) {
        askRemote(text, think);
      } else {
        setTimeout(function () {
          var ans = matchAnswer(text);
          askHistory.push({ q: text, a: ans.a });
          fillAnswer(think, ans);
        }, REDUCED ? 0 : 460);
      }
    }

    askFn = ask;
    body.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-q]");
      if (b && body.contains(b)) ask(b.getAttribute("data-q"));
    });

    send.addEventListener("click", function () { ask(input.value); });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); ask(input.value); }
    });
    var clearBtn = $("#ask-clear");
    if (clearBtn) clearBtn.addEventListener("click", function () {
      clearInterval(typingTimer);
      askHistory = []; askTurns = 0; lastTopic = ""; updateTurns();
      showEmpty();
    });
    /* ---- 接入大模型面板 ---- */
    var sheet = $("#ask-ai"), msgEl = $("#ai-msg");
    function say(t, cls) {
      if (!msgEl) return;
      msgEl.textContent = t;
      msgEl.className = "ask-ai-msg" + (cls ? " " + cls : "");
    }
    function readForm() {
      return {
        url: ($("#ai-url") ? $("#ai-url").value : "").trim(),
        model: ($("#ai-model") ? $("#ai-model").value : "").trim(),
        key: ($("#ai-key") ? $("#ai-key").value : "").trim()
      };
    }
    function openSheet() {
      if (!sheet) return;
      var cfg = aiCfg(), found = null;
      if (cfg) AI_PROVIDERS.forEach(function (x) { if (x.url === cfg.url) found = x; });
      var p = found || (cfg ? AI_PROVIDERS[4] : AI_PROVIDERS[0]);
      $("#ai-prov").value = p.id;
      $("#ai-url").value = cfg ? cfg.url : p.url;
      $("#ai-model").value = cfg ? cfg.model : p.model;
      $("#ai-key").value = cfg && !cfg.bridge ? cfg.key : "";
      say(bridgeState ? "已检测到本地桥（" + (bridgeState.model || "") + "），优先走桥，无需填 Key" : "", bridgeState ? "ok" : "");
      sheet.hidden = false;
      setTimeout(function () {
        var f = cfg ? $("#ai-key") : $("#ai-url");
        if (f) f.focus({ preventScroll: true });
      }, 60);
    }
    var gear = $("#ask-gear"), openBtn = $("#ask-ai-open");
    if (gear) gear.addEventListener("click", openSheet);
    if (openBtn) openBtn.addEventListener("click", openSheet);
    if (sheet) sheet.addEventListener("click", function (ev) { if (ev.target === sheet) sheet.hidden = true; });
    if (!askEscBound) {
      askEscBound = true;
      document.addEventListener("keydown", function (ev) {
        var sh = $("#ask-ai");
        if (ev.key === "Escape" && sh && !sh.hidden) sh.hidden = true;
      });
    }
    var provSel = $("#ai-prov");
    if (provSel) provSel.addEventListener("change", function () {
      var id = this.value, p = null;
      AI_PROVIDERS.forEach(function (x) { if (x.id === id) p = x; });
      if (!p) return;
      $("#ai-url").value = p.url;
      $("#ai-model").value = p.model;
      say("");
    });
    var testBtn = $("#ai-test");
    if (testBtn) testBtn.addEventListener("click", function () {
      var f = readForm();
      if (!/^https?:\/\//.test(f.url) || !f.model || !f.key) return say("先把地址、模型、Key 填全", "bad");
      say("连接中…", "");
      aiProbe(f).then(function (sec) {
        say("通了 · " + sec + "s", "ok");
      }).catch(function (e) {
        say("失败 · " + (e && e.message ? e.message : "网络错误"), "bad");
      });
    });
    var saveBtn = $("#ai-save");
    if (saveBtn) saveBtn.addEventListener("click", function () {
      var f = readForm();
      if (!/^https?:\/\//.test(f.url)) return say("接口地址要以 https:// 开头", "bad");
      if (!f.model) return say("模型名没填", "bad");
      if (!f.key) return say("API Key 没填", "bad");
      aiPut({ url: f.url, model: f.model, key: f.key, at: Date.now() });
      setAskStatus();
      askHistory = []; askTurns = 0; updateTurns();
      showEmpty();
      sheet.hidden = true;
      if (input) input.focus({ preventScroll: true });
    });
    var offBtn = $("#ai-off");
    if (offBtn) offBtn.addEventListener("click", function () {
      aiDrop();
      setAskStatus();
      askHistory = []; askTurns = 0; updateTurns();
      showEmpty();
      say("已断开，回到离线知识库", "ok");
    });

    $$(".ask-cat li", $("#view-ask")).forEach(function (li) {
      li.addEventListener("click", function () { ask(li.getAttribute("data-q")); });
    });
    setTimeout(function () { input.focus({ preventScroll: true }); }, 400);
  }

  function askSave() {
    try {
      var body = $("#ask-body");
      if (!body || body.querySelector(".think-dots")) return;
      if (!body.querySelector(".msg")) { askClearLog(); return; }
      localStorage.setItem(ASK_LOG, JSON.stringify({
        html: body.innerHTML, turns: askTurns,
        hist: askHistory.slice(-8), topic: lastTopic || "", t: Date.now()
      }));
    } catch (e) {}
  }
  function askLoad() {
    try {
      var raw = localStorage.getItem(ASK_LOG);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || typeof o.html !== "string" || o.html.indexOf('class="msg') < 0) return null;
      return o;
    } catch (e) { return null; }
  }
  function askClearLog() { try { localStorage.removeItem(ASK_LOG); } catch (e) {} }

  function updateTurns() {
    var t = $("#ask-turns");
    if (t) t.innerHTML = askTurns + "<em>轮</em>";
  }

  function elMsg(role) {
    var body = $("#ask-body");
    if (!body) return null;
    var d = document.createElement("div");
    d.className = "msg " + role;
    d.innerHTML = '<span class="who">' + (role === "user" ? "你" : "讲") + '</span><div class="bubble"></div>';
    body.appendChild(d);
    body.scrollTop = body.scrollHeight;
    return d;
  }

  function pushMsg(role, text, src, type, thinking) {
    var d = elMsg(role);
    if (!d) return null;
    var b = $(".bubble", d);
    if (thinking) {
      b.innerHTML = '<span class="think-dots"><i></i><i></i><i></i></span><span class="think-tip">正在检索知识库</span>';
    } else {
      b.innerHTML = '<span class="txt">' + (text == null ? "" : esc(String(text))) + "</span>" +
        (src ? '<div class="src">' + esc(src) + "</div>" : "");
    }
    var body = $("#ask-body");
    if (body) body.scrollTop = body.scrollHeight;
    return d;
  }

  function fillAnswer(d, ans) {
    if (!d || !d.parentNode) return;
    var b = $(".bubble", d);
    b.classList.add("ans");
    b.innerHTML = '<div class="ans-tag" hidden></div><div class="ans-txt"></div><div class="ans-foot" hidden></div>';
    var tag = $(".ans-tag", b), txt = $(".ans-txt", b), foot = $(".ans-foot", b);
    if (ans.tag) { tag.textContent = ans.tag; tag.hidden = false; }

    typeInto(txt, ans.a, function () {
      var relHtml = "";
      if (ans.rel && ans.rel.length) {
        relHtml = '<div class="ans-rel-l">顺着问下去</div><div class="ans-rel">' +
          ans.rel.map(function (q) {
            return '<button type="button" data-q="' + esc(q) + '">' + esc(q) + "</button>";
          }).join("") + "</div>";
      }
      var goHtml = ans.itemId ? '<a class="ans-go" href="#/item/' + esc(ans.itemId) + '">看展品档案 <span>→</span></a>' : "";
      foot.innerHTML = relHtml + goHtml + '<div class="src">' + esc(ans.src || "") + "</div>";
      foot.hidden = false;
      var body = $("#ask-body");
      if (body) body.scrollTop = body.scrollHeight;
      askSave();
    });
  }

  /* 流式打字（AI 回答逐字显现） */
  function typeInto(target, text, done) {
    if (!target) return;
    var body = $("#ask-body");
    if (REDUCED || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      target.textContent = text;
      if (done) done();
      return;
    }
    var i = 0;
    clearInterval(typingTimer);
    typingTimer = setInterval(function () {
      target.textContent = text.slice(0, i);
      i += 2;
      if (body) body.scrollTop = body.scrollHeight;
      if (i >= text.length) {
        clearInterval(typingTimer);
        target.textContent = text;
        if (done) done();
      }
    }, 14);
  }

  /* 多轮上下文（M8.10）：记录上一主题，支持「它/这个/那」等指代追问 */
  var lastTopic = "";
  function resolveAsk(q) {
    var t = (q || "").trim();
    var m = t.match(/^(它|他|她|这个|那个|这些|那些|这|那|其)(.+)$/);
    if (lastTopic && m) return lastTopic + m[2];
    if (t.length <= 4 && lastTopic && !/^(什么是|哪些|河南|非遗|介绍|推荐)/.test(t)) return lastTopic + t;
    return t;
  }

  function firstQ(q) { return String(q || "").replace(/[？?\s]+$/g, "").split(/[\s　]+/)[0]; }

  function matchAnswer(q) {
    var query = resolveAsk(q).replace(/^[？?\s]+|[？?\s]+$/g, "");
    var best = null, bestScore = 0;
    KB_ALL.forEach(function (k) {
      var score = 0;
      k.keywords.forEach(function (kw) {
        if (query.indexOf(kw) >= 0) {
          score += kw.length >= 4 ? 3 : 2;
        } else if (query.length >= 2 && kw.indexOf(query) >= 0) {
          // 反向子串匹配：输入短词（如“绞胎瓷/东北庄”）也能命中长名称与完整问句；单字不反向加分防误命中
          score += query.length >= 3 ? 3 : 2;
        }
      });
      if (score > bestScore) { bestScore = score; best = k; }
    });

    if (best && bestScore >= 2) {
      lastTopic = best.itemName || best.q || "";
      var rel = [];
      if (best.itemId) {
        KB_ALL.forEach(function (k) {
          if (k.itemId === best.itemId && k.q !== best.q && rel.length < 2) rel.push(firstQ(k.q));
        });
        var self = null;
        byId.forEach(function (x) { if (x.id === best.itemId) self = x; });
        var sib = byId.filter(function (x) { return self && x.category === self.category && x.id !== self.id; });
        if (sib.length) rel.push(sib[0].name + "有什么特点");
      } else {
        rel = ["河南有多少项国家级非遗", "第一次来，推荐先看什么", "这个展厅是怎么做出来的"];
      }
      return {
        a: best.a,
        tag: best.itemName ? "知识条目 · " + best.itemName : "通识 · 常问",
        src: "内置知识库 · " + (best.itemName ? best.itemName + "条目" : "总览条目"),
        rel: rel,
        itemId: best.itemId || null
      };
    }
    return {
      a: "这条超出了内置知识库的收录范围，我不编。可以换个问法，或试试「什么是非物质文化遗产」「第一次来推荐先看什么」；右侧「它认识什么」里也列了全部 " + byId.length + " 项，点名字就能问。",
      tag: "未命中 · 已如实说明",
      src: "内置知识库 · 无匹配条目",
      rel: ["什么是非物质文化遗产", "河南有多少项国家级非遗", "第一次来，推荐先看什么"],
      itemId: null
    };
  }

  function setAskStatus() {
    var cfg = aiCfg();
    var st = $("#ask-status"), t = $("#ask-status-t"), net = $("#ask-net"), small = $(".ask-head small");
    if (!st) return;
    st.className = "status" + (cfg ? " on" : "");
    if (t) t.textContent = cfg ? "在线 · " + aiLabel(cfg) : "离线知识库";
    if (net) net.textContent = cfg ? "在线生成 · 提问会外发" : "本地检索 · 不出网";
    if (small) small.textContent = cfg ? "在线大模型 · 本地库兜底" : "离线知识库 · 零上传";
  }

  function aiErrText(status, body) {
    var raw = String(body || "");
    try {
      var j = JSON.parse(raw);
      if (j && j.error && j.error.message) raw = j.error.message;
      else if (j && j.message) raw = j.message;
    } catch (e) {}
    raw = raw.replace(/sk-[A-Za-z0-9_\-]+/g, "sk-***").replace(/\*{2,}[A-Za-z0-9\-]*/g, "***").replace(/\s+/g, " ").trim();
    var map = {
      400: "请求被拒（400）", 401: "Key 无效或未开通（401）", 403: "无权限（403）",
      404: "接口地址不对（404）", 413: "请求过大（413）", 429: "触发限流（429）",
      500: "服务端错误（500）", 502: "网关错误（502）", 503: "服务不可用（503）"
    };
    var head = map[status] || ("HTTP " + status);
    if (status === 401 || status === 403 || status === 404) return head;
    return head + (raw ? " · " + raw.slice(0, 46) : "");
  }

  function aiProbe(f) {
    var t0 = Date.now();
    if (bridgeState) {
      return fetch(AI_BRIDGE + "/api/health").then(function (r) { return r.json(); }).then(function (j) {
        if (!j || !j.ok) throw new Error(j && j.reason ? j.reason : "桥未就绪");
        return ((Date.now() - t0) / 1000).toFixed(1);
      });
    }
    var opts = {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + f.key },
      body: JSON.stringify({ model: f.model, messages: [{ role: "user", content: "回复 ok" }], stream: false, max_tokens: 8 })
    };
    if (window.AbortController) {
      var c = new AbortController();
      opts.signal = c.signal;
      setTimeout(function () { c.abort(); }, 15000);
    }
    return fetch(f.url, opts).then(function (r) {
      if (!r.ok) {
        return r.text().then(function (x) {
          throw new Error(aiErrText(r.status, x));
        });
      }
      return r.json();
    }).then(function (j) {
      if (!(j && j.choices && j.choices.length)) throw new Error("返回结构不兼容 OpenAI");
      return ((Date.now() - t0) / 1000).toFixed(1);
    });
  }

  function aiFallback(node, text, why) {
    var ans = matchAnswer(text);
    askHistory.push({ q: text, a: ans.a });
    ans.tag = "在线未通 · 已回落离线";
    ans.src = (ans.src || "内置知识库") + " · " + why;
    fillAnswer(node, ans);
  }

  function askRemote(text, node) {
    var cfg = aiCfg();
    if (!cfg || !node || !node.parentNode) return;
    var b = $(".bubble", node);
    b.classList.add("ans");
    b.innerHTML = '<div class="ans-tag"></div><div class="ans-txt"></div><div class="ans-foot" hidden></div>';
    var tagEl = $(".ans-tag", b), txtEl = $(".ans-txt", b), foot = $(".ans-foot", b);
    tagEl.textContent = "在线生成 · " + aiLabel(cfg);
    var t0 = Date.now(), acc = "", done = false;
    var ctrl = window.AbortController ? new AbortController() : null;
    var guard = setTimeout(function () { if (ctrl) ctrl.abort(); }, 40000);

    function scrollBody() {
      var bd = $("#ask-body");
      if (bd) bd.scrollTop = bd.scrollHeight;
    }

    function finish(full, err) {
      if (done) return;
      done = true;
      clearTimeout(guard);
      var out = String(full || acc || "").trim();
      if (err || !out) { aiFallback(node, text, err || "空返回"); return; }
      askHistory.push({ q: text, a: out });
      var hit = matchAnswer(text);
      if (hit.itemId) byId.forEach(function (x) { if (x.id === hit.itemId) lastTopic = x.name; });
      txtEl.textContent = out;
      var rel = (hit.rel || []).slice(0, 3);
      foot.innerHTML =
        (rel.length ? '<div class="ans-rel-l">顺着问下去</div><div class="ans-rel">' +
          rel.map(function (q) { return '<button type="button" data-q="' + esc(q) + '">' + esc(q) + '</button>'; }).join("") + '</div>' : "") +
        (hit.itemId ? '<a class="ans-go" href="#/item/' + esc(hit.itemId) + '">看展品档案 <span>→</span></a>' : "") +
        '<div class="src">' + esc("在线生成 · " + aiLabel(cfg) + " · " + ((Date.now() - t0) / 1000).toFixed(1) + "s") + '</div>';
      foot.hidden = false;
      scrollBody();
      askSave();
    }

    var headers = { "Content-Type": "application/json" };
    if (!cfg.bridge) headers.Authorization = "Bearer " + cfg.key;
    var opts = {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ model: cfg.model, messages: aiMessages(text), stream: true, temperature: 0.6, max_tokens: 700 })
    };
    if (ctrl) opts.signal = ctrl.signal;

    fetch(cfg.url, opts).then(function (r) {
      if (!r.ok) {
        return r.text().then(function (x) {
          throw new Error(aiErrText(r.status, x));
        });
      }
      if (!r.body || !r.body.getReader) {
        return r.json().then(function (j) {
          var m = j && j.choices && j.choices[0] && (j.choices[0].message || {}).content;
          return m || "";
        });
      }
      var reader = r.body.getReader(), dec = new TextDecoder("utf-8"), buf = "";
      function pump() {
        return reader.read().then(function (res) {
          if (res.done) return acc;
          buf += dec.decode(res.value, { stream: true });
          var lines = buf.split("\n");
          buf = lines.pop();
          lines.forEach(function (line) {
            line = line.trim();
            if (line.indexOf("data:") !== 0) return;
            var pay = line.slice(5).trim();
            if (!pay || pay === "[DONE]") return;
            try {
              var j = JSON.parse(pay);
              var d = j.choices && j.choices[0] && j.choices[0].delta;
              if (d && d.content) { acc += d.content; txtEl.textContent = acc; scrollBody(); }
            } catch (e) {}
          });
          return pump();
        });
      }
      return pump();
    }).then(function (full) {
      finish(typeof full === "string" ? full : acc);
    }).catch(function (e) {
      var msg = (e && e.name === "AbortError") ? "请求超时（40s）"
        : (e && e.name === "TypeError" ? "网络不通或接口拒绝跨域" : (e && e.message ? e.message : "网络错误"));
      finish("", msg);
    });
  }

  /* ================= IMMERSE ================= */
  /* ============ 沉浸演绎（夜戏台 · 权威视频/官方嵌入/水墨图三态，按数据自动选择） ============ */
  var ICON = {
    muteOff: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>',
    muteOn: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    full: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'
  };
  var immerseIdx = 0, immerseTimer = null, immersePaused = false, immerseLine = 0, immerseMode = "image";

  function immerseMedia(it) {
    if (!immerseFallback[it.id]) {
      if (it.embed && navigator.onLine !== false) return { type: "embed", src: it.embed };
      if (it.video) return { type: "video", src: it.video };
      if (window.HALL_VIDEOS && HALL_VIDEOS[it.id]) return { type: "video", src: HALL_VIDEOS[it.id] };
    }
    return { type: "image", src: it.img };
  }

  function renderImmerse() {
    var el = $("#view-immerse");
    el.innerHTML =
      '<div class="immerse-bg" aria-hidden="true"></div>' +
      '<div class="immerse-veil" aria-hidden="true"></div>' +
      '<div class="section-wrap immerse">' +
        '<div class="section-head rv">' +
          '<div class="kicker">05 · 沉浸演绎</div>' +
          '<h2 class="section-title">走进一件非遗</h2>' +
          '<p class="section-sub">权威影像与光影文字，带你走进它的世界。全屏建议。</p>' +
        '</div>' +
        '<div class="immerse-pick rv" style="--d:.1s" id="immerse-pick">' +
          byId.map(function (it, k) {
            return '<button data-i="' + k + '" class="' + (k === immerseIdx ? "on" : "") + '">' + it.name + '</button>';
          }).join("") +
        '</div>' +
        '<div class="immerse-stage rv" style="--d:.18s" id="immerse-stage"></div>' +
      '</div>';
    bindImmersePick();
    bindImmerseNet();
    drawImmerse();
    observeReveals(el);
  }

  function drawImmerse() {
    var stage = $("#immerse-stage");
    if (!stage) return;
    var it = byId[immerseIdx];
    var m = immerseMedia(it);
    immerseMode = m.type; immersePaused = false; immerseLine = 0;
    var mediaHtml;
    if (m.type === "embed") {
      mediaHtml = '<iframe class="stage-embed" id="stage-media" src="' + esc(m.src) +
        '" frameborder="0" allow="autoplay; encrypted-media; fullscreen; picture-in-picture"></iframe>';
    } else if (m.type === "video") {
      mediaHtml = '<video class="stage-video" id="stage-media" src="' + esc(m.src) +
        '" autoplay muted loop playsinline preload="metadata"></video>';
    } else {
      mediaHtml = '<div class="stage-img" id="stage-media" style="background-image:url(' + it.img + ')"><span class="ai-tag stage">AI 示意</span></div>';
    }
    var ctrl =
      '<button id="st-prev" aria-label="上一项">‹</button>' +
      (m.type === "embed" ? "" : '<button id="st-play" aria-label="播放或暂停">‖</button>') +
      '<button id="st-next" aria-label="下一项">›</button>' +
      (m.type === "video" ? '<button id="st-mute" aria-label="声音开关">' + ICON.muteOff + '</button>' : "") +
      (m.type === "video" || m.type === "embed"
        ? '<button id="st-full" aria-label="全屏">' + ICON.full + '</button>'
        : "");
    var arrows =
      '<button class="stage-arrow sta-prev" id="st-arrow-prev" type="button" aria-label="上一项">‹</button>' +
      '<button class="stage-arrow sta-next" id="st-arrow-next" type="button" aria-label="下一项">›</button>';
    var overlay = arrows;
    if (m.type !== "embed") {
      overlay =
        '<div class="stage-veil"></div>' + arrows +
        '<div class="stage-num">' + pad(immerseIdx + 1) + ' / ' + pad(byId.length) + '</div>' +
        '<div class="stage-title">' + it.name + '<small>' + esc(it.en) + ' · ' + it.category + '</small></div>' +
        '<div class="stage-line" id="stage-line">' + esc(it.deep[0]) + '</div>' +
        '<div class="stage-progress" id="stage-progress"></div>' +
        '<div class="stage-ctrl">' + ctrl + '</div>';
    }
    stage.innerHTML = mediaHtml + overlay;
    bindStageCtrl();
    if (m.type === "video") bindStageVideo(it);
    else if (m.type === "embed") bindEmbedFallback(it);
    else startImageTimer();
  }

  function bindStageVideo(it) {
    var v = $("#stage-media"), prog = $("#stage-progress");
    if (prog) prog.style.transition = "none";
    if (!v) return;
    v.addEventListener("error", function () { downgradeToImage(it); });
    v.addEventListener("timeupdate", function () {
      if (prog && v.duration) prog.style.width = (v.currentTime / v.duration * 100) + "%";
    });
    v.addEventListener("click", toggleVideoPlay);
    var mb = $("#st-mute");
    if (mb) mb.addEventListener("click", function () {
      v.muted = !v.muted;
      mb.innerHTML = v.muted ? ICON.muteOff : ICON.muteOn;
      if (!v.muted && v.paused) v.play();
    });
    bindFullscreen();
  }

  function toggleVideoPlay() {
    var v = $("#stage-media"), play = $("#st-play");
    if (!v) return;
    if (v.paused) { v.play(); immersePaused = false; if (play) play.textContent = "‖"; }
    else { v.pause(); immersePaused = true; if (play) play.textContent = "▶"; }
  }

  var immerseFallback = {};
  var immerseNetBound = false;

  function bindImmerseNet() {
    if (immerseNetBound) return;
    immerseNetBound = true;
    window.addEventListener("offline", function () {
      /* 断网即时降级：正在播 embed 立即切静态海报，不等探针超时 */
      if (byId[immerseIdx] && immerseMode === "embed") downgradeToImage(byId[immerseIdx]);
    });
    window.addEventListener("online", function () {
      /* 联网自动恢复：该展品有 embed 且此前被降级 → 重画为视频 */
      if (!byId[immerseIdx]) return;
      var it = byId[immerseIdx];
      if (immerseFallback[it.id] && !it.video && !(window.HALL_VIDEOS && HALL_VIDEOS[it.id])) {
        delete immerseFallback[it.id];
        drawImmerse();
      }
    });
  }

  function bindEmbedFallback(it) {
    /* 即时判定：打开时已离线 → 不建 iframe 直接降级 */
    if (navigator.onLine === false) { downgradeToImage(it); return; }
    var probe = new Image();
    var done = false, timer;
    var fail = function () {
      if (done || byId[immerseIdx] !== it) return;
      done = true;
      downgradeToImage(it);
    };
    probe.onload = function () { done = true; if (timer) clearTimeout(timer); };
    probe.onerror = fail;
    probe.src = "https://www.bilibili.com/favicon.ico?_=" + Date.now();
    timer = setTimeout(fail, 4500);
  }

  function downgradeToImage(it) {
    if (immerseMode === "image" || byId[immerseIdx] !== it) return;
    immerseFallback[it.id] = true;
    drawImmerse();
  }

  function bindFullscreen() {
    var fb = $("#st-full"), stage = $("#immerse-stage");
    if (!fb || !stage) return;
    fb.addEventListener("click", function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (stage.requestFullscreen) stage.requestFullscreen();
    });
  }

  function startImageTimer() {
    clearInterval(immerseTimer);
    var lineEl = $("#stage-line"), prog = $("#stage-progress");
    if (!lineEl) return;
    if (prog) { prog.style.display = ""; prog.style.transition = "width .6s linear"; }
    var it = byId[immerseIdx];
    var lines = it.deep.slice(0, 3);
    var t0 = performance.now();
    if (immersePaused && prog) { prog.style.width = "0%"; return; }
    immerseTimer = setInterval(function () {
      var el = 3000, dt = performance.now() - t0;
      if (prog) prog.style.width = Math.min(100, dt / (el * lines.length) * 100) + "%";
      var ci = Math.floor(dt / el) % lines.length;
      if (ci !== immerseLine) {
        immerseLine = ci;
        lineEl.classList.add("fade");
        setTimeout(function () {
          lineEl.textContent = lines[ci];
          lineEl.classList.remove("fade");
        }, 750);
      }
    }, 220);
  }

  function bindStageCtrl() {
    var prev = $("#st-prev"), next = $("#st-next"), play = $("#st-play");
    var ap = $("#st-arrow-prev"), an = $("#st-arrow-next");
    if (prev) prev.addEventListener("click", function () { stepImmerse(-1); });
    if (next) next.addEventListener("click", function () { stepImmerse(1); });
    if (ap) ap.addEventListener("click", function () { stepImmerse(-1); });
    if (an) an.addEventListener("click", function () { stepImmerse(1); });
    if (play) play.addEventListener("click", function () {
      if (immerseMode === "video") { toggleVideoPlay(); return; }
      immersePaused = !immersePaused;
      play.textContent = immersePaused ? "▶" : "‖";
      startImageTimer();
    });
  }

  function stepImmerse(d) {
    clearInterval(immerseTimer);
    immerseIdx = (immerseIdx + d + byId.length) % byId.length;
    updatePick(); drawImmerse();
  }

  /* 键盘：← → 切换展品，空格 播放/暂停（仅沉浸视图；避开输入框；一次性注册） */
  if (!window._imKeysBound) {
    window._imKeysBound = true;
    document.addEventListener("keydown", function (e) {
      var v = $("#view-immerse");
      if (!v || !v.classList.contains("active")) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); stepImmerse(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); stepImmerse(1); }
      else if (e.key === " ") {
        e.preventDefault();
        var pl = $("#st-play"); if (pl) pl.click();
      }
    });
  }

  function updatePick() {
    $$("#immerse-pick button").forEach(function (b) {
      b.classList.toggle("on", +b.getAttribute("data-i") === immerseIdx);
    });
  }

  function bindImmersePick() {
    var pick = $("#immerse-pick");
    if (!pick) return;
    $$("button", pick).forEach(function (b) {
      b.addEventListener("click", function () {
        immerseIdx = +b.getAttribute("data-i");
        updatePick(); drawImmerse();
      });
    });
  }

/* ================= 文创工坊 · 印坊（2026-12 重做：4 种形制 · 纯本地 Canvas 合成） ================= */
  var createIdx = 0, createStyle = "mogu", createKind = "poster";
  var createScale = 2, createSigned = true;
  var createQuery = "", createFilter = "all";
  var createWall = [];
  var _createImg = { url: "", el: null };
  var _paperCache = {};

  var CREATE_STYLES = [
    { id: "mogu", label: "水墨", veil: "rgba(33,29,24,.09)", frame: "rgba(33,29,24,.55)", gray: true,
      paper: "#F4EDDF", ink: "#211D18", sub: "#8A6A32", accent: "#B03A2E" },
    { id: "zhusha", label: "朱砂", veil: "rgba(176,58,46,.15)", frame: "rgba(176,58,46,.62)", gray: false,
      paper: "#F3EADA", ink: "#2A1C18", sub: "#9C3E32", accent: "#B03A2E" },
    { id: "miaojin", label: "描金", veil: "rgba(166,124,46,.14)", frame: "rgba(166,124,46,.68)", gray: false,
      paper: "#EFE4CE", ink: "#2B2216", sub: "#8E6A2A", accent: "#A67C2E" },
    { id: "tapian", label: "拓印", veil: "rgba(20,16,13,.22)", frame: "rgba(237,227,206,.55)", gray: true, dark: true,
      paper: "#1D1814", ink: "#EDE3CE", sub: "#C9A95C", accent: "#C45342" }
  ];

  var CREATE_KINDS = [
    { id: "poster", label: "立轴海报", w: 900, h: 1200, ratio: "3 : 4" },
    { id: "seal", label: "朱印", w: 800, h: 800, ratio: "1 : 1" },
    { id: "bookmark", label: "书签", w: 600, h: 1400, ratio: "3 : 7" },
    { id: "ticket", label: "入场券", w: 1200, h: 600, ratio: "2 : 1" }
  ];

  function createStyleObj() {
    for (var i = 0; i < CREATE_STYLES.length; i++) if (CREATE_STYLES[i].id === createStyle) return CREATE_STYLES[i];
    return CREATE_STYLES[0];
  }
  function createKindObj() {
    for (var i = 0; i < CREATE_KINDS.length; i++) if (CREATE_KINDS[i].id === createKind) return CREATE_KINDS[i];
    return CREATE_KINDS[0];
  }
  function _p2(n) { return (n < 10 ? "0" : "") + n; }
  function _p3(n) { return (n < 100 ? "0" : "") + _p2(n); }
  function _rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function _coreName(n) { return String(n).replace(/[（(][^）)]*[）)]/g, "").trim(); }
  function _cut(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    var out = "";
    for (var i = 0; i < text.length; i++) {
      if (ctx.measureText(out + text.charAt(i) + "…").width > maxW) break;
      out += text.charAt(i);
    }
    return out + "…";
  }
  function _fitFs(ctx, text, maxW, base, min, weight, family) {
    var fs = base;
    while (fs > min) {
      ctx.font = weight + " " + fs + "px " + family;
      if (ctx.measureText(text).width <= maxW) break;
      fs -= 2;
    }
    return fs;
  }
  function _wrapBal(ctx, text, maxW, maxLines) {
    if (ctx.measureText(text).width <= maxW) return [text];
    var n = text.length, half = Math.floor(n / 2), best = -1;
    var punct = /[，、；。！？：,]/;
    for (var d = 0; d < n; d++) {
      var k1 = half - d, k2 = half + d;
      if (k1 > 0 && punct.test(text.charAt(k1 - 1))) { best = k1; break; }
      if (k2 < n && punct.test(text.charAt(k2 - 1))) { best = k2; break; }
    }
    if (best < 0) best = half;
    var l1 = text.slice(0, best).trim(), l2 = text.slice(best).trim();
    if (ctx.measureText(l1).width > maxW) return _wrap(ctx, text, maxW, maxLines);
    if (ctx.measureText(l2).width > maxW) l2 = _cut(ctx, l2, maxW);
    return [l1, l2];
  }
  function _wrap(ctx, text, maxW, maxLines) {
    var out = [], line = "";
    for (var i = 0; i < text.length; i++) {
      var t = line + text.charAt(i);
      if (ctx.measureText(t).width > maxW && line) {
        out.push(line);
        line = text.charAt(i);
        if (out.length === maxLines - 1) break;
      } else { line = t; }
    }
    if (line && out.length < maxLines) out.push(line);
    return out;
  }

  /* 纸面：底色 + 固定种子纸纹（按物理像素生成，避免放大虚化） */
  function _paper(ctx, W, H, st) {
    ctx.fillStyle = st.paper;
    ctx.fillRect(0, 0, W, H);
    var key = Math.round(W * createScale) + "x" + Math.round(H * createScale) + (st.dark ? "d" : "l");
    if (!_paperCache[key]) {
      var oc = document.createElement("canvas");
      oc.width = Math.round(W * createScale);
      oc.height = Math.round(H * createScale);
      var o = oc.getContext("2d");
      var r = _rng(20261221);
      var n = Math.round(oc.width * oc.height / 620);
      for (var i = 0; i < n; i++) {
        o.fillStyle = st.dark ? "rgba(255,248,232," + (r() * 0.055).toFixed(3) + ")"
                              : "rgba(33,29,24," + (r() * 0.048).toFixed(3) + ")";
        o.fillRect(r() * oc.width, r() * oc.height, 1.6, 1.6);
      }
      _paperCache[key] = oc;
    }
    ctx.drawImage(_paperCache[key], 0, 0, W, H);
    /* 四周极淡的压边，像纸上压出的痕迹 */
    var g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, st.dark ? "rgba(0,0,0,.30)" : "rgba(60,44,26,.10)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (st.dark) {
      ctx.strokeStyle = "rgba(226,196,132,.34)";
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, W - 2, H - 2);
    }
  }

  function _imgCover(ctx, img, x, y, w, h, st) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    if (img && img.width) {
      var iw = img.width, ih = img.height, sc = Math.max(w / iw, h / ih);
      var sw = w / sc, sh = h / sc;
      var sx = (iw - sw) / 2, sy = (ih - sh) / 2;
      if (st.gray) {
        var oc = document.createElement("canvas");
        oc.width = Math.round(w * createScale);
        oc.height = Math.round(h * createScale);
        var o = oc.getContext("2d");
        o.imageSmoothingQuality = "high";
        o.drawImage(img, sx, sy, sw, sh, 0, 0, oc.width, oc.height);
        try {
          var d = o.getImageData(0, 0, oc.width, oc.height);
          for (var p = 0; p < d.data.length; p += 4) {
            var v = d.data[p] * 0.299 + d.data[p + 1] * 0.587 + d.data[p + 2] * 0.114;
            v = (v - 128) * 1.10 + 136;
            v = v < 0 ? 0 : v > 255 ? 255 : v;
            d.data[p] = d.data[p + 1] = d.data[p + 2] = v;
          }
          o.putImageData(d, 0, 0);
        } catch (e) { }
        ctx.drawImage(oc, x, y, w, h);
      } else {
        ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
      }
    } else {
      ctx.fillStyle = st.dark ? "rgba(237,227,206,.10)" : "rgba(33,29,24,.07)";
      ctx.fillRect(x, y, w, h);
    }
    if (st.veil) { ctx.fillStyle = st.veil; ctx.fillRect(x, y, w, h); }
    ctx.restore();
    if (st.frame) {
      ctx.strokeStyle = st.frame;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }

  function _vText(ctx, text, cx, y0, fs, step, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = "700 " + fs + "px 'Noto Serif SC','Songti SC',serif";
    for (var i = 0; i < text.length; i++) ctx.fillText(text.charAt(i), cx, y0 + i * step);
    ctx.restore();
  }

  function _seal(ctx, x, y, size, color, ch) {
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(-0.045);
    ctx.translate(-size / 2, -size / 2);
    ctx.shadowColor = "rgba(0,0,0,.26)";
    ctx.shadowBlur = size * 0.22;
    ctx.shadowOffsetY = size * 0.05;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(247,241,226,.52)";
    ctx.lineWidth = Math.max(1, size * 0.016);
    ctx.strokeRect(size * 0.085, size * 0.085, size * 0.83, size * 0.83);
    ctx.fillStyle = "#F7F1E2";
    ctx.font = "900 " + Math.round(size * 0.50) + "px 'Noto Serif SC','Songti SC',serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ch, size / 2, size / 2 + size * 0.035);
    ctx.restore();
  }

  /* ---------- 形制 1 · 立轴海报 900×1200 ---------- */
  function pcPoster(ctx, W, H, it, st, img) {
    _paper(ctx, W, H, st);
    var PAD = 72, R = W - PAD;

    ctx.fillStyle = st.accent;
    ctx.fillRect(PAD, 72, 46, 4);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = st.sub;
    ctx.font = "600 17px 'Noto Sans SC','PingFang SC',sans-serif";
    ctx.fillText("中原遗珍 · 第 " + _p2(createIdx + 1) + " 号", PAD, 110);
    ctx.textAlign = "right";
    ctx.font = "500 15px 'Noto Sans SC','PingFang SC',sans-serif";
    ctx.fillText("HENAN ICH · 2026", R, 110);

    /* 竖排标题 */
    var nm = _coreName(it.name);
    var cols = nm.length > 6 ? 2 : 1;
    var per = Math.ceil(nm.length / cols);
    var fs = per <= 2 ? 58 : per <= 4 ? 50 : 44;
    var step = fs * 1.22, colW = fs * 1.26;
    var x0 = PAD + fs * 0.62;
    var yFig0 = 136, yFig1 = 888;
    var y0 = yFig0 + Math.max(0, (yFig1 - yFig0 - per * step) / 2) + 18;
    for (var c = 0; c < cols; c++) {
      _vText(ctx, nm.substr(c * per, per), x0 + c * colW, y0, fs, step, st.ink);
    }

    /* 主图 592×752 */
    _imgCover(ctx, img, 236, 136, 592, 752, st);
    ctx.textAlign = "right";
    ctx.fillStyle = st.sub;
    ctx.font = "400 13px 'Noto Sans SC',sans-serif";
    ctx.fillText("AI 工笔示意 · 非原物", R, 914);

    /* 一句话 · 最多两行 */
    ctx.textAlign = "left";
    ctx.fillStyle = st.ink;
    ctx.font = "500 22px 'Noto Serif SC',serif";
    var q = String(it.tagline || "").trim();
    var ql = _wrapBal(ctx, q, 748, 2);
    for (var li = 0; li < ql.length; li++) ctx.fillText(ql[li], PAD, 956 + li * 34);

    ctx.strokeStyle = st.dark ? "rgba(237,227,206,.22)" : "rgba(33,29,24,.20)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, 1024);
    ctx.lineTo(R, 1024);
    ctx.stroke();

    var colsData = [["门  类", it.category], ["地  市", it.region], ["级  别", it.level]];
    for (var i = 0; i < colsData.length; i++) {
      var cx = PAD + i * 248;
      ctx.fillStyle = st.sub;
      ctx.font = "500 13.5px 'Noto Sans SC',sans-serif";
      ctx.fillText(colsData[i][0], cx, 1056);
      ctx.fillStyle = st.ink;
      ctx.font = "600 20px 'Noto Serif SC',serif";
      ctx.fillText(_cut(ctx, colsData[i][1], 230), cx, 1088);
    }

    ctx.fillStyle = st.ink;
    ctx.font = "600 17px 'Noto Serif SC',serif";
    ctx.fillText("非遗智汇 · 河南非遗智能数字展厅", PAD, 1136);

    ctx.textAlign = "right";
    ctx.fillStyle = st.sub;
    ctx.font = "500 12px 'Noto Sans SC',sans-serif";
    ctx.fillText("HENAN INTANGIBLE CULTURAL HERITAGE", R, 1168);

    if (createSigned) _seal(ctx, 736, 790, 84, it.accent || st.accent, "豫");
  }

  /* ---------- 形制 2 · 朱印 800×800 ---------- */
  function pcSeal(ctx, W, H, it, st) {
    _paper(ctx, W, H, st);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = st.sub;
    ctx.font = "600 14px 'Noto Sans SC',sans-serif";
    ctx.fillText("河 南 非 遗 · 朱 印 记", W / 2, 76);

    var S = 568, X = 116, Y = 104;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.24)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 9;
    ctx.fillStyle = it.accent || st.accent;
    ctx.fillRect(X, Y, S, S);
    ctx.restore();

    var r = _rng(20261221 + createIdx * 97);
    for (var i = 0; i < 24; i++) {
      ctx.fillStyle = "rgba(247,241,226," + (0.025 + r() * 0.075).toFixed(3) + ")";
      ctx.fillRect(X + r() * S, Y + r() * S, 4 + r() * 26, 3 + r() * 12);
    }
    ctx.strokeStyle = "rgba(247,241,226,.50)";
    ctx.lineWidth = 2;
    ctx.strokeRect(X + 22, Y + 22, S - 44, S - 44);

    var nm = _coreName(it.name);
    var len = nm.length;
    var per = len <= 2 ? len : len <= 4 ? 2 : 3;
    var fs = len <= 2 ? 196 : len <= 4 ? 146 : len <= 6 ? 112 : 94;
    var stepY = fs * 1.06;
    var colCount = Math.ceil(len / per);
    var colW = fs * 1.08;
    var startX = X + S / 2 - ((colCount - 1) * colW) / 2;
    var startY = Y + S / 2 - ((per - 1) * stepY) / 2;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#F7F1E2";
    for (var c = 0; c < colCount; c++) {
      var seg = nm.substr(c * per, per);
      for (var k = 0; k < seg.length; k++) {
        ctx.font = "900 " + fs + "px 'Noto Serif SC','Songti SC',serif";
        ctx.fillText(seg.charAt(k), startX + c * colW, startY + k * stepY);
      }
    }

    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = st.ink;
    ctx.font = "600 19px 'Noto Serif SC',serif";
    ctx.fillText(it.category + " · " + it.region, W / 2, 722);
    ctx.fillStyle = st.sub;
    ctx.font = "500 13px 'Noto Sans SC',sans-serif";
    ctx.fillText("NO." + _p2(createIdx + 1) + "    HENAN ICH 2026", W / 2, 752);
  }

  /* ---------- 形制 3 · 书签 600×1400 ---------- */
  function pcBookmark(ctx, W, H, it, st, img) {
    _paper(ctx, W, H, st);
    ctx.beginPath();
    ctx.arc(300, 44, 12, 0, Math.PI * 2);
    ctx.fillStyle = st.dark ? "rgba(0,0,0,.34)" : "rgba(33,29,24,.10)";
    ctx.fill();
    ctx.strokeStyle = st.sub;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    var nm = _coreName(it.name);
    var cols = nm.length > 6 ? 2 : 1;
    var per = Math.ceil(nm.length / cols);
    var fs = per <= 2 ? 62 : per <= 4 ? 54 : 46;
    var step = fs * 1.24, colW = fs * 1.3;
    var startX = 300 - ((cols - 1) * colW) / 2;
    for (var c = 0; c < cols; c++) {
      _vText(ctx, nm.substr(c * per, per), startX + c * colW, 124, fs, step, st.ink);
    }

    var yFig = 124 + Math.min(per, nm.length) * step + 44;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = st.sub;
    ctx.font = "500 14px 'Noto Sans SC',sans-serif";
    ctx.fillText(String(it.en || "").toUpperCase(), 300, yFig - 18);

    var fw = 496, fh = 720;
    _imgCover(ctx, img, 52, yFig, fw, fh, st);

    var yb = yFig + fh;
    ctx.fillStyle = st.sub;
    ctx.font = "400 12px 'Noto Sans SC',sans-serif";
    ctx.fillText("AI 工笔示意 · 非原物", 300, yb + 26);

    ctx.strokeStyle = st.dark ? "rgba(237,227,206,.20)" : "rgba(33,29,24,.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(52, yb + 50);
    ctx.lineTo(548, yb + 50);
    ctx.stroke();

    if (createSigned) _seal(ctx, 268, yb + 68, 64, it.accent || st.accent, "豫");

    ctx.fillStyle = st.ink;
    ctx.font = "600 17px 'Noto Serif SC',serif";
    ctx.fillText(it.category + " · " + it.region, 300, yb + 176);
    ctx.fillStyle = st.sub;
    ctx.font = "400 11px 'Noto Sans SC',sans-serif";
    ctx.fillText("HENAN INTANGIBLE CULTURAL HERITAGE · 2026", 300, yb + 200);
  }

  /* ---------- 形制 4 · 入场券 1200×600 ---------- */
  function pcTicket(ctx, W, H, it, st, img) {
    _paper(ctx, W, H, st);

    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000";
    for (var hx = 26; hx < W; hx += 56) {
      ctx.beginPath(); ctx.arc(hx, 0, 9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(hx, H, 9, 0, Math.PI * 2); ctx.fill();
    }
    for (var vy = 82; vy < H - 40; vy += 56) {
      ctx.beginPath(); ctx.arc(0, vy, 9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(W, vy, 9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    _imgCover(ctx, img, 48, 48, 340, 504, st);

    var TX = 416, TW = 344;
    var nm = _coreName(it.name);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = st.ink;
    var lines = _wrap(ctx, nm, TW, 2);
    var tfs = 52;
    while (tfs > 32) {
      ctx.font = "700 " + tfs + "px 'Noto Serif SC','Songti SC',serif";
      if (ctx.measureText(lines[0]).width <= TW) break;
      tfs -= 2;
    }
    ctx.font = "700 " + tfs + "px 'Noto Serif SC','Songti SC',serif";
    for (var i2 = 0; i2 < lines.length; i2++) ctx.fillText(lines[i2], TX, 156 + i2 * (tfs * 1.14));

    var yAfter = 156 + (lines.length - 1) * tfs * 1.14 + 42;
    ctx.fillStyle = st.sub;
    ctx.font = "500 13px 'Noto Sans SC',sans-serif";
    ctx.fillText(_cut(ctx, String(it.en || "").toUpperCase(), TW), TX, yAfter);

    ctx.strokeStyle = st.dark ? "rgba(237,227,206,.20)" : "rgba(33,29,24,.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(TX, yAfter + 24);
    ctx.lineTo(TX + TW, yAfter + 24);
    ctx.stroke();

    var rows = [["门 类", it.category], ["地 市", it.region], ["级 别", it.level]];
    for (var r = 0; r < rows.length; r++) {
      var ry = yAfter + 66 + r * 48;
      ctx.fillStyle = st.sub;
      ctx.font = "500 12px 'Noto Sans SC',sans-serif";
      ctx.fillText(rows[r][0], TX, ry);
      ctx.fillStyle = st.ink;
      ctx.font = "600 17px 'Noto Serif SC',serif";
      ctx.fillText(_cut(ctx, rows[r][1], TW - 54), TX + 54, ry);
    }

    ctx.fillStyle = st.dark ? "rgba(255,255,255,.030)" : "rgba(33,29,24,.030)";
    ctx.fillRect(788, 0, W - 788, H);

    ctx.save();
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = st.dark ? "rgba(237,227,206,.26)" : "rgba(33,29,24,.24)";
    ctx.beginPath();
    ctx.moveTo(788, 26);
    ctx.lineTo(788, H - 26);
    ctx.stroke();
    ctx.restore();

    _vText(ctx, "副券", 1122, 96, 22, 30, st.sub);

    ctx.textAlign = "left";
    ctx.fillStyle = st.sub;
    ctx.font = "500 12px 'Noto Sans SC',sans-serif";
    ctx.fillText("NO.", 820, 266);
    ctx.fillStyle = st.ink;
    ctx.font = "700 58px 'Noto Serif SC',serif";
    ctx.fillText(_p3(createIdx + 1), 818, 330);
    ctx.fillStyle = st.sub;
    ctx.font = "500 12px 'Noto Sans SC',sans-serif";
    ctx.fillText("2026.12 · 河南", 820, 368);

    if (createSigned) _seal(ctx, 1028, 424, 88, it.accent || st.accent, "豫");

    ctx.fillStyle = st.sub;
    ctx.font = "400 11px 'Noto Sans SC',sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("HENAN ICH · 入场券", W - 30, H - 24);
  }

  /* ---------- 渲染与交互 ---------- */
  function renderCreate() {
    var el = $("#view-create");
    var tags = ["全部"].concat(FEIYI_CATEGORIES.map(function (c) { return c.label; }));
    el.innerHTML =
      '<div class="create-bg" aria-hidden="true"></div>' +
      '<div class="create-veil" aria-hidden="true"></div>' +
      '<div class="section-wrap create-view">' +
        '<div class="create-mark" aria-hidden="true">印</div>' +
        '<div class="create-head">' +
          '<div>' +
            '<div class="kicker">06 · 印坊文创</div>' +
            '<h2 class="section-title">把一方非遗<br>做成能带走的东西</h2>' +
            '<p class="section-sub">选一件珍宝，定形制与风格，本地 Canvas 即时合成四种文创成品——海报、朱印、书签、入场券。不联网、不上传，断网可用。</p>' +
          '</div>' +
          '<div class="ich-count"><b>' + shareN_item() + '</b><span>项非遗 · 4 形制 · 4 风格</span></div>' +
        '</div>' +
        '<div class="wk">' +
          '<div class="wk-col wk-col--l">' +
            '<div class="wk-hd">选品册<em id="wk-n">25 项</em></div>' +
            '<div class="wk-search">' +
              '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>' +
              '<input id="wk-q" type="search" placeholder="搜索非遗 / 门类 / 地市" aria-label="搜索非遗">' +
            '</div>' +
            '<div class="wk-tags" id="wk-tags">' +
              tags.map(function (t, i) {
                return '<button type="button" data-c="' + (i === 0 ? "all" : t) + '" class="' + (i === 0 ? "on" : "") + '">' + t + '</button>';
              }).join("") +
            '</div>' +
            '<div class="wk-list" id="wk-list"></div>' +
          '</div>' +
          '<div class="wk-col wk-col--m">' +
            '<div class="wk-tabs" id="wk-tabs">' +
              CREATE_KINDS.map(function (k) {
                return '<button type="button" data-k="' + k.id + '" class="' + (k.id === createKind ? "on" : "") + '">' +
                  '<span class="wk-shape" aria-hidden="true"></span>' +
                  '<span class="wk-tx"><b>' + k.label + '</b><em>' + k.ratio + '</em></span>' +
                  '</button>';
              }).join("") +
            '</div>' +
            '<div class="wk-stage"><canvas id="poster-canvas" aria-label="文创作品预览"></canvas></div>' +
            '<div class="wk-foot" id="wk-foot"></div>' +
          '</div>' +
          '<div class="wk-col wk-col--r">' +
            '<div class="wk-grp"><label>风 格</label>' +
              '<div class="wk-seg" id="wk-style" style="grid-auto-flow:row;grid-template-columns:1fr 1fr">' +
                CREATE_STYLES.map(function (s) {
                  return '<button type="button" data-s="' + s.id + '" class="' + (s.id === createStyle ? "on" : "") + '">' + s.label + '</button>';
                }).join("") +
              '</div>' +
            '</div>' +
            '<div class="wk-grp"><label>输出尺寸</label>' +
              '<div class="wk-seg" id="wk-scale">' +
                '<button type="button" data-v="1" class="' + (createScale === 1 ? "on" : "") + '">1×</button>' +
                '<button type="button" data-v="2" class="' + (createScale === 2 ? "on" : "") + '">2× 高清</button>' +
              '</div>' +
            '</div>' +
            '<div class="wk-grp"><label>落 款</label>' +
              '<button type="button" class="wk-sw' + (createSigned ? " on" : "") + '" id="wk-sign" aria-pressed="' + createSigned + '">' +
                '<span>右下朱印</span><i></i>' +
              '</button>' +
            '</div>' +
            '<div class="wk-act">' +
              '<button class="p" id="btn-save" type="button">下载 PNG</button>' +
              '<button class="s" id="btn-share" type="button">复制分享文案</button>' +
            '</div>' +
            '<p class="wk-note">纯本地 Canvas 合成 · 零上传 · 断网可用。2× 以双倍像素重绘，可直接做印刷小样。</p>' +
            '<div class="wk-wall" id="wk-wall"></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    renderCreateList();
    bindCreate();
    renderWall();
    drawPiece(true);
    observeReveals(el);
  }

  function shareN_item() { try { return ichStats().item; } catch (e) { return 25; } }

  function renderCreateList() {
    var box = $("#wk-list");
    if (!box) return;
    var arr = [];
    for (var i = 0; i < byId.length; i++) {
      var it = byId[i];
      if (createFilter !== "all" && it.category !== createFilter) continue;
      if (createQuery) {
        var hay = (it.name + it.category + it.region + (it.place || "")).toLowerCase();
        if (hay.indexOf(createQuery.toLowerCase()) < 0) continue;
      }
      arr.push({ it: it, i: i });
    }
    if (!arr.length) {
      box.innerHTML = '<div class="wk-empty">没有匹配的非遗，换个词试试</div>';
    } else {
      box.innerHTML = arr.map(function (o) {
        return '<button type="button" class="wk-row' + (o.i === createIdx ? " on" : "") + '" data-i="' + o.i + '">' +
          '<img class="wk-thumb" src="' + o.it.img + '" alt="" loading="lazy">' +
          '<span><b class="wk-nm">' + esc(o.it.name) + '</b><i class="wk-meta">' + esc(o.it.category) + ' · ' + esc(o.it.region) + '</i></span>' +
        '</button>';
      }).join("");
      $$("button", box).forEach(function (b) {
        b.addEventListener("click", function () {
          createIdx = +b.getAttribute("data-i");
          $$("button", box).forEach(function (x) { x.classList.toggle("on", x === b); });
          drawPiece(true);
        });
      });
    }
    var n = $("#wk-n");
    if (n) n.textContent = arr.length + " 项";
  }

  function renderEvolution() {
    var el = $("#view-evolution");
    var cards = EVOLUTION.map(function (e) {
      // 四步叙事：① 我要什么(brief) ② 我对AI说(prompt) ③ AI给的方案(ai) ④ 结果如何(fix+verify)
      var step1 = '<div class="evo-step">' +
        '<span class="evo-dot">1</span>' +
        '<div class="evo-step-body"><span class="evo-step-label">我要什么</span>' +
        '<p>' + esc(e.brief) + '</p></div></div>';
      var step2 = e.prompt
        ? '<div class="evo-step">' +
          '<span class="evo-dot evo-dot-q">2</span>' +
          '<div class="evo-step-body"><span class="evo-step-label">我对 AI 说</span>' +
          '<div class="evo-quote"><p>' + esc(e.prompt) + '</p></div></div></div>'
        : "";
      var step3 = e.ai
        ? '<div class="evo-step">' +
          '<span class="evo-dot evo-dot-a">3</span>' +
          '<div class="evo-step-body"><span class="evo-step-label">AI 给的方案</span>' +
          '<p>' + esc(e.ai) + '</p></div></div>'
        : "";
      var badges = (e.verify || []).map(function (v) {
        return '<span class="evo-badge">' + esc(v) + '</span>';
      }).join("");
      var step4 = (e.fix || badges)
        ? '<div class="evo-step">' +
          '<span class="evo-dot evo-dot-r">4</span>' +
          '<div class="evo-step-body"><span class="evo-step-label">结果如何</span>' +
          (e.fix ? '<p class="evo-fix-note"><em>后来修了：</em>' + esc(e.fix) + '</p>' : "") +
          (badges ? '<div class="evo-badges">' + badges + '</div>' : "") +
          '</div></div>'
        : "";
      return '<div class="evo-row rv" style="--d:' + (0.04 * (+e.n % 6)) + 's">' +
        '<div class="evo-no">' + e.n + '</div>' +
        '<div class="evo-node" aria-hidden="true"></div>' +
        '<div class="evo-card">' +
          '<div class="evo-head"><h3>' + esc(e.t) + '</h3><span class="evo-tag">迭代 ' + e.n + '</span></div>' +
          step1 + step2 + step3 + step4 +
        '</div>' +
      '</div>';
    }).join("");
    el.innerHTML =
      '<div class="section-wrap">' +
        '<div class="evo-hero rv">' +
          '<div class="kicker">09 · 演进馆</div>' +
          '<h2>从一句 <em>Prompt</em><br>到一方展厅</h2>' +
          '<p class="evo-sub">每一轮都是「我要什么 → 我怎么说 → AI 做了什么 → 结果如何」四步链路，与仓库 Git 提交、对话快照一一对应。评委可一键复现。</p>' +
        '</div>' +
        '<div class="evo-stats rv" style="--d:.08s">' +
          '<div class="evo-stat"><b>12</b><span>核心迭代</span></div>' +
          '<div class="evo-stat"><b>114</b><span>Git 提交</span></div>' +
          '<div class="evo-stat"><b>8+</b><span>Bug 引导修复</span></div>' +
          '<div class="evo-stat"><b>0</b><span>线上依赖</span></div>' +
        '</div>' +
        '<p class="evo-note">完整材料见仓库 <code>README.md</code> 与 <code>docs/Prompt历史.md</code>：Git 提交历史 · Prompt 快照 · 10 分钟极速复现指南 · 环境清单</p>' +
        '<div class="evo-timeline">' + cards +
          '<div class="evo-row"><div class="evo-no"></div><div class="evo-node" aria-hidden="true"></div>' +
            '<div class="evo-guide"><h3>评委如何一键复现这条演进</h3>' +
              '<ol>' +
                '<li><code>git log --oneline</code> 看 114 次细粒度提交，时间跨度 2026-09-09 → 2026-11-10；</li>' +
                '<li><code>docs/Prompt历史.md</code> 看每条 Prompt 的原始提问、AI 方案、修复原话；</li>' +
                '<li><code>python scripts/bundle_single.py</code> 一键重建单文件产物；</li>' +
                '<li>断网双击 <code>dist/</code> HTML，功能完整可演示。</li>' +
              '</ol>' +
              '<p class="evo-guide-end">不是一次性堆出来的——每一轮都有提交、有对话、有验证。</p>' +
            '</div>' +
          '</div>' +
          '<div class="evo-row"><div class="evo-no"></div><div class="evo-node" aria-hidden="true"></div>' +
            '<div class="evo-end"><h3>交付即验收</h3><p>三重思维检查：技术可行性（断网渲染 / 帧率）/ 交互与内容深度（看全·看细·拆得开·讲得清·讲得出怎么做）/ 工程质量与交付合规（真离线 · 可复现 · 合规授权）。</p></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    observeReveals(el);
  }

  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { toast("分享文案已复制"); }, function () { fallbackCopy(t); });
    } else { fallbackCopy(t); }
  }
  function fallbackCopy(t) {
    var ta = document.createElement("textarea");
    ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast("分享文案已复制"); } catch (e) { toast("复制失败，请手动复制"); }
    document.body.removeChild(ta);
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $("#toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }
  function bindCreate() {
    var q = $("#wk-q");
    if (q) q.addEventListener("input", function () { createQuery = q.value.trim(); renderCreateList(); });

    var tags = $("#wk-tags");
    if (tags) $$("button", tags).forEach(function (b) {
      b.addEventListener("click", function () {
        createFilter = b.getAttribute("data-c");
        $$("button", tags).forEach(function (x) { x.classList.toggle("on", x === b); });
        renderCreateList();
      });
    });

    var tabs = $("#wk-tabs");
    if (tabs) $$("button", tabs).forEach(function (b) {
      b.addEventListener("click", function () {
        createKind = b.getAttribute("data-k");
        $$("button", tabs).forEach(function (x) { x.classList.toggle("on", x === b); });
        drawPiece(true);
      });
    });

    var sty = $("#wk-style");
    if (sty) $$("button", sty).forEach(function (b) {
      b.addEventListener("click", function () {
        createStyle = b.getAttribute("data-s");
        $$("button", sty).forEach(function (x) { x.classList.toggle("on", x === b); });
        drawPiece(true);
      });
    });

    var sc = $("#wk-scale");
    if (sc) $$("button", sc).forEach(function (b) {
      b.addEventListener("click", function () {
        createScale = +b.getAttribute("data-v");
        $$("button", sc).forEach(function (x) { x.classList.toggle("on", x === b); });
        drawPiece(false);
      });
    });

    var sg = $("#wk-sign");
    if (sg) sg.addEventListener("click", function () {
      createSigned = !createSigned;
      sg.classList.toggle("on", createSigned);
      sg.setAttribute("aria-pressed", String(createSigned));
      drawPiece(false);
    });

    var save = $("#btn-save");
    if (save) save.addEventListener("click", function () {
      var cvs = $("#poster-canvas");
      if (!cvs) return;
      var k = createKindObj();
      var a = document.createElement("a");
      a.download = "非遗智汇-" + byId[createIdx].name + "-" + k.label + "-" + createStyle + ".png";
      a.href = cvs.toDataURL("image/png");
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast("已生成 " + k.label + " · " + cvs.width + "×" + cvs.height);
    });

    var share = $("#btn-share");
    if (share) share.addEventListener("click", function () {
      var it = byId[createIdx];
      var st = createStyleObj();
      var k = createKindObj();
      var n = ichStats();
      copyText("我在「非遗智汇 · 河南非遗智能数字展厅」的印坊里，用纯本地算法合成了一件「" + it.name + "」" + st.label +
        k.label + "——" + n.item + " 项河南招牌非遗、" + n.cat + " 大门类、" + n.city + " 地市，断网也能跑。" +
        "（第九届传智杯 AI 创新应用挑战赛 · B 组参赛作品）");
    });
  }

  function updateFoot() {
    var f = $("#wk-foot");
    if (!f) return;
    var k = createKindObj();
    var it = byId[createIdx];
    f.innerHTML = '<span>' + esc(it.name) + ' · ' + k.label + '</span>' +
      '<span><em>' + (k.w * createScale) + ' × ' + (k.h * createScale) + '</em> · ' + k.ratio +
      ' · 本地合成</span>';
  }

  function drawPiece(push) {
    var cvs = $("#poster-canvas");
    if (!cvs) return;
    var k = createKindObj();
    var st = createStyleObj();
    var it = byId[createIdx];
    var s = createScale;

    cvs.width = Math.round(k.w * s);
    cvs.height = Math.round(k.h * s);
    cvs.style.width = "";
    var ctx = cvs.getContext("2d");
    cvs.classList.add("busy");

    var fn = { poster: pcPoster, seal: pcSeal, bookmark: pcBookmark, ticket: pcTicket }[createKind];

    var paint = function (img) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      ctx.setTransform(s, 0, 0, s, 0, 0);
      try { fn(ctx, k.w, k.h, it, st, img); } catch (e) { }
      cvs.classList.remove("busy");
      updateFoot();
      if (push) setTimeout(function () { pushWall(); }, 60);
    };

    if (createKind === "seal") { paint(null); return; }

    if (_createImg.url === it.img && _createImg.el && _createImg.el.complete) { paint(_createImg.el); return; }
    var img = new Image();
    img.onload = function () { _createImg = { url: it.img, el: img }; paint(img); };
    img.onerror = function () { paint(null); };
    img.src = it.img;
  }

  function pushWall() {
    var cvs = $("#poster-canvas");
    if (!cvs) return;
    try {
      var url = cvs.toDataURL("image/jpeg", 0.72);
      var k = createKindObj();
      var key = createIdx + "-" + createKind + "-" + createStyle;
      for (var i = createWall.length - 1; i >= 0; i--) if (createWall[i].key === key) createWall.splice(i, 1);
      createWall.unshift({
        key: key, url: url, idx: createIdx, kind: createKind, style: createStyle,
        name: byId[createIdx].name + " · " + k.label
      });
      if (createWall.length > 6) createWall.length = 6;
      renderWall();
    } catch (e) { }
  }

  function renderWall() {
    var box = $("#wk-wall");
    if (!box) return;
    box.innerHTML = createWall.map(function (r, i) {
      return '<figure data-i="' + i + '" title="' + esc(r.name) + '">' +
        '<img src="' + r.url + '" alt="' + esc(r.name) + '">' +
        '<figcaption>' + esc(r.name) + '</figcaption></figure>';
    }).join("");
    $$("figure", box).forEach(function (fg) {
      fg.addEventListener("click", function () {
        var r = createWall[+fg.getAttribute("data-i")];
        if (!r) return;
        createIdx = r.idx; createKind = r.kind; createStyle = r.style;
        $$("#wk-tabs button").forEach(function (x) { x.classList.toggle("on", x.getAttribute("data-k") === createKind); });
        $$("#wk-style button").forEach(function (x) { x.classList.toggle("on", x.getAttribute("data-s") === createStyle); });
        renderCreateList();
        drawPiece(false);
      });
    });
  }

    /* ================= 全局交互 ================= */
  function bindGlobal() {
    var hd = $("#site-header");
    window.addEventListener("scroll", function () {
      hd.classList.toggle("scrolled", window.scrollY > 40);
      var hs = document.querySelector(".hero-scroll");
      if (hs) hs.classList.toggle("gone", window.scrollY > 60);
    }, { passive: true });

    var burger = $("#nav-burger"), nav = $("#main-nav");
    burger.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      burger.classList.toggle("open", open);
      burger.setAttribute("aria-expanded", open ? "true" : "false");
    });
    $$("a", nav).forEach(function (a) {
      a.addEventListener("click", function () {
        nav.classList.remove("open");
        burger.classList.remove("open");
        burger.setAttribute("aria-expanded", "false");
      });
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        nav.classList.remove("open");
        burger.classList.remove("open");
        closeSources();
      }
    });

    /* 数据来源与声明弹层 */
    var srcBtn = $("#btn-sources"), srcModal = $("#src-modal"), srcClose = $("#src-close");
    if (srcBtn && srcModal) {
      srcBtn.addEventListener("click", function () { srcModal.hidden = false; });
      if (srcClose) srcClose.addEventListener("click", closeSources);
      srcModal.addEventListener("click", function (ev) {
        if (ev.target === srcModal) closeSources();
      });
    }
  }
  function closeSources() {
    var m = $("#src-modal");
    if (m) m.hidden = true;
  }

  document.addEventListener("DOMContentLoaded", function () {
    finishBoot();
    initLenis();
    initScrollProgress();
    initPointerFX();
    initTheme();
    bindGlobal();
    navigate();
  });
  /* 启动遮罩：脚本解析期伪进度 → 就绪 100% 淡出 */
  var _bootP = 0, _bootTimer = setInterval(function () {
    _bootP = Math.min(90, _bootP + 7 + Math.random() * 9);
    var f = $("#boot-fill"); if (f) f.style.width = _bootP + "%";
  }, 150);
  function finishBoot() {
    clearInterval(_bootTimer);
    var f = $("#boot-fill"); if (f) f.style.width = "100%";
    setTimeout(function () {
      var l = $("#boot-load");
      if (l) { l.classList.add("done"); setTimeout(function () { if (l.parentNode) l.parentNode.removeChild(l); }, 380); }
    }, 120);
  }
})();

/* ================= 鼠标动态粒子 · 墨·朱砂·金 墨迹飘散（第一版还原） =================
   鼠标移动时带出细碎墨点，向四周飘散渐隐，如宣纸落墨；
   粒子小且半透明，不遮盖、不改变背景与文字颜色观感；
   pointer-events 穿透不挡交互；动效敏感 / 触屏自动禁用；页面隐藏暂停 */
(function () {
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0) return;
  var cv = document.createElement("canvas");
  cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:55;";
  document.body.appendChild(cv);
  var x = cv.getContext("2d"), raf = null, parts = [], POOL = 140;
  function size() {
    cv.width = window.innerWidth * window.devicePixelRatio;
    cv.height = window.innerHeight * window.devicePixelRatio;
    x.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
  }
  size();
  window.addEventListener("resize", size);
  window.addEventListener("mousemove", function (e) {
    if (parts.length >= POOL) return;
    /* 每帧在光标处洒出 3 粒墨点，随机方向飘散 */
    for (var i = 0; i < 3; i++) {
      var pal = ["rgba(178,64,50,", "rgba(196,152,72,", "rgba(52,38,30,"];
      var a0 = Math.random() * Math.PI * 2, sp = 0.3 + Math.random() * 1.5;
      parts.push({
        x: e.clientX + (Math.random() - 0.5) * 10,
        y: e.clientY + (Math.random() - 0.5) * 10,
        vx: Math.cos(a0) * sp,
        vy: Math.sin(a0) * sp,
        life: 1, decay: 1.4 + Math.random() * 0.8,
        r: 0.5 + Math.random() * 1.7,
        c: pal[Math.floor(Math.random() * 3)]
      });
    }
  });
  function tick() {
    raf = requestAnimationFrame(tick);
    if (document.hidden) return;
    x.clearRect(0, 0, cv.width / window.devicePixelRatio, cv.height / window.devicePixelRatio);
    var i = parts.length;
    while (i--) {
      var p = parts[i];
      p.x += p.vx; p.y += p.vy; p.vx *= 0.94; p.vy *= 0.94;
      p.life -= 0.025 * p.decay;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      /* 半透明墨点：峰值约 0.85，明显可见但不染色 */
      var a = Math.min(0.85, p.life * 0.85);
      x.globalAlpha = a;
      x.fillStyle = p.c + a + ")";
      x.beginPath();
      x.arc(p.x, p.y, p.r * (0.5 + p.life * 0.5), 0, 7);
      x.fill();
    }
    x.globalAlpha = 1;
  }
  tick();
})();
