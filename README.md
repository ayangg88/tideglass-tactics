# Tideglass Tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/ayangg88/tideglass-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/ayangg88/tideglass-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A complete, original turn-based tactics game on a flooded glass archipelago. Lead five
tidebound heroes across drowned reefs and kelp forests against the Drowned
Court in two hand-built missions: **The Sunken Causeway** and **Beacon of the
Ninth Tide**. Every unit acts in speed order on a visible initiative ribbon,
with 2 action points per activation to move, attack and use abilities in any
order.

## How to play

- **Objective:** defeat every Drowned Court unit on the map. Win mission 1 to
  unlock mission 2; clear both for campaign victory.
- **Turns:** units activate one by one in speed order (ribbon at the top).
  Blue tiles are movement (BFS with terrain costs), red tiles are weapon
  range, green is healing, amber is a special ability. Hover any enemy for a
  full damage preview: hit-chance breakdown, damage range, lethal marker and
  counterattack warning. The combat log explains every roll — including why
  a shot missed.
- **Your squad:** Warden (Shieldwall aura), Lancer (pierces two in a line),
  Tidecaller (Mend heal / Surge push), Skirmisher (backstab +4, Dash),
  Arbalest (range 5, Overwatch reaction shots).
- **The Court:** Brutes, poison Hexers, flanking Stalkers, Bulwark tanks and
  splash-damage Spitters, driven by an AI that seeks cover, flanks and focus
  fire on your wounded.
- **Terrain:** glass reef and kelp give cover (−25% to be hit; kelp costs 2
  move), beacon high ground grants +1 range and +15% hit, tide pools heal,
  deep channels are impassable. Flanking adds +15% hit.
- **Controls:** mouse to select/move/attack; Tab cycles targets, WASD/arrows
  move the cursor, Enter confirms, Space ends activation, 1–3 abilities,
  Esc cancels, R restarts, M mutes, H shows help. Undo is available before
  you attack.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no dependencies, no network, no external assets — the board,
units and effects are all drawn in code on a canvas, and the sound is a
WebAudio synth. Source is split by job under `game/src/` (maps, classes,
combat rules, enemy AI, rendering, state, input, sound).

<sub>Entered on [make.fun](https://make.fun/?ref=ye9vf8mj&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
