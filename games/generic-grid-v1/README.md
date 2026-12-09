# Generic Grid v1 model

Shared, versioned starter code, not a saved game or an Astraeum template.
`src/project.js` owns the independent primitive catalog, document validation,
placement geometry, renderer and runtime-map derivation.
`src/runtime.js` adapts that document to the installed public
`@multiplayer-game/local-preview` and `@multiplayer-game/theme-sdk` exports.
It implements radius-8 player movement (4 pixels per fixed tick),
bounded by the map and placed blockers, plus opt-in local Heat Fields/health.
No Tower artwork,
lighting, autotiling, collision exceptions, enemies or other gameplay is used.

New Game allocates a different stable project ID and map ID, writes its
identity/author/model/adapter metadata and a runtime re-export under
`games/<project-id>/`, and inserts the design in SQLite. The starter has a
blank background and two distinct player starts because the installed public
map contract requires two. New games and blank levels use a fixed 2048 x 2048
world. Existing saved maps retain their own validated dimensions.
Gameplay camera zoom is saved with each level, defaults to 1.0, and remains
independent of the editor viewport.
The map is not written into the generated directory: SQLite is authoritative.
Imported PNG/GIF assets are stored under the saved project's `assets/` directory;
the shared starter code retains the built-in primitive catalog.

Optional root-document `playerSprites` assignments select any imported PNG
for `idle` (regardless of category) and imported Character GIF for `walk`.
Selecting Idle preserves the existing Walk assignment and import category.
The existing `playerSprites` pair belongs to Player 1. Optional `player2Sprites`
is a separate `{ idle, walk }` pair; absent/null means inherit Player 1.
Asset IDs can be shared. The editor's Player selector previews the matching
`generic-player` / `generic-player-2` start in standalone and connected Play,
without persisting the preview selection or adding a second controlled actor.
The shared player renderer draws
Idle on canvas and Walk as an animated DOM image; actual movement controls
playback, right-facing movement mirrors it, and stopping restores Idle.
Idle uses the same horizontal facing as Walk: right stays mirrored after
stopping, left stays unmirrored, and vertical-only input retains that direction.
Single-section and connected Studio Play share this renderer. Assignments are
local Studio features, not an Engine multiplayer/skin contract.

Opt-in `movementMode: "side-view"` adds fixed-tick gravity and Space-triggered
boosts using the public circle geometry service. Missing/`"top-down"` preserves
the original two-axis movement. `jumpsPerAirtime` is 1-100 or `"unlimited"`
(default 1); real downward collision resets the count, ceilings do not.
`src/side-view.js` is shared by standalone and connected preview: gravity
0.35 px/tick squared, additive upward impulse at least 5 px/tick, rise/fall capped at
12 px/tick at the public 30 Hz rate. Horizontal speed remains 4 px/tick.
Per-player artwork can add optional `flap` (Character GIF or null) and
`airIdle` (any imported PNG or null, regardless of category) without
changing old `{ idle, walk }` documents. Accepted presses increment a snapshot
serial and tick; `flap-animation.js` strips the GIF loop extension in a
temporary playback Blob, preserves frame bytes/delays, and the renderer
plays one cycle, revoking the URL on completion/Stop. Simulation `flapUntilTick`
locks boosts for the selected GIF's full duration plus one presentation tick;
presses outside a playing clip while locked are discarded at input receipt,
including the last locked tick. Multiple inputs before a tick coalesce to one.
During actual playback, skins tag the intent `duringWingbeat: true`; valid
in-cycle inputs immediately apply the level's **Bump on Jump** lift, subject to
airtime limits and the rise cap, without changing the existing cooldown.
Optional root `bumpOnJump` is an integer 20-100, default 50; lift is
`5 + (percent - 20) * 5 / 80` (5 / 6.875 / 10 units at 20 / 50 / 100%).
Initial takeoff and artwork inheritance are unchanged. Both skins send held
movement on key transitions and immediately before each flap, independently
of render timing, keeping Left/Right movement diagonal through boosts.
`wingbeatCount`/`wingbeatTick` are separate from accepted lift counts; these
presses cannot restart, interrupt or queue a visual cycle.
The renderer waits for wall-clock playback (including image loading)
before changing pose. Even landing cannot
truncate a wingbeat. Steering is independent and remains responsive.
For long cycles the impulse is `max(5, 0.35 * (cycleTicks + 3))`, preserving
gravity/speed caps while allowing full 19-tick Joust wingbeats to sustain flight.
No assigned GIF means no clip lock and the original 5 px/tick impulse.
Keyboard Only uses Space; Keyboard + Mouse uses right pointer presses and
suppresses context menus only on the side-view Play canvas. Held/repeat input
does not flap. The selected local mode is passed to both skins and updates live
through Studio's existing mode-change event, clearing held input; top-down is unchanged.
Source files stay unchanged. `studio:side-view:test` checks real public
runtime platform landings, budgets, cadence and unchanged top-down controls.
In side-view the shared renderer prioritizes a complete wingbeat, then
`airIdle ?? idle`, regardless of horizontal movement; landing restores Idle/Walk.
Walking off a ledge shows Air Idle on the first airborne frame unless finishing
an accepted wingbeat. Both static
poses retain horizontal facing. Player 2 inherits the complete artwork set
when `player2Sprites` is absent/null. Optional fields remain absent on legacy
saves unless edited; recursive asset-reference checks also protect Air Idle.
`studio:gif-assets:test` covers validation, per-player persistence/deletion and
renderer precedence/fallback; `studio:gif-assets:smoke` covers native browser
flap/soar/land, ledge transitions and save/reopen in both Play paths.

