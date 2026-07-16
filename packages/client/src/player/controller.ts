import * as THREE from "three";
import type { World } from "../scene/world.js";
import type { PlayerStats } from "@chakibreak/shared";

const GRAVITY = -22;
const JUMP_SPEED = 8;
const LEVITATE_GRAVITY_REDUCTION = 0.6;
const DASH_SPEED = 16;
const DASH_DURATION = 0.18;
const DASH_COOLDOWN = 1.5;
const DASH_STAMINA_COST = 30;
const SPRINT_MULTIPLIER = 1.6;
const SPRINT_STAMINA_DRAIN = 18;
const STAMINA_REGEN = 20;
const PLAYER_RADIUS = 0.4;

// Horizontal velocity eases toward its target instead of snapping instantly,
// so starting/stopping/turning feels smooth rather than twitchy. Rates are
// exponential-damping constants (bigger = snappier); ground control is
// tighter than air control.
const GROUND_ACCEL = 40;
const GROUND_DECEL = 50;
const AIR_ACCEL = 18;

// Movement is applied in sub-steps no larger than this, with collision
// resolved after each one, so fast motion (dashing, sprinting into a tree)
// can't tunnel past thin colliders and doesn't produce one large corrective
// snap - many small precise pushes instead of a single rough one.
const MAX_SUBSTEP_DISTANCE = 0.2;

const CAMERA_PIVOT_HEIGHT = 1.5;
const CAMERA_DISTANCE = 6.5;
const CAMERA_MIN_DISTANCE = 1.2;
const CAMERA_COLLISION_MARGIN = 0.3;
// Pull the camera in quickly when something gets between it and the player
// (so we never visibly clip through geometry), but ease it back out slowly
// once the obstruction clears - an instant pull-in and instant pull-out both
// read as a jarring "pop"; only the pull-in needs to be fast.
const CAMERA_PULL_IN_RATE = 30;
const CAMERA_PULL_OUT_RATE = 8;
const MUZZLE_FORWARD_OFFSET = 0.9;

/**
 * Third-person movement controller: mouse orbits an over-the-shoulder camera
 * around the player while WASD moves them (both camera-relative), with
 * jump/levitate, sprint and dash. Ground/collision queries go through the
 * World so terrain stays data (platforms/ramps/cover/trees), not hardcoded
 * movement logic.
 *
 * Forward/right/look all share one convention: yaw=0 faces -Z (three.js's
 * default camera forward), so aiming, walking and the player model's facing
 * nose all agree on "forward".
 */
export class PlayerController {
  readonly position = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  grounded = false;
  sprinting = false;
  stamina: number;

