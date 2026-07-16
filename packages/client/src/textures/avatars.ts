import { Element } from "@chakibreak/shared";
import { createElementAvatarDataUrl, textureOptionsForElement } from "./elementTexture.js";
import { drawFlameFace } from "../player/playerModel.js";

const AVATAR_OVERLAYS: Partial<Record<Element, (ctx: CanvasRenderingContext2D, size: number) => void>> = {
  [Element.Fire]: drawFlameFace,
};

const cache = new Map<Element, string>();

/** A 2D portrait (data URL) built from the exact same texture/face routines
 * as the 3D model, so class-select buttons, HUD portraits, scoreboards etc.
 * all read as "the same character" rather than a separate illustration. */
export function elementAvatarDataUrl(element: Element): string {
  const cached = cache.get(element);
  if (cached) return cached;

  const url = createElementAvatarDataUrl({
    ...textureOptionsForElement(element, { size: 128, seed: 11, streaks: 10, embers: 40 }),
    overlay: AVATAR_OVERLAYS[element],
  });
  cache.set(element, url);
  return url;
}
