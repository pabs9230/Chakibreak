import * as THREE from "three";
import type { AttackConfig, Element } from "@chakibreak/shared";

let nextProjectileId = 1;

export class Projectile {
  readonly id: number;
  readonly mesh: THREE.Mesh;
  readonly velocity: THREE.Vector3;
  readonly config: AttackConfig;
  readonly element: Element;
  readonly ownerSessionId: string;
  readonly slot: "primary" | "secondary";
  readonly isLocallyOwned: boolean;
  distanceTraveled = 0;
  alive = true;

  constructor(
    scene: THREE.Scene,
    config: AttackConfig,
    element: Element,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    ownerSessionId: string,
    slot: "primary" | "secondary",
    isLocallyOwned: boolean,
  ) {
    this.id = nextProjectileId++;
    this.config = config;
    this.element = element;
    this.ownerSessionId = ownerSessionId;
    this.slot = slot;
    this.isLocallyOwned = isLocallyOwned;
    this.velocity = direction.clone().normalize().multiplyScalar(config.projectileSpeed);

    const geometry = new THREE.SphereGeometry(config.projectileRadius, 10, 8);
    const material = new THREE.MeshStandardMaterial({
      color: config.color,
      emissive: config.color,
      emissiveIntensity: 0.6,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.position.copy(origin);
    scene.add(this.mesh);
  }

  update(dt: number): void {
    this.velocity.y += -9.8 * this.config.gravityScale * dt;
    const delta = this.velocity.clone().multiplyScalar(dt);
    this.mesh.position.add(delta);
    this.distanceTraveled += delta.length();
    if (this.distanceTraveled >= this.config.maxRange || this.mesh.position.y < -5) {
      this.alive = false;
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

export interface HitTarget {
  sessionId: string;
  position: THREE.Vector3;
  radius: number;
}

/** A locally-owned projectile's death by collision (world geometry or a
 * player), as opposed to fizzling out from range/falling - only these are
 * "impacts" that should trigger hit reports or on-impact effects. */
export interface ProjectileImpact {
  projectile: Projectile;
  position: THREE.Vector3;
  targetSessionId?: string;
}

export class ProjectileManager {
  readonly projectiles: Projectile[] = [];
  private readonly raycaster = new THREE.Raycaster();

  constructor(private readonly scene: THREE.Scene) {}

  spawn(
    config: AttackConfig,
    element: Element,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    ownerSessionId: string,
    slot: "primary" | "secondary",
    isLocallyOwned: boolean,
  ): Projectile {
    const projectile = new Projectile(
      this.scene,
      config,
      element,
      origin,
      direction,
      ownerSessionId,
      slot,
      isLocallyOwned,
    );
    this.projectiles.push(projectile);
    return projectile;
  }

  /**
   * Advances all projectiles and returns collision impacts for locally-owned
   * ones only (world hits and player hits alike) - projectiles that simply
   * expire from range or falling are not impacts, since they didn't collide
   * with anything.
   */
  update(dt: number, targets: HitTarget[], blockingMeshes: THREE.Object3D[]): ProjectileImpact[] {
    const impacts: ProjectileImpact[] = [];

    for (const projectile of this.projectiles) {
      if (!projectile.alive) continue;
      const prevPos = projectile.mesh.position.clone();
      projectile.update(dt);
      if (!projectile.alive) continue;

      const segment = projectile.mesh.position.clone().sub(prevPos);
      const segmentLength = segment.length();
      if (segmentLength > 1e-5 && blockingMeshes.length > 0) {
        this.raycaster.set(prevPos, segment.normalize());
        this.raycaster.far = segmentLength;
        this.raycaster.near = 0;
        const worldHits = this.raycaster.intersectObjects(blockingMeshes, false);
        if (worldHits.length > 0) {
          projectile.mesh.position.copy(worldHits[0].point);
          projectile.alive = false;
          if (projectile.isLocallyOwned) {
            impacts.push({ projectile, position: projectile.mesh.position.clone() });
          }
          continue;
        }
      }

      if (projectile.isLocallyOwned) {
        for (const target of targets) {
          if (target.sessionId === projectile.ownerSessionId) continue;
          const dist = projectile.mesh.position.distanceTo(target.position);
          if (dist <= target.radius + projectile.config.projectileRadius) {
            projectile.alive = false;
            impacts.push({ projectile, position: projectile.mesh.position.clone(), targetSessionId: target.sessionId });
            break;
          }
        }
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (!this.projectiles[i].alive) {
        this.projectiles[i].dispose(this.scene);
        this.projectiles.splice(i, 1);
      }
    }

    return impacts;
  }
}
