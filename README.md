# Clanforge Kingdoms

An original low-poly 3D fantasy strategy game for the browser. Restore an ancient floating
kingdom: rebuild the **Citadel Core**, mine gold and aether, raise ramparts and defences, train
ten troop classes, and raid rival sky-holds for loot and victory crests.

Built with **Three.js + TypeScript + Vite**, no game engine and no UI framework.

---

## Original-IP notice

Clanforge Kingdoms is an original game. It shares only a high-level genre loop with commercial
base-building strategy games.

- Every 3D model is generated procedurally from Three.js primitives in this repository.
- Every sound effect and both music themes are synthesised at runtime with the Web Audio API.
- Every icon is an inline SVG path written in `src/ui/Icons.ts`.
- All names, lore, troop designs, building designs, UI, and numeric balancing are original.
- No artwork, audio, text, model, layout, or stat table was copied, traced, or derived from any
  existing commercial game.

---

## Feature list

**Village**
- Floating island with a buildable area that grows from 32x32 tiles at Citadel 1 to 40x40 at Citadel 5
- Orthographic isometric camera with smooth pan, pinch/wheel zoom, 90-degree rotation, focus and reset
- Grid-snapped placement with a translucent ghost, footprint tint, and a tick/cross marker
- Rampart drag placement with a live cost and per-tile validity preview
- Building relocation that keeps the original tile reserved until you confirm
- Construction and upgrade timers with scaffolding, builder reservation, and progress that survives reload
- 23 structure types plus 7 decorations, all with per-level visual tiers

**Economy and progression**
- Gold, Aether, Builders and Crest Tokens (earned by play only - there are no purchases)
- Producers fill an internal store and stop when full; tap to bank the contents
- Storage caps from the Citadel plus Gold Vaults and Aether Reservoirs
- Citadel levels 1-5, each changing the Core's silhouette and unlocking buildings, troops and enemy holds
- Offline progress capped at 8 hours with a "While you were away" summary
- 40 quests across 5 chapters, plus kingdom XP and levels

**Army**
- Ten troop classes with distinct silhouettes, roles, target preferences and specials
- Shared training queue fed by every Training Hall, with partial-refund cancellation
- Research Sanctum troop upgrades with a before/after stat comparison
- Clan Hall reinforcement squad at Citadel 5

**Raids**
- 15 hand-authored enemy villages, three per Citadel tier, in Easy / Balanced / Hard flavours
- Scout an enemy before committing your army
- Deterministic fixed-step battle simulation at 30 Hz with render interpolation
- A* navigation where ramparts are expensive but traversable, so troops break through instead of dithering
- Six defence types with correct ground/air filters, five hidden trap types, staged damage and collapse
- Progressive loot, victory crests, and a full raid report

**Presentation and platform**
- Procedural low-poly models, pooled particles, floating combat numbers, contact shadows
- Synthesised audio with separate music / SFX / UI channels
- Touch-first controls with on-screen camera buttons as a dependable alternative to gestures
- Quality presets (auto / low / medium / high), accessibility settings, and localisation-ready strings
- IndexedDB saves with a localStorage fallback, backups, migrations and corruption recovery

---

## Stack

| Concern | Choice |
| --- | --- |
| Rendering | Three.js (`OrthographicMesh` isometric setup, `MeshLambertMaterial` + vertex colours) |
| Language | TypeScript, `strict` mode |
| Bundler | Vite |
| Simulation | Hand-written deterministic fixed-step systems |
| Physics/spatial | Custom tile grid + A* and a spatial hash (see "Known limitations" re: Rapier) |
| UI | DOM + CSS overlays, no framework |
| Audio | Web Audio API, fully synthesised |
| Persistence | IndexedDB, falling back to localStorage, then memory |
| Unit tests | Vitest |
| Browser tests | Playwright |

---

## Installation and commands

