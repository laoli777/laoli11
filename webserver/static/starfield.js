/* 动态星空 + 剧本主题粒子背景（纯 vanilla JS，零依赖）
 * 基底：多层星星闪烁视差（全主题通用）。
 * 主题粒子变体（随 body theme-<剧本id> 自动切换）：
 *   xingqiong-xueyuan        星辉青/金/暖橙光点 + 流星
 *   qingyunmen-duanjian  飘竹叶 + 云雾
 *   wusuo-shanzhuang     细雨丝 + 雾灯晕
 *   wuye-zhibojian       霓虹粉蓝光点 + 弹幕微粒
 *   xinyue-lieche        飘雪 + 暖金蒸汽光点
 * 尊重 prefers-reduced-motion（静态一帧）；页面隐藏时暂停 rAF；
 * 夜晚阶段（body.night-mode）星星更亮。
 */
(() => {
  "use strict";

  const reduceMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const canvas = document.createElement("canvas");
  canvas.id = "starfield-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d");

  let W = 0, H = 0, DPR = 1;
  let stars = [], parts = [], meteors = [];
  let nextMeteor = 0;
  let running = false, lastT = 0;
  let builtTheme = "";

  const STAR_LAYERS = [
    { count: 70, rMin: 0.4, rMax: 0.9, speed: 0.008, alpha: 0.55 },
    { count: 45, rMin: 0.7, rMax: 1.4, speed: 0.02,  alpha: 0.75 },
    { count: 25, rMin: 1.0, rMax: 2.0, speed: 0.045, alpha: 0.95 },
  ];

  function rand(a, b) { return a + Math.random() * (b - a); }

  function currentTheme() {
    const m = document.body.className.match(/theme-([\w-]+)/);
    return m ? m[1] : "xingqiong-xueyuan";
  }

  /* ---------------- 场景构建（按主题） ---------------- */

  function buildScene(theme) {
    builtTheme = theme;
    stars = [];
    STAR_LAYERS.forEach((L, li) => {
      for (let i = 0; i < L.count; i++) {
        stars.push({
          x: Math.random() * W, y: Math.random() * H,
          r: rand(L.rMin, L.rMax),
          speed: L.speed, alpha: L.alpha,
          twPhase: Math.random() * Math.PI * 2,
          twSpeed: rand(0.6, 2.2),
          layer: li,
        });
      }
    });
    parts = [];
    meteors = [];
    nextMeteor = performance.now() + rand(2500, 7000);

    if (theme === "qingyunmen-duanjian") {
      for (let i = 0; i < 26; i++) parts.push({
        t: "leaf", x: Math.random() * W, y: Math.random() * H,
        len: rand(7, 13), wid: rand(2.5, 4.5),
        vy: rand(14, 30), swayAmp: rand(14, 34), swaySpeed: rand(0.4, 1.0),
        rot: Math.random() * Math.PI * 2, rotSpeed: rand(-1.2, 1.2),
        phase: Math.random() * Math.PI * 2, alpha: rand(0.45, 0.85),
        hue: rand(95, 150),
      });
      for (let i = 0; i < 8; i++) parts.push({
        t: "mist", x: Math.random() * W, y: rand(H * 0.15, H * 0.95),
        r: rand(90, 200), vx: rand(4, 12) * (Math.random() < 0.5 ? -1 : 1),
        alpha: rand(0.05, 0.11),
      });
    } else if (theme === "wusuo-shanzhuang") {
      for (let i = 0; i < 90; i++) parts.push({
        t: "rain", x: Math.random() * W, y: Math.random() * H,
        len: rand(9, 20), vy: rand(320, 520), drift: rand(-28, -12),
        alpha: rand(0.12, 0.32),
      });
      for (let i = 0; i < 6; i++) parts.push({
        t: "lamp", x: rand(W * 0.1, W * 0.9), y: rand(H * 0.55, H * 0.95),
        r: rand(50, 110), phase: Math.random() * Math.PI * 2,
        pulse: rand(0.5, 1.1), alpha: rand(0.10, 0.2),
      });
    } else if (theme === "wuye-zhibojian") {
      const NEONS = [[255, 110, 199], [110, 231, 255], [179, 136, 255]];
      for (let i = 0; i < 24; i++) parts.push({
        t: "neon", x: Math.random() * W, y: Math.random() * H,
        r: rand(2, 5), vx: rand(-14, 14), vy: rand(-10, 10),
        color: NEONS[i % NEONS.length],
        blinkPhase: Math.random() * Math.PI * 2, blinkSpeed: rand(1.5, 4),
        glow: rand(10, 22), alpha: rand(0.4, 0.85),
      });
      for (let i = 0; i < 30; i++) parts.push({
        t: "danmaku", x: Math.random() * W, y: Math.random() * H,
        w: rand(6, 16), vx: rand(60, 150) * (Math.random() < 0.5 ? -1 : 1),
        color: NEONS[i % 2], alpha: rand(0.25, 0.6),
      });
    } else if (theme === "xinyue-lieche") {
      for (let i = 0; i < 70; i++) parts.push({
        t: "snow", x: Math.random() * W, y: Math.random() * H,
        r: rand(1, 3.2), vy: rand(18, 46),
        swayAmp: rand(8, 26), swaySpeed: rand(0.4, 1.1),
        phase: Math.random() * Math.PI * 2, alpha: rand(0.45, 0.95),
      });
      for (let i = 0; i < 10; i++) parts.push({
        t: "steam", x: Math.random() * W, y: rand(H * 0.4, H * 1.0),
        r: rand(2.5, 5), vy: rand(-26, -12), vx: rand(-5, 5),
        glow: rand(10, 20), alpha: rand(0.3, 0.65),
      });
    } else {  // xingqiong-xueyuan 默认：星辉光点
      const ORBS = [[126, 232, 250], [126, 232, 250], [255, 215, 110], [179, 136, 255]];
      for (let i = 0; i < 34; i++) parts.push({
        t: "orb", x: Math.random() * W, y: Math.random() * H,
        r: rand(1.6, 4.2), vx: rand(-6, 6), vy: rand(-4.5, 4.5),
        wobPhase: Math.random() * Math.PI * 2, wobSpeed: rand(0.2, 0.7),
        wobAmp: rand(6, 18), color: ORBS[i % ORBS.length],
        glow: rand(8, 20), alpha: rand(0.35, 0.8),
      });
    }
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    buildScene(currentTheme());
    if (reduceMotion) drawFrame(0);
  }
  window.addEventListener("resize", resize);

  function isNight() { return document.body.classList.contains("night-mode"); }

  /* ---------------- 绘制 ---------------- */

  function drawGlow(x, y, r, color, alpha) {
    const [cr, cg, cb] = color;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${alpha * 0.9})`);
    grad.addColorStop(0.25, `rgba(${cr},${cg},${cb},${alpha * 0.75})`);
    grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawFrame(t) {
    const night = isNight();
    ctx.clearRect(0, 0, W, H);

    // 星星（全主题通用基底）
    for (const s of stars) {
      const tw = 0.55 + 0.45 * Math.sin(s.twPhase + t * 0.001 * s.twSpeed);
      const a = s.alpha * tw * (night ? 1.35 : 1);
      ctx.globalAlpha = Math.min(a, 1);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * (night ? 1.15 : 1), 0, Math.PI * 2);
      ctx.fill();
      if (s.layer === 2 && tw > 0.9) {
        ctx.globalAlpha = Math.min(a * 0.5, 1);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 0.6;
        const L = s.r * 3.2;
        ctx.beginPath();
        ctx.moveTo(s.x - L, s.y); ctx.lineTo(s.x + L, s.y);
        ctx.moveTo(s.x, s.y - L); ctx.lineTo(s.x, s.y + L);
        ctx.stroke();
      }
    }

    // 主题粒子
    for (const p of parts) {
      if (p.t === "orb") {
        const wob = Math.sin(p.wobPhase + t * 0.001 * p.wobSpeed) * p.wobAmp;
        ctx.globalAlpha = night ? Math.min(p.alpha + 0.15, 1) : p.alpha;
        drawGlow(p.x + wob, p.y + wob * 0.6, p.r * 3 + p.glow * 0.4, p.color, ctx.globalAlpha);
      } else if (p.t === "leaf") {
        const sway = Math.sin(p.phase + t * 0.001 * p.swaySpeed) * p.swayAmp;
        const rot = p.rot + t * 0.001 * p.rotSpeed;
        ctx.save();
        ctx.translate(p.x + sway, p.y);
        ctx.rotate(rot);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = `hsl(${p.hue} 45% 42%)`;
        ctx.beginPath();  // 竹叶：细长椭圆
        ctx.ellipse(0, 0, p.len, p.wid, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = p.alpha * 0.6;
        ctx.strokeStyle = `hsl(${p.hue} 55% 65%)`;
        ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(-p.len, 0); ctx.lineTo(p.len, 0); ctx.stroke();
        ctx.restore();
      } else if (p.t === "mist") {
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        grad.addColorStop(0, `rgba(220,240,230,${p.alpha})`);
        grad.addColorStop(1, "rgba(220,240,230,0)");
        ctx.globalAlpha = 1;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.t === "rain") {
        ctx.globalAlpha = p.alpha;
        ctx.strokeStyle = "#a8c4e0";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + p.drift * 0.06, p.y + p.len);
        ctx.stroke();
      } else if (p.t === "lamp") {
        const pulse = 0.75 + 0.25 * Math.sin(p.phase + t * 0.001 * p.pulse);
        ctx.globalAlpha = 1;
        drawGlow(p.x, p.y, p.r * pulse, [255, 190, 110], p.alpha * pulse);
      } else if (p.t === "neon") {
        const blink = 0.45 + 0.55 * Math.abs(Math.sin(p.blinkPhase + t * 0.001 * p.blinkSpeed));
        ctx.globalAlpha = p.alpha * blink;
        drawGlow(p.x, p.y, p.r * 3 + p.glow * 0.4, p.color, ctx.globalAlpha);
      } else if (p.t === "danmaku") {
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = `rgba(${p.color[0]},${p.color[1]},${p.color[2]},1)`;
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, p.w, 2.2, 1.1);
        ctx.fill();
      } else if (p.t === "snow") {
        const sway = Math.sin(p.phase + t * 0.001 * p.swaySpeed) * p.swayAmp;
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(p.x + sway, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.t === "steam") {
        ctx.globalAlpha = p.alpha;
        drawGlow(p.x, p.y, p.r * 3 + p.glow * 0.4, [255, 205, 130], p.alpha);
      }
    }

    // 流星（仅星穹主题）
    if (builtTheme === "xingqiong-xueyuan") {
      for (const m of meteors) {
        const prog = (t - m.born) / m.life;
        if (prog < 0 || prog > 1) continue;
        const x = m.x + m.vx * prog * m.life / 1000;
        const y = m.y + m.vy * prog * m.life / 1000;
        const fade = 1 - prog;
        const tail = 90 * fade;
        const grad = ctx.createLinearGradient(x, y, x - m.nx * tail, y - m.ny * tail);
        grad.addColorStop(0, `rgba(255,255,255,${0.9 * fade})`);
        grad.addColorStop(0.3, `rgba(126,232,250,${0.55 * fade})`);
        grad.addColorStop(1, "rgba(126,232,250,0)");
        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - m.nx * tail, y - m.ny * tail);
        ctx.stroke();
        ctx.globalAlpha = 0.9 * fade;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }

  /* ---------------- 更新 ---------------- */

  function wrap(p, m) {
    if (p.x < -m) p.x = W + m; if (p.x > W + m) p.x = -m;
    if (p.y < -m) p.y = H + m; if (p.y > H + m) p.y = -m;
  }

  function step(dt, t) {
    for (const s of stars) {
      s.y += s.speed * dt * 60 * 0.06;
      if (s.y > H + 4) { s.y = -4; s.x = Math.random() * W; }
    }
    for (const p of parts) {
      switch (p.t) {
        case "orb":   p.x += p.vx * dt; p.y += p.vy * dt; wrap(p, 30); break;
        case "leaf":  p.y += p.vy * dt; wrap(p, 40); break;
        case "mist":  p.x += p.vx * dt; wrap(p, p.r + 20); break;
        case "rain":  p.y += p.vy * dt; p.x += p.drift * dt; if (p.y > H + 24) { p.y = -24; p.x = Math.random() * (W + 80); } break;
        case "lamp":  break;  // 雾灯固定，只呼吸
        case "neon":  p.x += p.vx * dt; p.y += p.vy * dt; wrap(p, 30); break;
        case "danmaku": p.x += p.vx * dt; wrap(p, 30); break;
        case "snow":  p.y += p.vy * dt; wrap(p, 30); break;
        case "steam": p.x += p.vx * dt; p.y += p.vy * dt; wrap(p, 30); break;
      }
    }
    if (builtTheme === "xingqiong-xueyuan") {
      meteors = meteors.filter((m) => t - m.born < m.life);
      if (t > nextMeteor) {
        const angle = rand(Math.PI * 0.15, Math.PI * 0.35);
        const speed = rand(320, 520);
        meteors.push({
          x: rand(W * 0.15, W * 1.0), y: rand(-20, H * 0.25),
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          nx: Math.cos(angle), ny: Math.sin(angle),
          born: t, life: rand(700, 1200),
        });
        nextMeteor = t + rand(4000, 11000);
      }
    }
  }

  function loop(t) {
    if (!running) return;
    const dt = Math.min((t - lastT) / 1000, 0.05);
    lastT = t;
    const theme = currentTheme();
    if (theme !== builtTheme) buildScene(theme);   // 进房换剧本时切换粒子
    step(dt, t);
    drawFrame(t);
    requestAnimationFrame(loop);
  }

  function start() {
    if (running || reduceMotion) return;
    running = true;
    lastT = performance.now();
    requestAnimationFrame(loop);
  }
  function stop() { running = false; }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });

  function boot() {
    if (!canvas.parentNode) document.body.prepend(canvas);
    resize();
    if (reduceMotion) {
      drawFrame(0);
      // 降级模式下主题切换也重画一帧
      new MutationObserver(() => {
        const theme = currentTheme();
        if (theme !== builtTheme) { buildScene(theme); drawFrame(0); }
      }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    } else {
      start();
    }
  }

  if (document.readyState !== "loading") boot();
  else document.addEventListener("DOMContentLoaded", boot);
})();
