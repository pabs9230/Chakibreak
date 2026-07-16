export interface PlayerStats {
  health: number;
  maxHealth: number;
  mana: number;
  maxMana: number;
  armor: number;
  moveSpeed: number;
  stamina: number;
  maxStamina: number;
  cooldownReduction: number;
  critChance: number;
  critDamage: number;
  lifestealChance: number;
  lifestealPercent: number;
}

export const BASE_PLAYER_STATS: PlayerStats = {
  health: 100,
  maxHealth: 100,
  mana: 100,
  maxMana: 100,
  armor: 0,
  moveSpeed: 6,
  stamina: 100,
  maxStamina: 100,
  cooldownReduction: 0,
  critChance: 0.05,
  critDamage: 1.5,
  lifestealChance: 0,
  lifestealPercent: 0,
};
