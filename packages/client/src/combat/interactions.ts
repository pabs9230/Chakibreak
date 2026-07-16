import * as THREE from "three";
import { getInteraction } from "@chakibreak/shared";
import type { Projectile, ProjectileManager } from "./projectile.js";

const INTERACTION_TRIGGER_DISTANCE = 1.2;

class InteractionFlash {
  private life = 0.4;
  constructor(private readonly scene: THREE.Scene, private readonly mesh: THREE.Mesh) {}

  update(dt: number): boolean {
    this.life -= dt;
    const scale = 1 + (0.4 - this.life) * 4;
    this.mesh.scale.setScalar(scale);
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, this.life / 0.4);
    if (this.life <= 0) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      return false;
    }
    return true;
  }
}

/**
 * Data-driven elemental interactions: when two different-element projectiles
 * from different casters overlap, look up the effect in the shared
 * interaction table and play a placeholder flash. Real gameplay effects can
 * replace the flash later without touching the detection/dispatch logic.
 */
export class InteractionSystem {
  private readonly flashes: InteractionFlash[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  update(dt: number, projectileManager: ProjectileManager): void {
    const projectiles = projectileManager.projectiles;
    for (let i = 0; i < projectiles.length; i++) {
      const a = projectiles[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < projectiles.length; j++) {
        const b = projectiles[j];
        if (!b.alive) continue;
        if (a.ownerSessionId === b.ownerSessionId) continue;
        if (a.element === b.element) continue;

        const interaction = getInteraction(a.element, b.element);
        if (!interaction) continue;

        const dist = a.mesh.position.distanceTo(b.mesh.position);
        if (dist <= INTERACTION_TRIGGER_DISTANCE) {
          this.trigger(a, b, interaction.id, interaction.description);
        }
      }
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      if (!this.flashes[i].update(dt)) this.flashes.splice(i, 1);
    }
  }

  private trigger(a: Projectile, b: Projectile, id: string, description: string): void {
    a.alive = false;
    b.alive = false;

    const midpoint = a.mesh.position.clone().add(b.mesh.position).multiplyScalar(0.5);
    console.log(`[interaction] ${id}: ${description}`);

    const geometry = new THREE.SphereGeometry(0.5, 12, 10);
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(midpoint);
    this.scene.add(mesh);
    this.flashes.push(new InteractionFlash(this.scene, mesh));
  }
}
