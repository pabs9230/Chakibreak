import * as THREE from "three";
import {
  BASE_PLAYER_STATS,
  classNameForElement,
  Element,
  findAttackConfigById,
  GAUNTLET_CONFIGS,
  type PlayerState,
} from "@chakibreak/shared";
import { createWorld } from "./scene/world.js";
import { PlayerController } from "./player/controller.js";
import { RemotePlayerManager } from "./player/remotePlayer.js";
import { NetClient } from "./net/client.js";
import { ProjectileManager, type HitTarget } from "./combat/projectile.js";
import { GauntletController } from "./combat/gauntlet.js";
import { AbilityController } from "./combat/abilities.js";
import { InteractionSystem } from "./combat/interactions.js";
import { ImpactEffectManager } from "./combat/impactEffects.js";
import { showClassSelect } from "./ui/classSelect.js";
import { Hud } from "./ui/hud.js";
import { createPlayerModel } from "./player/playerModel.js";

const app = document.getElementById("app")!;

showClassSelect(app, (element) => {
  startGame(element).catch((err) => {
    console.error("Failed to start game:", err);
  });
});

async function startGame(element: Element): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  app.appendChild(renderer.domElement);
  renderer.domElement.addEventListener("contextmenu", (e) => e.preventDefault());

  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 500);

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const world = createWorld();
  const controller = new PlayerController(camera, renderer.domElement, world, { ...BASE_PLAYER_STATS });
  const remotePlayers = new RemotePlayerManager(world.scene);
  const projectiles = new ProjectileManager(world.scene);
  const interactions = new InteractionSystem(world.scene);
  const impactEffects = new ImpactEffectManager(world.scene);
  const hud = new Hud(app, element);

  const net = new NetClient();
  await net.connect(element);

  let localPlayerState: PlayerState | undefined;
  let gauntlet: GauntletController | undefined;
  let ability: AbilityController | undefined;

  const localModel = createPlayerModel(element, GAUNTLET_CONFIGS[element].color);
  world.scene.add(localModel);

  net.onPlayerAdded((playerState, sessionId) => {
    if (sessionId === net.sessionId) {
      localPlayerState = playerState;
      controller.spawnAt(playerState.x, playerState.y, playerState.z);
      gauntlet = new GauntletController(
        element,
        projectiles,
        net,
        () => localPlayerState!.mana,
        world.blockingMeshes,
        impactEffects,
      );
      ability = new AbilityController(
        element,
        net,
        () => localPlayerState!.mana,
        { controller, world, scene: world.scene },
        (sid) => remotePlayers.get(sid)?.mesh.position,
      );
    } else {
      const remote = remotePlayers.add(sessionId, playerState.element as Element);
      remote.setTarget(playerState.x, playerState.y, playerState.z, playerState.yaw);
      net.onPlayerChange(playerState, () => {
        remote.setTarget(playerState.x, playerState.y, playerState.z, playerState.yaw);
        remote.alive = playerState.alive;
      });
    }
  });

  net.onPlayerRemoved((_playerState, sessionId) => {
    if (sessionId !== net.sessionId) remotePlayers.remove(sessionId);
  });

  net.onAttack((event) => gauntlet?.spawnFromNetworkEvent(event));
  net.onAbility((event) => ability?.handleNetworkEvent(event));
  net.onImpact((event) => {
    const found = findAttackConfigById(event.attackId);
    if (!found?.config.impactEffect) return;
    impactEffects.spawn({
      position: new THREE.Vector3(event.x, event.y, event.z),
      effect: found.config.impactEffect,
      color: found.config.color,
      ownerSessionId: event.attackerSessionId,
      attackId: found.config.id,
      slot: found.slot,
      isOwnerLocal: false,
    });
  });

  net.onMatchEnd((event) => {
    const myTeam = localPlayerState?.team;
    let text: string;
    if (event.winningTeam === null) text = `Draw (${event.reason})`;
    else if (event.winningTeam === myTeam) text = `Victory! (${event.reason})`;
    else text = `Defeat (${event.reason})`;
    hud.showVictory(text);
    document.exitPointerLock();
  });

  renderer.domElement.addEventListener("mousedown", (e) => {
    if (document.pointerLockElement !== renderer.domElement) {
      controller.requestPointerLock();
      return;
    }
    if (!gauntlet) return;
    const origin = controller.getMuzzlePosition();
    const direction = controller.getLookDirection();
    if (e.button === 0) gauntlet.tryAttack("primary", origin, direction);
    else if (e.button === 2) gauntlet.tryAttack("secondary", origin, direction);
  });

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "KeyQ") ability?.tryActivate("Q");
    else if (e.code === "KeyE") ability?.tryActivate("E");
    else if (e.code === "ControlLeft") controller.tryDash();
  });

  let inputSeq = 0;
  const clock = new THREE.Clock();

  function frame(): void {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);

    controller.update(dt);
    remotePlayers.update(dt);
    localModel.position.set(controller.position.x, controller.position.y, controller.position.z);
    localModel.rotation.y = controller.yaw;
    localModel.animate(dt);

    net.sendInput({
      seq: inputSeq++,
      x: controller.position.x,
      y: controller.position.y,
      z: controller.position.z,
      yaw: controller.yaw,
      pitch: controller.pitch,
      sprinting: controller.sprinting,
      grounded: controller.grounded,
    });

    if (gauntlet && ability && localPlayerState) {
      const targets: HitTarget[] = [];
      for (const [sessionId, remote] of remotePlayers.entries()) {
        const state = net.state.players.get(sessionId);
        if (!state || !state.alive) continue;
        targets.push({ sessionId, position: remote.mesh.position, radius: 0.5 });
      }

      gauntlet.update(dt, targets);
      ability.update(dt);
      interactions.update(dt, projectiles);

      hud.update({
        health: localPlayerState.health,
        maxHealth: localPlayerState.maxHealth,
        mana: localPlayerState.mana,
        maxMana: localPlayerState.maxMana,
        primaryCooldown: gauntlet.cooldownFraction("primary"),
        secondaryCooldown: gauntlet.cooldownFraction("secondary"),
        qCooldown: ability.cooldownFraction("Q"),
        eCooldown: ability.cooldownFraction("E"),
        timeRemaining: net.state.matchTimeRemaining,
        teamAKills: net.state.teamAKills,
        teamBKills: net.state.teamBKills,
        myTeam: localPlayerState.team,
        className: classNameForElement(element),
      });
    }

    renderer.render(world.scene, camera);
  }

  requestAnimationFrame(frame);
}
