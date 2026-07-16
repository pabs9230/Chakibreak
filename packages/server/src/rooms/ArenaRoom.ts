import { Room, Client } from "colyseus";
import {
  Element,
  ELEMENTS,
  GAUNTLET_CONFIGS,
  abilityForSlot,
  BASE_PLAYER_STATS,
  ClientMessage,
  ServerMessage,
  type JoinOptions,
  type InputMessage,
  type AttackMessage,
  type AbilityMessage,
  type HitReportMessage,
  type ImpactMessage,
  type Team,
  ArenaState,
  PlayerState,
} from "@chakibreak/shared";

const MATCH_DURATION_SECONDS = 600;
const KILL_LIMIT = 30;
const RESPAWN_DELAY_SECONDS = 4;

const TEAM_SPAWNS: Record<Team, { x: number; y: number; z: number }> = {
  0: { x: -18, y: 1, z: 0 },
  1: { x: 18, y: 1, z: 0 },
};

export class ArenaRoom extends Room {
  maxClients = 20;
  state = new ArenaState();

  onCreate(): void {
    this.state.matchTimeRemaining = MATCH_DURATION_SECONDS;

    this.onMessage(ClientMessage.Input, (client, message: InputMessage) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.alive) return;
      player.x = message.x;
      player.y = message.y;
      player.z = message.z;
      player.yaw = message.yaw;
      player.pitch = message.pitch;
    });

    this.onMessage(ClientMessage.Attack, (client, message: AttackMessage) => {
      this.handleAttack(client, message);
    });

    this.onMessage(ClientMessage.Ability, (client, message: AbilityMessage) => {
      this.handleAbility(client, message);
    });

    this.onMessage(ClientMessage.HitReport, (client, message: HitReportMessage) => {
      this.handleHitReport(client, message);
    });

    this.onMessage(ClientMessage.Impact, (client, message: ImpactMessage) => {
      this.handleImpact(client, message);
    });

    this.clock.setInterval(() => {
      if (this.state.matchEnded) return;
      this.state.matchTimeRemaining = Math.max(0, this.state.matchTimeRemaining - 1);
      if (this.state.matchTimeRemaining <= 0) {
        this.endMatch("timer");
      }
    }, 1000);
  }

  onJoin(client: Client, options: JoinOptions): void {
    const element = ELEMENTS.includes(options?.element) ? options.element : Element.Fire;
    const config = GAUNTLET_CONFIGS[element];
    const team = this.pickTeam();
    const spawn = TEAM_SPAWNS[team];

    const player = new PlayerState();
    player.sessionId = client.sessionId;
    player.name = options?.name?.slice(0, 24) || `Player${this.state.players.size + 1}`;
    player.element = element;
    player.className = config.className;
    player.team = team;
    player.x = spawn.x;
    player.y = spawn.y;
    player.z = spawn.z;
    player.health = BASE_PLAYER_STATS.maxHealth;
    player.maxHealth = BASE_PLAYER_STATS.maxHealth;
    player.mana = BASE_PLAYER_STATS.maxMana;
    player.maxMana = BASE_PLAYER_STATS.maxMana;

    this.state.players.set(client.sessionId, player);
  }

  onLeave(client: Client): void {
    this.state.players.delete(client.sessionId);
  }

  private pickTeam(): Team {
    let teamACount = 0;
    let teamBCount = 0;
    this.state.players.forEach((p) => {
      if (p.team === 0) teamACount++;
      else teamBCount++;
    });
    return teamACount <= teamBCount ? 0 : 1;
  }

  private handleAttack(client: Client, message: AttackMessage): void {
    if (this.state.matchEnded) return;
    const player = this.state.players.get(client.sessionId);
    if (!player || !player.alive) return;

    const config = GAUNTLET_CONFIGS[player.element as Element];
    const attack = message.slot === "primary" ? config.primary : config.secondary;

    if (player.mana < attack.manaCost) return;
    player.mana -= attack.manaCost;

    this.broadcast(
      "attack",
      {
        attackerSessionId: client.sessionId,
        attackId: attack.id,
        slot: message.slot,
        originX: message.originX,
        originY: message.originY,
        originZ: message.originZ,
        dirX: message.dirX,
        dirY: message.dirY,
        dirZ: message.dirZ,
      },
      { except: client },
    );
  }

  private handleAbility(client: Client, message: AbilityMessage): void {
    if (this.state.matchEnded) return;
    const player = this.state.players.get(client.sessionId);
    if (!player || !player.alive) return;

    const ability = abilityForSlot(player.element as Element, message.slot);
    if (player.mana < ability.manaCost) return;
    player.mana -= ability.manaCost;

    this.broadcast(
      "ability",
      { sessionId: client.sessionId, slot: message.slot, effect: ability.effect },
      { except: client },
    );
  }

  private handleHitReport(client: Client, message: HitReportMessage): void {
    if (this.state.matchEnded) return;
    const attacker = this.state.players.get(client.sessionId);
    const target = this.state.players.get(message.targetSessionId);
    if (!attacker || !target || !attacker.alive || !target.alive) return;
    if (attacker.team === target.team) return;

    const config = GAUNTLET_CONFIGS[attacker.element as Element];
    const attack = message.slot === "primary" ? config.primary : config.secondary;

    // The client only ever tells us who/where/which-kind; the actual damage
    // number always comes from the attacker's own trusted config, never the
    // message, so a modified client can't inflate "explosion"/"burn" damage.
    let baseDamage = attack.damage;
    if (message.kind === "explosion") baseDamage = attack.impactEffect?.explosionDamage ?? 0;
    else if (message.kind === "burn") baseDamage = attack.impactEffect?.groundEffect?.tickDamage ?? 0;
    if (baseDamage <= 0) return;

    const isCrit = Math.random() < BASE_PLAYER_STATS.critChance;
    const damage = baseDamage * (isCrit ? BASE_PLAYER_STATS.critDamage : 1);

    target.health = Math.max(0, target.health - damage);

    if (Math.random() < BASE_PLAYER_STATS.lifestealChance) {
      const healed = damage * BASE_PLAYER_STATS.lifestealPercent;
      attacker.health = Math.min(attacker.maxHealth, attacker.health + healed);
    }

    this.broadcast(ServerMessage.Damaged, {
      targetSessionId: target.sessionId,
      amount: damage,
      isCrit,
    });

    if (target.health <= 0) {
      this.handleKill(attacker, target);
    }
  }

  /** Pure visual replication of an impact (explosion/ground-hazard spawn) to
   * everyone else - no damage is applied here; hitReport (with kind) is what
   * actually moves health. */
  private handleImpact(client: Client, message: ImpactMessage): void {
    if (this.state.matchEnded) return;
    const player = this.state.players.get(client.sessionId);
    if (!player || !player.alive) return;

    this.broadcast(
      "impact",
      { attackerSessionId: client.sessionId, attackId: message.attackId, x: message.x, y: message.y, z: message.z },
      { except: client },
    );
  }

  private handleKill(attacker: PlayerState, target: PlayerState): void {
    target.alive = false;
    target.deaths += 1;
    attacker.kills += 1;

    if (attacker.team === 0) this.state.teamAKills += 1;
    else this.state.teamBKills += 1;

    this.clock.setTimeout(() => {
      const spawn = TEAM_SPAWNS[target.team as Team];
      target.health = target.maxHealth;
      target.mana = target.maxMana;
      target.x = spawn.x;
      target.y = spawn.y;
      target.z = spawn.z;
      target.alive = true;
    }, RESPAWN_DELAY_SECONDS * 1000);

    if (this.state.teamAKills >= KILL_LIMIT || this.state.teamBKills >= KILL_LIMIT) {
      this.endMatch("kills");
    }
  }

  private endMatch(reason: "timer" | "kills"): void {
    if (this.state.matchEnded) return;
    this.state.matchEnded = true;

    let winningTeam: Team | null = null;
    if (this.state.teamAKills !== this.state.teamBKills) {
      winningTeam = this.state.teamAKills > this.state.teamBKills ? 0 : 1;
    }

    this.broadcast(ServerMessage.MatchEnd, { winningTeam, reason });
  }
}
