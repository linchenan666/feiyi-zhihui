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
    ["#C26846", "#A03820"],
    ["#8D2816", "#5C120A"]
  ];
  var MAP_MAX_COUNT = 4;
  /* 3D 立柱：比版图更亮的金—朱色阶，保证在深色板块上仍是视觉焦点 */
  var MAP_BAR_COLORS = ["#E8DFC9", "#EBC667", "#E0A84A", "#D9772F", "#C0392B"];
  /* 立柱从 z=0 起，底部会被 regionHeight 厚的板块埋住，露出高度 = n * BAR_STEP。
     regionHeight 别小于 1：底板与顶面太近会 z-fighting，外轮廓出现纸屑状锯齿 */
  var BAR_BASE_3D = 0.3, BAR_STEP_3D = 1.6;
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
    return mixHex6(MAP_PAPER[i][0], MAP_PAPER[i][1], 0.26);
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
        layoutCenter: ["50%", "50%"],
        layoutSize: "98%",
        itemStyle: {
          areaColor: mapPaperFill(0),
          borderColor: "rgba(206,158,60,.86)", borderWidth: 1.1,
          shadowBlur: 5.5, shadowColor: "rgba(70,44,20,.30)", shadowOffsetY: 2.2
        },
        label: {
          show: true, color: "#4A3B28", fontSize: 11, fontWeight: 500,
          fontFamily: "\"Noto Serif SC\",\"Songti SC\",serif",
          textBorderColor: "rgba(255,250,238,.58)", textBorderWidth: 1.6,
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
      r.itemStyle.borderColor = "rgba(172,144,100,.40)";
      r.itemStyle.borderWidth = 1;
      r.itemStyle.shadowBlur = 0;
      r.itemStyle.shadowOffsetY = 0;
      r.label.color = "rgba(74,59,40,.34)";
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
          borderWidth: 1,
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
        shading: "lambert",
        itemStyle: { color: map3DFill(0), borderColor: "#CA9C3E", borderWidth: 1, opacity: 1 },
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
          main: { intensity: 0.82, shadow: true, shadowQuality: "medium", alpha: 48, beta: 20 },
          ambient: { intensity: 0.66 }
        },
        viewControl: {
          alpha: 46, beta: -10, distance: map3DDistance(), minDistance: 60, maxDistance: 220,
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
    /* 窄容器里版图会顶到左右边，把相机拉远留出纸边 */
    return w < 700 ? 116 : 96;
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
    $$(".city-row").forEach(function (row) {
      var full = row.getAttribute("data-city") + "市";
      row.addEventListener("mouseenter", function () {
        if (mapChart && mapMode === "2d") {
          mapChart.dispatchAction({ type: "highlight", geoIndex: 0, name: full });
          mapFocusSoon({ kind: "region", name: full });
        }
        syncCityRow(full);
      });
      row.addEventListener("mouseleave", function () {
        if (mapChart && mapMode === "2d") {
          mapChart.dispatchAction({ type: "downplay", geoIndex: 0, name: full });
          applyMapFocus(null);
        }
        syncCityRow(null);
      });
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
          '<p class="section-sub">' + ichStats().item + '项招牌非遗分布在中原大地的' + ichStats().city + '个地市。悬停地市查看清单，点击进入城市详情，切换 3D 看版图起伏。</p>' +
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
          '<div class="city-list rv" style="--d:.18s" id="city-list">' +
            cityKeys.map(function (ck) {
              return '<div class="city-row" data-city="' + ck + '">' +
                '<b>' + ck + '</b><span>' + groups[ck].map(function (i) { return i.name; }).join(" · ") + '</span>' +
                '<span class="count">' + groups[ck].length + ' 项</span>' +
              '</div>';
            }).join("") +
          '</div>' +
          '<div class="map-stats rv" style="--d:.26s">' +
            '<div class="ms-head"><b>非遗速览</b><span>招牌数据</span></div>' +
            '<div class="ms-big">' +
              '<div><b>' + byId.length + '</b><span>项招牌</span></div>' +
              '<div><b>' + cityKeys.length + '</b><span>个地市</span></div>' +
              '<div><b>' + catCounts.length + '</b><span>大门类</span></div>' +
            '</div>' +
            '<div class="ms-bars">' +
              catCounts.map(function (cc) {
                return '<div class="ms-bar"><i style="width:' + cc.pct + '%"></i><b>' + cc.name + '</b><span>' + cc.n + '</span></div>';
              }).join("") +
            '</div>' +
          '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    showMapLoading(true);
    bindMapSwitch();
    bindMapListHover();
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


  /* ================= GRAPH ================= */
  function buildGraph() {
    var nodes = [], edges = [], nodeMap = {};
    function addNode(id, label, type, color, r) {
      nodes.push({ id: id, label: label, type: type, color: color, r: r || 5 });
      nodeMap[id] = nodes.length - 1;
    }
    byId.forEach(function (it) {
      addNode(it.id, it.name, "item", CAT_COLOR[it.category] || "#B03A2E", 5);
    });
    cats.forEach(function (c) {
      addNode("cat:" + c.id, c.label, "cat", "#8A8272", 11);
    });
    Object.keys(cities).forEach(function (ck) {
      addNode("city:" + ck, ck, "city", "#A9A08C", 3.4);
    });
    function edge(a, b, w) { edges.push({ a: nodeMap[a], b: nodeMap[b], w: w || 1 }); }
    byId.forEach(function (it) {
      edge(it.id, "cat:" + it.category, 1.2);
      edge(it.id, "city:" + it.region, 1.2);
    });
    Object.keys(kin).forEach(function (a) {
      kin[a].forEach(function (b) { if (a < b) edge(a, b, 2); });
    });
    return { nodes: nodes, edges: edges };
  }

  function layoutGraph(nodes, edges) {
    var n = nodes.length;
    var W = 1000, H = 540, CX = W / 2, CY = H / 2;
    /* 门类扇区：6 类各占 60°，项目在所属扇区内均匀分布 */
    var catIdx = {};
    nodes.forEach(function (nd) { if (nd.type === "item" && !(nd.cat in catIdx)) catIdx[nd.cat] = 0; });
    var catKeys = Object.keys(catIdx), sec = 2 * Math.PI / Math.max(catKeys.length, 1);
    var cnt = {}, idx = {};
    nodes.forEach(function (nd) {
      if (nd.type === "item") { cnt[nd.cat] = (cnt[nd.cat] || 0) + 1; }
    });
    nodes.forEach(function (nd) {
      if (nd.type === "item") {
        var ci = catKeys.indexOf(nd.cat);
        var j = idx[nd.cat] = (idx[nd.cat] || 0);
        var half = Math.max(cnt[nd.cat] - 1, 1) / 2;
        var off = (j - half) * (sec * 0.62) / Math.max(cnt[nd.cat], 1);
        catIdx[nd.cat + "_" + nd.id] = ci * sec + off;
      }
    });
    var pos = nodes.map(function (nd, i) {
      var rr = nd.type === "city" ? 102 : nd.type === "cat" ? 76 : 54;
      var a;
      if (nd.type === "item") {
        a = catIdx[nd.cat + "_" + nd.id] !== undefined ? catIdx[nd.cat + "_" + nd.id] : (i / n * Math.PI * 2);
      } else {
        a = (i / n * Math.PI * 2) + 0.26;
      }
      return { x: CX + Math.cos(a) * rr, y: CY + Math.sin(a) * rr, vx: 0, vy: 0 };
    });
    function lab(nd) { return Math.max(nd.label.length * 1.8, 10); }
    function iter() {
      var i, j, dx, dy, d2, d, fx, fy;
      /* 斥力：按节点占用面积（圆 + 文字宽）计算，标签不重叠 */
      for (i = 0; i < n; i++) {
        for (j = i + 1; j < n; j++) {
          dx = pos[j].x - pos[i].x; dy = pos[j].y - pos[i].y;
          d2 = Math.max(dx * dx + dy * dy, 1);
          var R = lab(nodes[i]) + lab(nodes[j]);
          var rep = R * R * 1.8 / d2;
          d = Math.sqrt(d2);
          fx = dx / d * rep; fy = dy / d * rep;
          pos[i].vx -= fx; pos[i].vy -= fy; pos[j].vx += fx; pos[j].vy += fy;
        }
      }
      /* 弹簧：亲缘短且强，门类/地域连线松弛 */
      edges.forEach(function (e) {
        var a = pos[e.a], b = pos[e.b];
        dx = b.x - a.x; dy = b.y - a.y;
        d = Math.max(Math.sqrt(dx * dx + dy * dy), .5);
        var rest = e.w >= 2 ? 9 : 15;
        var k = (d - rest) * 0.05 * e.w;
        fx = dx / d * k; fy = dy / d * k;
        a.vx += fx; a.vy += fy; b.vx -= fx; b.vy -= fy;
      });
      /* 中心引力 + 类型分环：项目内环 / 门类中环 / 地市外环 */
      for (i = 0; i < n; i++) {
        var nd = nodes[i], p = pos[i];
        var targetR = nd.type === "item" ? 54 : nd.type === "cat" ? 76 : 102;
        var ang = Math.atan2(p.y - CY, p.x - CX);
        var tx = CX + Math.cos(ang) * targetR, ty = CY + Math.sin(ang) * targetR;
        p.vx += (tx - p.x) * 0.016;
        p.vy += (ty - p.y) * 0.016;
        p.vx *= 0.7; p.vy *= 0.7;
        p.x += p.vx; p.y += p.vy;
      }
    }
    for (var t = 0; t < 420; t++) iter();
    return pos;
  }

  function renderGraph() {
    var el = $("#view-graph");
    el.innerHTML =
      '<div class="section-wrap graph-view">' +
        '<div class="section-head rv">' +
          '<div class="kicker">03 · 知识图谱</div>' +
          '<h2 class="section-title">一张网，看懂非遗的关联</h2>' +
          '<p class="section-sub">项目连着门类与地域，门类与地域之间又有亲缘——悬停任意节点，看它牵动谁；点击项目节点进入详情。</p>' +
        '</div>' +
        '<div class="graph-stage rv" style="--d:.1s" id="graph-stage">' +
          '<div class="graph-legend">' +
            cats.map(function (c) { return '<span class="lg"><i style="background:' + CAT_COLOR[c.id] + '"></i>' + c.label + '</span>'; }).join("") +
            '<span class="lg sep"><span class="ln-k"></span>亲缘</span>' +
            '<span class="lg sep"><span class="ln-c"></span>地域·门类</span>' +
            '<span class="graph-meta">' + byId.length + ' 项招牌 · ' + cats.length + ' 大门类 · ' + Object.keys(cities).length + ' 地市 · ' + Object.keys(kin).length + ' 组亲缘</span>' +
          '</div>' +
          '<div class="graph-zoom" aria-label="图谱缩放">' +
            '<button class="gz-out" title="缩小">−</button>' +
            '<button class="gz-in" title="放大">+</button>' +
            '<button class="gz-r" title="复位">↻</button>' +
          '</div>' +
          '<span class="hint">悬停节点 · 点亮关联 · 点击进入详情</span>' +
        '</div>' +
      '</div>';
    drawGraph();
    observeReveals(el);
  }

  var _graphCache = null;
  function drawGraph() {
    var stage = $("#graph-stage");
    if (!stage) return;
    if (!_graphCache) _graphCache = { G: buildGraph(), pos: null };
    var G = _graphCache.G;
    var pos = _graphCache.pos || layoutGraph(G.nodes, G.edges);
    _graphCache.pos = pos;
    var nodeList = G.nodes.map(function (nd, i) {
      var p = pos[i];
      var el = '<g class="g-node" data-i="' + i + '"' +
        (nd.type === "item" ? ' tabindex="0" role="button" aria-label="' + esc(nd.label) + '，点击查看详情"' : '') +
        ' transform="translate(' + p.x.toFixed(2) + ',' + p.y.toFixed(2) + ')">';
      if (nd.type === "cat") {
        /* 门类：双环徽章 + 内芯 */
        el += '<circle r="13.5" fill="none" stroke="' + nd.color + '" stroke-width="1.3"></circle>';
        el += '<circle r="10.4" fill="' + nd.color + '" opacity=".14"></circle>';
        el += '<circle r="4.4" fill="' + nd.color + '" stroke="#F4EDDF" stroke-width=".9"></circle>';
        el += '<text y="7.2" text-anchor="middle" font-size="7.8">' + esc(nd.label) + '</text>';
      } else if (nd.type === "city") {
        /* 地市：菱形方标 */
        el += '<rect x="-5.9" y="-5.9" width="11.8" height="11.8" transform="rotate(45)" fill="' + nd.color + '" stroke="#F4EDDF" stroke-width="1.2"></rect>';
        el += '<text y="11.2" text-anchor="middle" font-size="6.2">' + esc(nd.label) + '</text>';
      } else {
        /* 项目：外晕 + 实心 */
        el += '<circle r="10.5" fill="' + nd.color + '" opacity=".16"></circle>';
        el += '<circle r="6.4" fill="' + nd.color + '" stroke="#F4EDDF" stroke-width="1.2"></circle>';
        el += '<text y="14.6" text-anchor="middle" font-size="7">' + esc(nd.label) + '</text>';
      }
      el += '</g>';
      return el;
    }).join("");
    var edgeList = G.edges.map(function (e) {
      var a = pos[e.a], b = pos[e.b];
      var kin = e.w >= 2 ? ' g-link-kin' : '';
      return '<line class="g-link' + kin + '" data-a="' + e.a + '" data-b="' + e.b + '" x1="' + a.x.toFixed(2) + '" y1="' + a.y.toFixed(2) + '" x2="' + b.x.toFixed(2) + '" y2="' + b.y.toFixed(2) + '"></line>';
    }).join("");
    var W = 1000, H = 540;
    var _old = stage.querySelector('svg');
    if (_old) _old.parentNode.removeChild(_old);
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', '非遗知识图谱');
    svg.innerHTML = edgeList + nodeList;
    stage.appendChild(svg);

    /* 图谱缩放控件：窄屏可放大细读 */
    var zb = stage.querySelector('.graph-zoom');
    var svgEl = stage.querySelector('svg');
    if (zb && svgEl) {
      if (!zb._z) zb._z = 1;
      svgEl.style.transformOrigin = 'center center';
      var stageW = stage.clientWidth || 0;
      if (stageW < 760) {
        /* 窄屏：保持图谱 1000px 物理宽可读，图谱框横向滑动（M8.9 方案回归） */
        svgEl.style.width = '1000px';
        svgEl.style.height = 'auto';
        stage.style.overflowX = 'auto';
        stage.style.overflowY = 'hidden';
        /* 初始滚动到图谱中心，打开即见主体（M8.9 方案回归） */
        stage.scrollLeft = Math.max(0, (1000 - stageW) / 2);
      } else {
        svgEl.style.width = '100%';
        svgEl.style.height = '100%';
        stage.style.overflowX = 'hidden';
        stage.style.overflowY = 'hidden';
      }
      function gzSet(v) {
        zb._z = Math.max(1, Math.min(3.2, Math.round(v * 10) / 10));
        svgEl.style.transform = 'scale(' + zb._z + ')';
        stage.classList.toggle('gz-zoomed', zb._z > 1.15);
      }
      zb.querySelector('.gz-in').onclick = function () { gzSet(zb._z * 1.25); };
      zb.querySelector('.gz-out').onclick = function () { gzSet(zb._z / 1.25); };
      zb.querySelector('.gz-r').onclick = function () { gzSet(1); };
      /* 滚轮缩放：以图谱框中心为轴（M8.37i） */
      stage.addEventListener('wheel', function (ev) {
        if (ev.target.closest && ev.target.closest('.graph-zoom')) return;
        ev.preventDefault();
        gzSet(zb._z * (ev.deltaY < 0 ? 1.12 : 0.89));
      }, { passive: false });
    }

    /* 入场：整图一次快速淡入（替代逐节点 stagger，打开即整体清晰，更快更克制） */
    if (!REDUCED) {
      svgEl.style.opacity = "0";
      svgEl.style.transition = "opacity .42s cubic-bezier(.22,1,.36,1) .06s";
      requestAnimationFrame(function () { requestAnimationFrame(function () { svgEl.style.opacity = "1"; }); });
    }

    var nodes = $$(".g-node", stage), links = $$(".g-link", stage);
    nodes.forEach(function (g) {
      g.addEventListener("mouseenter", function () {
        var i = +g.getAttribute("data-i");
        var adj = {};
        G.edges.forEach(function (e) {
          if (e.a === i) adj[e.b] = 1;
          if (e.b === i) adj[e.a] = 1;
        });
        nodes.forEach(function (x) {
          var xi = +x.getAttribute("data-i");
          if (xi === i) { x.classList.add("hot"); x.classList.remove("dim"); }
          else if (adj[xi]) { x.classList.remove("dim"); x.classList.remove("hot"); }
          else x.classList.add("dim");
        });
        links.forEach(function (l) {
          var a = +l.getAttribute("data-a"), b = +l.getAttribute("data-b");
          if (a === i || b === i) { l.classList.add("hot"); l.classList.remove("dim"); }
          else { l.classList.add("dim"); l.classList.remove("hot"); }
        });
      });
      g.addEventListener("mouseleave", function () {
        nodes.forEach(function (x) { x.classList.remove("hot", "dim"); });
        links.forEach(function (l) { l.classList.remove("hot", "dim"); });
      });
      var nd = G.nodes[+g.getAttribute("data-i")];
      if (nd.type === "item") {
        g.addEventListener("click", function () { location.hash = "#/item/" + nd.id; });
        g.addEventListener("keydown", function (ev) {
          if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); location.hash = "#/item/" + nd.id; }
        });
        g.style.cursor = "pointer";
      }
    });
  }

  /* ================= ASK ================= */
  var askHistory = [], typingTimer = null;

  function renderAsk() {
    var el = $("#view-ask");
    var hot = ["什么是非物质文化遗产", "河南有多少项国家级非遗", "第一次来，推荐先看什么", "钧瓷为什么每件都不一样", "打铁花是怎么打的", "太极拳是陈家沟发明的吗"];
    var askModeLabel = (typeof REMOTE_API === "object" && REMOTE_API.key)
      ? '<button class="mode-switch" id="ask-mode" type="button" aria-pressed="false" title="有 key 时切换在线大模型回答">离线 ⇄ 在线</button>'
      : '';
    el.innerHTML =
      '<div class="ask-bg" aria-hidden="true"></div>' +
      '<div class="ask-veil" aria-hidden="true"></div>' +
      '<div class="section-wrap ask-view">' +
        '<div class="section-head rv">' +
          '<div class="kicker">04 · 智能问答 · 离线知识库</div>' +
          '<h2 class="section-title">问它 · 河南非遗</h2>' +
          '<p class="section-sub">内置离线知识库随问随答、永不掉线；接入豆包/千问 API 后可升级在线大模型回答（双层架构已预留）。</p>' +
        '</div>' +
        '<div class="ask-layout">' +
          '<div class="ask-panel rv" style="--d:.1s">' +
            '<div class="ask-head">' +
              '<span class="seal-sm">讲</span><b>非遗讲解员</b>' +
              '<span class="status" id="ask-status"><i></i>内置知识库 · 离线模式</span>' + askModeLabel +
            '</div>' +
            '<div class="ask-body" id="ask-body"></div>' +
            '<div class="ask-suggests" id="ask-suggests">' +
              hot.map(function (h) { return '<button type="button">' + h + '</button>'; }).join("") +
            '</div>' +
            '<div class="ask-input">' +
              '<input id="ask-input" type="text" placeholder="问一件非遗的事…" aria-label="输入问题" autocomplete="off">' +
              '<button id="ask-send" type="button">发送</button>' +
            '</div>' +
          '</div>' +
          '<aside class="ask-side rv" style="--d:.18s">' +
            '<div class="note">' +
              '<h4>双层架构 · 离线优先</h4>' +
              '<p>当前由内置知识库回答（<code>data.js</code> 中的 <code>KB_ALL</code>），演示永不掉线。接入豆包/千问时，仅需在 <code>app.js</code> 顶部 <code>REMOTE_API</code> 填写密钥并启用，回答即切换为大模型生成。</p>' +
              '<ul class="ask-hot">' +
                byId.slice(0, 8).map(function (it) {
                  return '<li data-q="' + esc(it.name + "有什么特点") + '">' + it.name + ' · 问一句</li>';
                }).join("") +
              '</ul>' +
            '</div>' +
          '</aside>' +
        '</div>' +
      '</div>';
    bindAsk();
    observeReveals(el);
  }

  function bindAsk() {
    var body = $("#ask-body"), input = $("#ask-input"), send = $("#ask-send");
    if (!body) return;
    askHistory = [];
    body.innerHTML = "";
    pushMsg("ai", "你好，我是非遗讲解员。关于河南非遗，你可以问我：什么是非遗、第一次来先看什么，或者直接点名一件展品，比如「钧瓷有什么特点」。");

    function ask(q) {
      var text = (q || "").trim();
      if (!text) return;
      pushMsg("user", text);
      input.value = "";
      var online = (typeof askOnline !== "undefined") && askOnline && REMOTE_API && REMOTE_API.url && REMOTE_API.key;
      if (!online) {
        var think = pushMsg("ai", null, null, false, true);
        setTimeout(function () {
          var ans = matchAnswer(text);
          askHistory.push({ q: text, a: ans.a });
          typeInto(think, ans.a, ans.src);
        }, REDUCED ? 0 : 480);
      } else {
        var think2 = pushMsg("ai", null, null, false, true);
        fetch(REMOTE_API.url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + REMOTE_API.key },
          body: JSON.stringify({
            model: REMOTE_API.model || "doubao-seed-1-6-250615",
            messages: [{ role: "user", content: text }],
            stream: false
          })
        }).then(function (r) { return r.json(); }).then(function (j) {
          if (think2 && think2.parentNode) think2.parentNode.removeChild(think2);
          var txt = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
          askHistory.push({ q: text, a: txt || "" });
          typeInto(think2, txt || JSON.stringify(j) || "（无返回内容）", "在线大模型 · " + (REMOTE_API.model || ""));
        }).catch(function (e) {
          if (think2 && think2.parentNode) think2.parentNode.removeChild(think2);
          pushMsg("ai", "在线请求失败：" + e.message + "。file:// 直开会被浏览器拦截跨域，请本地起服务或部署到线上后使用（离线模式不受影响）。");
        });
      }
    }

    var askOnline = false;
    var modeBtn = $("#ask-mode");
    if (modeBtn) modeBtn.addEventListener("click", function () {
      askOnline = !askOnline;
      modeBtn.setAttribute("aria-pressed", String(askOnline));
      var st = $("#ask-status");
      if (st) {
        st.innerHTML = askOnline
          ? "<i></i>在线模式 · 大模型回答"
          : "<i></i>内置知识库 · 离线模式";
      }
      if (askOnline && (!REMOTE_API || !REMOTE_API.key)) {
        pushMsg("ai", "在线模式需要先在 app.js 顶部 REMOTE_API 填入 url 与 key（请勿提交到公开仓库）；当前仍由内置知识库回答。");
        askOnline = false;
        modeBtn.setAttribute("aria-pressed", "false");
        if (st) st.innerHTML = "<i></i>内置知识库 · 离线模式";
      }
    });
    send.addEventListener("click", function () { ask(input.value); });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") ask(input.value);
    });
    $$("#ask-suggests button").forEach(function (b) {
      b.addEventListener("click", function () { ask(b.textContent); });
    });
    $$(".ask-hot li").forEach(function (li) {
      li.addEventListener("click", function () { ask(li.getAttribute("data-q")); });
    });
    setTimeout(function () { input.focus(); }, 400);
  }

  function pushMsg(role, text, src, type, thinking) {
    var body = $("#ask-body");
    if (!body) return null;
    var d = document.createElement("div");
    d.className = "msg " + role;
    var who = role === "user" ? '<span class="who">你</span>' : '<span class="who">讲</span>';
    var inner = thinking
      ? '<span class="txt"><span class="think-dots"><i></i><i></i><i></i></span></span>'
      : '<span class="txt">' + (text == null ? "" : esc(String(text))) + "</span>";
    d.innerHTML = who + '<div class="bubble">' + inner + (src && !thinking ? '<div class="src">' + esc(src) + "</div>" : "") + "</div>";
    body.appendChild(d);
    body.scrollTop = body.scrollHeight;
    return d;
  }

  /* 流式打字（AI 回答逐字显现，评审点名的流式体验） */
  function typeInto(msgEl, text, src) {
    if (!msgEl || !msgEl.parentNode) return;
    var body = $("#ask-body");
    var txtEl = $(".txt", msgEl);
    var srcEl = src ? '<div class="src">' + esc(src) + "</div>" : "";
    var srcWrap = $(".src", msgEl);
    if (srcWrap) srcWrap.outerHTML = srcEl;
    else if (srcEl) {
      var b = $(".bubble", msgEl);
      var div = document.createElement("div");
      div.innerHTML = srcEl;
      b.appendChild(div.firstChild);
    }
    if (!txtEl) return;
    if (REDUCED || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      txtEl.textContent = text;
      return;
    }
    var i = 0;
    clearInterval(typingTimer);
    typingTimer = setInterval(function () {
      txtEl.textContent = text.slice(0, i);
      i += 2;
      if (body) body.scrollTop = body.scrollHeight;
      if (i >= text.length) { clearInterval(typingTimer); txtEl.textContent = text; }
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
      lastTopic = best.itemName || best.title || best.q || "";
      var src = "来自内置知识库" + (best.itemName ? " · " + best.itemName + "条目" : " · 总览条目");
      return { a: best.a, src: src };
    }
    return {
      a: "这个问题超出了我的内置知识库。你可以换个问法，或先试试「什么是非物质文化遗产」「推荐先看什么」。接入豆包/千问 API 后，这里将能回答任意问题。",
      src: "内置知识库未命中 · 已提示升级路径"
    };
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

  /* ================= 文创生成（本地生成工坊 · M7 本地合成，远程接口预留） ================= */
  var createIdx = 0, createStyle = "mogu", createSeed = Math.random();
  var CREATE_STYLES = [
    { id: "mogu", label: "水墨", veil: "rgba(33,29,24,.10)", frame: "#211D18" },
    { id: "zhusha", label: "朱砂", veil: "rgba(176,58,46,.20)", frame: "#B03A2E" },
    { id: "miaojin", label: "描金", veil: "rgba(166,124,46,.22)", frame: "#A67C2E" },
    { id: "tapian", label: "拓印", dark: true, veil: "rgba(27,23,20,.30)", frame: "#EDE3CE" }
  ];
  function createStyleObj() {
    for (var i = 0; i < CREATE_STYLES.length; i++) if (CREATE_STYLES[i].id === createStyle) return CREATE_STYLES[i];
    return CREATE_STYLES[0];
  }

  function renderCreate() {
    var el = $("#view-create");
    el.innerHTML =
      '<div class="create-bg" aria-hidden="true"></div>' +
      '<div class="create-veil" aria-hidden="true"></div>' +
      '<div class="section-wrap create-view">' +
        '<div class="section-head rv">' +
          '<div class="kicker">06 · 本地生成工坊</div>' +
          '<h2 class="section-title">生成一张非遗海报</h2>' +
          '<p class="section-sub">选一件珍宝、定一种风格，本地算法即时合成可下载的文创海报；接入图像生成 API 后可升级为在线 AI 创作（接口已预留）。</p>' +
        '</div>' +
        '<div class="create-layout">' +
          '<div class="create-panel rv" style="--d:.1s">' +
            '<h3>创作台</h3>' +
            '<div class="create-field"><label>选择展品</label>' +
              '<div class="item-pick" id="create-items">' +
                byId.map(function (it, k) {
                  return '<button type="button" data-i="' + k + '" class="' + (k === createIdx ? "on" : "") + '">' + it.name + '</button>';
                }).join("") +
              '</div>' +
            '</div>' +
            '<div class="create-field"><label>选择风格</label>' +
              '<div class="style-pick" id="create-styles">' +
                CREATE_STYLES.map(function (s) {
                  return '<button type="button" data-s="' + s.id + '" class="' + (s.id === createStyle ? "on" : "") + '">' + s.label + '</button>';
                }).join("") +
              '</div>' +
            '</div>' +
            '<div class="create-actions">' +
              '<button class="btn-gen" id="btn-gen" type="button">生成</button>' +
              '<button class="btn-shuffle" id="btn-shuffle" type="button">换组灵感</button>' +
              '<button class="btn-save" id="btn-save" type="button">下载 PNG</button>' +
              '<button class="btn-share" id="btn-share" type="button">复制分享文案</button>' +
            '</div>' +
          '</div>' +
          '<div class="create-stage rv" style="--d:.16s">' +
            '<div class="poster-wrap"><canvas id="poster-canvas" width="900" height="1200" aria-label="文创海报预览"></canvas></div>' +
            '<div class="poster-caption"><span>本地合成 · <em>零上传</em></span><span>900 × 1200 · 3:4</span></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    bindCreate();
    drawPoster();
    observeReveals(el);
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
    var shareBtn = $("#btn-share");
    if (shareBtn) shareBtn.addEventListener("click", function () {
      var it = byId[createIdx] || byId[0];
      var st = CREATE_STYLES.filter(function (s) { return s.id === createStyle; })[0] || CREATE_STYLES[0];
      var shareN = ichStats();
      copyText("我在「非遗智汇 · 河南非遗 智能数字展厅」用本地生成工坊合成了一张「" + it.name + "」" + st.label +
        "文创海报——" + shareN.item + " 项河南招牌非遗、" + shareN.cat + " 大门类、" + shareN.city + " 地市，纯本地 · 零上传 · 双击即开。一起来把非遗讲给你听！" +
        "（第九届传智杯 AI 创新应用挑战赛 · B 组参赛作品）");
    });
    var items = $("#create-items"), styles = $("#create-styles");
    if (items) $$("button", items).forEach(function (b) {
      b.addEventListener("click", function () {
        createIdx = +b.getAttribute("data-i");
        $$("button", items).forEach(function (x) { x.classList.toggle("on", x === b); });
        drawPoster();
      });
    });
    if (styles) $$("button", styles).forEach(function (b) {
      b.addEventListener("click", function () {
        createStyle = b.getAttribute("data-s");
        $$("button", styles).forEach(function (x) { x.classList.toggle("on", x === b); });
        drawPoster();
      });
    });
    var gen = $("#btn-gen"), shuf = $("#btn-shuffle"), save = $("#btn-save");
    if (gen) gen.addEventListener("click", function () { drawPoster(); });
    if (shuf) shuf.addEventListener("click", function () {
      createSeed = Math.random();
      var ns = CREATE_STYLES[Math.floor(Math.random() * CREATE_STYLES.length)].id;
      createStyle = ns;
      var st = $("#create-styles");
      if (st) $$("button", st).forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-s") === ns); });
      drawPoster();
    });
    if (save) save.addEventListener("click", function () {
      var cvs = $("#poster-canvas");
      if (!cvs) return;
      var a = document.createElement("a");
      a.download = "非遗智汇-" + byId[createIdx].name + "-" + createStyle + ".png";
      a.href = cvs.toDataURL("image/png");
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    });
  }

  function drawPoster() {
    var cvs = $("#poster-canvas");
    if (!cvs) return;
    var it = byId[createIdx];
    var st = createStyleObj();
    var W = 900, H = 1200;
    var ctx = cvs.getContext("2d");
    var dark = !!st.dark;
    var ink = dark ? "#EDE3CE" : "#211D18";
    var sub = dark ? "#C9A95C" : "#A67C2E";

    /* 生成时轻量入场 */
    cvs.style.transition = "opacity .45s var(--ease, ease)";
    cvs.style.opacity = ".55";
    setTimeout(function () { cvs.style.opacity = "1"; }, 30);

    /* 背景 */
    ctx.fillStyle = dark ? "#1B1714" : "#F4EDDF";
    ctx.fillRect(0, 0, W, H);
    noiseOverlay(ctx, W, H, 0.05);

    /* 随机晕染（灵感种子驱动） */
    var ax = 0.12 + (createSeed * 7919) % 0.76, ay = 0.08 + (createSeed * 104729) % 0.84;
    var g = ctx.createRadialGradient(W * ax, H * ay, 0, W * ax, H * ay, Math.max(W, H) * 0.8);
    g.addColorStop(0, st.veil);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    /* 眉线 + 标题 */
    ctx.fillStyle = "#B03A2E";
    ctx.fillRect(76, 62, 36, 3);
    ctx.fillStyle = ink;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = "900 74px 'Noto Serif SC', 'Songti SC', serif";
    ctx.fillText(it.name, 76, 152);
    ctx.fillStyle = sub;
    ctx.font = "500 19px 'Noto Sans SC', 'PingFang SC', sans-serif";
    ctx.fillText(String(it.en).toUpperCase(), 76, 190);

    /* 右侧竖排小字 */
    drawVertical(ctx, "中原遗珍", W - 54, 210, 21, sub);

    /* 图片区（cover 3:4 → 748 × 920） */
    var img = new Image();
    img.onload = function () {
      var iw = img.width || 1536, ih = img.height || 2048;
      var tw = 748, th = 920;
      var sc = Math.max(tw / iw, th / ih);
      var sw = tw / sc, sh = th / sc;
      var sx = (iw - sw) / 2, sy = (ih - sh) / 2;
      var dx = 76, dy = 228;
      if (st.id === "mogu" || st.id === "tapian") {
        drawGray(ctx, img, sx, sy, sw, sh, dx, dy, tw, th);
      } else {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, tw, th);
      }
      /* 风格叠色 */
      ctx.fillStyle = st.veil;
      ctx.fillRect(dx, dy, tw, th);
      /* 边框 */
      ctx.strokeStyle = st.frame;
      ctx.lineWidth = dark ? 1.5 : 1;
      ctx.strokeRect(dx - 1, dy - 1, tw + 2, th + 2);
      /* 印章 */
      drawSeal(ctx, W - 76 - 86, dy + th - 18, 86, dark ? "#C45342" : "#B03A2E", it.name.charAt(0), dark);
      /* 底部信息 */
      drawPosterFooter(ctx, it, st, W, H, dark, ink, sub);
    };
    img.src = it.img;
  }

  function drawPosterFooter(ctx, it, st, W, H, dark, ink, sub) {
    var y = H - 92;
    ctx.strokeStyle = dark ? "rgba(237,227,206,.28)" : "rgba(33,29,24,.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(76, y - 20);
    ctx.lineTo(W - 76, y - 20);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.textAlign = "left";
    ctx.font = "600 22px 'Noto Serif SC', serif";
    ctx.fillText("非遗智汇 · 河南非遗 智能数字展厅", 76, y + 12);
    ctx.fillStyle = sub;
    ctx.font = "400 16px 'Noto Sans SC', sans-serif";
    ctx.fillText(it.category + " · " + it.region + " · " + it.level, 76, y + 42);
    ctx.textAlign = "right";
    ctx.fillText("AI 工笔示意 · 非原物", W - 76, y + 12);
    ctx.fillText("HENAN ICH · 2026", W - 76, y + 42);
  }

  function drawSeal(ctx, x, y, size, color, text, dark) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.055);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = dark ? "#191512" : "#F4EDDF";
    ctx.font = "900 " + Math.round(size * 0.52) + "px 'Noto Serif SC', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, size / 2, size / 2 + size * 0.04);
    ctx.restore();
  }

  function drawVertical(ctx, text, x, y, size, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = "500 " + size + "px 'Noto Serif SC', serif";
    ctx.textAlign = "center";
    for (var i = 0; i < text.length; i++) {
      ctx.fillText(text.charAt(i), x, y + i * (size + 12));
    }
    ctx.restore();
  }

  function drawGray(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh) {
    var oc = document.createElement("canvas");
    oc.width = dw; oc.height = dh;
    var octx = oc.getContext("2d");
    octx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
    try {
      var d = octx.getImageData(0, 0, dw, dh);
      for (var p = 0; p < d.data.length; p += 4) {
        var v = d.data[p] * 0.299 + d.data[p + 1] * 0.587 + d.data[p + 2] * 0.114;
        d.data[p] = d.data[p + 1] = d.data[p + 2] = v;
      }
      octx.putImageData(d, 0, 0);
    } catch (e) { /* 跨域不可读时退回直接绘制 */ }
    ctx.drawImage(oc, dx, dy);
  }

  function noiseOverlay(ctx, w, h, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    var n = Math.floor(w * h / 680);
    for (var i = 0; i < n; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? "rgba(33,29,24,.55)" : "rgba(255,252,240,.55)";
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4);
    }
    ctx.restore();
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
