# Stardust Stampede - Game Design Document

> The night the meteor hit Hollow Creek Farm, the animals started to think. Then they started to push.

Stardust Stampede is a 1-4 player, top-down co-op action roguelike. You are a farm animal soaking up the
meteor's psi. The predators in the woods are soaking it up too. Cross the farm and the orchard wood to
the impact site, and shut the thing off before dawn. A full run lasts about 15 minutes.

## Pillars
1. **Every swing lands.** Hits have hitstop, knockback, flash, sound and a number. Controls respond on the same frame.
2. **Builds that break the game.** Class tree + random mutations should combine into something silly by minute 10.
3. **They are learning too.** Enemies visibly awaken as the night goes on. New behaviour, not just more HP.
4. **Send a link, play together.** Room codes, drop-in co-op, revives. Solo needs no server at all.
5. **Runs on a toaster.** 60 fps on integrated graphics; under 60 draw calls; no post-processing required.

## Run structure
`lobby -> stage 1 -> stage 2 -> stage 3 -> summary -> lobby`

- Each stage has three **meteor shards**. Stand near one to absorb it (enemies surge while you do). Each gives every living player a mutation draft.
- Absorbing all three, or the stage clock running out (4:00), wakes the **boss**.
- Killing the boss opens a **rift**. All living players step in to travel on. Stage 3's boss ends the run in victory.
- At 0 HP you are **downed** (25 s bleed-out); a teammate standing next to you revives you in 2.5 s. Solo players get one automatic Second Wind per run. Everyone down or dead = defeat. Dead players return at the next stage.

## Progression
- **In run, class tree**: every even level offers the next node of each of your three branches. Tier 5 is a capstone.
- **In run, mutations**: every odd level, shard and elite chest offers three random mutations by rarity. They stack.
- **Couch**: up to four people at one computer share a screen, on their own or in a room with friends elsewhere (four in all). One has the mouse
  and keyboard or a controller, one may have the arrow keys, everybody else a controller. The camera holds them all and leans out a little; its edge
  stops whoever walks away (`shared/src/couch.ts`). Each has a corner for their health. Drafts pause and fill the screen, a part of it each, where their corner is. No second wind: you
  have friends. With a friend elsewhere nothing pauses, so each hand waits in its owner's corner. Everyone's seat hangs on the first one's connection.
  Each guest's stardust and Silo are their own, saved in this browser under their name.
- **Together or free**: online friends start "All on one screen", which gives everyone the same view and the same edge, unless
  the host picks "Everyone roams free". Someone who lost their line holds nobody back.
- **Room for four**: a friend's effects are drawn fainter for every friend there is; shelter, revives and danger never are. On
  phones a friend is a face in a ring of health that grows when they need help, and only your own damage numbers show.
- The game pauses during a draft while everybody is at one computer, in an online room too. Otherwise cards sit by your health.
- In co-op three cards stack above the right thumb, and one press takes one: up, right, down, left to reroll (keys 1-3, F).
  Alone, three big cards stand side by side: left, up, right, down to reroll.
- The co-op lobby is four seats, one per player, the same for somebody beside you and somebody online.
- **Between runs**: stardust buys permanent ranks at the Silo. Winning unlocks harder Nights (1-5).

## Classes
| Species | Role | Primary | Secondary | Ultimate |
|---|---|---|---|---|
| Clementine the hen, **Oracle** | ranged caster | Psi Bolt | Gravity Egg | Skyfall |
| Bramble the frog, **Breaker** | melee bruiser with a spear | Skullcrack combo | Bullrush | Plague |
| Vesper the bat, **Shade** | mobile assassin | Mind Knives | Phase Dive | Colony |
| Marrow the snake, **Warden** | area control, support | Mind Slam | Bulwark Dome | Event Horizon |

Numbers and nodes live in `packages/shared/src/content/`. That data is the source of truth; the sim implements it.

## Threat and awakening
`threat` climbs with time, stage and Night. It sets spawn budget and the chance that a spawn is **awakened**
(glowing eyes, one extra power described in `enemies.ts`) or an **elite** (awakened + 1-2 affixes, drops a chest).

## Art direction: "Faceted dusk"
The source of truth is `docs/art/*.png`. Study all five images before making anything visible.
- **Form**: chunky low-poly, flat-shaded facets, no textures, no outlines, no smooth gradients. Big heads, tiny feet, grumpy brows. 250-600 triangles per creature. Slight hue and value jitter per facet gives the painted look.
- **Costume**: leather headbands, straps, scarves, bronze shoulder plates. Farm animals who found an adventure in the shed.
- **World is warm and muted under an indigo dusk**: ambient `#2b2a40`, warm low key light, ink `#14101f`, never pure black. Barn red `#8c3b33`, straw `#c79a4b`, moss `#4d6145`, bark `#4a3530`.
- **Psi is the only saturated light**, always as faceted gems, broken rings, flames and small square sparks. Oracle cyan `#4ff2e0`, Breaker ember `#ff7a3d`, Shade violet `#b26bff`, Warden lime `#c8f04a`. Each hero has a psi gem floating over their head, and your own stands in an unbroken ring so it is easy to find. Hostile psi is always magenta `#ff3d8b`; nothing friendly ever uses it.
- **Bright means now**: a telegraph is a crisp outline that only fills in as it lands. When more than a few overlap, those that cannot hit you go quiet: thinner in colour, with nothing moving. Ground that stays dangerous looks like what it is, never like a telegraph: skunk poison is a bilious bubbling puddle, a hawk's feather wall is bright orange and cream feathers stuck in dark torn earth, and fire burns on dark striped ground. Puddles that touch join into one. Danger far from the local hero is turned down, and friendly effects share the screen when a build fires many at once.
- **View**: real 3D, camera pitched about 55 degrees, narrow field of view, soft blob shadows.
- **Everything is built in code**: meshes are generated at boot, creatures are instanced rigs (one draw call per kind), animation is procedural. No downloaded assets.
- **UI**: indigo ink panels with chamfered (cut) corners, bronze trim, cream text `#f2e3c2`, gem-coloured accents.

## Music direction: "Cosmic bluegrass"
Plucked banjo, upright bass, brushed kit and fiddle drone, gradually invaded by theremin and analogue synth.
Farm = strings lead; Wood = half and half; Crater = the synths have won and the banjo is hanging on.
Layers follow combat intensity. Everything is synthesised in code and rendered to loops, so playback is nearly free.

## Budgets
| | Target |
|---|---|
| Frame | 60 fps on integrated GPU at 1080p, JS under 5 ms/frame |
| Draw calls | < 60 |
| Client bundle | < 300 kB gzip |
| Server tick | < 4 ms with 4 players and 150 enemies |
| Network | < 25 kB/s per client |
| Boot to title | < 3 s |
