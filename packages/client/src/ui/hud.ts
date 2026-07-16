import type { Element } from "@chakibreak/shared";
import { elementAvatarDataUrl } from "../textures/avatars.js";

export interface HudState {
  health: number;
  maxHealth: number;
  mana: number;
  maxMana: number;
  primaryCooldown: number;
  secondaryCooldown: number;
  qCooldown: number;
  eCooldown: number;
  timeRemaining: number;
  teamAKills: number;
  teamBKills: number;
  myTeam: number;
  className: string;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export class Hud {
  private readonly root: HTMLElement;
  private readonly healthFill: HTMLElement;
  private readonly manaFill: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly scoreA: HTMLElement;
  private readonly scoreB: HTMLElement;
  private readonly className: HTMLElement;
  private readonly cooldownEls: Record<"primary" | "secondary" | "Q" | "E", HTMLElement>;
  private readonly victoryOverlay: HTMLElement;

  constructor(container: HTMLElement, element: Element) {
    this.root = document.createElement("div");
    this.root.style.cssText = `
      position: absolute; inset: 0; pointer-events: none;
      font-family: system-ui, sans-serif; color: #fff; z-index: 5;
      user-select: none;
    `;

    const crosshair = document.createElement("div");
    crosshair.style.cssText = `
      position: absolute; top: 50%; left: 50%; width: 6px; height: 6px;
      margin: -3px 0 0 -3px; border-radius: 50%; background: #fff;
      box-shadow: 0 0 3px rgba(0,0,0,0.8);
    `;
    this.root.appendChild(crosshair);

    const bottomLeft = document.createElement("div");
    bottomLeft.style.cssText = "position:absolute; left:20px; bottom:20px; width:260px; display:flex; gap:12px; align-items:flex-end;";

    const avatar = document.createElement("img");
    avatar.src = elementAvatarDataUrl(element);
    avatar.style.cssText = "width:48px; height:48px; border-radius:50%; border:2px solid rgba(255,255,255,0.4); flex-shrink:0;";
    bottomLeft.appendChild(avatar);

    const bars = document.createElement("div");
    bars.style.cssText = "flex:1; min-width:0;";

    this.className = document.createElement("div");
    this.className.style.cssText = "font-size:14px; margin-bottom:6px; opacity:0.85;";
    bars.appendChild(this.className);

    const healthBar = document.createElement("div");
    healthBar.style.cssText = "width:100%; height:16px; background:#2a0000; border-radius:4px; overflow:hidden; margin-bottom:6px;";
    this.healthFill = document.createElement("div");
    this.healthFill.style.cssText = "height:100%; background:#e33; width:100%; transition: width 0.15s;";
    healthBar.appendChild(this.healthFill);
    bars.appendChild(healthBar);

    const manaBar = document.createElement("div");
    manaBar.style.cssText = "width:100%; height:10px; background:#001a2a; border-radius:4px; overflow:hidden;";
    this.manaFill = document.createElement("div");
    this.manaFill.style.cssText = "height:100%; background:#39f; width:100%; transition: width 0.15s;";
    manaBar.appendChild(this.manaFill);
    bars.appendChild(manaBar);

    bottomLeft.appendChild(bars);
    this.root.appendChild(bottomLeft);

    const topCenter = document.createElement("div");
    topCenter.style.cssText = "position:absolute; top:16px; left:50%; transform:translateX(-50%); text-align:center;";
    this.timer = document.createElement("div");
    this.timer.style.cssText = "font-size:22px; font-variant-numeric: tabular-nums;";
    const scoreRow = document.createElement("div");
    scoreRow.style.cssText = "display:flex; gap:12px; font-size:16px; margin-top:4px;";
    this.scoreA = document.createElement("span");
    this.scoreA.style.color = "#5599ff";
    this.scoreB = document.createElement("span");
    this.scoreB.style.color = "#ff5555";
    scoreRow.append(this.scoreA, this.scoreB);
    topCenter.append(this.timer, scoreRow);
    this.root.appendChild(topCenter);

    const bottomRight = document.createElement("div");
    bottomRight.style.cssText = "position:absolute; right:20px; bottom:20px; display:flex; gap:10px;";
    this.cooldownEls = {
      primary: this.makeCooldownSlot("LMB"),
      secondary: this.makeCooldownSlot("RMB"),
      Q: this.makeCooldownSlot("Q"),
      E: this.makeCooldownSlot("E"),
    };
    Object.values(this.cooldownEls).forEach((el) => bottomRight.appendChild(el));
    this.root.appendChild(bottomRight);

    this.victoryOverlay = document.createElement("div");
    this.victoryOverlay.style.cssText = `
      position:absolute; inset:0; display:none; align-items:center; justify-content:center;
      background: rgba(0,0,0,0.75); font-size:36px; letter-spacing:2px; pointer-events: all;
    `;
    this.root.appendChild(this.victoryOverlay);

    container.appendChild(this.root);
  }

  private makeCooldownSlot(label: string): HTMLElement {
    const el = document.createElement("div");
    el.style.cssText = `
      width:48px; height:48px; border-radius:8px; background:#222;
      border:1px solid #555; display:flex; align-items:center; justify-content:center;
      font-size:12px; position:relative; overflow:hidden;
    `;
    const text = document.createElement("span");
    text.textContent = label;
    text.style.cssText = "position:relative; z-index:1;";
    el.appendChild(text);
    return el;
  }

  update(state: HudState): void {
    this.className.textContent = state.className;
    this.healthFill.style.width = `${Math.max(0, (state.health / state.maxHealth) * 100)}%`;
    this.manaFill.style.width = `${Math.max(0, (state.mana / state.maxMana) * 100)}%`;
    this.timer.textContent = formatTime(state.timeRemaining);
    this.scoreA.textContent = `Team A: ${state.teamAKills}`;
    this.scoreB.textContent = `Team B: ${state.teamBKills}`;

    this.setCooldown(this.cooldownEls.primary, state.primaryCooldown);
    this.setCooldown(this.cooldownEls.secondary, state.secondaryCooldown);
    this.setCooldown(this.cooldownEls.Q, state.qCooldown);
    this.setCooldown(this.cooldownEls.E, state.eCooldown);
  }

  private setCooldown(el: HTMLElement, fraction: number): void {
    const deg = Math.max(0, Math.min(1, fraction)) * 360;
    el.style.background = `conic-gradient(rgba(0,0,0,0.75) ${deg}deg, #222 ${deg}deg)`;
  }

  showVictory(text: string): void {
    this.victoryOverlay.textContent = text;
    this.victoryOverlay.style.display = "flex";
  }
}
