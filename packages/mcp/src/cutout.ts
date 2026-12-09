// Background removal for photos of people. Runs on this machine with MODNet (Apache-2.0, portrait matting):
// no image leaves the computer and no per-call fee. The model only decides transparency; every colour
// pixel of the photo is copied unchanged, so the person's face is never altered.
import { homedir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const MODEL = "Xenova/modnet";

type Transformers = typeof import("@huggingface/transformers");
let loaded: Promise<{ t: Transformers; model: Awaited<ReturnType<Transformers["AutoModel"]["from_pretrained"]>>; processor: Awaited<ReturnType<Transformers["AutoProcessor"]["from_pretrained"]>> }> | null = null;

function load() {
  loaded ??= (async () => {
    const t = await import("@huggingface/transformers");
    // Downloaded once (about 25 MB) into the user's cache, then used offline.
    t.env.cacheDir = process.env.BUE_MODEL_CACHE ?? join(homedir(), ".cache", "bue-models");
    const [model, processor] = await Promise.all([t.AutoModel.from_pretrained(MODEL, { dtype: "fp32" }), t.AutoProcessor.from_pretrained(MODEL)]);
    return { t, model, processor };
  })();
  return loaded;
}

/** Alpha matte (one byte per pixel, 0 = background) for an RGB image. */
async function matte(rgb: Buffer, width: number, height: number): Promise<Buffer> {
  const { t, model, processor } = await load();
  const image = new t.RawImage(new Uint8ClampedArray(rgb), width, height, 3);
  const { pixel_values } = await processor(image);
  const { output } = await model({ input: pixel_values });
  const mask = await t.RawImage.fromTensor(output[0].mul(255).to("uint8")).resize(width, height);
  return Buffer.from(mask.data.buffer, mask.data.byteOffset, mask.data.byteLength);
}

/** Combine untouched RGB with an alpha matte into a PNG. Exported for tests. */
export async function withAlpha(rgb: Buffer, alpha: Buffer, width: number, height: number): Promise<Buffer> {
  if (rgb.length !== width * height * 3 || alpha.length !== width * height) throw new Error("image and matte sizes differ");
  return sharp(rgb, { raw: { width, height, channels: 3 } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
}

/** A PNG of the photo with its background removed, the same size as the (upright) original. */
export async function cutoutPng(photo: Buffer): Promise<{ png: Buffer; width: number; height: number; coverage: number }> {
  // rotate() applies the camera's orientation flag so the matte lines up with what people see.
  const { data, info } = await sharp(photo).rotate().removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const alpha = await matte(data, info.width, info.height);
  let kept = 0;
  for (const a of alpha) if (a > 127) kept++;
  return { png: await withAlpha(data, alpha, info.width, info.height), width: info.width, height: info.height, coverage: kept / alpha.length };
}

/** Crop a generated image to the size it will be placed at (keeping the busiest area, no stretching), as PNG. */
export async function fitImage(bytes: Uint8Array, width: number, height: number): Promise<Buffer> {
  return sharp(bytes).rotate().resize(width, height, { fit: "cover", position: "attention" }).png().toBuffer();
}
