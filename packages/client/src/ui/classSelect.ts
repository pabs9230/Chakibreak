import { ELEMENTS, GAUNTLET_CONFIGS, Element } from "@chakibreak/shared";
import { elementAvatarDataUrl } from "../textures/avatars.js";

export function showClassSelect(root: HTMLElement, onSelect: (element: Element) => void): void {
  const overlay = document.createElement("div");
  overlay.style.cssText = `
    position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 28px;
    background: radial-gradient(circle at center, #1a2233 0%, #05070a 100%);
    color: #fff; font-family: system-ui, sans-serif; z-index: 10;
  `;

  const title = document.createElement("h1");
  title.textContent = "Chakibreak";
  title.style.cssText = "margin:0; font-size: 40px; letter-spacing: 4px;";
  overlay.appendChild(title);

  const subtitle = document.createElement("p");
  subtitle.textContent = "Choose your Primary Element";
  subtitle.style.cssText = "margin: -16px 0 0; font-size: 16px; opacity: 0.7;";
  overlay.appendChild(subtitle);

  const row = document.createElement("div");
  row.style.cssText = "display:flex; gap:16px;";
  overlay.appendChild(row);

  for (const element of ELEMENTS) {
    const config = GAUNTLET_CONFIGS[element];
    const hexColor = `#${config.color.toString(16).padStart(6, "0")}`;
    const btn = document.createElement("button");
    btn.style.cssText = `
      display: flex; flex-direction: column; align-items: center; gap: 10px;
      padding: 16px 24px 18px; font-size: 18px; cursor: pointer; border-radius: 10px;
      border: 2px solid ${hexColor}; background: #111820; color: #fff;
      transition: transform 0.12s ease, background 0.12s ease;
    `;

    const avatar = document.createElement("img");
    avatar.src = elementAvatarDataUrl(element);
    avatar.alt = config.className;
    avatar.style.cssText = `width: 72px; height: 72px; border-radius: 50%; border: 2px solid ${hexColor}; display: block;`;
    btn.appendChild(avatar);

    const label = document.createElement("span");
    label.textContent = config.className;
    btn.appendChild(label);
    btn.onmouseenter = () => {
      btn.style.transform = "scale(1.06)";
      btn.style.background = hexColor;
    };
    btn.onmouseleave = () => {
      btn.style.transform = "scale(1)";
      btn.style.background = "#111820";
    };
    btn.onclick = () => {
      overlay.remove();
      onSelect(element);
    };
    row.appendChild(btn);
  }

  const hint = document.createElement("p");
  hint.textContent = "WASD move · Mouse look · LMB/RMB attack · Q/E ability · Space jump/levitate · Shift sprint · Ctrl dash";
  hint.style.cssText = "font-size: 13px; opacity: 0.6; margin-top: 8px;";
  overlay.appendChild(hint);

  root.appendChild(overlay);
}
