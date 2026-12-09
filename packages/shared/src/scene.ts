// Scene document: the editable source of truth for thumbnails and banners.
// Rendered images are derived from this; AI proposes patches to it, never whole images.
import { z } from "zod";

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "color must be #RRGGBB");
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, "layer id must be a short slug");

const Effect = z.discriminatedUnion("type", [
  z.object({ type: z.literal("outline"), color: hex, width: z.number().positive().max(64) }),
  z.object({
    type: z.literal("shadow"),
    color: hex,
    blur: z.number().min(0).max(64),
    dx: z.number(),
    dy: z.number(),
    opacity: z.number().min(0).max(1),
  }),
]);

const Box = {
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  rotation: z.number().default(0),
  opacity: z.number().min(0).max(1).default(1),
  hidden: z.boolean().default(false),
};

// Properties a layer can lock. "all" freezes the whole layer; "face" forbids any edit to the photo pixels.
const LockKey = z.enum(["all", "position", "size", "text", "font", "color", "asset", "face"]);

const ImageLayer = z.object({
  id,
  type: z.literal("image"),
  ...Box,
  assetId: z.string().uuid(),
  fit: z.enum(["cover", "contain", "none"]).default("cover"),
  // Which part of the photo shows: zoom in around a focus point (0..1 of the photo box). Pixels are untouched.
  frame: z
    .object({ zoom: z.number().min(1).max(3), focusX: z.number().min(0).max(1), focusY: z.number().min(0).max(1) })
    .optional(),
  // Colour correction, deliberately small: matching light and tone is allowed, retouching a person is not.
  adjust: z
    .object({
      brightness: z.number().min(-0.3).max(0.3).default(0),
      contrast: z.number().min(-0.3).max(0.3).default(0),
      saturation: z.number().min(-0.5).max(0.3).default(0),
      warmth: z.number().min(-0.2).max(0.2).default(0),
    })
    .optional(),
  locks: z.array(LockKey).default([]),
  effects: z.array(Effect).default([]),
});

const TextLayer = z.object({
  id,
  type: z.literal("text"),
  ...Box,
  text: z.string().min(1).max(60),
  font: z.object({
    family: z.string().min(1), // must be a registered brand font; checked against the brand, not here
    weight: z.number().int().min(100).max(900),
    size: z.number().positive(),
    tracking: z.number().default(0), // 1/1000 em
    lineHeight: z.number().positive().default(1.2),
  }),
  fill: hex,
  stroke: z.object({ color: hex, width: z.number().positive() }).optional(),
  emphasis: z
    .array(z.object({ range: z.tuple([z.number().int().min(0), z.number().int().min(1)]), fill: hex }))
    .default([]),
  align: z.enum(["left", "center", "right"]).default("left"),
  locks: z.array(LockKey).default([]),
  effects: z.array(Effect).default([]),
});

const ShapeLayer = z.object({
  id,
  type: z.literal("shape"),
  ...Box,
  shape: z.enum(["rect", "ellipse", "line"]),
  fill: hex.optional(),
  stroke: z.object({ color: hex, width: z.number().positive() }).optional(),
  radius: z.number().min(0).default(0),
  locks: z.array(LockKey).default([]),
});

export const Layer = z.discriminatedUnion("type", [ImageLayer, TextLayer, ShapeLayer]);
export type Layer = z.infer<typeof Layer>;

export const Scene = z
  .object({
    schema: z.literal("scene/1"),
    canvas: z.object({
      w: z.number().int().positive(),
      h: z.number().int().positive(),
      background: z.union([z.object({ color: hex }), z.object({ assetId: z.string().uuid() })]),
    }),
    template: z.object({ id: z.string(), version: z.number().int().positive() }),
    layers: z.array(Layer).min(1),
    provenance: z
      .object({
        aiRunId: z.string().uuid().optional(),
        briefVersion: z.number().int().optional(),
        axis: z.string().optional(),
      })
      .default({}),
  })
  .superRefine((scene, ctx) => {
    const seen = new Set<string>();
    scene.layers.forEach((l, i) => {
      if (seen.has(l.id)) ctx.addIssue({ code: "custom", path: ["layers", i, "id"], message: `duplicate layer id ${l.id}` });
      seen.add(l.id);
    });
  });
export type Scene = z.infer<typeof Scene>;

// ---------------------------------------------------------------------------
// AI edits: a list of property changes on named layers. Applied server-side.
// ---------------------------------------------------------------------------

export const LayerEdit = z.object({
  layerId: id,
  set: z.record(z.string(), z.unknown()),
  reason: z.string().min(1), // why the change was made; shown to the director
});
export const EditProposal = z.object({ edits: z.array(LayerEdit).min(1).max(20) });
export type EditProposal = z.infer<typeof EditProposal>;

// Which lock forbids which property.
const LOCK_FOR_PROP: Record<string, z.infer<typeof LockKey>> = {
  x: "position",
  y: "position",
  rotation: "position",
  w: "size",
  h: "size",
  text: "text",
  font: "font",
  fill: "color",
  stroke: "color",
  emphasis: "color",
  assetId: "asset",
  fit: "asset",
  frame: "size",
  adjust: "color",
};
const NEVER_EDITABLE = new Set(["id", "type", "locks"]);

export type EditRejection = { layerId: string; prop?: string; message: string };

/**
 * Apply an AI edit proposal. Returns the new scene, or the reasons it was refused.
 * Rules: only named layers change; locked properties and ids/types never change;
 * the result must still be a valid scene. Nothing is partially applied.
 */
export function applyEdits(
  scene: Scene,
  proposal: EditProposal,
  opts: { editableLayerIds?: string[] } = {},
): { ok: true; scene: Scene } | { ok: false; rejections: EditRejection[] } {
  const rejections: EditRejection[] = [];
  const allowed = opts.editableLayerIds ? new Set(opts.editableLayerIds) : null;
  const layers = scene.layers.map((l) => structuredClone(l)) as Record<string, unknown>[];

  for (const edit of proposal.edits) {
    const target = layers.find((l) => l.id === edit.layerId);
    if (!target) {
      rejections.push({ layerId: edit.layerId, message: "no such layer" });
      continue;
    }
    if (allowed && !allowed.has(edit.layerId)) {
      rejections.push({ layerId: edit.layerId, message: "layer is outside the area the director selected" });
      continue;
    }
    const locks = new Set((target.locks as string[]) ?? []);
    for (const [prop, value] of Object.entries(edit.set)) {
      if (NEVER_EDITABLE.has(prop)) {
        rejections.push({ layerId: edit.layerId, prop, message: `${prop} cannot be changed` });
      } else if (locks.has("all") || (LOCK_FOR_PROP[prop] && locks.has(LOCK_FOR_PROP[prop]))) {
        rejections.push({ layerId: edit.layerId, prop, message: `${prop} is locked` });
      } else if (prop === "assetId" && locks.has("face")) {
        rejections.push({ layerId: edit.layerId, prop, message: "the person's photo is locked" });
      } else {
        target[prop] = value;
      }
    }
  }
  if (rejections.length) return { ok: false, rejections };

  const parsed = Scene.safeParse({ ...scene, layers });
  if (!parsed.success) {
    return {
      ok: false,
      rejections: parsed.error.issues.map((i) => ({ layerId: String(i.path[1] ?? ""), message: i.message })),
    };
  }
  return { ok: true, scene: parsed.data };
}
