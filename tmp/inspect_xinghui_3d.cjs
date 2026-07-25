const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.goto("http://127.0.0.1:8765/", { waitUntil: "networkidle" });
  const importResult = await page.evaluate(() => import("/xinghui-3d.js")
    .then(() => "ok").catch((error) => `${error.name}: ${error.message}`));
  try {
    await page.waitForFunction(() => window.Xinghui3D && window.DebugScene, null, { timeout: 8000 });
  } catch (error) {
    process.stdout.write(JSON.stringify({ stage: "module-load", importResult, errors, body: await page.locator("body").getAttribute("class") }));
    throw error;
  }
  await page.evaluate(() => window.DebugScene.load("xingqiong-xueyuan"));
  await page.waitForFunction(() => window.Xinghui3D.debugState().npcCount === 15);
  await page.waitForTimeout(2200);
  const before = await page.evaluate(() => window.Xinghui3D.debugState());
  const canvas = page.locator("#xinghui-webgl");
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + box.width * 0.63, box.y + box.height * 0.72);
  await page.waitForTimeout(2200);
  const after = await page.evaluate(() => window.Xinghui3D.debugState());
  await page.screenshot({ path: "tmp/xinghui-3d-preview.png", fullPage: true });
  process.stdout.write(JSON.stringify({ before, after, errors }));
  await browser.close();
})().catch((error) => { console.error(error); process.exit(1); });
