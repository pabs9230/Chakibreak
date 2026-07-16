import * as THREE from "three";
import { GAUNTLET_CONFIGS, Element } from "@chakibreak/shared";
import type { NetClient, AttackEvent } from "../net/client.js";
import { ProjectileManager, type HitTarget, type ProjectileImpact } from "./projectile.js";
import type { ImpactEffectManager } from "./impactEffects.js";

type Slot = "primary" | "secondary";

/**
 * Orchestrates the local player's gauntlet: cooldowns, mana gating, spawning
 * projectiles (local + replicated from other players), and reporting hits.
 * All numeric behavior comes from GAUNTLET_CONFIGS, so a new element only
 * needs a config entry - this controller never branches on element identity.
 */
export class GauntletController {
  private primaryCooldownRemaining = 0;
  private secondaryCooldownRemaining = 0;

  constructor(
    private readonly element: Element,
    readonly projectiles: ProjectileManager,
    private readonly net: NetClient,
    private readonly getMana: () => number,
    private readonly blockingMeshes: THREE.Object3D[],
    private readonly impactEffects: ImpactEffectManager,
  ) {}

  get config() {
    return GAUNTLET_CONFIGS[this.element];
  }

  cooldownFraction(slot: Slot): number {
    const cooldown = slot === "primary" ? this.config.primary.cooldown : this.config.secondary.cooldown;
    const remaining = slot === "primary" ? this.primaryCooldownRemaining : this.secondaryCooldownRemaining;
    return cooldown > 0 ? remaining / cooldown : 0;
  }

  tryAttack(slot: Slot, origin: THREE.Vector3, direction: THREE.Vector3): void {
    const attack = slot === "primary" ? this.config.primary : this.config.secondary;
    const cooldownRemaining = slot === "primary" ? this.primaryCooldownRemaining : this.secondaryCooldownRemaining;
    if (cooldownRemaining > 0 || this.getMana() < attack.manaCost) return;

    if (slot === "primary") this.primaryCooldownRemaining = attack.cooldown;
    else this.secondaryCooldownRemaining = attack.cooldown;

    this.projectiles.spawn(attack, this.element, origin, direction, this.net.sessionId, slot, true);
    this.net.sendAttack({
      slot,
      originX: origin.x,
      originY: origin.y,
      originZ: origin.z,
      dirX: direction.x,
      dirY: direction.y,
      dirZ: direction.z,
    });
  }

  spawnFromNetworkEvent(event: AttackEvent): void {
    const attackerState = this.net.state.players.get(event.attackerSessionId);
    if (!attackerState) return;
    const element = attackerState.element as Element;
    const config = GAUNTLET_CONFIGS[element];
    const attack = event.slot === "primary" ? config.primary : config.secondary;
    const origin = new THREE.Vector3(event.originX, event.originY, event.originZ);
    const direction = new THREE.Vector3(event.dirX, event.dirY, event.dirZ);
    this.projectiles.spawn(attack, element, origin, direction, event.attackerSessionId, event.slot, false);
  }

  update(dt: number, targets: HitTarget[]): void {
    this.primaryCooldownRemaining = Math.max(0, this.primaryCooldownRemaining - dt);
    this.secondaryCooldownRemaining = Math.max(0, this.secondaryCooldownRemaining - dt);

    const impacts = this.projectiles.update(dt, targets, this.blockingMeshes);
    for (const impact of impacts) {
      if (impact.targetSessionId) {
        this.net.sendHitReport({
          targetSessionId: impact.targetSessionId,
          attackId: impact.projectile.config.id,
          slot: impact.projectile.slot,
          kind: "direct",
        });
      }
      this.handleImpactEffect(impact, targets);
    }

    const burnHits = this.impactEffects.update(dt, targets);
    for (const hit of burnHits) {
      this.net.sendHitReport({ targetSessionId: hit.sessionId, attackId: hit.attackId, slot: hit.slot, kind: "burn" });
    }
  }

  /** Fire (and, later, any other element that sets AttackConfig.impactEffect)
   * gets an immediate small splash of damage plus a lingering ground hazard,
   * on top of whatever the projectile directly hit. */
  private handleImpactEffect(impact: ProjectileImpact, targets: HitTarget[]): void {
    const effect = impact.projectile.config.impactEffect;
    if (!effect) return;

    for (const target of targets) {
      if (target.sessionId === impact.projectile.ownerSessionId) continue;
      if (target.sessionId === impact.targetSessionId) continue; // already took the full direct hit
      if (target.position.distanceTo(impact.position) <= effect.explosionRadius + target.radius) {
        this.net.sendHitReport({
          targetSessionId: target.sessionId,
          attackId: impact.projectile.config.id,
          slot: impact.projectile.slot,
          kind: "explosion",
        });
      }
    }

    this.impactEffects.spawn({
      position: impact.position,
      effect,
      color: impact.projectile.config.color,
      ownerSessionId: impact.projectile.ownerSessionId,
      attackId: impact.projectile.config.id,
      slot: impact.projectile.slot,
      isOwnerLocal: true,
    });
    this.net.sendImpact({
      attackId: impact.projectile.config.id,
      x: impact.position.x,
      y: impact.position.y,
      z: impact.position.z,
    });
  }
}
