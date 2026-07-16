import * as THREE from "three";
import { Element } from "@chakibreak/shared";
import { getCachedElementTexture, textureOptionsForElement } from "../textures/elementTexture.js";
import { mulberry32 } from "../utils/random.js";

export const PLAYER_MODEL_RADIUS = 0.45;
export const PLAYER_MODEL_HEIGHT = 1.7;

/**
 * Third-person player representation. Forward is -Z at yaw=0, matching
 * PlayerController's forward/look conventions - rotating the whole model by
 * yaw keeps it facing the way the player aims.
 *
 * Elements can register their own look; `.animate(dt)` drives any per-model
 * idle motion (e.g. fire's flicker/sway) and is a no-op where none is set,
 * so callers can call it unconditionally every frame.
 */
export class PlayerModel extends THREE.Group {
  private elapsed = 0;
  constructor(private readonly animator?: (dt: number, elapsed: number) => void) {
    super();
  }

  animate(dt: number): void {
    this.elapsed += dt;
    this.animator?.(dt, this.elapsed);
  }
}

export function createPlayerModel(element: Element, color: number): PlayerModel {
  if (element === Element.Fire) return createFlameModel(color);
  return createDefaultModel(color);
}

/** Placeholder look for elements that haven't gotten a bespoke model yet: a
 * cylinder ("circle" cross section) body with a forward-pointing nose. */
function createDefaultModel(color: number): PlayerModel {
  const model = new PlayerModel();

  const bodyGeometry = new THREE.CylinderGeometry(
    PLAYER_MODEL_RADIUS,
    PLAYER_MODEL_RADIUS,
    PLAYER_MODEL_HEIGHT,
    16,
  );
  const body = new THREE.Mesh(bodyGeometry, new THREE.MeshStandardMaterial({ color }));
  body.position.y = PLAYER_MODEL_HEIGHT / 2;
  model.add(body);

  const noseGeometry = new THREE.ConeGeometry(PLAYER_MODEL_RADIUS * 0.6, PLAYER_MODEL_RADIUS * 1.6, 3);
  const nose = new THREE.Mesh(noseGeometry, new THREE.MeshStandardMaterial({ color: 0xffffff }));
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, PLAYER_MODEL_HEIGHT * 0.62, -PLAYER_MODEL_RADIUS * 0.9);
  model.add(nose);

  return model;
}

// Radius-per-height profile revolved into the flame's core mass. A single
// smooth curve reads as a solid drop (magma, not fire) no matter how it's
// shaped, so this is kept fairly slender - the actual "flame" read comes
// from the jagged spikes licking off of it (see buildFlameSpikes) plus the
// motion, not from this silhouette alone.
const FLAME_PROFILE: Array<[radius: number, height: number]> = [
  [0.02, 0],
  [0.25, 0.12],
  [0.34, 0.4],
  [0.27, 0.68],
  [0.3, 0.9],
  [0.19, 1.15],
  [0.09, 1.4],
  [0.015, 1.6],
];

/** Turns a handful of hand-placed control points into a smooth curve with
 * `samples` points along it, so a lathe built from them has a continuous
 * silhouette instead of visible straight-line "steps" between each control
 * point (a lathe's vertical resolution is exactly however many profile
 * points it's given). */
function smoothProfile(controlPoints: Array<[number, number]>, samples: number): THREE.Vector2[] {
  const curve = new THREE.SplineCurve(controlPoints.map(([r, y]) => new THREE.Vector2(r, y)));
  return curve.getPoints(samples).map((p) => new THREE.Vector2(Math.max(0.005, p.x), p.y));
}

/** A jittered, torn-edged blob (jack-o'-lantern-carved eye), angled and
 * mirrored left/right. */
