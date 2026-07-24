/* 3D 视差倾斜（纯 vanilla JS）
 * 玻璃卡片与头像徽章跟随鼠标做小幅 3D 倾斜（移动端退化用 deviceorientation，无则跳过）。
 * - rotateX/rotateY ±4-6°，perspective 900px
 * - rAF 节流写入；平滑由 inline transition(.18s ease-out) 承担，离开自动回弹
 * - 只对视口内元素生效（写入前做 getBoundingClientRect 视口检查）
 * - prefers-reduced-motion 直接不启用；页面隐藏时清零并暂停
 */
(() => {
  "use strict";

  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const PERSPECTIVE = 900;
  let hoverEl = null;
  let rafPending = false;
  let latestEvent = null;

  function inViewport(el) {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
  }

  function applyTilt(el, px, py) {
    // px/py ∈ [-0.5, 0.5]：指针相对元素中心的位置
    const mag = el.classList.contains("qava") ? 6 : 4;   // 头像 ±6°，卡片 ±4°
    el.style.transition = "transform .18s ease-out";
    el.style.transform =
      `perspective(${PERSPECTIVE}px) rotateX(${(-py * mag * 2).toFixed(2)}deg) rotateY(${(px * mag * 2).toFixed(2)}deg)`;
  }

  function release(el) {
    if (!el) return;
    el.style.transform = "";
    el.style.transition = "";
  }

  function flush() {
    rafPending = false;
    if (!latestEvent) return;
    const e = latestEvent;
    latestEvent = null;
    const el = e.target && e.target.closest ? e.target.closest(".qava, .card") : null;

    if (el !== hoverEl) {
      release(hoverEl);
      hoverEl = el;
    }
    if (!el || !inViewport(el)) return;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    applyTilt(el, (e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
  }

  document.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;   // 触屏倾斜交给 deviceorientation
    latestEvent = e;
    if (!rafPending) {
      rafPending = true;
      requestAnimationFrame(flush);
    }
  }, { passive: true });

  document.addEventListener("pointerleave", () => { release(hoverEl); hoverEl = null; }, true);
  document.addEventListener("pointercancel", () => { release(hoverEl); hoverEl = null; }, true);
  window.addEventListener("blur", () => { release(hoverEl); hoverEl = null; });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { release(hoverEl); hoverEl = null; latestEvent = null; }
  });

  /* 移动端：陀螺仪轻微倾斜视口内的前几张卡片（无权限/无传感器则静默跳过） */
  let orientTick = 0;
  window.addEventListener("deviceorientation", (e) => {
    if (e.beta == null || e.gamma == null) return;
    const now = performance.now();
    if (now - orientTick < 120) return;      // ~8fps 足够
    orientTick = now;
    const cards = document.querySelectorAll(".card");
    const ty = Math.max(-4, Math.min(4, (e.gamma || 0) / 12));
    const tx = Math.max(-4, Math.min(4, ((e.beta || 45) - 45) / 14));
    let applied = 0;
    for (const c of cards) {
      if (applied >= 6) break;
      if (!inViewport(c)) continue;
      c.style.transition = "transform .3s ease-out";
      c.style.transform = `perspective(${PERSPECTIVE}px) rotateX(${(-tx).toFixed(2)}deg) rotateY(${ty.toFixed(2)}deg)`;
      applied++;
    }
  }, { passive: true });
})();
