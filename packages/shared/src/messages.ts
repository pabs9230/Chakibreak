import { Element } from "./elements.js";
import { AbilitySlot } from "./abilities.js";

export const ARENA_ROOM_NAME = "arena";

export interface JoinOptions {
  element: Element;
  name?: string;
}

export type Team = 0 | 1;

/** Client -> server: sent every input tick. Position/rotation are trusted
 * client-authoritative values for the prototype (see plan's known
 * simplification); the server remains authoritative for health/mana/kills. */
export interface InputMessage {
  seq: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  sprinting: boolean;
  grounded: boolean;
}

export interface AttackMessage {
  slot: "primary" | "secondary";
  originX: number;
  originY: number;
  originZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
}

export interface AbilityMessage {
  slot: AbilitySlot;
}

/** Client reports a projectile hit for the server to validate and apply.
 * `kind` selects which trusted damage number the server applies from the
 * attack's config - "direct" (default) is the base hit, "explosion" is
 * ImpactEffectConfig.explosionDamage, "burn" is a ground-hazard tick. The
 * client only ever says who/where/which-kind; it never supplies an amount. */
export interface HitReportMessage {
  targetSessionId: string;
  attackId: string;
  slot: "primary" | "secondary";
  kind?: "direct" | "explosion" | "burn";
}

/** Client notifies the room that one of its own projectiles impacted, so
 * other clients can render the same explosion/ground-hazard visuals - purely
 * cosmetic replication, no damage is implied or trusted from this message. */
export interface ImpactMessage {
  attackId: string;
  x: number;
  y: number;
  z: number;
}

export interface MatchEndMessage {
  winningTeam: Team | null;
  reason: "timer" | "kills";
}

export const ClientMessage = {
  Input: "input",
  Attack: "attack",
  Ability: "ability",
  HitReport: "hitReport",
  Impact: "impact",
} as const;

export const ServerMessage = {
  MatchEnd: "matchEnd",
  Damaged: "damaged",
} as const;
