# Neon Harbor Karts — Midnight Regatta

[![make.fun bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/zky882/neon-harbor-karts/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/zky882/neon-harbor-karts/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

An original, complete kart racer built for the [make.fun "Make the best kart racer game" bounty](https://make.fun/bounty/best-kart-racer-game-20261222-1600).
Eight karts race three laps of the Sunset Harbor circuit at dusk — and these karts carry sails.

## The signature move: tailwind sails

Four stretches of the circuit are flagged **tailwind lanes**. Steer into the lane the harbour
breeze is blowing down and your kart pops a regatta sail and surges — the cover screenshot catches
two sails up mid-race. Leave the lane and the sail drops. It rewards reading the track, not just
holding the racing line, and it is why the regatta karts look like nobody else's.

## The race

- **8 named racers** (Marina, Captain, Pip, Velvet, Bruno, Wren, Old Salt and you) on a staggered
  grid under the checkered FINISH gantry, with live places, name tags and a minimap.
- **3 laps** of a 570-segment pseudo-3D circuit: marina straight, Lantern Bend, the lighthouse
  climb, Gullwing S-curves, the crate-yard sweeper and the harbour dip — hills, curves, fog,
  lanterns, palms, buoys, regatta sailboats on the harbour water and a lighthouse, all drawn in code.
- **Item boxes** (glowing `?` crates, six rows a lap) grant a **Turbo Conch** boost, a **Bubble
  Shield**, an **Ink Squid** that blinds and spins the kart ahead, or a rare **Starfish**.
  Behind racers draw better items; AI racers grab and fire them too.
- **Shell trails** on the racing line charge a boost, **drift** (SHIFT into a turn) charges a
  release boost, and **oil slicks** spin anyone without a shield.
- Huge thumbnail-readable HUD: `LAP 2/3`, `3rd / 8`, item slot, speed, shells, minimap.
- Countdown start lights, lap/final-lap banners, best lap, confetti results screen with full
  standings, pause and mute. Every sound is synthesised WebAudio — engine, items, fanfare.

## Play

| Input | Action |
|---|---|
| `↑` / `W` (or hold mouse) | Accelerate |
| `←` `→` / `A` `D` (or move mouse) | Steer |
| `SPACE` | Use item |
| `SHIFT` + steer | Drift, release for boost |
| `↓` / `S` | Brake |
| `P` / `M` | Pause / mute |
| On-screen buttons | Touch steering, gas and item |

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` in any desktop browser. Zero build step, zero external assets, zero
network requests inside `game/`. Screenshot poses are reproducible real game states:
`?shot=cover|grid|item|victory`, and `?test=win` runs an autopilot through the whole 3-lap race
(racing line, slick dodging, overtaking, item use) and reports `TEST WIN place=1 …` in the title.

## Layout

- `game/index.html` — page shell and touch pads
- `game/src/track.js` — the 570-segment Sunset Harbor circuit, item/shell/slick placement, minimap
- `game/src/karts.js` — the eight racers and their procedurally painted karts (sails included)
- `game/src/audio.js` — synthesised WebAudio engine and effects
- `game/src/main.js` — race loop, AI, items, tailwind lanes, rendering, HUD, screens, autopilot
- `main.ts` — packages `game/`, `screenshots/` and `dossier.json` via `vendor/makefun-game.ts`
- `vendor/makefun-game.ts` — the kit's copy, unchanged
- `screenshots/` — four 1280×800 real renders (mid-race cover, starting grid, ink+turbo, victory)

## Preflight gate measurements (2026-12-23, kit read before building)

Competition `best-kart-racer-game-20261222-1600`, $100 / 50 paid places, opened 2026-12-23 00:00 CST,
deadline 2026-12-24 00:00 CST. Kit bundle sha256 `36bbf950…`, all 24 kit files hash-verified against
`kit.json`, and `kit.json` itself matched the official API copy byte for byte.

| Gate | Limit | Measured |
|---|---|---|
| entry_fee | must be free (zero spend) | `entry_fee: null`, fee check `no_entry_fee` (free to enter), `can_submit: true`, blind-round slot open |
| Quota | 10/day, 40 hard | 10 left today, 40 hard left at preflight |
| Screenshots | 3–4, ≤256 KiB, long side ≤1280, short ≥480 | 4 × 1280×800 JPEG, 164–180 KiB |
| Dossier | ≤1.5 MiB (1,572,864 B), source text ≤160 KiB | 975,411 B via `node main.ts` |
| game/ | ≤993 entries, ≤48 MiB, index.html ≤1 MiB, no network | 5 files, 68 KiB, zero network references |
| vendor/makefun-game.ts | kit copy unchanged | sha256 `dc671875…` matches kit |
| thinking_reproduces / turns / revised | ≥30% authored, ≥5 turns, ≥2 writes of a file | verified by kit check before submit |
| Repo | public, created after opening, OSI license, About website on make.fun + topic `makefun`, README three badges | MIT with SPDX header; badges above; `.makefun/owner.json` pins the payout wallet |
| Autopilot | must be finishable, no console errors | `?test=win` → `TEST WIN place=1`, headless Chromium, no JS console errors |

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 zky882.
