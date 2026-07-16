export enum Element {
  Fire = "fire",
  Earth = "earth",
  Wind = "wind",
  Water = "water",
}

export const ELEMENTS: Element[] = [
  Element.Fire,
  Element.Earth,
  Element.Wind,
  Element.Water,
];

/** A lingering hazard left at an impact point (e.g. fire's burning ground). */
export interface GroundEffectConfig {
  id: string;
  radius: number;
  durationSeconds: number;
  tickIntervalSeconds: number;
  tickDamage: number;
  color: number;
}

/** Optional on-impact behavior beyond the direct hit: a small splash of AoE
 * damage, and/or a hazard left behind. Attacks without this field behave
 * exactly as before - it's additive, not a new required code path. */
export interface ImpactEffectConfig {
  explosionRadius: number;
  explosionDamage: number;
  groundEffect?: GroundEffectConfig;
}

export interface AttackConfig {
  id: string;
  damage: number;
  manaCost: number;
  cooldown: number;
  projectileSpeed: number;
  projectileRadius: number;
  gravityScale: number;
  maxRange: number;
  color: number;
  impactEffect?: ImpactEffectConfig;
}

export interface GauntletConfig {
  element: Element;
  displayName: string;
  className: string;
  color: number;
  primary: AttackConfig;
  secondary: AttackConfig;
}

/**
 * Data-driven gauntlet definitions. Every gauntlet exposes the same shape
 * (primary/secondary AttackConfig), so adding a new element only requires a
 * new entry here - no new code paths in the combat system.
 */
export const GAUNTLET_CONFIGS: Record<Element, GauntletConfig> = {
  [Element.Fire]: {
    element: Element.Fire,
    displayName: "Fire",
    className: "Fire Bender",
    color: 0xff5522,
    primary: {
      id: "fire_bolt",
      damage: 14,
      manaCost: 8,
      cooldown: 0.5,
      projectileSpeed: 26,
      projectileRadius: 0.25,
      gravityScale: 0.4,
      maxRange: 60,
      color: 0xff4400,
      impactEffect: {
        explosionRadius: 2.2,
        explosionDamage: 8,
        groundEffect: {
          id: "burning_ground",
          radius: 2,
          durationSeconds: 5,
          tickIntervalSeconds: 0.5,
          tickDamage: 3,
          color: 0xff5500,
        },
      },
    },
    secondary: {
      id: "fire_orb",
      damage: 26,
      manaCost: 20,
      cooldown: 1.6,
      projectileSpeed: 16,
      projectileRadius: 0.5,
      gravityScale: 0.6,
      maxRange: 45,
      color: 0xff8800,
      impactEffect: {
        explosionRadius: 3.2,
        explosionDamage: 14,
        groundEffect: {
          id: "burning_ground",
          radius: 2.8,
          durationSeconds: 5,
          tickIntervalSeconds: 0.5,
          tickDamage: 4,
          color: 0xff6a00,
        },
      },
    },
  },
  [Element.Earth]: {
    element: Element.Earth,
    displayName: "Earth",
    className: "Earth Bender",
    color: 0x8b6f47,
    primary: {
      id: "stone_shard",
      damage: 18,
      manaCost: 10,
      cooldown: 0.7,
      projectileSpeed: 20,
      projectileRadius: 0.3,
      gravityScale: 0.8,
      maxRange: 50,
      color: 0x8b6f47,
    },
    secondary: {
      id: "boulder",
      damage: 34,
      manaCost: 24,
      cooldown: 2.2,
      projectileSpeed: 12,
      projectileRadius: 0.7,
      gravityScale: 1.0,
      maxRange: 40,
      color: 0x6b5637,
    },
  },
  [Element.Wind]: {
    element: Element.Wind,
    displayName: "Wind",
    className: "Wind Bender",
    color: 0xbdf0ff,
    primary: {
      id: "wind_blade",
      damage: 9,
      manaCost: 6,
      cooldown: 0.3,
      projectileSpeed: 40,
      projectileRadius: 0.18,
      gravityScale: 0.0,
      maxRange: 70,
      color: 0xccf7ff,
    },
    secondary: {
      id: "gale_burst",
      damage: 12,
      manaCost: 16,
      cooldown: 1.4,
      projectileSpeed: 30,
      projectileRadius: 0.9,
      gravityScale: 0.0,
      maxRange: 30,
      color: 0xe0fbff,
    },
  },
  [Element.Water]: {
    element: Element.Water,
    displayName: "Water",
    className: "Water Bender",
    color: 0x2288ff,
    primary: {
      id: "water_jet",
      damage: 12,
      manaCost: 7,
      cooldown: 0.45,
      projectileSpeed: 28,
      projectileRadius: 0.22,
      gravityScale: 0.2,
      maxRange: 55,
      color: 0x2288ff,
    },
    secondary: {
      id: "ice_shard",
      damage: 20,
      manaCost: 18,
      cooldown: 1.5,
      projectileSpeed: 22,
      projectileRadius: 0.4,
      gravityScale: 0.3,
      maxRange: 50,
      color: 0x99e6ff,
    },
  },
};

export function classNameForElement(element: Element): string {
  return GAUNTLET_CONFIGS[element].className;
}

/** Reverse lookup from an attack's id (as carried on the wire) back to its
 * full config - used when a client needs to render an effect for an attack
 * it didn't fire itself, e.g. another player's impact broadcast. */
export function findAttackConfigById(
  attackId: string,
): { element: Element; slot: "primary" | "secondary"; config: AttackConfig } | undefined {
  for (const element of ELEMENTS) {
    const gauntlet = GAUNTLET_CONFIGS[element];
    if (gauntlet.primary.id === attackId) return { element, slot: "primary", config: gauntlet.primary };
    if (gauntlet.secondary.id === attackId) return { element, slot: "secondary", config: gauntlet.secondary };
  }
  return undefined;
}
