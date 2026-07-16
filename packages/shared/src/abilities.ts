import { Element } from "./elements.js";

export type AbilitySlot = "Q" | "E";

export interface AbilityConfig {
  id: string;
  slot: AbilitySlot;
  element: Element;
  displayName: string;
  description: string;
  cooldown: number;
  manaCost: number;
  /** Key used by the client's ability executor registry to look up behavior. */
  effect: string;
}

/**
 * Placeholder Q/E abilities, one pair per element. Real gameplay effects are
 * stubs for the prototype (see client/src/combat/abilities.ts), but every
 * ability flows through the same cooldown/mana pipeline, so replacing a
 * placeholder with a real effect - or adding a new element's pair - never
 * requires touching that pipeline.
 */
export const ABILITY_CONFIGS: Record<string, AbilityConfig> = {
  fire_q: {
    id: "fire_q",
    slot: "Q",
    element: Element.Fire,
    displayName: "Cinder Dash",
    description: "Placeholder: short forward dash leaving a fire trail.",
    cooldown: 6,
    manaCost: 15,
    effect: "dash_forward",
  },
  fire_e: {
    id: "fire_e",
    slot: "E",
    element: Element.Fire,
    displayName: "Flame Nova",
    description: "Placeholder: damages nearby enemies in a small radius.",
    cooldown: 10,
    manaCost: 30,
    effect: "nova_damage",
  },
  earth_q: {
    id: "earth_q",
    slot: "Q",
    element: Element.Earth,
    displayName: "Stone Wall",
    description: "Placeholder: raises a temporary blocking wall.",
    cooldown: 12,
    manaCost: 25,
    effect: "spawn_wall",
  },
  earth_e: {
    id: "earth_e",
    slot: "E",
    element: Element.Earth,
    displayName: "Tremor",
    description: "Placeholder: briefly slows nearby enemies.",
    cooldown: 10,
    manaCost: 28,
    effect: "nova_slow",
  },
  wind_q: {
    id: "wind_q",
    slot: "Q",
    element: Element.Wind,
    displayName: "Gale Step",
    description: "Placeholder: instant short blink in the look direction.",
    cooldown: 8,
    manaCost: 20,
    effect: "blink_forward",
  },
  wind_e: {
    id: "wind_e",
    slot: "E",
    element: Element.Wind,
    displayName: "Updraft",
    description: "Placeholder: launches the caster upward.",
    cooldown: 9,
    manaCost: 22,
    effect: "launch_up",
  },
  water_q: {
    id: "water_q",
    slot: "Q",
    element: Element.Water,
    displayName: "Mist Veil",
    description: "Placeholder: brief self-heal over time.",
    cooldown: 11,
    manaCost: 25,
    effect: "self_heal",
  },
  water_e: {
    id: "water_e",
    slot: "E",
    element: Element.Water,
    displayName: "Frost Ring",
    description: "Placeholder: slows and lightly damages nearby enemies.",
    cooldown: 10,
    manaCost: 28,
    effect: "nova_slow_damage",
  },
};

export function abilitiesForElement(element: Element): AbilityConfig[] {
  return Object.values(ABILITY_CONFIGS).filter((a) => a.element === element);
}

export function abilityForSlot(
  element: Element,
  slot: AbilitySlot,
): AbilityConfig {
  const ability = abilitiesForElement(element).find((a) => a.slot === slot);
  if (!ability) {
    throw new Error(`No ${slot} ability configured for element ${element}`);
  }
  return ability;
}
