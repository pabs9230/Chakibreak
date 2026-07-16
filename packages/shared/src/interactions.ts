import { Element } from "./elements.js";

export interface ElementalInteraction {
  id: string;
  description: string;
}

function pairKey(a: Element, b: Element): string {
  return [a, b].sort().join("+");
}

/**
 * Data-driven table of what happens when two elemental effects overlap.
 * Prototype entries are placeholders (see client/src/combat/interactions.ts
 * for the stub visual/behavioral dispatch), but the lookup mechanism is real:
 * adding a new element only requires adding its pairings here.
 */
const INTERACTION_TABLE: Record<string, ElementalInteraction> = {
  [pairKey(Element.Fire, Element.Wind)]: {
    id: "wildfire",
    description: "Wind spreads flame, widening its effect radius.",
  },
  [pairKey(Element.Fire, Element.Water)]: {
    id: "steam_cloud",
    description: "Fire and water clash into an obscuring steam cloud.",
  },
  [pairKey(Element.Fire, Element.Earth)]: {
    id: "scorched_ground",
    description: "Fire hardens earth into a brittle, cracked surface.",
  },
  [pairKey(Element.Earth, Element.Wind)]: {
    id: "dust_storm",
    description: "Wind kicks up earth into a vision-obscuring dust storm.",
  },
  [pairKey(Element.Earth, Element.Water)]: {
    id: "mud",
    description: "Water softens earth into slowing mud.",
  },
  [pairKey(Element.Wind, Element.Water)]: {
    id: "mist",
    description: "Wind atomizes water into a light, speed-boosting mist.",
  },
};

export function getInteraction(
  a: Element,
  b: Element,
): ElementalInteraction | undefined {
  if (a === b) return undefined;
  return INTERACTION_TABLE[pairKey(a, b)];
}
