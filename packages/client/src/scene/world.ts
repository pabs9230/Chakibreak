import * as THREE from "three";
import { mulberry32 } from "../utils/random.js";

export interface Collider {
  mesh: THREE.Object3D;
  /** Returns the walkable surface height at (x, z), or null if (x, z) is outside this collider's footprint. */
  heightAt(x: number, z: number): number | null;
  /** Axis-aligned horizontal bounds, used for simple push-out collision against solid obstacles. */
  bounds: THREE.Box2;
  /** Below this world-space y, the collider blocks horizontal movement (i.e. it isn't just a walkable step). */
  solidBelowY: number;
  /** If set, horizontal collision uses a precise circle-vs-circle test around bounds' center instead of the AABB - for round obstacles like tree trunks, so the collision shape matches the visual cylinder instead of a boxy approximation. */
  radius?: number;
}

export interface World {
  scene: THREE.Scene;
  colliders: Collider[];
  /** Meshes that block camera sightlines and projectiles (colliders + foliage canopy + decorative tower mass). */
  blockingMeshes: THREE.Object3D[];
  groundHeightAt(x: number, z: number): number;
  /** Simple push-out resolution against solid colliders below their solidBelowY. Mutates and returns position. */
  resolveHorizontalCollision(position: THREE.Vector3, radius: number): THREE.Vector3;
  addTemporaryWall(position: THREE.Vector3, yaw: number, durationSeconds: number): void;
}

function boxCollider(mesh: THREE.Mesh, width: number, depth: number, topY: number, solidBelowY?: number): Collider {
  const pos = mesh.position;
  const bounds = new THREE.Box2(
    new THREE.Vector2(pos.x - width / 2, pos.z - depth / 2),
    new THREE.Vector2(pos.x + width / 2, pos.z + depth / 2),
  );
  return {
    mesh,
    bounds,
    solidBelowY: solidBelowY ?? topY,
    heightAt(x, z) {
      if (!bounds.containsPoint(new THREE.Vector2(x, z))) return null;
      return topY;
    },
  };
}

/** A purely horizontal obstacle (never walkable-on-top): blocks movement via bounds/solidBelowY, but heightAt always returns null so it can't act as a step. */
function wallCollider(mesh: THREE.Mesh, width: number, depth: number, solidBelowY: number): Collider {
  const pos = mesh.position;
  const bounds = new THREE.Box2(
    new THREE.Vector2(pos.x - width / 2, pos.z - depth / 2),
    new THREE.Vector2(pos.x + width / 2, pos.z + depth / 2),
  );
  return {
    mesh,
    bounds,
    solidBelowY,
    heightAt() {
      return null;
    },
  };
}

/** A round, purely horizontal obstacle (tree trunks): precise circle collision so the blocked area matches the visible cylinder exactly, instead of a boxy AABB approximation with phantom corners. */
function circleCollider(mesh: THREE.Mesh, radius: number, solidBelowY: number): Collider {
  const pos = mesh.position;
  const bounds = new THREE.Box2(
    new THREE.Vector2(pos.x - radius, pos.z - radius),
    new THREE.Vector2(pos.x + radius, pos.z + radius),
  );
  return {
    mesh,
    bounds,
    solidBelowY,
    radius,
    heightAt() {
      return null;
    },
  };
}

function rampCollider(
  mesh: THREE.Mesh,
  width: number,
  depth: number,
  lowY: number,
  highY: number,
  axis: "x" | "z",
): Collider {
  const pos = mesh.position;
  const bounds = new THREE.Box2(
    new THREE.Vector2(pos.x - width / 2, pos.z - depth / 2),
    new THREE.Vector2(pos.x + width / 2, pos.z + depth / 2),
  );
  return {
    mesh,
    bounds,
    solidBelowY: Math.min(lowY, highY),
    heightAt(x, z) {
      if (!bounds.containsPoint(new THREE.Vector2(x, z))) return null;
      // Read the slope straight off the mesh's actual rotation/position
      // instead of re-deriving it independently from lowY/highY - a formula
      // that agrees with itself but not with the rendered tilt is exactly
      // what let players feel like they were walking "into" the slope
      // instead of up it. This can't drift out of sync with what's drawn.
      if (axis === "x") return pos.y + Math.tan(mesh.rotation.z) * (x - pos.x);
      return pos.y - Math.tan(mesh.rotation.x) * (z - pos.z);
    },
  };
}

const MATERIALS = {
  ground: new THREE.MeshStandardMaterial({ color: 0x4f7a3f }),
  platform: new THREE.MeshStandardMaterial({ color: 0x8a8a8a }),
  ramp: new THREE.MeshStandardMaterial({ color: 0x9a9a7a }),
  cover: new THREE.MeshStandardMaterial({ color: 0x6b5637 }),
  wall: new THREE.MeshStandardMaterial({ color: 0x8b6f47 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x5a4128 }),
  tower: new THREE.MeshStandardMaterial({ color: 0x6e6a63 }),
};

