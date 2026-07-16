import * as THREE from "three";
import { Element } from "@chakibreak/shared";
import { mulberry32 } from "../utils/random.js";

/**
 * A reusable, data-driven procedural texture: a vertical dark-to-hot
 * gradient with randomized streaks and speckled embers layered on top.
 * Any element can get one just by supplying a palette - the drawing logic
 * itself never branches on element identity, matching the project's
 * data-driven-config pattern used everywhere else (gauntlets, abilities,
 * interactions).
 */
export interface ElementTextureOptions {
  /** Square canvas size in pixels. */
  size?: number;
  /** Ordered dark -> hot colors (any valid CSS color string), at least 2. */
  palette: string[];
  /** Seeds the streak/ember layout so the same options always draw the same texture. */
  seed?: number;
  /** Number of wavy vertical streaks ("licks") drawn over the gradient. */
  streaks?: number;
  /** Number of small bright speckles scattered over the top half. */
  embers?: number;
}

interface ResolvedOptions {
  size: number;
  palette: string[];
  seed: number;
  streaks: number;
  embers: number;
}

function resolve(opts: ElementTextureOptions): ResolvedOptions {
  return {
    size: opts.size ?? 256,
    palette: opts.palette,
    seed: opts.seed ?? 1,
    streaks: opts.streaks ?? 12,
    embers: opts.embers ?? 50,
  };
}

/** Paints the texture into an existing 2D context - exposed separately from
 * canvas/texture creation so callers (e.g. a UI avatar) can layer it under
 * their own overlays (a face, an icon, etc). */
export function paintElementTexture(ctx: CanvasRenderingContext2D, opts: ElementTextureOptions): void {
  const { size, palette, seed, streaks, embers } = resolve(opts);
  const rng = mulberry32(seed);

  // Dark base -> hot tip vertical gradient. Canvas y=0 is the top of the
  // image; with a lathe's default UVs (v=0 at the profile's first/base
  // point) and three.js's default texture flipY, drawing hot colors at the
  // canvas top and dark at the bottom lines up with "hot at the tip".
  const gradient = ctx.createLinearGradient(0, size, 0, 0);
  palette.forEach((color, i) => gradient.addColorStop(i / (palette.length - 1), color));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < streaks; i++) {
    const colorIndex = Math.min(palette.length - 1, 1 + Math.floor(rng() * (palette.length - 1)));
    ctx.strokeStyle = palette[colorIndex];
    ctx.lineWidth = size * (0.03 + rng() * 0.09);
    ctx.globalAlpha = 0.1 + rng() * 0.2;
    ctx.lineCap = "round";

    let x = rng() * size;
    let y = size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = 5 + Math.floor(rng() * 3);
    for (let s = 1; s <= steps; s++) {
      y = size - (size / steps) * s;
      x += (rng() - 0.5) * size * 0.22;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const emberColor = palette[palette.length - 1];
  ctx.fillStyle = emberColor;
  for (let i = 0; i < embers; i++) {
    const y = rng() * size;
    const heat = 1 - y / size;
    const x = rng() * size;
    const r = size * (0.003 + rng() * 0.01);
    ctx.globalAlpha = 0.25 + rng() * 0.5 * heat;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

export function createElementCanvas(opts: ElementTextureOptions): HTMLCanvasElement {
  const size = opts.size ?? 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  paintElementTexture(canvas.getContext("2d")!, opts);
  return canvas;
}

export function createElementTexture(opts: ElementTextureOptions): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(createElementCanvas(opts));
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export interface ElementAvatarOptions extends ElementTextureOptions {
  /** Drawn after the base texture, inside the same circular clip (e.g. a face). */
  overlay?: (ctx: CanvasRenderingContext2D, size: number) => void;
}

/** A circular portrait built from the same texture, for use as a 2D UI icon
 * (class select, HUD, scoreboards, ...) - visually consistent with the 3D
 * model's material since it's literally the same paint routine. */
export function createElementAvatarDataUrl(opts: ElementAvatarOptions): string {
  const size = opts.size ?? 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  paintElementTexture(ctx, opts);
  opts.overlay?.(ctx, size);
  ctx.restore();

  return canvas.toDataURL("image/png");
}

/** Default dark -> hot palettes per element. Every element can use the same
 * configurable generator today for a 2D avatar; only fire currently drives a
 * full 3D flame model, but the other three are ready to plug in the same way. */
export const ELEMENT_TEXTURE_PALETTES: Record<Element, string[]> = {
  [Element.Fire]: ["#2b0800", "#7a1900", "#ff4400", "#ff9900", "#ffe066"],
  [Element.Earth]: ["#1c1208", "#4a3018", "#7a5330", "#a3794a", "#d8bb8a"],
  [Element.Wind]: ["#0d2a30", "#1f5a63", "#7fd6e0", "#c9f5fb", "#ffffff"],
  [Element.Water]: ["#001830", "#003d66", "#1f6fb2", "#4fb3ff", "#dff6ff"],
};

export function textureOptionsForElement(
  element: Element,
  overrides?: Partial<ElementTextureOptions>,
): ElementTextureOptions {
  return { palette: ELEMENT_TEXTURE_PALETTES[element], ...overrides };
}

const textureCache = new Map<string, THREE.CanvasTexture>();

/** Same texture, shared across every instance that asks for the same cache
 * key (e.g. all fire players) - avoids redrawing/uploading a fresh canvas
 * per player for a texture that's identical either way. */
export function getCachedElementTexture(key: string, opts: ElementTextureOptions): THREE.CanvasTexture {
  const existing = textureCache.get(key);
  if (existing) return existing;
  const texture = createElementTexture(opts);
  textureCache.set(key, texture);
  return texture;
}
