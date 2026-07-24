/* 昼夜 3D 过渡特效（纯 vanilla JS）
 * playNightIntro()：进入夜晚阶段时播放全屏 3D 幕布——
 * 深蓝色夜幕从顶部以 3D 透视落下、月亮带光晕升起、星星闪烁入场，
 * 约 1.6s 播完自动移除，不挡交互（pointer-events:none）。
 * 由 app.js 在 phase 从其他变为 night 时触发（刷新页面不 replay）。
 */
(() => {
  "use strict";

  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function playNightIntro(hold) {
    if (reduced) return;
    if (document.querySelector(".nightfx")) return;   // 防止重复叠加

    const fx = document.createElement("div");
    fx.className = "nightfx" + (hold ? " nightfx-hold" : "");
    fx.setAttribute("aria-hidden", "true");

    const curtain = document.createElement("div");
    curtain.className = "nightfx-curtain";
    fx.appendChild(curtain);

    const moon = document.createElement("div");
    moon.className = "nightfx-moon";
    fx.appendChild(moon);

    for (let i = 0; i < 26; i++) {
      const s = document.createElement("div");
      s.className = "nightfx-star";
      const size = 1.5 + Math.random() * 2.5;
      s.style.width = s.style.height = size.toFixed(1) + "px";
      s.style.left = (Math.random() * 100).toFixed(1) + "%";
      s.style.top = (Math.random() * 55).toFixed(1) + "%";
      s.style.animationDelay = (0.25 + Math.random() * 0.9).toFixed(2) + "s";
      fx.appendChild(s);
    }

    document.body.appendChild(fx);

    if (hold) return;   // 定格模式（截图/演示）：不移除、不播 app 翻转

    // 页面内容配合轻翻
    const app = document.getElementById("app");
    if (app) {
      app.classList.add("app-flip");
      setTimeout(() => app.classList.remove("app-flip"), 1300);
    }

    setTimeout(() => fx.remove(), 1700);   // 播完移除，不挡交互
  }

  window.playNightIntro = playNightIntro;

  // 演示/测试直达：#nightfx=1 重播动画；#nightfx=hold 定格展示（正常游戏由 phase 切换触发）
  const fxMode = (location.hash.match(/[?&#]nightfx=(\w+)/) || [])[1];
  if (fxMode && !reduced) {
    const replay = () => setTimeout(() => playNightIntro(fxMode === "hold"), 350);
    if (document.readyState !== "loading") replay();
    else document.addEventListener("DOMContentLoaded", replay);
  }
})();
