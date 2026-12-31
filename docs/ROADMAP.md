# Roadmap

Working method: the lead owns `docs/GDD.md`, the contracts (`packages/shared`, `packages/client/src/contracts.ts`,
`packages/sim/src/{types,world,combat}.ts`) and integration. Each workstream owns a folder and proves its work
with something runnable. Nothing is "done" on typecheck alone.

## M1 - Real game (done)
| Workstream | Owns | Proof |
|---|---|---|
| Heroes | `sim/players*`, `sim/drafts` | tests for all 60 nodes, 25 mutations |
| Foes | `sim/enemies*`, `sim/director` | tests, full headless run with bots |
| Net | `shared/codec`, `sim/room`, `server`, `client/net`, `client/input` | codec round-trip, 4-bot online test, measured kB/s |
| World | `shared/levelgen`, `client/render` (terrain, props, light, camera, VFX) | screenshots, reachability test over 300 seeds, draw calls |
| Creatures | `client/render/creatures`, portraits, icons | turnaround sheet screenshots |
| Audio | `client/audio` | rendered WAVs, loudness and spectrum checks |
| UI | `client/ui` | screenshots of every screen |

## M2 - Fun and tight (playable, needs human hands)
Done: integration, bot-driven balance, visual critique, solo and two-player browser playtests, code review and its fixes.

The first real players (about 20, two days) cleared the farm in 14% of solo runs and never in co-op, where bots made it look
easy. `--skill newcomer` is a bot fitted to them. With it, clearing the farm on Night 1 went from 17% to 50% solo, from
6% to 42% as a pair and from 5% to 60% as four (`EASY` in `sim/enemies/spawn.ts`). Aim to keep it there; other stages and Nights did not change.
Rerun with `npm run simulate`; per-class figures move by 14 points or more between batches.

Play statistics go to PostHog: `game_opened`, `run_started`, `card_chosen`, `stage_ended`, `run_ended`, `run_rated`
(see `client/src/telemetry.ts`). `npm run insights` turns them into a balance report. Every player in a co-op run reports
it under a run id of their own; the report puts them back together (`games` in `scripts/insights-report.mts`). Bots cannot say what is fun: where they and people disagree, believe people.

Open, most valuable first:
- People playing it. Balance has only been tuned against bots, and nobody has listened to the music critically.
- Real weak hardware. In software rendering at 4x CPU slowdown, stage 3 solo frames are 7 ms median and 15 ms p99.
- Snake is a little strong; hen loses every fully ranked Night 5 run.
- Weak or unproven cards: Pickpocket, Compost, Static Feathers, Time Debt and `hen.brood.3`.
- One client that holds 150 connections open can still fill the server. Needs a per-address limit.
- Touch controls and phone layouts have only met emulated phones: real thumbs, iPhone Safari, notches, heat and battery are unchecked.

## M3 - Launch shape (next)
Steam wrapper (solo sim already runs without a server), achievements, more stages/bosses/classes, localisation, wrapped phone apps.
