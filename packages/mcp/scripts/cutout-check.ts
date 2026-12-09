import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { cutoutPng } from "../src/cutout.ts";
// Usage: node scripts/cutout-check.ts <photo> <outdir>. Cuts out the photo and confirms no colour pixel changed.
const [photo, dir] = process.argv.slice(2);
const src = readFileSync(photo);
const t0 = Date.now();
const r = await cutoutPng(src);
console.log("ms", Date.now() - t0, r.width, r.height, "coverage", r.coverage.toFixed(3));
writeFileSync(`${dir}/cutout.png`, r.png);
const a = await sharp(src).rotate().removeAlpha().raw().toBuffer();
const b = await sharp(r.png).removeAlpha().raw().toBuffer();
console.log("rgb identical:", a.equals(b));
await sharp(r.png).flatten({ background: "#F2C230" }).resize(600).jpeg().toFile(`${dir}/on-yellow.jpg`);