  private velocityY = 0;
  private velX = 0;
  private velZ = 0;
  private dashCooldownRemaining = 0;
  private dashTimeRemaining = 0;
  private readonly dashDirection = new THREE.Vector3();
  private readonly keys = new Set<string>();
  private pointerLocked = false;
  private readonly raycaster = new THREE.Raycaster();
  private smoothedCameraDistance = CAMERA_DISTANCE;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly domElement: HTMLElement,
    private readonly world: World,
    private readonly stats: PlayerStats,
  ) {
    this.stamina = stats.maxStamina;
    this.bindInput();
  }

  spawnAt(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
    this.velocityY = 0;
    this.velX = 0;
    this.velZ = 0;
  }

  requestPointerLock(): void {
    this.domElement.requestPointerLock();
  }

  private bindInput(): void {
    document.addEventListener("pointerlockchange", () => {
      this.pointerLocked = document.pointerLockElement === this.domElement;
    });
    document.addEventListener("mousemove", (e) => {
      if (!this.pointerLocked) return;
      const sensitivity = 0.0022;
      this.yaw -= e.movementX * sensitivity;
      this.pitch -= e.movementY * sensitivity;
      this.pitch = THREE.MathUtils.clamp(this.pitch, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05);
    });
    window.addEventListener("keydown", (e) => this.keys.add(e.code));
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
  }

  private forwardVector(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  private rightVector(): THREE.Vector3 {
    return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  private currentMoveDirection(): THREE.Vector3 {
    const dir = new THREE.Vector3();
    if (this.keys.has("KeyW")) dir.add(this.forwardVector());
    if (this.keys.has("KeyS")) dir.sub(this.forwardVector());
    if (this.keys.has("KeyD")) dir.add(this.rightVector());
    if (this.keys.has("KeyA")) dir.sub(this.rightVector());
    if (dir.lengthSq() > 0) dir.normalize();
    return dir;
  }

  tryDash(): void {
    if (this.dashCooldownRemaining > 0 || this.stamina < DASH_STAMINA_COST) return;
    const moveDir = this.currentMoveDirection();
    this.dashDirection.copy(moveDir.lengthSq() > 0 ? moveDir : this.forwardVector());
    this.dashTimeRemaining = DASH_DURATION;
    this.dashCooldownRemaining = DASH_COOLDOWN;
    this.stamina -= DASH_STAMINA_COST;
  }

  get dashCooldownFraction(): number {
    return this.dashCooldownRemaining / DASH_COOLDOWN;
  }

  launchUpward(speed: number): void {
    this.velocityY = speed;
    this.grounded = false;
  }

  update(dt: number): void {
    this.dashCooldownRemaining = Math.max(0, this.dashCooldownRemaining - dt);

    const moveDir = this.currentMoveDirection();
    this.sprinting = this.keys.has("ShiftLeft") && this.stamina > 0 && moveDir.lengthSq() > 0;

    let speed = this.stats.moveSpeed;
    if (this.sprinting) {
      speed *= SPRINT_MULTIPLIER;
      this.stamina = Math.max(0, this.stamina - SPRINT_STAMINA_DRAIN * dt);
    } else {
      this.stamina = Math.min(this.stats.maxStamina, this.stamina + STAMINA_REGEN * dt);
    }

    const targetVelX = moveDir.x * speed;
    const targetVelZ = moveDir.z * speed;
    const accelRate = this.grounded ? (moveDir.lengthSq() > 0 ? GROUND_ACCEL : GROUND_DECEL) : AIR_ACCEL;
    const accelT = 1 - Math.exp(-accelRate * dt);
    this.velX += (targetVelX - this.velX) * accelT;
    this.velZ += (targetVelZ - this.velZ) * accelT;

    let dx = this.velX * dt;
    let dz = this.velZ * dt;

    if (this.dashTimeRemaining > 0) {
      dx += this.dashDirection.x * DASH_SPEED * dt;
      dz += this.dashDirection.z * DASH_SPEED * dt;
      this.dashTimeRemaining = Math.max(0, this.dashTimeRemaining - dt);
    }

    const stepDistance = Math.hypot(dx, dz);
    const substeps = Math.max(1, Math.ceil(stepDistance / MAX_SUBSTEP_DISTANCE));
    const stepDx = dx / substeps;
    const stepDz = dz / substeps;
    for (let i = 0; i < substeps; i++) {
      this.position.x += stepDx;
      this.position.z += stepDz;
      this.world.resolveHorizontalCollision(this.position, PLAYER_RADIUS);
    }

    const groundHeight = this.world.groundHeightAt(this.position.x, this.position.z);
    const wasGrounded = this.position.y <= groundHeight + 0.05 && this.velocityY <= 0;

    if (wasGrounded) {
      this.velocityY = 0;
      this.position.y = groundHeight;
      this.grounded = true;
      if (this.keys.has("Space")) {
        this.velocityY = JUMP_SPEED;
        this.grounded = false;
      }
    } else {
      this.grounded = false;
      if (this.keys.has("Space") && this.velocityY < 4) {
        this.velocityY += GRAVITY * -LEVITATE_GRAVITY_REDUCTION * dt;
      }
      this.velocityY += GRAVITY * dt;
      this.position.y += this.velocityY * dt;

      const newGround = this.world.groundHeightAt(this.position.x, this.position.z);
      if (this.position.y < newGround) {
        this.position.y = newGround;
        this.velocityY = 0;
        this.grounded = true;
      }
    }

    this.updateCamera(dt);
  }

  private updateCamera(dt: number): void {
    const pivot = new THREE.Vector3(this.position.x, this.position.y + CAMERA_PIVOT_HEIGHT, this.position.z);
    const lookDir = this.getLookDirection();
    const offsetDir = lookDir.clone().multiplyScalar(-1);

    this.raycaster.set(pivot, offsetDir);
    this.raycaster.far = CAMERA_DISTANCE;
    this.raycaster.near = 0;
    const hits = this.raycaster.intersectObjects(this.world.blockingMeshes, false);
    const targetDistance =
      hits.length > 0 ? Math.max(CAMERA_MIN_DISTANCE, hits[0].distance - CAMERA_COLLISION_MARGIN) : CAMERA_DISTANCE;

    const rate = targetDistance < this.smoothedCameraDistance ? CAMERA_PULL_IN_RATE : CAMERA_PULL_OUT_RATE;
    const t = 1 - Math.exp(-rate * dt);
    this.smoothedCameraDistance += (targetDistance - this.smoothedCameraDistance) * t;

    const camPos = pivot.clone().add(offsetDir.multiplyScalar(this.smoothedCameraDistance));
    this.camera.position.copy(camPos);
    this.camera.lookAt(pivot);
  }

  getLookDirection(): THREE.Vector3 {
    const dir = new THREE.Vector3(0, 0, -1);
    dir.applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ"));
    return dir;
  }

  getMuzzlePosition(): THREE.Vector3 {
    const pivot = new THREE.Vector3(this.position.x, this.position.y + CAMERA_PIVOT_HEIGHT, this.position.z);
    return pivot.add(this.getLookDirection().multiplyScalar(MUZZLE_FORWARD_OFFSET));
  }

  isKeyDown(code: string): boolean {
    return this.keys.has(code);
  }
}
