# Working on Stardust Stampede

The game was called Starbuds until January 2027. The repository, the `@starbuds/*` packages, the Fly app and the
`starbuds.*` keys in the browser's storage keep the old name on purpose: renaming the keys would wipe every player's progress.

Browser co-op action roguelike. Read `docs/GDD.md` for what we are making and `docs/ROADMAP.md` for where we are.

## Layout
- `packages/shared`: content data (classes, nodes, mutations, enemies), protocol, binary codec, level generation, and the movement/collision code that both the sim and client prediction run.
- `packages/sim`: the whole game, deterministic and transport-free. `World` is one run; `Room` is lobby + run + summary.
- `packages/server`: hosts many `Room`s over websockets and serves the built client.
- `packages/client`: `app.ts` wires `net`, `input`, `render`, `audio` and `ui`, which only meet through `contracts.ts`. Solo play runs `Room` in a Web Worker, with no server.
  Touch: `input/touchState.ts` is the pure logic, `ui/css/touch.css` the phone layout. Check UI changes at 568x320 too.

## Commands
- `npm run dev:all`: server on 7777 and client with hot reload on 5173.
- `npm run play`: builds the client and serves the whole game on 7777, as in production.
- `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run smoke`: what CI runs.
- `npm run simulate`: bots play full runs headlessly and print balance numbers. `--skill newcomer` plays like the first real players.
- `npm run insights`: the same questions asked of real players, from PostHog. Read it before changing balance.

## Rules
- Sim code never uses `Math.random`, dates or timers. Use `w.rng`. Same seed + same inputs = same run.
- Hurt things only through `damageEnemy` / `damagePlayer` in `combat.ts`.
- Descriptions in `content/` are promises. Change the text and the behaviour together; tests cover every node and mutation.
- Never let a snapshot alias live sim state across ticks.
- Hostile psi is magenta, and nothing friendly is.
- Respect the budgets in the GDD. New visuals join an instanced batch, not a new mesh per entity.
- No downloaded art or audio: meshes, icons, music and SFX are generated in code. Match `docs/art/`.
- Bump `PROTOCOL_VERSION` when messages or the codec change.
- `client/src/telemetry.ts` and `client/public/privacy.html` describe the same thing: change them together, and never send names, room codes or typed text.
- When a change is one players would notice while playing, add a line at the top of `client/src/ui/news.ts` in the same pull request. It is the "What's new" list on the title screen. Leave out internals, statistics, docs and small polish.
- Two spaces, single quotes, strict TypeScript.

## Deploying
Fly.io deploys `main` through its GitHub integration (`fly.toml`, `Dockerfile`). Rooms live in memory, so run exactly one machine.
