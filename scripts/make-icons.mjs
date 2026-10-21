// Gera public/icon.png (80x80) e public/largeIcon.png (130x130) com o
// Chromium do Playwright. Rode só se quiser redesenhar os ícones.
import { chromium } from "@playwright/test";
import path from "path";
import { fileURLToPath } from "url";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const html = (size) => `<!doctype html><html><body style="margin:0">
<div style="width:${size}px;height:${size}px;background:linear-gradient(135deg,#1f6feb,#8250df);
display:flex;align-items:center;justify-content:center;border-radius:${Math.round(size * 0.18)}px;
font:900 ${Math.round(size * 0.7)}px/1 'DejaVu Sans',sans-serif;color:#fff">V</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size] of [["icon.png", 80], ["largeIcon.png", 130]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(html(size));
  await page.screenshot({ path: path.join(out, name), omitBackground: true });
}
await browser.close();
console.log("ícones gerados em", out);
