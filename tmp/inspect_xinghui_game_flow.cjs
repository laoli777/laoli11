const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.goto("http://127.0.0.1:8765/", { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.Xinghui3D && window.DebugScene);
  await page.evaluate(() => {
    window.DebugScene.load("xingqiong-xueyuan");
    const characters = Array.from({ length: 15 }, (_, i) => ({
      character_id: `c${i}`, name: `角色${i + 1}`, public_intro: `第${i + 1}名嫌疑人的公开信息`,
    }));
    const locations = Array.from({ length: 8 }, (_, i) => ({
      id: `loc${i}`, name: `搜证点${i + 1}`, description: "可调查区域", found_count: 0,
    }));
    window.__searched = null;
    window.doSearch = (id) => { window.__searched = id; };
    window.Xinghui3D.openGame({
      phase: "search", me: { searches_left: 2 }, characters, locations,
      script: { title: "星辉学宫：曜晶失窃案" }, script_id: "xinghui-xuegong",
    });
    window.Xinghui3D.travelToLocation("loc0");
  });
  await page.waitForFunction(() => window.__searched === "loc0", null, { timeout: 10000 });
  const beforeKeys = await page.evaluate(() => window.Xinghui3D.debugState().player);
  await page.keyboard.down("d");
  await page.waitForTimeout(650);
  await page.keyboard.up("d");
  await page.waitForTimeout(700);
  const state = await page.evaluate((before) => ({
    scene: window.Xinghui3D.debugState(), searched: window.__searched, beforeKeys: before,
  }), beforeKeys);
  await page.screenshot({ path: "tmp/xinghui-game-flow.png", fullPage: true });
  process.stdout.write(JSON.stringify({ state, errors }));
  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
