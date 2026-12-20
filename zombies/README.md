# UNIT 7 — Recovered Footage

Bodycam-style voxel zombie survival, built with three.js. No build step.

Run it from this folder with any static server, for example:

    python3 -m http.server 8000

then open http://localhost:8000.

## Controls

| Key | Action |
|---|---|
| WASD / Shift | Move / run |
| Mouse / click | Aim / fire |
| R | Reload, or check ammunition |
| Q, 1, 2 | Swap weapon |
| V | Knife |
| E | Use or buy; hold at a window to board it up |
| F | Weapon light |
| Esc | Pause |

## How it plays

Endless rounds in a farmhouse at night. Zombies claw up out of the yard, tear the
boards off the windows and climb in. Hits and kills earn points, which pay for:

- clearing blocked doors to reach the rest of the house and the yard
- weapons hanging on the walls, and ammunition for them
- the evidence locker, which hands out a random weapon and moves after a few uses
- injector cabinets (perks), once the generator in the utility room is running

- a workbench in the hall that upgrades the weapon in hand (needs power)

Also in the mix:

- power-up drops: ammunition, one-shot kills, double points, rebuilt barricades, purge
- brutes from round 6, and every fifth round a pack of fast, charred stalkers in thick fog
- gunfire indoors: the flash lights the whole room and throws shadows up the walls, the camera clips and then drops into the dark, smoke hangs, dust falls from the ceiling, and the report slaps off the walls and leaves your ears dull
- red fuel cans around the yard that explode when shot, restocked every third round
- the generator fails at the start of every stalker round and has to be restarted
- internal resolution drops automatically if the frame rate cannot hold
- rain, lightning that silhouettes whatever is outside, and radio traffic as subtitles
- mouse sensitivity, volume and your best round are saved in the browser

Zombies are jointed voxel bodies with flesh and bone under the surface: bullets
carve holes, limbs come off, and a zombie that loses a leg keeps crawling.

## Code map

- `js/main.js` — renderer, HUD, main loop
- `js/game.js` — rounds, points, shooting, everything you can buy
- `js/player.js`, `js/weapons.js` — controller, weapon stats and voxel models
- `js/zombie.js`, `js/nav.js` — voxel zombies, damage, behaviour, pathfinding
- `js/world.js`, `js/props.js`, `js/voxel.js` — farmhouse, furniture, voxel mesher
- `js/fx.js`, `js/weather.js`, `js/bodycam.js`, `js/audio.js` — gore, rain and lightning, camera shader, synthesised sound
