import { Client, getStateCallbacks, Room } from "@colyseus/sdk";
import {
  ARENA_ROOM_NAME,
  ClientMessage,
  ServerMessage,
  ArenaState,
  PlayerState,
  Element,
  type JoinOptions,
  type InputMessage,
  type AttackMessage,
  type AbilityMessage,
  type HitReportMessage,
  type ImpactMessage,
  type MatchEndMessage,
} from "@chakibreak/shared";

export interface AttackEvent {
  attackerSessionId: string;
  attackId: string;
  slot: "primary" | "secondary";
  originX: number;
  originY: number;
  originZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
}

export interface AbilityEvent {
  sessionId: string;
  slot: "Q" | "E";
  effect: string;
}

export interface DamagedEvent {
  targetSessionId: string;
  amount: number;
  isCrit: boolean;
}

export interface ImpactEvent {
  attackerSessionId: string;
  attackId: string;
  x: number;
  y: number;
  z: number;
}

function endpoint(): string {
  const protocol = window.location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${window.location.hostname}:2567`;
}

/** Thin wrapper around the Colyseus room: typed send helpers + callback-based subscriptions. */
export class NetClient {
  private room!: Room<any, ArenaState>;

  get sessionId(): string {
    return this.room.sessionId;
  }

  get state(): ArenaState {
    return this.room.state;
  }

  async connect(element: Element, name?: string): Promise<void> {
    const client = new Client(endpoint());
    const options: JoinOptions = { element, name };
    this.room = await client.joinOrCreate(ARENA_ROOM_NAME, options, ArenaState);
  }

  onPlayerAdded(cb: (player: PlayerState, sessionId: string) => void): void {
    const $ = getStateCallbacks(this.room);
    $(this.state).players.onAdd(cb, true);
  }

  onPlayerRemoved(cb: (player: PlayerState, sessionId: string) => void): void {
    const $ = getStateCallbacks(this.room);
    $(this.state).players.onRemove(cb);
  }

  onPlayerChange(player: PlayerState, cb: () => void): void {
    const $ = getStateCallbacks(this.room);
    $(player).onChange(cb);
  }

  onAttack(cb: (event: AttackEvent) => void): void {
    this.room.onMessage("attack", cb as (payload: unknown) => void);
  }

  onAbility(cb: (event: AbilityEvent) => void): void {
    this.room.onMessage("ability", cb as (payload: unknown) => void);
  }

  onDamaged(cb: (event: DamagedEvent) => void): void {
    this.room.onMessage(ServerMessage.Damaged, cb as (payload: unknown) => void);
  }

  onImpact(cb: (event: ImpactEvent) => void): void {
    this.room.onMessage("impact", cb as (payload: unknown) => void);
  }

  onMatchEnd(cb: (event: MatchEndMessage) => void): void {
    this.room.onMessage(ServerMessage.MatchEnd, cb as (payload: unknown) => void);
  }

  sendInput(input: InputMessage): void {
    this.room.send(ClientMessage.Input, input);
  }

  sendAttack(attack: AttackMessage): void {
    this.room.send(ClientMessage.Attack, attack);
  }

  sendAbility(ability: AbilityMessage): void {
    this.room.send(ClientMessage.Ability, ability);
  }

  sendHitReport(hit: HitReportMessage): void {
    this.room.send(ClientMessage.HitReport, hit);
  }

  sendImpact(impact: ImpactMessage): void {
    this.room.send(ClientMessage.Impact, impact);
  }
}
