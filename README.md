# BALLASTWORKS v2 — Coastal Counterweight & Contraption Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Junior-Coding-ID/ballastworks-v2/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Junior-Coding-ID/ballastworks-v2/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A 19th-century coastal shipyard physics sandbox: build contraptions from
cedar, iron, rope and 2.5-tonne ballast, then test them against gravity, tide
and gunpowder. Four contracts plus a free-play Open Cove, all simulated with
vendored Matter.js 0.20.0 at a fixed 120 Hz.

## Contracts

| # | Contract | Par | v2 measured (headless) |
|---|----------|-----|------------------------|
| 01 | **Ballast Fling** — fling the cargo crate from the sea-stack catapult onto the Beacon Barge (ALT 17.0 m) | 1350 Cr / 12.0 s | **GOAL DONE**, ALT 22.4 m, t 5.40 s, score **2,728** |
| 02 | **Tidal Pontoon** — drive the ore cart across the floating pontoon to the East Dock (x > 960) | 1250 Cr / 15.0 s | **GOAL DONE**, t 1.90 s, score **2,663** |
| 03 | **Cliff Vault** — jump the gorge in the 2-wheel skimmer and stop whole on the Mine Depot (x > 890) | 1550 Cr / 12.0 s | **GOAL DONE**, t 0.92 s, score **2,443** |
| 04 | **Kiln Topple** — topple >= 85% of the brick chimney below the Demolition Line (y > 456) | 1300 Cr / 12.0 s | **GOAL DONE**, 96–100% toppled, score **2,253** |
| 05 | **Open Cove** — free play: every preset, Live Grab Hand, gravity and tide controls | — | 0 errors |

## v2 changes (from v1, rank #485/4,435, score 639295)

- **Shot 1 fixed:** the west-cliff trebuchet could never reach the barge —
  the counterweight's energy caps the tip speed at ~360 px/s, but the 811 px
  throw needs ~700 px/s (measured, no sling whip materialises in this
  solver). The catapult moved onto the sea-stack (pivot 696,240): the throw
  is ~370 px, the release is at 4.1 rad (tip-speed peak), and the cargo lands
  on the barge. The barge is now 480x28 (a 216x16 barge sinks under the 8.0
  crate) and moored to a seabed anchor (an unmoored barge is shoved ~190 px
  by the landing).
- **Shot 2 completed:** the pontoon deck is flush with the cliff and dock
  (no 12 px step), the cart spawns with pin-exact offsets on the deck, the
  deck's east end is pegged to the dock, and the auto-motor is 0.15 (0.35
  rolled the cart into a forward tumble). The preset now finishes its goal
  alone.
- **Solver:** 10 constraint / 10 position iterations (was 6/6) — the cargo
  lands on the barge deck instead of embedding 23 px into it.
- Shots 3 and 4 kept (vault 2,443, kiln 2,253).

## Play

```sh
node serve.ts            # http://localhost:8080
```

Build with the toolbar (or press Preset), then SIMULATE. `?shot=1..4` runs a
deterministic staged shot; `?contract=fling|pontoon|vault|kiln|cove` loads a
contract directly.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

## License

MIT — see `LICENSE`.