const FOLIAGE_COLORS = [0x2d5a27, 0x356630, 0x244f20];

export function createWorld(): World {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd3ff);
  scene.fog = new THREE.Fog(0x9fd3ff, 60, 175);

  const ambient = new THREE.AmbientLight(0xffffff, 0.6);
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(40, 60, 20);
  scene.add(ambient, sun);

  const groundGeo = new THREE.PlaneGeometry(150, 150);
  const ground = new THREE.Mesh(groundGeo, MATERIALS.ground);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const colliders: Collider[] = [];
  const exclusionZones: THREE.Box2[] = [];
  const treeFoliageMeshes: THREE.Object3D[] = [];

  function addPlatform(x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), MATERIALS.platform);
    mesh.position.set(x, y - h / 2, z);
    scene.add(mesh);
    const collider = boxCollider(mesh, w, d, y);
    colliders.push(collider);
    exclusionZones.push(collider.bounds.clone().expandByScalar(2));
  }

  // lowY always lands at the ramp's minimum-coordinate edge and highY at its
  // maximum-coordinate edge (along whichever axis it runs) - callers that
  // need the slope to rise toward decreasing x/z should swap the two values,
  // not flip a sign. rampCollider reads this exact rotation back out, so the
  // two can never disagree with each other.
  function addRamp(x: number, z: number, w: number, d: number, lowY: number, highY: number, axis: "x" | "z") {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), MATERIALS.ramp);
    mesh.position.set(x, (lowY + highY) / 2, z);
    const tilt = Math.atan2(highY - lowY, axis === "x" ? w : d);
    if (axis === "x") mesh.rotation.z = tilt;
    else mesh.rotation.x = -tilt;
    scene.add(mesh);
    const collider = rampCollider(mesh, w, d, lowY, highY, axis);
    colliders.push(collider);
    exclusionZones.push(collider.bounds.clone().expandByScalar(2));
  }

  function addCover(x: number, z: number, w: number, h: number, d: number) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), MATERIALS.cover);
    mesh.position.set(x, h / 2, z);
    scene.add(mesh);
    const collider = boxCollider(mesh, w, d, h);
    colliders.push(collider);
    exclusionZones.push(collider.bounds.clone().expandByScalar(1.5));
  }

  // Keep the forest clear of each team's spawn area.
  for (const [x, z] of [
    [-18, 0],
    [18, 0],
  ] as const) {
    exclusionZones.push(new THREE.Box2(new THREE.Vector2(x - 9, z - 9), new THREE.Vector2(x + 9, z + 9)));
  }

  // Two raised platforms near each team's side, connected to the ground by ramps -
  // gives verticality and sightline-blocking cover without needing real physics.
  addPlatform(-18, 4, -14, 10, 1, 10);
  addRamp(-18, -6, 4, 10, 4, 0, "z");
  addPlatform(18, 4, 14, 10, 1, 10);
  addRamp(18, 6, 4, 10, 0, 4, "z");

  // A central raised plateau players fight over.
  addPlatform(0, 6, 0, 14, 1, 14);
  addRamp(-10, 0, 6, 8, 0, 6, "x");
  addRamp(10, 0, 6, 8, 6, 0, "x");

  // Scattered cover boxes across the open ground.
  const coverSpots: Array<[number, number]> = [
    [-8, 10],
    [8, -10],
    [-24, 4],
    [24, -4],
    [0, -20],
    [0, 20],
  ];
  for (const [x, z] of coverSpots) addCover(x, z, 3, 1.6, 3);

  // The forgotten tower: a switchback of ramps/landings climbing to a lookout
  // platform, plus a purely decorative stone drum for silhouette (kept smaller
  // than the walkway footprints above so it can't conflict with them).
  addRamp(0, -46, 8, 6, 0, 6, "z");
  addPlatform(0, 6, -40, 8, 1, 6);
  addRamp(0, -34, 8, 6, 6, 13, "z");
  addPlatform(0, 13, -28, 8, 1, 6);

  const towerShaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 13, 16), MATERIALS.tower);
  towerShaft.position.set(0, 6.5, -28);
  scene.add(towerShaft);

  function computeSurfaceHeight(x: number, z: number): number {
    let best = 0;
    for (const c of colliders) {
      const h = c.heightAt(x, z);
      if (h !== null && h > best) best = h;
    }
    return best;
  }

  function isExcluded(x: number, z: number): boolean {
    const p = new THREE.Vector2(x, z);
    return exclusionZones.some((zone) => zone.containsPoint(p));
  }

  function addTree(x: number, z: number, rng: () => number) {
    const baseY = computeSurfaceHeight(x, z);
    const trunkHeight = 3 + rng() * 1.5;
    const trunkRadius = 0.28 + rng() * 0.12;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(trunkRadius * 0.8, trunkRadius, trunkHeight, 7),
      MATERIALS.trunk,
    );
    trunk.position.set(x, baseY + trunkHeight / 2, z);
    scene.add(trunk);
    colliders.push(circleCollider(trunk, trunkRadius, baseY + trunkHeight));

    const foliageHeight = 2.6 + rng() * 1.6;
    const foliageRadius = 1.3 + rng() * 0.7;
    const foliageColor = FOLIAGE_COLORS[Math.floor(rng() * FOLIAGE_COLORS.length)];
    const foliage = new THREE.Mesh(
      new THREE.ConeGeometry(foliageRadius, foliageHeight, 8),
      new THREE.MeshStandardMaterial({ color: foliageColor }),
    );
    foliage.position.set(x, baseY + trunkHeight + foliageHeight / 2 - 0.3, z);
    scene.add(foliage);
    treeFoliageMeshes.push(foliage);
  }

  // Deterministic (seeded) jittered-grid forest so every client renders the
  // same layout - trees are purely client-side geometry, so this is what
  // keeps "does this tree block my shot" consistent across players.
  const rng = mulberry32(1337);
  const FOREST_EXTENT = 68;
  const CELL_SIZE = 9;
  for (let gx = -FOREST_EXTENT; gx <= FOREST_EXTENT; gx += CELL_SIZE) {
    for (let gz = -FOREST_EXTENT; gz <= FOREST_EXTENT; gz += CELL_SIZE) {
      if (rng() > 0.55) continue;
      const x = gx + (rng() - 0.5) * CELL_SIZE * 0.8;
      const z = gz + (rng() - 0.5) * CELL_SIZE * 0.8;
      if (Math.abs(x) > 74 || Math.abs(z) > 74) continue;
      if (isExcluded(x, z)) continue;
      addTree(x, z, rng);
    }
  }

  function groundHeightAt(x: number, z: number): number {
    return computeSurfaceHeight(x, z);
  }

  /** Push `position` out of a single collider's footprint, if it overlaps. Shared by both the AABB and circle collision paths below - only the "closest point on the obstacle" computation differs between them. */
  function pushOutOfCollider(position: THREE.Vector3, radius: number, c: Collider): void {
    let closestX: number;
    let closestZ: number;
    if (c.radius !== undefined) {
      const cx = (c.bounds.min.x + c.bounds.max.x) / 2;
      const cz = (c.bounds.min.y + c.bounds.max.y) / 2;
      const dx0 = position.x - cx;
      const dz0 = position.z - cz;
      const dist0 = Math.hypot(dx0, dz0) || 1e-6;
      const clampedDist = Math.min(dist0, c.radius);
      closestX = cx + (dx0 / dist0) * clampedDist;
      closestZ = cz + (dz0 / dist0) * clampedDist;
    } else {
      closestX = THREE.MathUtils.clamp(position.x, c.bounds.min.x, c.bounds.max.x);
      closestZ = THREE.MathUtils.clamp(position.z, c.bounds.min.y, c.bounds.max.y);
    }
    const dx = position.x - closestX;
    const dz = position.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius && distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const push = (radius - dist) / dist;
      position.x += dx * push;
      position.z += dz * push;
    } else if (distSq <= 1e-8) {
      position.x += radius;
    }
  }

  /**
   * Push-out resolution against solid colliders below their solidBelowY.
   * Runs several passes so nearby/overlapping obstacles (e.g. two trees close
   * together) converge on a stable, non-jittery result instead of the
   * position bouncing between colliders resolved in a single pass.
   */
  function resolveHorizontalCollision(position: THREE.Vector3, radius: number): THREE.Vector3 {
    const RESOLUTION_PASSES = 4;
    for (let pass = 0; pass < RESOLUTION_PASSES; pass++) {
      for (const c of colliders) {
        if (position.y >= c.solidBelowY - 0.05) continue;
        pushOutOfCollider(position, radius, c);
      }
    }
    return position;
  }

  const blockingMeshes: THREE.Object3D[] = [
    ground,
    ...colliders.map((c) => c.mesh),
    ...treeFoliageMeshes,
    towerShaft,
  ];

  function addTemporaryWall(position: THREE.Vector3, yaw: number, durationSeconds: number): void {
    const width = 4;
    const height = 2.5;
    const depth = 0.6;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), MATERIALS.wall);
    mesh.position.copy(position);
    mesh.position.y = height / 2;
    mesh.rotation.y = yaw;
    scene.add(mesh);

    const collider = boxCollider(mesh, width, depth, height);
    // Rotated footprint isn't reflected in the AABB above; acceptable simplification for a placeholder ability.
    colliders.push(collider);
    blockingMeshes.push(mesh);

    setTimeout(() => {
      scene.remove(mesh);
      mesh.geometry.dispose();
      const colliderIdx = colliders.indexOf(collider);
      if (colliderIdx >= 0) colliders.splice(colliderIdx, 1);
      const meshIdx = blockingMeshes.indexOf(mesh);
      if (meshIdx >= 0) blockingMeshes.splice(meshIdx, 1);
    }, durationSeconds * 1000);
  }

  return { scene, colliders, blockingMeshes, groundHeightAt, resolveHorizontalCollision, addTemporaryWall };
}
