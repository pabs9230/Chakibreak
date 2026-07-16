import { Schema, type, MapSchema } from "@colyseus/schema";

export class PlayerState extends Schema {
  @type("string") sessionId: string = "";
  @type("string") name: string = "Player";
  @type("string") element: string = "fire";
  @type("string") className: string = "Fire Bender";
  @type("number") team: number = 0;

  @type("number") x: number = 0;
  @type("number") y: number = 0;
  @type("number") z: number = 0;
  @type("number") yaw: number = 0;
  @type("number") pitch: number = 0;

  @type("number") health: number = 100;
  @type("number") maxHealth: number = 100;
  @type("number") mana: number = 100;
  @type("number") maxMana: number = 100;

  @type("number") kills: number = 0;
  @type("number") deaths: number = 0;
  @type("boolean") alive: boolean = true;
}

export class ArenaState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();

  @type("number") matchTimeRemaining: number = 600;
  @type("number") teamAKills: number = 0;
  @type("number") teamBKills: number = 0;
  @type("boolean") matchEnded: boolean = false;
}