`src/package-adapter.js` exports a saved, single-level/single-section Generic
Grid design through Studio's Export Game ZIP workflow. The selected kit 0.6.0
contains game-package SDK 0.4.0; the package uses Engine's registered
`generic-grid@1.0.0` module/adapter and `generic-grid-skin@1.0.0` skin.
Placed PNGs keep their saved image bytes, sizes and attribution; built-in
shapes become generated PNGs with Studio provenance. Collision boxes and
playable-boundary blockers keep their object-linked rectangle collisions but
render with zero opacity; Solid blocks retain their visible artwork and
collisions. Other active levels or
sections are rejected rather than ignored. Export does not deploy the game.
Idle/Walk assignments and placed GIF artwork are also rejected explicitly:
the selected public Engine package/skin does not implement that playback.
Jump / Flap, Air Idle assignments and side-view mode are likewise local-only and rejected.

PNG placements retain their stock `collision` and optional identified
`attachedColliders`. Studio's Edit Colliders changes one box without changing
the artwork/default or other boxes; artwork movement/resizing carries all
attached boxes. Standalone Collision boxes draw and hit-test their actual
rectangle, expose handles on selection, and remain independent. Both Play
paths use exact local rectangle geometry for imported and standalone boxes;
the public package exporter still rejects unrepresentable dimensions.

## Local Heat Fields and health