function drawJaggedEye(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, angle: number, seed: number): void {
  const rng = mulberry32(seed);
  const points = 22;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  for (let i = 0; i < points; i++) {
    const t = (i / points) * Math.PI * 2;
    const jitter = 0.65 + rng() * 0.55;
    const x = Math.cos(t) * w * jitter;
    const y = Math.sin(t) * h * jitter;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** A small jagged triangular carved nose. */
function drawJaggedNose(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, seed: number): void {
  const rng = mulberry32(seed);
  const jitter = (scale = 1) => (rng() - 0.5) * size * 0.12 * scale;
  const anchors: Array<[number, number]> = [
    [-0.4, -0.3],
    [-0.18, -0.44],
    [0, -0.5],
    [0.22, -0.42],
    [0.42, -0.28],
    [0.3, 0.08],
    [0.16, 0.4],
    [0, 0.46],
    [-0.14, 0.4],
    [-0.3, 0.05],
  ];

  ctx.beginPath();
  anchors.forEach(([ax, ay], i) => {
    const x = cx + ax * size + jitter();
    const y = cy + ay * size + jitter(0.6);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
}

/** A wide carved grin: one polygon whose top edge is a row of downward
 * fangs and bottom edge a row of upward fangs, meeting in the middle -
 * the classic jack-o'-lantern toothy mouth. */
function drawJaggedMouth(
  ctx: CanvasRenderingContext2D,
  xStart: number,
  xEnd: number,
  topY: number,
  bottomY: number,
  teeth: number,
  seed: number,
): void {
  const rng = mulberry32(seed);
  const width = xEnd - xStart;
  const bandHeight = bottomY - topY;
  const xJitter = () => (rng() - 0.5) * (width / teeth) * 0.3;
  const yJitter = () => (rng() - 0.5) * bandHeight * 0.08;

  ctx.beginPath();
  ctx.moveTo(xStart, topY);
  for (let i = 0; i < teeth; i++) {
    const midX = xStart + (width * (i + 0.5)) / teeth + xJitter();
    const nextX = xStart + (width * (i + 1)) / teeth;
    const depth = bandHeight * (0.3 + rng() * 0.35);
    ctx.lineTo(midX, topY + depth);
    ctx.lineTo(nextX, topY + yJitter());
  }
  ctx.lineTo(xEnd, bottomY);
  for (let i = teeth; i > 0; i--) {
    const midX = xStart + (width * (i - 0.5)) / teeth + xJitter();
    const prevX = xStart + (width * (i - 1)) / teeth;
    const depth = bandHeight * (0.3 + rng() * 0.35);
    ctx.lineTo(midX, bottomY - depth);
    ctx.lineTo(prevX, bottomY + yJitter());
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * A carved jack-o'-lantern-style grin: jagged torn eyes, a small jagged
 * nose, and a wide mouth ringed with sharp fangs top and bottom - drawn
 * directly into any canvas context so the exact same face can be layered
 * onto other things (a 2D UI avatar) rather than being locked to this one
 * 3D plane's texture.
 */
export function drawFlameFace(ctx: CanvasRenderingContext2D, size: number): void {
  const ink = "#160700";
  ctx.fillStyle = ink;

  drawJaggedEye(ctx, size * 0.32, size * 0.4, size * 0.14, size * 0.16, -0.5, 3);
  drawJaggedEye(ctx, size * 0.68, size * 0.4, size * 0.14, size * 0.16, 0.5, 4);

  drawJaggedNose(ctx, size * 0.5, size * 0.53, size * 0.1, 5);

  drawJaggedMouth(ctx, size * 0.14, size * 0.86, size * 0.62, size * 0.86, 13, 6);
}

let cachedFaceTexture: THREE.CanvasTexture | null = null;

function flameFaceTexture(): THREE.CanvasTexture {
  if (cachedFaceTexture) return cachedFaceTexture;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  drawFlameFace(canvas.getContext("2d")!, size);
  cachedFaceTexture = new THREE.CanvasTexture(canvas);
  return cachedFaceTexture;
}

interface FlameSpike {
  pivot: THREE.Group;
  baseY: number;
  phase: number;
  swaySpeed: number;
  swayAmount: number;
  bobAmount: number;
  baseScale: number;
}

/**
 * Jagged little flame tongues licking off the main body. A lathe alone is
 * always perfectly round in cross-section, which is exactly what reads as a
 * "drop" rather than fire - these break that symmetry, and each one moves
 * independently (own phase/speed) so the whole silhouette flickers instead
 * of breathing as one smooth blob.
 */
function buildFlameSpikes(seed: number, count: number): { group: THREE.Group; spikes: FlameSpike[] } {
  const rng = mulberry32(seed);
  const group = new THREE.Group();
  const spikes: FlameSpike[] = [];

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rng() * 0.6;
    const attachRadius = 0.16 + rng() * 0.08;
    const baseY = 0.55 + rng() * 0.75;
    const height = 0.3 + rng() * 0.4;
    const radius = 0.045 + rng() * 0.045;

    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(angle) * attachRadius, baseY, Math.sin(angle) * attachRadius);
    pivot.rotation.z = Math.cos(angle) * 0.45;
    pivot.rotation.x = Math.sin(angle) * -0.45;

    const spikeMesh = new THREE.Mesh(
      new THREE.ConeGeometry(radius, height, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffb020,
        emissive: 0xff6a00,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.88,
      }),
    );
    spikeMesh.position.y = height / 2;
    pivot.add(spikeMesh);
    group.add(pivot);

    spikes.push({
      pivot,
      baseY,
      phase: rng() * Math.PI * 2,
      swaySpeed: 2.4 + rng() * 1.8,
      swayAmount: 0.22 + rng() * 0.2,
      bobAmount: 0.05 + rng() * 0.05,
      baseScale: 0.8 + rng() * 0.35,
    });
  }

  return { group, spikes };
}

function createFlameModel(color: number): PlayerModel {
  // Cloned per model so each fire player can independently animate its own
  // UV offset (a churning-texture illusion of motion) without fighting over
  // the one canvas-backed texture shared for the (cheap) draw itself.
  const bodyTexture = getCachedElementTexture(
    "fire-body",
    textureOptionsForElement(Element.Fire, { size: 256, seed: 7, streaks: 18, embers: 80 }),
  ).clone();
  bodyTexture.needsUpdate = true;
  bodyTexture.repeat.set(3, 1);

  const outerPoints = smoothProfile(FLAME_PROFILE, 32);
  const outer = new THREE.Mesh(
    new THREE.LatheGeometry(outerPoints, 40),
    new THREE.MeshStandardMaterial({
      map: bodyTexture,
      emissive: color,
      emissiveIntensity: 0.4,
      roughness: 0.5,
      transparent: true,
      opacity: 0.72, // translucent shell so the brighter core reads through it
    }),
  );

  const innerPoints = smoothProfile(
    FLAME_PROFILE.map(([r, y]) => [r * 0.5, y * 0.9]),
    24,
  );
  const inner = new THREE.Mesh(
    new THREE.LatheGeometry(innerPoints, 28),
    new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9 }),
  );
  inner.position.y = 0.02;

  // The flame's heart: a small, very bright point glowing at its base,
  // visible through both the inner core and the translucent outer shell.
  const heart = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff6d8 }),
  );
  heart.position.y = 0.32;

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(PLAYER_MODEL_RADIUS * 1.1, PLAYER_MODEL_RADIUS * 1.1),
    new THREE.MeshBasicMaterial({ map: flameFaceTexture(), transparent: true, depthWrite: false }),
  );
  face.position.set(0, PLAYER_MODEL_HEIGHT * 0.52, -0.28);
  face.rotation.y = Math.PI; // face the plane's front (+Z normal) toward -Z, i.e. forward

  const { group: spikesGroup, spikes } = buildFlameSpikes(7, 7);

  const sway = new THREE.Group();
  sway.add(outer, inner, heart, spikesGroup, face);

  const model = new PlayerModel((_dt, elapsed) => {
    sway.rotation.z = Math.sin(elapsed * 2.1) * 0.09;
    sway.rotation.x = Math.sin(elapsed * 1.4 + 1.2) * 0.05;
    const flicker = 1 + Math.sin(elapsed * 10) * 0.03 + Math.sin(elapsed * 23.7) * 0.015;
    outer.scale.set(flicker, 1 + Math.sin(elapsed * 7.3) * 0.04, flicker);
    const heartPulse = 1 + Math.sin(elapsed * 14) * 0.2;
    heart.scale.setScalar(heartPulse);

    bodyTexture.offset.x = (elapsed * 0.15) % 1;

    for (const spike of spikes) {
      const t = elapsed * spike.swaySpeed + spike.phase;
      spike.pivot.rotation.y = Math.sin(t) * spike.swayAmount;
      spike.pivot.position.y = spike.baseY + Math.sin(t * 1.3) * spike.bobAmount;
      const spikeFlicker = spike.baseScale * (1 + Math.sin(t * 2.6) * 0.18);
      spike.pivot.scale.setScalar(spikeFlicker);
    }
  });
  model.add(sway);

  return model;
}
