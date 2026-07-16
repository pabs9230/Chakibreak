# Chakibreak

## Overview

**Chakibreak** is a multiplayer 3D web game inspired by the gameplay of *Spellbreak*. The objective is **not** to recreate Spellbreak feature-for-feature, but rather to capture the mechanics that made it uniquely enjoyable while building an original project that can evolve independently.

The initial milestone is to develop a **playable prototype** that demonstrates the game's core gameplay loop using simple placeholder assets (primitive geometry is perfectly acceptable).

The prototype should prioritize gameplay feel over visuals.

---

# Core Design Pillars

The prototype should successfully demonstrate the following characteristics:

* Highly satisfying projectile combat and skillshots.
* Fast, fluid movement with verticality.
* Terrain interaction and movement mechanics.
* A combat system centered around combining different elemental attacks.
* Stylized environments inspired by the readability and exploration of *The Legend of Zelda: Breath of the Wild*.
* Multiplayer-first architecture.

---

# Technical Goals

The prototype should be:

* Browser-based.
* Fully 3D.
* Multiplayer.
* Easy to iterate on.
* Built using placeholder assets whenever possible.

Gameplay systems should be designed to be easily expandable rather than hardcoded for the initial prototype.

---

# Player Controls

Each player has access to two equipped magical gauntlets.

| Action            | Input              |
| ----------------- | ------------------ |
| Primary Attack    | Left Mouse Button  |
| Secondary Attack  | Right Mouse Button |
| Primary Ability   | Q                  |
| Secondary Ability | E                  |
| Jump / Levitate   | Space              |
| Dash              | Left Ctrl          |
| Run / Sprint      | Left Shift         |

Movement should feel responsive and reward mobility.

---

# Player Attributes

Every player has the following base statistics.

## Core Stats

* Health (HP)
* Mana
* Armor
* Movement Speed

## Additional Stats

* Stamina
* Cooldown Reduction
* Critical Chance
* Critical Damage
* Lifesteal Chance
* Lifesteal Percentage

The architecture should allow new attributes to be added without requiring major refactoring.

---

# Mage Archetypes

The complete game will feature **three mage archetypes**, each with access to a different pool of magical equipment.

For the prototype, only one archetype will be implemented.

## Wizard

The Wizard uses magical gauntlets, similar to those found in Spellbreak.

Initially, implement the following elemental gauntlets:

* 🔥 Fire
* 🌍 Earth
* 🌪 Wind
* 💧 Water

Each gauntlet should expose the same interface so that additional elements can easily be added in the future.

---

# Class Selection

Before entering a match, players must choose a **Primary Element**.

The selected element defines the player's class.

For the prototype, classes will simply use the suffix **"Bender"**, for example:

* Fire Bender
* Water Bender
* Earth Bender
* Wind Bender

Each class will eventually unlock unique passive and active mechanics during a match.

For now, implement placeholder progression systems and dummy abilities—the objective is to establish the underlying architecture rather than fully design progression.

---

# Elemental Combat

Elemental interactions are one of the game's defining mechanics.

Different elemental attacks should be capable of interacting with one another to produce new effects.

Examples include:

* Fire igniting poison clouds.
* Water conducting electricity.
* Wind spreading flames.
* Earth creating obstacles that alter movement.

The exact interactions can be placeholders during the prototype, but the system should be data-driven and extensible.

---

# Game Modes

The long-term vision includes multiple game modes.

For the prototype, implement a single mode.

## Arena

Two teams compete until one of the following victory conditions is met:

* Match timer expires (10 minutes).
* A predefined kill count is reached.

The mode should support up to **10 players per team**.

---

# Maps

The full game will feature multiple arenas.

For the prototype, implement a single map designed to showcase:

* Vertical combat.
* Open spaces.
* Cover.
* Traversable terrain.
* Environmental interaction opportunities.

Visual fidelity is not a priority; gameplay readability is.

---

# Prototype Scope

The prototype is considered successful when it demonstrates:

* Multiplayer combat.
* Responsive movement.
* Four elemental gauntlets.
* Placeholder elemental interactions.
* Class selection.
* Arena game mode.
* Extensible player statistics.
* Expandable ability architecture.
* Placeholder progression system.

Everything should be built with future scalability in mind. Gameplay systems should favor modularity, composition, and data-driven design over hardcoded behavior, making it straightforward to introduce new classes, elements, abilities, maps, game modes, and progression systems as development continues.

---

# Architecture

This is an npm-workspaces monorepo:

* `packages/shared` — types and data shared by client and server: player stats, per-element gauntlet configs, ability definitions, the elemental interaction table, and networked message contracts. Adding a new element, stat, or ability means adding data here, not new code paths.
* `packages/server` — an authoritative [Colyseus](https://colyseus.io/) room server (`ArenaRoom`) that tracks player state, validates attacks, and enforces the Arena mode's win conditions (10-minute timer or kill count).
* `packages/client` — a [Three.js](https://threejs.org/) + Vite client: scene/terrain, a pointer-lock movement controller, the Colyseus networking client, gauntlet/projectile/ability combat systems, and class-select/HUD UI.

## Getting Started

```bash
npm install
npm run dev
```

This starts the Colyseus server on `ws://localhost:2567` and the Vite client on `http://localhost:5173`. Open the client URL in a browser, pick an element on the class-select screen, and you're in the arena. Open a second browser tab to test multiplayer locally.

Individual pieces can be run separately with `npm run dev:server` and `npm run dev:client`.
