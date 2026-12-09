// The app's view of a scene. Drawing itself lives in @bue/shared/render so the app, the AI preview and export agree.
import { renderSceneSvg, type RenderOptions } from "@bue/shared/render";
import type { Scene } from "@bue/shared/scene";

export function SceneSvg({ scene, className, ...opts }: RenderOptions & { scene: Scene; className?: string }) {
  // Safe: renderSceneSvg escapes every text and URL it writes; layer ids are validated slugs and colours are #RRGGBB.
  return <div className={className} style={{ lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: renderSceneSvg(scene, opts) }} />;
}