The [Studio Heat Field guide](../../studio/README.md#generic-grid-heat-fields)
has click paths for lava-heated platforms and PNG/GIF explosions.
`src/heat.js` owns Generic settings validation, static health targets,
feet-contact adaptation, per-placement damage deduplication, tint and HP UI.
Reusable pixel/time primitives and browser decoding live in
`studio/extensions/heat-field.js` and `heat-artwork.js`. Both single and
connected modules consume public `step(dtSeconds, tick)` after movement;
heat never enters the blocking map/geometry.

Optional placement fields are `heatBackground: true`,
`heatReceiver: { background: { mapId, objectId } | null, peakDamagePerSecond }`,
`heatField: { sourceAssetId, peakDamagePerSecond }`, and `health: { maxHp }`.
Attached fields reference their own artwork; the built-in
`generic-heat-field` placement chooses imported source artwork, has no
collision and supports independent 1-2048 pixel `size`. Background receivers
require a solid PNG for Play, not for temporarily saving a draft. A missing
source/background fails Play visibly. Normal history/Save retains settings;
single-section level duplication retargets internal background references.
Old placements remain unchanged without reimporting.

Damage is the strongest intersecting warm pixel per source/target, not
damage per collider, integrated over simulation-time frame boundaries.
Different sources stack; a source cannot damage its own placement. Both
configured modes on one placement use the larger damage, not two hits.
Health-enabled placed objects use their boxes (or artwork bounds without
solidity), and their bottom-center contact points can receive platform heat.
They remain static objects, not new AI actors. Players use their radius-8
body for area heat and grounded feet for platform heat.

PNG pixels and composited GIF frames are decoded before Play. The simulation
and renderer share frame selection/delays/loop count; each Play starts at
time zero. Original media bytes/credits are preserved. Player GIF playback
is unchanged. GIF decoding requires browser `ImageDecoder`; limits and the
warm-color/alpha mapping are documented in the Studio guide.
Static target HP clamps at zero without removal. Player zero HP instead uses
the lives/death/respawn policy below. Only maximum HP/settings are saved;
Play HP resets.

`studio:heat:test` covers schema, color/alpha, dt invariance, contact/takeoff,
overlap deduplication, static targets, signed origins/seam heat and export
refusal. `studio:heat:smoke` uses the real editor, native Chrome, disposable
SQLite/assets and both Play paths. These are local experiments on kit
0.6.0 / Theme SDK 0.3.0, Engine revision
`0a721fbe79d9fce52ef4261314b8b835d17c6d45`, not server multiplayer or an
Engine module promotion. Engine ZIP export explicitly rejects heat/health.

## Starting lives and safe respawn

Optional level-root `playerLives` and `player2Lives` each store
`{ count: positiveSafeInteger, infinite: boolean }`; absent means
`{ count: 3, infinite: false }` independently, with no artwork inheritance.
The editor's existing selected-player control chooses which setting is
edited. Infinite retains the finite count through toggles and Save/reopen.
Normal document history/persistence includes these fields even for an
archived root; current run counters never enter the saved design.

`src/lives.js` is the game-owned lifecycle shared by both runtime paths,
after heat damage. Initial state includes full HP and `livesRemaining`
(a count or `"infinite"`). Each zero-HP death deducts once; zero remaining
sets `gameOver` and stops movement/input/damage for that player. Otherwise
respawn uses full HP, zero vertical velocity, a reset flap budget/cooldown,
and a death serial that cancels old renderer clips.

Ledges are top faces of solid imported PNG stock/attached colliders wide
enough for the radius-8 body. Like the supplied flight preview, selection
tests the nearest supported point, center and endpoints, rejecting occupied
body space and hot candidates; unlike copying its approximate color rule,
it reuses actual Studio area/contact damage for the next tick. Candidates
must satisfy public world/custom-boundary geometry (or panorama bounds).
Squared distance includes shortest periodic X distance and all connected
sections, including signed origins. No safe ledge falls back to the
selected player's authored start. Standalone collision boxes, decorative
PNGs and bottom bounds are not new rock ledges. Restart creates a new run.

The shared HUD shows lives (including `∞`) without requiring heat authoring.
`studio:player-lives:test` checks lifecycle/geometry in both Play paths;
`studio:player-lives:smoke` covers native controls, Save/reopen, independent
Player 2, 1/3/Infinite, restart and full-health safe respawn in disposable
browser storage. The package adapter refuses authored lives settings: this
is not an Engine registered-game/server life contract.

## Height-fitted scrolling panorama

Optional placement `scrollingBackground: true` selects one imported PNG/GIF
in one active section. `src/scrolling-background.js` fits source width/height
to the document height; the proportional width is the complete playable
period, independent of the original section width. The camera fits the
viewport height and keeps the player horizontally centered across the periodic
seam. Whole-scene copies fill the visible neighboring periods, including props,
heat tint and static HP bars. Horizontal movement wraps modulo the full width in either direction,
preserving overshoot, vertical motion and flight state. No input-driven
texture offset or screen-edge pinning remains. Neutral movement holds the
camera while decoded GIF simulation time continues.

Public maps/entities remain section-bounded in kit 0.6.0. The optional
panorama owns its actor store and periodic movement, reusing the game's exact
circle/rectangle mover and authored colliders, including seam-neighbor
copies. Non-panorama Play continues using the public entity/geometry services
unchanged. No installed Engine code, oversized public map, saved design
dimensions or user data is modified. Custom playable boundaries and multiple
active sections/backgrounds are refused visibly rather than ignored.

`heat.js` samples panorama contact/tint and attached area heat in those same
world coordinates. Area sampling includes both ends of a straddling body.
Authoring and Play use the same projected span from `studio/world-coordinates.js`.
The design retains its base dimensions. Props, starts and colliders can occupy
any panel in one section. In panorama mode the SDK receives valid local start
slots and the game resolves the corresponding world positions by placement ID.
The panorama mover owns all actual blockers, including ordinary solid blocks.
The editor previews a frozen frame and samples its heat in world coordinates.
The shared decoder permits up to 32 million decoded pixels for a panorama,
within the unchanged 32-million per-level budget; other heat sources retain
their 16-million per-source limit.

`studio:heat:test` covers height-fit width/camera, rectangular levels, signed
origins, full traversals, bidirectional airborne seams, periodic collision,
nonzero area heat across both ends, stopped time and export refusal in both
runtime paths. `studio:scrolling-background:smoke` is the disposable Chrome
check; its seed/project/GIF environment variables are documented in the
[developer guide](../../studio/docs/DEVELOPMENT.md#scrolling-panorama-verification).
This is uncommitted local work on the same kit/revision above, not Engine
promotion or multiplayer acceptance.