```bash
npm install          # install dependencies

npm run dev          # development server on http://127.0.0.1:5173
npm run build        # typecheck, then production build into dist/
npm run preview      # serve the production build on http://127.0.0.1:4173

npm run typecheck    # tsc --noEmit
npm run test         # Vitest: simulation, content and save suites
npm run test:browser # Playwright browser flows (builds and previews automatically)
npm run screenshots  # capture the screenshot review set into screenshots/
npm run test:all     # typecheck + unit tests + browser tests
```

Playwright needs a browser once:

```bash
npx playwright install chromium
```

### Useful URL flags

| Flag | Effect |
| --- | --- |
| `?debug=1` | Enables the development panel and test hooks in a production build |
| `?speed=200` | Multiplies timer speed by 200 so hour-long upgrades resolve instantly |

Press `` ` `` (backtick) to toggle the debug panel when it is enabled.

---

## Controls

### Desktop

| Input | Action |
| --- | --- |
| Drag any mouse button | Pan the island |
| Mouse wheel | Zoom |
| `Q` / `E` | Rotate 90 degrees |
| `R` | Reset the camera |
| `W A S D` / arrow keys | Pan |
| Click | Select a building, or deploy the selected troop in battle |
| `Enter` | Confirm a placement |
| `Escape` | Close the topmost panel, cancel a placement, or open the menu |

### Mobile and tablet

| Input | Action |
| --- | --- |
| One-finger drag | Pan |
| Pinch | Zoom |
| Two-finger twist | Rotate |
| Tap | Select a building, or deploy a troop |
| Long press | Open building details |
| On-screen cluster | Rotate left/right, zoom in/out, reset - always available |

Landscape is recommended for raids. Portrait shows an advisory banner but stays fully playable.
All interactive targets are at least 44x44 CSS pixels, and safe-area insets are respected.

---

## Save data

Saves live in this browser only - nothing is uploaded.

- Primary: IndexedDB database `clanforge`, object store `saves`, key `clanforge.save.v1`
- Backup: the previous value is kept at `clanforge.save.backup.v1` before every write
- Fallback: `localStorage` under the same keys if IndexedDB is unavailable
- Settings: `localStorage` key `clanforge.settings.v1`

Autosave runs after meaningful actions (debounced), every 20 seconds in the village, on tab hide,
and before unload.

**To reset:** Menu -> Settings -> Save Data -> Reset Kingdom. Export and import are on the same tab.
A corrupt primary save is automatically recovered from the backup; if both fail you are offered a
reset rather than being dropped into a broken state.

---

## Architecture

Three.js objects are never the source of truth. The simulation owns all state; rendering observes it.

```
src/
  app/          GameApp (root + UIHost implementation), GameStateMachine, GameClock, Settings
  content/      All balancing data: buildings, troops, projectiles, spells, quests,
                citadelProgression, economy, enemyBases (text DSL), localisation, validateContent
  simulation/   WorldState + village systems (Economy, Construction, Training, Research,
                Progression, Quests, Tutorial, Army, Reward) and the battle side
                (BattleSimulation, NavigationSystem, CombatSystem, VictorySystem)
  render/       RendererApp, SceneManager, CameraController, EnvironmentRenderer,
                VillageRenderer, BattleRenderer, BuildingModelFactory, TroopModelFactory,
                MeshBuilder, MaterialFactory, InstancedBatch, ParticleManager, FloatingTextManager
  input/        InputManager (pointer, touch, wheel, keyboard; context-aware)
  ui/           UIManager, HUD, BattleHUD, Panel base, panels/, Overlays, dom helpers, Icons, styles/
  save/         SaveManager, SaveSchema, SaveMigrations, stores (IndexedDB / localStorage / memory)
  audio/        AudioManager (synthesised SFX and music)
  diagnostics/  DebugPanel and performance readout
  utils/        math, grid, format, pooling, time, ids, assert
tests/
  content/  simulation/  save/     Vitest
  browser/                         Playwright flows + screenshot review
