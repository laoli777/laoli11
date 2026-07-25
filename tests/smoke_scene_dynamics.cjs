const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_PATH || undefined,
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("Failed to load resource")) {
      errors.push(message.text());
    }
  });
  await page.goto("http://127.0.0.1:8765", { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.DebugScene && window.SceneDynamics);

  const ids = [
    "xingqiong-xueyuan",
    "qingyunmen-duanjian",
    "wusuo-shanzhuang",
    "wuye-zhibojian",
    "xinyue-lieche",
  ];
  const report = [];
  for (const id of ids) {
    await page.evaluate((sceneId) => window.DebugScene.load(sceneId), id);
    // Allow the large immutable background to decode before sampling steady-state FPS.
    await page.waitForTimeout(1300);
    report.push(await page.evaluate(() => {
      const canvas = document.getElementById("debug-scene-fx");
      const context = canvas.getContext("2d");
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let coloredSamples = 0;
      for (let index = 3; index < pixels.length; index += 1600) {
        if (pixels[index] > 0) coloredSamples += 1;
      }
      return {
        ...window.SceneDynamics.stats(),
        hud: document.getElementById("debug-fx-count").textContent,
        fps: Number(document.getElementById("debug-fps").textContent),
        canvas: [canvas.width, canvas.height],
        coloredSamples,
      };
    }));
  }
  await browser.close();
  if (errors.length) throw new Error(`Browser errors: ${errors.join(" | ")}`);
  if (report.some((item) => !item.effects || item.coloredSamples < 1 || item.fps < 45
      || item.mode !== "cinematic-idle-loop" || item.transformStatic !== true
      || item.targetFps !== 60 || item.fixedCamera !== true || item.loopSeconds !== 78)) {
    throw new Error(`Dynamic canvas did not render: ${JSON.stringify(report)}`);
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
})().catch((error) => {
  process.stderr.write(`${error.stack || error}\n`);
  process.exitCode = 1;
});
