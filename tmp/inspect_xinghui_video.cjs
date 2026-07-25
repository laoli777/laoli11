const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 704 } });
  const videoUrl = "http://127.0.0.1:8765/assets/video/xinghui/xinghui-idle-preview-v1.mp4";
  await page.setContent(`<style>*{margin:0}body{background:#000}video{width:1280px;height:704px;object-fit:contain}</style><video src="${videoUrl}" muted></video>`);
  await page.waitForFunction(() => {
    const video = document.querySelector("video");
    return Number.isFinite(video.duration) && video.readyState >= 1;
  });
  for (const [name, time] of [["start", 0.05], ["middle", 2.5], ["end", 4.85]]) {
    await page.evaluate((t) => new Promise((resolve) => {
      const video = document.querySelector("video");
      video.addEventListener("seeked", resolve, { once: true });
      video.currentTime = t;
    }), time);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: `tmp/xinghui-${name}.png` });
  }
  const meta = await page.evaluate(() => {
    const video = document.querySelector("video");
    return { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
  });
  process.stdout.write(JSON.stringify(meta));
  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
