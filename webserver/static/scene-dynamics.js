/* Fixed-camera cinematic idle loops for the five photorealistic v4 scenes. */
(() => {
  "use strict";

  const MASTER_LOOP_SECONDS = 78;
  const TARGET_FPS = 60;
  const BLINK_GAPS = [5.4, 6.8, 7.7, 6.1]; // deterministic 5–8 s cadence; 26 s sub-loop
  const EFFECT_COUNTS = {
    "qingyunmen-duanjian": 8,
    "wusuo-shanzhuang": 9,
    "wuye-zhibojian": 8,
    "xingqiong-xueyuan": 9,
    "xinghui-xuegong": 9,
    "xinyue-lieche": 9,
  };
  const FACE = {
    "qingyunmen-duanjian": { chest: [.505, .365], eyes: [[.498, .185], [.513, .183]], eyeWidth: .008 },
    "wusuo-shanzhuang": { chest: [.515, .405], eyes: [[.512, .285], [.526, .283]], eyeWidth: .007 },
    "wuye-zhibojian": { chest: [.505, .54], eyes: [[.499, .366], [.518, .364]], eyeWidth: .009 },
    "xingqiong-xueyuan": { chest: [.515, .405], eyes: [[.498, .225], [.513, .224]], eyeWidth: .007 },
    "xinyue-lieche": { chest: [.505, .39], eyes: [[.499, .218], [.512, .218]], eyeWidth: .006 },
  };

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let canvas, ctx, viewport, sceneId = "", raf = 0, last = 0, elapsed = 0;
  let width = 1, height = 1, dpr = 1, resizeObserver, particles = [], ripples = [];

  const x = (v) => v * width;
  const y = (v) => v * height;
  const wave = (period, phase = 0) => Math.sin((elapsed / period + phase) * Math.PI * 2) * .5 + .5;
  const pingPong = (period, phase = 0) => 1 - Math.abs(((elapsed / period + phase) % 1) * 2 - 1);
  const rgba = (hex, alpha) => {
    const n = Number.parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
  };
  function radial(px, py, radius, color, alpha) {
    const gradient = ctx.createRadialGradient(px, py, 0, px, py, radius);
    gradient.addColorStop(0, rgba(color, alpha));
    gradient.addColorStop(.45, rgba(color, alpha * .3));
    gradient.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(px, py, radius, 0, Math.PI * 2); ctx.fill();
  }
  function line(x1, y1, x2, y2, color, alpha, size = 1) {
    ctx.strokeStyle = rgba(color, alpha); ctx.lineWidth = size; ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  function dot(px, py, radius, color, alpha) {
    ctx.fillStyle = rgba(color, alpha); ctx.beginPath(); ctx.arc(px, py, radius, 0, Math.PI * 2); ctx.fill();
  }
  function seedParticles(id) {
    let seed = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 2166136261);
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    particles = Array.from({ length: reducedMotion.matches ? 24 : 110 }, () => ({
      u: random(), v: random(), size: .45 + random() * 1.55, phase: random(), drift: .5 + random() * .5,
    }));
  }
  function blinkAmount() {
    const t = elapsed % 26;
    let cursor = 0;
    for (const gap of BLINK_GAPS) {
      cursor += gap;
      const d = Math.abs(t - cursor);
      if (d < .16) return Math.sin((1 - d / .16) * Math.PI * .5);
    }
    return 0;
  }
  function drawIdleFace() {
    const face = FACE[sceneId];
    if (!face) return;
    const breath = wave(3);
    radial(x(face.chest[0]), y(face.chest[1]), x(.055), "#d9ecff", .006 + breath * .014);
    const blink = blinkAmount();
    if (blink > .03) face.eyes.forEach(([ex, ey]) =>
      line(x(ex - face.eyeWidth / 2), y(ey), x(ex + face.eyeWidth / 2), y(ey), "#080a0d", blink * .72, 1.3));
    const glance = Math.sin(elapsed * Math.PI * 2 / 13) * x(.0011);
    face.eyes.forEach(([ex, ey]) => dot(x(ex) + glance, y(ey), .7, "#dbe8ef", .05));
  }
  function dust(color, alpha, speed = .018) {
    particles.forEach((p) => {
      const u = (p.u + elapsed * speed * p.drift) % 1;
      const v = (p.v - Math.sin((u + p.phase) * Math.PI * 2) * .025 + 1) % 1;
      dot(x(u), y(v), p.size, color, alpha * (.35 + wave(6, p.phase) * .65));
    });
  }
  function drawQingyun() {
    const sword = wave(3, .1);
    line(x(.295), y(.825), x(.455), y(.51), "#8defff", .12 + sword * .28, 2.2);
    radial(x(.37), y(.68), x(.07), "#5de8ff", .04 + sword * .09);
    for (let band = 0; band < 4; band += 1) {
      const drift = Math.sin((elapsed / 13 + band * .23) * Math.PI * 2) * x(.018);
      ctx.fillStyle = rgba("#d6e7ef", .018 + band * .004);
      ctx.beginPath(); ctx.ellipse(x(.2 + band * .23) + drift, y(.69 + band * .045), x(.3), y(.07), 0, 0, Math.PI * 2); ctx.fill();
    }
    particles.slice(0, 46).forEach((p) => dot(x(.34 + p.u * .23), y(.45 + p.v * .36), p.size,
      "#8eefff", .03 + wave(6, p.phase) * .16));
  }
  function drawWusuo() {
    const flame = wave(3, .18) * .65 + wave(6, .61) * .35;
    radial(x(.429), y(.705), x(.085), "#ffb44c", .08 + flame * .16);
    for (let band = 0; band < 7; band += 1) {
      const drift = Math.sin((elapsed / 13 + band * .17) * Math.PI * 2) * x(.09);
      ctx.fillStyle = rgba("#a9bfca", .014 + (band % 3) * .007);
      ctx.beginPath(); ctx.ellipse(x((band * .19) % 1) + drift, y(.22 + band * .105), x(.24), y(.055), 0, 0, Math.PI * 2); ctx.fill();
    }
    particles.slice(0, 60).forEach((p) => dot(x(.33 + p.u * .27), y(.48 + p.v * .34), p.size,
      "#ffd69a", .025 + wave(6, p.phase) * .10));
  }
  function drawWuye() {
    const police = wave(13);
    ctx.fillStyle = rgba(police > .5 ? "#2458ff" : "#c61e38", .012 + Math.abs(police - .5) * .025);
    ctx.fillRect(0, 0, width, height);
    [[.12,.35,.25,.20],[.75,.08,.22,.18],[.73,.38,.18,.28],[.59,.31,.08,.13]].forEach((r, i) => {
      ctx.save(); ctx.beginPath(); ctx.rect(x(r[0]), y(r[1]), x(r[2]), y(r[3])); ctx.clip();
      for (let row = 0; row < 14; row += 1) line(x(r[0]), y(r[1] + row * r[3] / 14), x(r[0] + r[2]),
        y(r[1] + row * r[3] / 14), "#d8eaff", .025 + wave(3, i * .21 + row * .07) * .055);
      ctx.restore();
    });
    const ripple = pingPong(6);
    ctx.strokeStyle = rgba("#a9dcff", .05 + ripple * .08); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(x(.82), y(.79), x(.015 + ripple * .01), y(.004 + ripple * .002), 0, 0, Math.PI * 2); ctx.stroke();
    dust("#c6d9e8", .08, .006);
  }
  function drawXingqiong() {
    const book = wave(3, .25);
    radial(x(.403), y(.33), x(.095), "#ffd875", .08 + book * .15);
    particles.slice(0, 76).forEach((p, i) => {
      const angle = p.phase * Math.PI * 2 + elapsed * Math.PI * 2 / 13;
      const radius = x(.07 + p.u * .16);
      dot(x(.49) + Math.cos(angle) * radius, y(.47) + Math.sin(angle) * radius * .35,
        p.size, i % 3 ? "#8edcff" : "#ffd877", .025 + wave(6, p.phase) * .14);
    });
    const turn = elapsed * Math.PI * 2 / 78;
    for (let ring = 0; ring < 3; ring += 1) {
      ctx.strokeStyle = rgba("#93b9ff", .035); ctx.lineWidth = 1; ctx.beginPath();
      ctx.arc(x(.5), y(.10), x(.24 + ring * .08), turn + ring, turn + ring + Math.PI * 1.35); ctx.stroke();
    }
  }
  function drawTrain() {
    const sway = Math.sin(elapsed * Math.PI * 2 / 3) * x(.0012);
    for (let i = 0; i < 8; i += 1) line(x(.07 + i * .04) + sway, y(.24), x(.16 + i * .04) + sway,
      y(.57), "#b9d9e9", .018 + wave(6, i * .11) * .03, 1.5);
    const moon = wave(13, .2);
    ctx.fillStyle = rgba("#cfe5ff", .012 + moon * .018); ctx.beginPath();
    ctx.moveTo(x(.05), y(.12)); ctx.lineTo(x(.55), y(.92)); ctx.lineTo(x(.68), y(.92)); ctx.closePath(); ctx.fill();
    const lamp = Math.pow(wave(6, .61), 8);
    radial(x(.51), y(.055), x(.10), "#ffc36b", .035 + lamp * .045);
    const chain = Math.sin(elapsed * Math.PI * 2 / 3) * x(.003);
    ctx.strokeStyle = rgba("#e2bd6d", .16); ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(x(.438), y(.44)); ctx.quadraticCurveTo(x(.45) + chain, y(.515), x(.50), y(.46)); ctx.stroke();
    dust("#eddcc1", .06, .004);
  }
  const DRAW = {
    "qingyunmen-duanjian": drawQingyun, "wusuo-shanzhuang": drawWusuo,
    "wuye-zhibojian": drawWuye, "xingqiong-xueyuan": drawXingqiong,
    "xinghui-xuegong": drawXingqiong, "xinyue-lieche": drawTrain,
  };
  function drawRipples(dt) {
    ripples.forEach((r) => { r.life += dt; const a = Math.max(0, 1 - r.life / .8);
      ctx.strokeStyle = rgba(r.color, a * .45); ctx.lineWidth = 2; ctx.beginPath();
      ctx.arc(r.x, r.y, 8 + r.life * 45, 0, Math.PI * 2); ctx.stroke(); });
    ripples = ripples.filter((r) => r.life < .8);
  }
  function resize() {
    if (!canvas || !viewport) return;
    const rect = viewport.getBoundingClientRect(); width = Math.max(1, rect.width); height = Math.max(1, rect.height);
    dpr = Math.min(devicePixelRatio || 1, width * height > 1_500_000 ? 1 : 1.5);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function frame(now) {
    if (!sceneId) return;
    const dt = Math.min((now - last) / 1000 || 0, .05); last = now;
    if (!document.hidden) {
      elapsed = (elapsed + (reducedMotion.matches ? 0 : dt)) % MASTER_LOOP_SECONDS;
      ctx.clearRect(0, 0, width, height); ctx.save(); ctx.globalCompositeOperation = "screen";
      DRAW[sceneId]?.(); drawIdleFace(); drawRipples(dt); ctx.restore();
    }
    if (!reducedMotion.matches) raf = requestAnimationFrame(frame);
  }
  function ensure() {
    canvas = document.getElementById("debug-scene-fx"); viewport = document.getElementById("debug-scene-viewport");
    if (!canvas || !viewport) return false;
    ctx = canvas.getContext("2d", { alpha: true, desynchronized: true }); if (!ctx) return false;
    resizeObserver ||= new ResizeObserver(resize); resizeObserver.observe(viewport); return true;
  }
  function load(id) {
    if (!EFFECT_COUNTS[id] || !ensure()) return;
    cancelAnimationFrame(raf); sceneId = id; elapsed = 0; last = performance.now(); ripples = []; seedParticles(id); resize();
    const metric = document.getElementById("debug-fx-count"); if (metric) metric.textContent = EFFECT_COUNTS[id];
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf); raf = 0; sceneId = ""; ripples = [];
    if (ctx) ctx.clearRect(0, 0, width, height);
    const metric = document.getElementById("debug-fx-count"); if (metric) metric.textContent = "0";
  }
  function pulse(clientX, clientY, color = "#7ee8fa") {
    if (!sceneId || !viewport) return; const rect = viewport.getBoundingClientRect();
    ripples.push({ x: clientX - rect.left, y: clientY - rect.top, life: 0, color });
  }
  function react(index) {
    if (!viewport || !sceneId) return; const rect = viewport.getBoundingClientRect();
    pulse(rect.left + rect.width * (.28 + index % 5 * .11), rect.top + rect.height * (.35 + index % 3 * .14), "#ffd76e");
  }
  window.SceneDynamics = {
    load, stop, pulse, react,
    stats: () => ({ sceneId, effects: EFFECT_COUNTS[sceneId] || 0, reducedMotion: reducedMotion.matches,
      mode: "cinematic-idle-loop", transformStatic: true, targetFps: TARGET_FPS,
      loopSeconds: MASTER_LOOP_SECONDS, breathingSeconds: 3, blinkCadenceSeconds: [5, 8], fixedCamera: true }),
  };
})();
