// Image generation for backgrounds and props, through the gateway contract (ImageProvider).
// xAI (Grok) and OpenAI both serve the same "images/generations" request shape, so one adapter covers them.
// Keys come from the environment of the machine running the MCP server; they never reach the app or the database.
import type { ImageProvider, Price } from "@bue/shared/gateway";

export interface ImageConfig {
  provider: string;
  model: string;
  price: Price;
  /** Upper bound used to reserve budget before the call. */
  estimateUsd: number;
}

const DEFAULTS: Record<string, { baseUrl: string; keyVar: string; model: string; perImage: number; extra: Record<string, unknown> }> = {
  // grok-imagine-image: $0.02 per generated image (xAI pricing page, December 2026).
  xai: { baseUrl: "https://api.x.ai/v1", keyVar: "XAI_API_KEY", model: "grok-imagine-image", perImage: 0.02, extra: { response_format: "b64_json" } },
  // GPT Image models are billed by output tokens; the per-image figure is a conservative bound for one image at medium quality.
  openai: { baseUrl: "https://api.openai.com/v1", keyVar: "OPENAI_API_KEY", model: "gpt-image-1.5", perImage: 0.05, extra: { quality: "medium", size: "1536x1024" } },
};

export function imageConfigFromEnv(env: NodeJS.ProcessEnv = process.env): (ImageConfig & { provider_impl: ImageProvider }) | null {
  const name = env.BUE_IMAGE_PROVIDER;
  if (!name) return null;
  const d = DEFAULTS[name];
  if (!d) throw new Error(`unknown BUE_IMAGE_PROVIDER ${name}; use xai or openai`);
  const key = env[d.keyVar];
  if (!key) throw new Error(`${d.keyVar} is not set`);
  const model = env.BUE_IMAGE_MODEL || d.model;
  const perImage = env.BUE_IMAGE_PRICE_USD ? Number(env.BUE_IMAGE_PRICE_USD) : d.perImage;
  if (!Number.isFinite(perImage) || perImage <= 0) throw new Error("BUE_IMAGE_PRICE_USD must be a positive number");
  return {
    provider: name,
    model,
    price: { provider: name, model, perImage },
    estimateUsd: perImage,
    provider_impl: new OpenAICompatibleImages(name, env.BUE_IMAGE_BASE_URL || d.baseUrl, key, d.extra),
  };
}

export class OpenAICompatibleImages implements ImageProvider {
  readonly provider: string;
  private baseUrl: string;
  private key: string;
  private extra: Record<string, unknown>;
  constructor(provider: string, baseUrl: string, key: string, extra: Record<string, unknown>) {
    this.provider = provider;
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.key = key;
    this.extra = extra;
  }

  async generate(model: string, req: { prompt: string; width: number; height: number }) {
    const res = await fetch(`${this.baseUrl}/images/generations`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.key}` },
      body: JSON.stringify({ model, prompt: req.prompt, n: 1, ...this.extra }),
      signal: AbortSignal.timeout(120_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${this.provider} image API ${res.status}: ${text.slice(0, 300)}`);
    const body = JSON.parse(text) as { data?: { b64_json?: string; url?: string }[] };
    const item = body.data?.[0];
    let bytes: Uint8Array;
    if (item?.b64_json) bytes = Buffer.from(item.b64_json, "base64");
    else if (item?.url && item.url.startsWith("https://")) {
      const img = await fetch(item.url, { signal: AbortSignal.timeout(60_000) });
      if (!img.ok) throw new Error(`${this.provider} image download ${img.status}`);
      bytes = new Uint8Array(await img.arrayBuffer());
    } else throw new Error(`${this.provider} image API returned no image`);
    return { png: bytes, usage: { images: 1 } };
  }
}

// Generated images are materials only. Words and people are refused before any money is spent;
// the prompt sent always asks for no lettering, logos or people.
const REFUSED: [RegExp, string][] = [
  [/文字|テキスト|ロゴ|看板|キャッチコピー|見出し|\btext\b|\bletter|\btypograph|\blogo|\bsign(age)?\b|\bcaption|\bwords?\b/i, "文字やロゴは画像生成に描かせず、文字レイヤーで描きます"],
  [/人物|人間|女性|男性|子ども|子供|顔|出演者|\bperson\b|\bpeople\b|\bwoman\b|\bman\b|\bmen\b|\bwomen\b|\bface\b|\bportrait\b|\bgirl\b|\bboy\b|\bchild/i, "人物は撮影した写真を使います。画像生成で人を作りません"],
  [/画風|作風|絵柄|そっくり|\bin the style of\b|ジブリ|ディズニー|ピクサー|ポケモン|マリオ|\bghibli\b|\bdisney\b|\bpixar\b|\bmarvel\b/i, "特定の作家・作品・キャラクターに似せる指示は使えません"],
];

export function checkImagePrompt(prompt: string): string[] {
  return REFUSED.filter(([re]) => re.test(prompt)).map(([, why]) => why);
}

export function finalPrompt(purpose: "background" | "prop" | "texture", prompt: string): string {
  const kind = purpose === "background" ? "A background photograph" : purpose === "prop" ? "A product-style photograph of an object" : "A seamless texture";
  return `${kind}: ${prompt}. Natural light, realistic, restrained colours. No text, no letters, no numbers, no logos, no watermarks, no people, no faces, no hands.`;
}
