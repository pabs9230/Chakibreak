import * as THREE from "three";
import { GAUNTLET_CONFIGS, Element } from "@chakibreak/shared";
import { createPlayerModel, PlayerModel } from "./playerModel.js";

export class RemotePlayer {
  readonly mesh: PlayerModel;
  private readonly target = new THREE.Vector3();
  private targetYaw = 0;
  alive = true;

  constructor(scene: THREE.Scene, element: Element) {
    const color = GAUNTLET_CONFIGS[element]?.color ?? 0xffffff;
    this.mesh = createPlayerModel(element, color);
    scene.add(this.mesh);
  }

  setTarget(feetX: number, feetY: number, feetZ: number, yaw: number): void {
    this.target.set(feetX, feetY, feetZ);
    this.targetYaw = yaw;
  }

  update(dt: number): void {
    const lerpFactor = 1 - Math.pow(0.0005, dt);
    this.mesh.position.lerp(this.target, lerpFactor);

    let diff = this.targetYaw - this.mesh.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.mesh.rotation.y += diff * lerpFactor;

    this.mesh.visible = this.alive;
    this.mesh.animate(dt);
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.mesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}

export class RemotePlayerManager {
  private readonly players = new Map<string, RemotePlayer>();

  constructor(private readonly scene: THREE.Scene) {}

  add(sessionId: string, element: Element): RemotePlayer {
    const player = new RemotePlayer(this.scene, element);
    this.players.set(sessionId, player);
    return player;
  }

  get(sessionId: string): RemotePlayer | undefined {
    return this.players.get(sessionId);
  }

  remove(sessionId: string): void {
    const player = this.players.get(sessionId);
    if (!player) return;
    player.dispose(this.scene);
    this.players.delete(sessionId);
  }

  update(dt: number): void {
    for (const player of this.players.values()) player.update(dt);
  }

  entries(): IterableIterator<[string, RemotePlayer]> {
    return this.players.entries();
  }
}
