# Roadmap

Working method: the lead owns `docs/GDD.md`, the contracts (`packages/shared`, `packages/client/src/contracts.ts`,
`packages/sim/src/{types,world,combat}.ts`) and integration. Each workstream owns a folder and proves its work
with something runnable. Nothing is "done" on typecheck alone.

## M1 - Real game (current)
| Workstream | Owns | Proof |
|---|---|---|
| Heroes | `sim/players*`, `sim/drafts` | tests for all 60 nodes, 25 mutations |
| Foes | `sim/enemies*`, `sim/director` | tests, full headless run with bots |
| Net | `shared/codec`, `sim/room`, `server`, `client/net`, `client/input` | codec round-trip, 4-bot online test, measured kB/s |
| World | `shared/levelgen`, `client/render` (terrain, props, light, camera, VFX) | screenshots, reachability test over 300 seeds, draw calls |
| Creatures | `client/render/creatures`, portraits, icons | turnaround sheet screenshots |
| Audio | `client/audio` | rendered WAVs, loudness and spectrum checks |
| UI | `client/ui` | screenshots of every screen |

## M2 - Fun and tight
Integration, bot-driven balance (time to kill, win rate by Night, node pick value), visual critique passes, performance on throttled CPU, two-player online test, code review.

## M3 - Launch shape (next)
Steam wrapper (solo sim already runs without a server), achievements, more stages/bosses/classes, touch controls, localisation.
