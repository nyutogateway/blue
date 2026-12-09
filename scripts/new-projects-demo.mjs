// Creates a banner project and a website project through the app's form, and uploads a person photo
// to the banner project. Usage: node scripts/new-projects-demo.mjs <photo.jpg>
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? "playwright");
const base = process.env.BASE_URL ?? "http://localhost:3100";
const photo = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(`${base}/login`);
await page.fill('input[name="email"]', "director@example.com");
await page.fill('input[name="password"]', "bue-demo-2026");
await page.click('.panel button[type="submit"]');
await page.waitForURL(/\/inbox/);

async function create(fill) {
  await page.goto(`${base}/projects/new`);
  await fill();
  await page.click('main button[type="submit"]');
  await page.waitForURL(/\/projects\/[0-9a-f-]{36}$/, { timeout: 20000 });
  return page.url().split("/").pop();
}

const banner = await create(async () => {
  await page.selectOption('select[name="genre"]', "banner");
  await page.selectOption('select[name="brandId"]', { index: 1 });
  await page.fill('input[name="title"]', "1月 新NISA講座 告知バナー");
  await page.fill('textarea[name="offer"]', "オンライン講座「はじめての新NISA積立」1月期。90分。参加費3,000円（税込）。1月11日（土）10:00〜。定員20名。講座中に参加者自身の口座で積立設定まで行う。");
  await page.check('input[name="formats"][value="banner_story"]');
  await page.fill('input[name="ctaUrl"]', "https://example.com/seminar/apply");
  await page.fill('textarea[name="target"]', "口座開設や設定で止まっている30代の会社員");
  await page.fill('input[name="budgetUsd"]', "0.05");
});
console.log("banner", banner);

if (photo) {
  await page.selectOption('select[name="kind"]', "photo");
  await page.fill('input[name="label"]', "講師 正面（デモ用の写真）");
  await page.setInputFiles('input[name="file"]', photo);
  await page.fill('input[name="rightsHolder"]', "デモ用");
  await page.fill('input[name="license"]', "社内デモのみ");
  await page.fill('input[name="consentRef"]', "デモ用（同意記録の例）");
  await page.click('section.add button[type="submit"]');
  await page.waitForSelector("section.add .ok", { timeout: 30000 });
  console.log("photo", await page.locator("section.add .ok").textContent());
}

const site = await create(async () => {
  await page.selectOption('select[name="genre"]', "site");
  await page.selectOption('select[name="brandId"]', { index: 1 });
  await page.fill('input[name="title"]', "マネーの教室 公式サイト");
  await page.fill('textarea[name="offer"]', "お金の基本を学ぶオンライン教室「マネーの教室」。YouTubeチャンネル（登録者12万人）の運営者が講師。講座：はじめての新NISA積立（90分・3,000円・毎月第2土曜）、家計の見直し（60分・2,000円・毎月第4土曜）。いずれも定員20名、録画の見直し配信30日。個別銘柄の推奨はしない。2021年開講、受講者のべ1,800人。運営：マネーの教室事務局（東京都千代田区）。問い合わせはメール info@example.com。");
  await page.fill('textarea[name="pagesWanted"]', "トップ\n講座一覧\n講師紹介\nよくある質問\nお問い合わせ");
  await page.fill('input[name="ctaUrl"]', "https://example.com/contact");
  await page.fill('textarea[name="target"]', "YouTubeで知った人、講座を検討している人");
});
console.log("site", site);
await browser.close();
