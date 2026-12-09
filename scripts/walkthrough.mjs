// Drives the app end to end in a real browser and saves screenshots. Usage: node scripts/walkthrough.mjs <outdir>
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");
const base = process.env.BASE_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? "shots";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
const shot = async (name) => page.screenshot({ path: `${out}/${name}.png`, fullPage: true });

await page.goto(`${base}/projects`);
await shot("01-login");
await page.fill('input[name="email"]', process.env.DEMO_EMAIL ?? "director@example.com");
await page.fill('input[name="password"]', process.env.DEMO_PASSWORD ?? "bue-demo-2026");
await page.click('button[type="submit"]');
await page.waitForURL(/\/(inbox|onboarding)/);
if (page.url().includes("/onboarding")) {
  await shot("02-onboarding");
  await page.fill('input[name="name"]', "Bue 制作部");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/projects");
}
await page.goto(`${base}/projects`);
await page.waitForSelector("h1");
await shot("03-projects-empty");
await page.goto(`${base}/brands/new`);
await page.fill('input[name="clientName"]', "株式会社サンプル");
await page.fill('input[name="brandName"]', "マネーの教室");
await page.fill('input[name="colors"]', "#1A1A1A, #F2C230, #FFFFFF");
await page.fill('textarea[name="tone"]', "落ち着いた知的な語り口。煽り表現は使わない");
await shot("04-brand-new");
await page.click('main button[type="submit"]');
await page.waitForURL("**/brands");
await shot("05-brands");
await page.goto(`${base}/projects/new`);
await page.selectOption('select[name="brandId"]', { index: 1 });
await page.fill('input[name="title"]', "12月第2週 投稿動画");
await page.fill('input[name="videoTitle"]', "新NISAで月3万円を20年積み立てた結果");
await page.fill('textarea[name="objective"]', "新規視聴者の獲得。おすすめ表示を重視");
await page.fill('textarea[name="target"]', "30代の会社員。投資は未経験");
await page.click('main button[type="submit"]');
await page.waitForLoadState("networkidle");
await shot("06-after-project");
await page.goto(`${base}/inbox`);
await shot("07-inbox");
console.log("final url", page.url());
await browser.close();
