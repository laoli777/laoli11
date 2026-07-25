/* 大厅 3D 角色旋转木马（interval 驱动 + CSS transition 平滑）
 * 星穹学院 17 个角色立绘围成一圈，10°/s 无限自转（36s/圈）。
 * 自转用 setInterval(50ms) 步进内联 transform、CSS transition(.12s linear) 抹平，
 * 主线程驱动保证任何时钟下都可见；hover/拖拽暂停，松手继续。
 * 页面隐藏时停表；prefers-reduced-motion 静态展示前排角色。
 */
(() => {
  "use strict";

  const CAST = [
    ["cen-xinglan", "岑星澜导师"], ["wen-yanqing", "闻砚青导师"], ["yan-qiong", "晏穹院长"],
    ["ling-lan", "凌岚"], ["pei-yaoting", "裴曜庭理事长"], ["liang-xingye", "梁星野"],
    ["ye-milu", "叶弥露"], ["zhu-zhaolin", "祝照临"], ["shen-chengyin", "沈澄音"],
    ["mo-yu", "墨谕"], ["jin-ya", "烬鸦"], ["qi-yehang", "祁夜航"],
    ["gu-xingheng", "顾星衡"], ["lin-yinluo", "林音萝"], ["qiao-yu", "乔羽"],
    ["wuzhou", "无昼贤者"], ["wen-zhili", "温执礼"],
  ];
  const TICK_MS = 50;
  const DEG_PER_TICK = 0.5;            // 10°/s = 36s/圈
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let ring = null, scene = null;
  let angle = 0, timer = 0;
  let dragging = false, dragX = 0, hoverPause = false;

  function render() {
    ring.style.transform = `rotateY(${angle.toFixed(2)}deg)`;
  }

  function start() {
    if (reduced || timer || !ring) return;
    timer = setInterval(() => {
      if (dragging || hoverPause) return;
      angle = (angle + DEG_PER_TICK) % 360;
      render();
    }, TICK_MS);
  }
  function stop() {
    if (timer) { clearInterval(timer); timer = 0; }
  }

  function build() {
    ring = document.getElementById("carousel-ring");
    scene = document.getElementById("carousel-scene");
    if (!ring || !scene) return;

    const n = CAST.length;
    ring.innerHTML = CAST.map(([cid, name], i) => {
      const rot = (360 / n * i).toFixed(1);
      return `<div class="car-item" style="transform: rotateY(${rot}deg) translateZ(var(--car-r))">
        <div class="car-face">
          <img src="assets/avatars/xingqiong-xueyuan/${cid}.png" alt="${name}" loading="lazy"
               onerror="this.style.display='none'">
          <span class="car-name">${name}</span>
        </div>
        <div class="car-face car-back"><div class="car-card-back">✦</div></div>
      </div>`;
    }).join("");
    render();

    scene.addEventListener("pointerenter", () => { hoverPause = true; });
    scene.addEventListener("pointerleave", () => { hoverPause = false; });
    scene.addEventListener("pointerdown", (e) => {
      dragging = true;
      dragX = e.clientX;
      scene.setPointerCapture && scene.setPointerCapture(e.pointerId);
    });
    scene.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      angle = (angle + (e.clientX - dragX) * 0.35 + 360) % 360;
      dragX = e.clientX;
      render();
    });
    const end = () => { dragging = false; };
    scene.addEventListener("pointerup", end);
    scene.addEventListener("pointercancel", end);

    start();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });

  if (document.readyState !== "loading") build();
  else document.addEventListener("DOMContentLoaded", build);
})();