```

Key rules the code follows:

1. **Simulation owns** health, levels, timers, resources, army, battle state and everything saved.
2. **Rendering observes** simulation state and the event bus, and never alters economy or combat.
3. **UI dispatches commands** through the `UIHost` interface (`src/ui/UIHost.ts`); it never mutates
   world state directly. Opening a modal switches the input context so camera gestures stop.
4. **Content is data.** Systems read records; balancing numbers never live in class files.
5. **Saving serialises simulation data only** - no meshes, materials, DOM nodes or physics handles.

### Content data structure

Every building and troop is a data record validated at startup by `collectContentIssues()`; the
game refuses to boot on an inconsistent table and the unit tests fail the build. Level tables are
generated from named curves so cost, health, duration and XP stay monotonic by construction.

Enemy villages are hand-authored in a small text DSL (`src/content/enemyBases.ts`):

```
citadel 24,24
wallbox 23,23>28,28        # rectangle perimeter of ramparts
wallrun 18,13>33,13        # straight line of ramparts
cannon 19,24 L8            # explicit level
goldmine 8,14              # base default level
```

The compiler validates every placement: in-bounds, no overlap, and no content that the base's own
Citadel level could not have built.

### Asset conventions

The game ships no binary assets. If you add GLB/glTF models later, the intended conventions are:
metres, Y up, +Z forward, origin at the ground-contact centre, and clips named `Idle`, `Walk`,
`Attack`, `Hit`, `Death`. `BuildingModelFactory` and `TroopModelFactory` are the swap-in points and
already provide a styled procedural fallback for every entity.

### Performance modes

| Mode | Shadows | Particle budget | Device pixel ratio cap |
| --- | --- | --- | --- |
| Low | off | 70 | 1.0 |
| Medium | 1024 map | 180 | 1.5 |
| High | 2048 map | 340 | 2.0 |

`auto` picks a preset from CPU cores, memory and pointer type. Ramparts are drawn with
`InstancedMesh`, each building and troop is merged into one or two draw calls, particles and
projectiles are pooled, and raid scenes dispose their GPU resources when you return home.

---

## Testing

- **69 unit tests** across content validation, village systems, battle systems and save handling
- **12 Playwright flows** run at four viewports: 1440x900, 1366x768, 412x915 (phone, touch) and
  1280x800 (tablet, touch)
- **26 review screenshots** in `screenshots/`, covering the main menu, Citadel 1 and Citadel 5
  villages, valid/invalid placement, training, research, quests, raid map, enemy scouting, early and
  large battles, both result screens, settings, low-quality mode, mobile landscape home and battle,
  and portrait layout

Determinism is covered explicitly: the same seed plus the same deployment commands reproduces a
battle exactly, and the outcome is equivalent at 30 fps, 60 fps and a jittering frame rate.

---

## Known limitations

- **Rapier is not used.** It is declared as a dependency, but gameplay uses a deterministic tile
  grid, A* and a spatial hash instead. A 2 MB WASM physics engine would have made the battle
  simulation non-deterministic (and therefore untestable) for no gameplay benefit on a tile grid.
  Rapier remains available for a future debris/ragdoll layer in the render tier only.
- **Spells are minimal.** Rally Sigil and Mending Rain exist and work, but there is no dedicated
  brewing UI yet - the Spell Forge grants capacity and spells appear in the battle bar when stocked.
- **Army capacity is camp-derived.** Total housing is the sum of your Army Camps, so the practical
  ceiling per tier lands near the design targets (20 / ~56 / ~72 / ~132 / ~156) rather than exactly on
  them.
- **No procedural enemy variants.** All 15 bases are curated; a generator was left out deliberately
  so layouts stay readable.
- **Clan Hall reinforcements are auto-selected** (largest troops that fit) rather than hand-picked.
- Playwright runs against SwiftShader in CI, so frame rates there are not representative of real GPUs.

---

## Credits and licences

Design, code, procedural models, synthesised audio, icons and balancing: created for this project.

Third-party runtime dependencies:

- [Three.js](https://threejs.org/) - MIT
- [Rapier](https://rapier.rs/) (declared, see limitations) - Apache-2.0
- Vite, TypeScript, Vitest, Playwright - development only, MIT / Apache-2.0

No third-party art, audio, fonts or text is bundled. The UI uses the system font stack.
