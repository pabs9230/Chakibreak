import * as THREE from "three";
import type { ImpactEffectConfig } from "@chakibreak/shared";

export interface ImpactTarget {
  sessionId: string;
  position: THREE.Vector3;
  radius: number;
}

export interface BurnTick {
  sessionId: string;
  attackId: string;
  slot: "primary" | "secondary";
}

class ExplosionBurst {
  private life: number;
  private readonly duration: number;

  constructor(private readonly scene: THREE.Scene, private readonly mesh: THREE.Mesh, private readonly maxRadius: number) {
    this.duration = 0.35;
    this.life = this.duration;
  }

  update(dt: number): boolean {
    this.life -= dt;
    const t = 1 - Math.max(0, this.life) / this.duration;
    this.mesh.scale.setScalar(0.15 + t * this.maxRadius);
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
    if (this.life <= 0) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      return false;
    }
    return true;
  }
}

interface GroundFireOptions {
  position: THREE.Vector3;
  radius: number;
  durationSeconds: number;
  tickIntervalSeconds: number;
  tickDamage: number;
  color: number;
  ownerSessionId: string;
  attackId: string;
  slot: "primary" | "secondary";
  isOwnerLocal: boolean;
}

/** A lingering hazard patch: a ground glow plus a handful of flickering
 * flame licks. Only the owner's own instance runs tick-damage detection -
 * instances spawned from another player's impact broadcast are purely
 * visual, mirroring how only locally-owned projectiles do hit-testing. */
class GroundFirePatch {
  private age = 0;
  private tickTimer = 0;
  private readonly group: THREE.Group;
  private readonly glow: THREE.Mesh;
  private readonly flames: THREE.Mesh[] = [];

  constructor(private readonly scene: THREE.Scene, private readonly opts: GroundFireOptions) {
    this.group = new THREE.Group();
    this.group.position.copy(opts.position);

    this.glow = new THREE.Mesh(
      new THREE.CircleGeometry(opts.radius, 24),
      new THREE.MeshBasicMaterial({ color: opts.color, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
    );
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = 0.03;
    this.group.add(this.glow);

    const flameCount = 5;
    for (let i = 0; i < flameCount; i++) {
      const angle = (i / flameCount) * Math.PI * 2 + Math.random() * 0.5;
      const dist = opts.radius * (0.2 + Math.random() * 0.5);
      const height = 0.45 + Math.random() * 0.35;
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.14 + Math.random() * 0.08, height, 6),
        new THREE.MeshBasicMaterial({ color: opts.color, transparent: true, opacity: 0.85 }),
      );
      flame.position.set(Math.cos(angle) * dist, height / 2, Math.sin(angle) * dist);
      flame.userData.phase = Math.random() * Math.PI * 2;
      this.group.add(flame);
      this.flames.push(flame);
    }

    scene.add(this.group);
  }

  update(dt: number, targets: ImpactTarget[]): { alive: boolean; burnHits: BurnTick[] } {
    this.age += dt;
    const fadeIn = Math.min(1, this.age / 0.3);
    const remaining = this.opts.durationSeconds - this.age;
    const fadeOut = Math.min(1, Math.max(0, remaining) / 0.6);
    const visibility = Math.min(fadeIn, fadeOut);

    (this.glow.material as THREE.MeshBasicMaterial).opacity = 0.35 * visibility;
    for (const flame of this.flames) {
      const phase = (flame.userData.phase as number) + this.age * 9;
      flame.scale.set(1, 0.75 + Math.sin(phase) * 0.25, 1);
      (flame.material as THREE.MeshBasicMaterial).opacity = 0.85 * visibility;
    }

    const burnHits: BurnTick[] = [];
    if (this.opts.isOwnerLocal) {
      this.tickTimer += dt;
      if (this.tickTimer >= this.opts.tickIntervalSeconds) {
        this.tickTimer -= this.opts.tickIntervalSeconds;
        for (const target of targets) {
          if (target.sessionId === this.opts.ownerSessionId) continue;
          if (target.position.distanceTo(this.group.position) <= this.opts.radius + target.radius) {
            burnHits.push({ sessionId: target.sessionId, attackId: this.opts.attackId, slot: this.opts.slot });
          }
        }
      }
    }

    const alive = this.age < this.opts.durationSeconds;
    if (!alive) this.dispose();
    return { alive, burnHits };
  }

  private dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}

export interface ImpactSpawnOptions {
  position: THREE.Vector3;
  effect: ImpactEffectConfig;
  color: number;
  ownerSessionId: string;
  attackId: string;
  slot: "primary" | "secondary";
  isOwnerLocal: boolean;
}

/**
 * Renders the on-impact burst plus any lingering hazard (e.g. fire's burning
 * ground) described by an AttackConfig's optional impactEffect. Attacks
 * without one never touch this class - purely additive to the base
 * projectile/hit-report flow.
 */
export class ImpactEffectManager {
  private readonly bursts: ExplosionBurst[] = [];
  private readonly patches: GroundFirePatch[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  spawn(opts: ImpactSpawnOptions): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 10),
      new THREE.MeshBasicMaterial({ color: opts.color, transparent: true, opacity: 1 }),
    );
    mesh.position.copy(opts.position);
    mesh.scale.setScalar(0.15);
    this.scene.add(mesh);
    this.bursts.push(new ExplosionBurst(this.scene, mesh, opts.effect.explosionRadius));

    const ground = opts.effect.groundEffect;
    if (ground) {
      this.patches.push(
        new GroundFirePatch(this.scene, {
          position: opts.position,
          radius: ground.radius,
          durationSeconds: ground.durationSeconds,
          tickIntervalSeconds: ground.tickIntervalSeconds,
          tickDamage: ground.tickDamage,
          color: ground.color,
          ownerSessionId: opts.ownerSessionId,
          attackId: opts.attackId,
          slot: opts.slot,
          isOwnerLocal: opts.isOwnerLocal,
        }),
      );
    }
  }

  /** Advances all bursts/patches; returns burn-tick hits to report (owner-side patches only). */
  update(dt: number, targets: ImpactTarget[]): BurnTick[] {
    const burnHits: BurnTick[] = [];

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      if (!this.bursts[i].update(dt)) this.bursts.splice(i, 1);
    }

    for (let i = this.patches.length - 1; i >= 0; i--) {
      const result = this.patches[i].update(dt, targets);
      burnHits.push(...result.burnHits);
      if (!result.alive) this.patches.splice(i, 1);
    }

    return burnHits;
  }
}
