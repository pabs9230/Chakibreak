import * as THREE from "three";
import { abilityForSlot, AbilitySlot, Element } from "@chakibreak/shared";
import type { NetClient, AbilityEvent } from "../net/client.js";
import type { PlayerController } from "../player/controller.js";
import type { World } from "../scene/world.js";

export interface AbilityContext {
  controller: PlayerController;
  world: World;
  scene: THREE.Scene;
}

type EffectExecutor = (ctx: AbilityContext) => void;

function spawnPulse(scene: THREE.Scene, position: THREE.Vector3, color: number): void {
  const geometry = new THREE.SphereGeometry(0.6, 12, 10);
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, wireframe: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  scene.add(mesh);

  const start = performance.now();
  const durationMs = 500;
  const animate = () => {
    const t = (performance.now() - start) / durationMs;
    if (t >= 1) {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      return;
    }
    mesh.scale.setScalar(1 + t * 3);
    material.opacity = 0.8 * (1 - t);
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
}

/**
 * Placeholder Q/E effect implementations, keyed by the `effect` field from
 * shared/abilities.ts. Real gameplay (damage, CC, buffs) can replace any of
 * these independently since the dispatch is purely data-driven.
 */
const EFFECT_EXECUTORS: Record<string, EffectExecutor> = {
  dash_forward: ({ controller }) => controller.tryDash(),
  blink_forward: ({ controller }) => {
    const dir = controller.getLookDirection();
    controller.position.x += dir.x * 8;
    controller.position.z += dir.z * 8;
  },
  launch_up: ({ controller }) => controller.launchUpward(10),
  spawn_wall: ({ controller, world }) => {
    const dir = controller.getLookDirection();
    const pos = controller.position
      .clone()
      .add(new THREE.Vector3(dir.x, 0, dir.z).normalize().multiplyScalar(3));
    world.addTemporaryWall(pos, controller.yaw, 6);
  },
  self_heal: ({ scene, controller }) => spawnPulse(scene, controller.position, 0x66ccff),
  nova_damage: ({ scene, controller }) => spawnPulse(scene, controller.position, 0xff6633),
  nova_slow: ({ scene, controller }) => spawnPulse(scene, controller.position, 0x8b6f47),
  nova_slow_damage: ({ scene, controller }) => spawnPulse(scene, controller.position, 0x2288ff),
};

export class AbilityController {
  private readonly cooldowns = new Map<string, number>();

  constructor(
    private readonly element: Element,
    private readonly net: NetClient,
    private readonly getMana: () => number,
    private readonly ctx: AbilityContext,
    private readonly getRemotePosition: (sessionId: string) => THREE.Vector3 | undefined,
  ) {}

  cooldownFraction(slot: AbilitySlot): number {
    const ability = abilityForSlot(this.element, slot);
    const remaining = this.cooldowns.get(ability.id) ?? 0;
    return ability.cooldown > 0 ? remaining / ability.cooldown : 0;
  }

  update(dt: number): void {
    for (const [id, remaining] of this.cooldowns) {
      this.cooldowns.set(id, Math.max(0, remaining - dt));
    }
  }

  tryActivate(slot: AbilitySlot): void {
    const ability = abilityForSlot(this.element, slot);
    const remaining = this.cooldowns.get(ability.id) ?? 0;
    if (remaining > 0 || this.getMana() < ability.manaCost) return;

    this.cooldowns.set(ability.id, ability.cooldown);
    EFFECT_EXECUTORS[ability.effect]?.(this.ctx);
    this.net.sendAbility({ slot });
  }

  handleNetworkEvent(event: AbilityEvent): void {
    const position = this.getRemotePosition(event.sessionId);
    if (!position) return;
    spawnPulse(this.ctx.scene, position, 0xffffff);
  }
}
