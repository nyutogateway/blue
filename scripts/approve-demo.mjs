// Director approves deliverables in the app. Usage: node scripts/approve-demo.mjs <outdir> <projectId>/<deliverableId> ...
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");
const base = process.env.BASE_URL ?? "http://localhost:3100";
const [out, ...targets] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${base}/login`);
await page.fill('input[name="email"]', "director@example.com");
await page.fill('input[name="password"]', "bue-demo-2026");
await page.click('.panel button[type="submit"]');
await page.waitForURL(/\/inbox/);
for (const t of targets) {
  await page.goto(`${base}/projects/${t.replace("/", "/d/")}`);
  await page.click("text=この版を承認する");
  await page.waitForTimeout(2500);
  await page.reload();
  await page.screenshot({ path: `${out}/approved-${t.split("/")[1].slice(0, 8)}.png`, fullPage: true });
  console.log(t, "done");
}
await browser.close();
