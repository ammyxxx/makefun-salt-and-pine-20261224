# SALT & PINE — squall every 95s, beam fast-travel, 5 towers to relight

**The rule:** a squall front rolls in every 95 seconds and slows every
travel mode (the skiff most) — the HUD counts it down, so every route
is a timing decision. Lit towers join a beam network: press **T** to
ride the light between them for 30 stamina. Press **Q** to compare
routes by distance, time, risk and reward before you commit.

**Scale, up front:** 5 districts (towns) · 5 survey towers · 8 landmarks ·
24 salt crystals · 10 named NPCs · 10 wild animals · 2 vehicles (Bramble
the land-beast + the Mirror Lake skiff) · 37 houses · ~470 trees · one
2600×1700 continent. **World rules:** lit towers join a beam network —
press **T** at a lit tower to fast-travel the beam for 30 stamina; a
squall front rolls in every ~95 s and slows every travel mode (skiff
most); roads are faster than fields, snow and sand slow boots; every 6
crystals permanently upgrade stamina + stride. Event banners state the
rule they announce (beam network, squall front, crystal upgrade).

[![make.fun](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/ammyxxx/makefun-salt-and-pine-20261224/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/ammyxxx/makefun-salt-and-pine-20261224/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)

Bounty: [https://make.fun/bounty/best-open-world-game-20261224-0000](https://make.fun/bounty/best-open-world-game-20261224-0000)

The five survey towers have gone dark, and the continent has slipped off its
own map. You are the surveyor sent to light them again — on foot, on
Bramble the shaggy land-beast, or sailing the skiff from Mirror Lake dock.

![Riding the coast road toward Saltspire](screenshots/1-cover.jpg)

## The world

One hand-placed continent, 2600 × 1700, with five towns (Brinehaven,
Saltmere, Pine Hollow, Frostcamp, Dunecamp), five survey towers, eight
landmarks (a lighthouse, a windmill, a whalebone arch, a crystal cave,
Crown Peak…), a river with plank bridges, Mirror Lake, and roads that are
genuinely faster than cutting across fields. Five biomes, five identities
you can name from one frame: white salt flat and turquoise sea at
Brinehaven (shells, starfish, palms, whitewash and teal shutters),
golden flower meadow at Saltmere (blossom trees, wheat, flower boxes),
near-black pine floor at Pine Hollow (ferns, toadstools, log walls,
moss roofs), blue-white snowfield at Frostcamp (ice cracks, snow-loaded
pines, icicle eaves) and orange dunes at Dunecamp (ripples, cacti,
bones, adobe and turquoise doors). Ground texture, vegetation,
architecture, weather particles and light colour all change with the
region; snow and sand slow your boots, so choosing a route — road,
shore, river, open water — is the game. All ten townsfolk read by
trade: fisher with rod and sou'wester, hunter with bow, forager with
mushroom cap and basket, smiths with hammers and aprons, merchant in a
headscarf, guide with straw hat and scroll.

![The parchment map](screenshots/2-map.jpg)

## How to play

- **WASD / arrow keys** move, **Shift** sprints (stamina), **mouse click**
  sets a travel target, **wheel** zooms.
- **E** interacts: talk to townsfolk, light a tower, mount Bramble, board
  or leave the skiff, read road signs.
- **M** opens the parchment map; the corner minimap, compass and dashed
  route always point at the current objective.
- **T** rides the beam network: lit towers throw rotating survey beams
  and are joined by pulsing gold arcs — stand at a lit tower and press
  T to travel to the next one for 30 stamina. The network grows with
  every tower you light.
- Every 6 salt crystals upgrade you permanently (+25 stamina cap, +6%
  stride). A squall front rolls over the continent every ~95 seconds
  and slows every travel mode (the skiff most), so timing is a route
  choice too. Finishing earns a quantified survey score and grade.
- Speak with Elder Maren in Saltmere, light Brinewatch, Pinewatch,
  Saltspire, Frostwatch and Dunewatch in any order, then bring the finished
  map home. Twenty-four salt crystals and eight landmarks reward wandering.
- A full day cycle, biome weather (salt spray, forest spores, meadow
  petals, snow, sand), wandering
  townsfolk and animals, and synthesized WebAudio wind and chimes.
- A layered horizon: three parallax far layers (fog ridge, a seeded
  distant-tower chain whose beacons light as you relight the real
  towers, far treeline), pseudo-height shading (bright roofs and tower
  tops, dark east sides, contact shadows) and corner pine framing —
  presentation only, no collision change.

![Lighting Pinewatch](screenshots/3-quest.jpg)
![Sailing Mirror Lake](screenshots/4-vehicle.jpg)

## Run it

Static files, no build step, no network requests. Serve `game/` with any
static server, or:

```sh
node serve.ts        # http://localhost:8080
```

Deterministic screenshot scenes: `?shot=cover|map|quest|vehicle&seed=20261224`.

Hand-in (make.fun): `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
copies `game/` and `screenshots/` to the output and writes `dossier.json`
via the kit library in `vendor/makefun-game.ts`.

## Layout

`game/src/` is split by job: `world-gen` (continent data + terrain rules),
`terrain` (tile/road/river painting), `entities` (2.5D canvas art),
`player` (movement + interaction), `vehicle` (beast + skiff), `quests`
(the survey chain), `state` (one update loop), `render-world` /
`render-hud` / `minimap` (scene, HUD, charts), `input`, `audio`, `shots`.

MIT licensed. Original art, names and sounds; no external assets.
