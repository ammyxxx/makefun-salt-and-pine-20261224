# SALT & PINE — squall every 95s, beam fast-travel, 5 towers to relight

**The rule:** a squall front rolls in every 95 seconds and slows every
travel mode (the skiff most) — the HUD counts it down, so every route
is a timing decision. Lit towers join a beam network: press **T** to
ride the light between them for 30 stamina. Press **Q** to compare
routes by distance, time, risk and reward before you commit.

**Scale, up front:** 5 districts (towns) · 5 survey towers · 16 landmarks ·
48 salt crystals · 20 named NPCs · 20 wild animals · 2 vehicles (Bramble
the land-beast + the Mirror Lake skiff) · 59 houses · ~2000 trees · one
5200×3400 continent. **World rules:** lit towers join a beam network —
press **T** at a lit tower to fast-travel the beam for 30 stamina; a
squall front rolls in every ~95 s and slows every travel mode (skiff
most); you travel the roads — town plazas and tower grounds are open,
the scenery on both sides is for looking at; every 6 crystals
permanently upgrade stamina + stride. Event banners state the rule
they announce (beam network, squall front, crystal upgrade).

[![make.fun](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/ammyxxx/makefun-salt-and-pine-20261224/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/ammyxxx/makefun-salt-and-pine-20261224/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)

Bounty: [https://make.fun/bounty/best-open-world-game-20261224-0000](https://make.fun/bounty/best-open-world-game-20261224-0000)

The five survey towers have gone dark, and the continent has slipped off its
own map. You are the surveyor sent to light them again — on foot, on
Bramble the shaggy land-beast, or sailing the skiff from Mirror Lake dock.

![Riding the coast road toward Saltspire](screenshots/1-cover.jpg)

## The world

One hand-placed continent, 5200 × 3400, with five towns (Brinehaven,
Saltmere, Pine Hollow, Frostcamp, Dunecamp) pulled far apart with real
wilderness between them, five survey towers, sixteen landmarks (two
lighthouses, windmills, a whalebone arch, crystal caves, Crown Peak…),
two rivers with plank bridges, Mirror Lake and Reed Pond, and eleven
lamp-lit roads. It is a true 3D world — hand-written low-poly
geometry, perspective projection, a heightfield continent with real
horizon, dusk sun and fog, no engine and no external assets. The
third-person camera rides behind the surveyor and turns with **Z/X**
or a mouse drag so you can look left and right as you travel. Five biomes, five identities
you can name from one frame: white salt flat and turquoise sea at
Brinehaven (shells, starfish, palms, whitewash and teal shutters),
golden flower meadow at Saltmere (blossom trees, wheat, flower boxes),
near-black pine floor at Pine Hollow (ferns, toadstools, log walls,
moss roofs), blue-white snowfield at Frostcamp (ice cracks, snow-loaded
pines, icicle eaves) and orange dunes at Dunecamp (ripples, cacti,
bones, adobe and turquoise doors). Ground texture, vegetation,
architecture, weather particles and light colour all change with the
region; snow and sand slow your boots, so choosing a route — which
road, which bridge, road or beam or open water — is the game. All
twenty townsfolk read by
trade: fisher with rod and sou'wester, hunter with bow, forager with
mushroom cap and basket, smiths with hammers and aprons, merchant in a
headscarf, guide with straw hat and scroll.

![The parchment map](screenshots/2-map.jpg)

## How to play

- **WASD / arrow keys** move (screen-relative), **Shift** sprints
  (stamina), **mouse click** sets a travel target, **wheel** zooms.
- **Z/X**, **,/.** or **mouse-drag** turns the camera to look left and
  right along the road; **C** faces north again. The compass and the
  minimap view wedge turn with you. You stay on the roads, town plazas
  and tower grounds — the fields, forests and dunes beside the road are
  scenery, not walkable ground.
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
  map home. Forty-eight roadside salt crystals and sixteen landmarks
  reward the long roads.
- A full day cycle, biome weather (salt spray, forest spores, meadow
  petals, snow, sand), wandering
  townsfolk and animals, and synthesized WebAudio wind and chimes.
- True 3D presentation at one honest scale (24 units = 1 m: surveyor
  1.7 m, ordinary pines 4 m, big trees 7 m, houses 5 m to the roof
  ridge, towers 22 m, Bramble 1.45 m at the shoulder): jittered
  non-uniform triangle terrain and water, prism-roof houses, lofted
  beast, cylinder towers with light pillars, a third-person camera
  that lifts over and fades foreground roofs, per-face sun lighting,
  distance fog and a dusk sky — same renderer in the browser and in
  the screenshots, gameplay untouched.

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
`terrain` (tile/road/river painting), `entities` (labels), `render-world` (the 3D renderer),
`player` (movement + interaction), `vehicle` (beast + skiff), `quests`
(the survey chain), `state` (one update loop), `render-world` /
`render-hud` / `minimap` (scene, HUD, charts), `input`, `audio`, `shots`.

MIT licensed. Original art, names and sounds; no external assets.
