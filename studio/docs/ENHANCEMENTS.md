# Enhancement register

Track reusable Studio prototypes, game-specific capabilities, and public API
gaps here. Keep independent game-specific and reusable work in separate
changes. Add evidence and focused test commands; a listed test is not a claim
that it has passed.

Statuses: **game-specific** (intentionally stays in one game), **Engine
candidate** (local reusable prototype, not public), **promoted** (shipped in a
versioned Engine kit), **migrated** (affected games explicitly use the shipped
API and the prototype was retired after behavior checks).

The progression, pickups/chests (including cached opened-chest rendering) and
Inspector work originally marked **uncommitted** in the historical rows below
is now in Studio commit `10cc7d5e8b15108338196483efcc4ea56a4e7eac`.
Those rows retain the Engine revision that originally supplied the API;
the earlier 0.4.0 baseline was verified separately in the
[developer handoff](DEVELOPER-HANDOFF-2026-11-18.md).

| Feature | API gap / available capability | Implementation path | Focused tests | Kit dependency | Status | Studio commit | Engine commit/revision |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Astraeum tilemap-to-runtime collision adapter | Public `MapDefinition` validation and runtime geometry exist; no first-class Wang/tilemap renderer or Astraeum wall-face adapter. | `games/astraeum-tower/src/tilemap-adapter.js`, `src/design-render.js` | `npm run astraeum:smoke` | Kit 0.2.0; theme SDK 0.1.0; Engine revision `2717a9bc86c2b8db0865a2e37cffa609b0f8a208` | Engine candidate | `3cd3699` | `2717a9bc86c2b8db0865a2e37cffa609b0f8a208` |
| Astraeum combat and input | Public module, movement and geometry contracts support game modules; Tower-specific dodge, stamina, weapons and slime encounter remain game-owned. | `games/astraeum-tower/src/game.js`, `src/skin.js` | `npm run astraeum:combat:test`; `npm run studio:smoke` | Kit 0.2.0; theme SDK 0.1.0; Engine revision `2717a9bc86c2b8db0865a2e37cffa609b0f8a208` | game-specific | `44798ab` | `2717a9bc86c2b8db0865a2e37cffa609b0f8a208` |
| Astraeum authored level progression | Public world creation, snapshots, input and disposal support complete-level host replacement; no private runtime access or missing API. Studio resolves current-game destinations; the existing combat module owns the all-slimes gate. | Tower `src/game.js`, `src/project.js`, `src/skin.js`; `studio/src/main.js`, `studio/extensions/connected-play.js` | `npm run astraeum:progression:test`; `studio:apply:test`; `studio:connected-play:test`; `studio:persistence:test` | Kit 0.3.0; public packages 0.1.0 | game-specific | uncommitted | `dca3ffc4561c14e0e83968afceabf0e85cddc565` |
| Astraeum pickups and chest loot | Public game-module input/snapshot and connected-world APIs support the game-owned interaction ledger; no Engine API gap. Original props have no break/drops contract and remain decorative. | Tower `src/catalog.js`, `src/project.js`, `src/game.js`, `src/skin.js`; `studio/extensions/connected-play.js`, `studio/src/main.js`; Inspector in `studio/index.html` | `npm run astraeum:interactions:test`; `npm run studio:apply:test` | Kit 0.3.0; public packages 0.1.0 | game-specific | uncommitted | `dca3ffc4561c14e0e83968afceabf0e85cddc565` |
| Astraeum Inspector behavior discovery | Exit authoring is supported on canonical stairs; Normal/Treasure is the supported chest property. Per-object HP, stamina, damage, speed, weapons and AI remain fixed without a Tower schema/runtime contract. Generated doors and imported artwork have no interaction authoring. No new Engine API gap identified. | `studio/index.html`, `studio/src/main.js`; Tower `src/design-render.js` shared door bounds; detailed capability policy in `DEVELOPMENT.md` | `npm run studio:apply:test`: registered Inspector events and Play/Stop with disposable SQLite and substituted browser/HTTP I/O, not native visual acceptance | Kit 0.3.0; unchanged | game-specific | uncommitted | `dca3ffc4561c14e0e83968afceabf0e85cddc565` |
| Astraeum world lighting | Public Canvas and skin view/anchor boundaries exist; no public Engine world-lighting renderer or Tower lighting settings. | `games/astraeum-tower/src/lighting/world-lighting.js`, `src/lighting/tower-lighting.js`, `src/skin.js` | `npm run astraeum:smoke` | Kit 0.2.0; theme SDK 0.1.0; Engine revision `2717a9bc86c2b8db0865a2e37cffa609b0f8a208` | Engine candidate | `9cc5489` | `2717a9bc86c2b8db0865a2e37cffa609b0f8a208` |
| Astraeum authored ambient brightness | Kit 0.6.0 supports campaign lighting; Studio stores brightness on the level root and passes it to the existing Tower skin and campaign export. | `studio/src/main.js`, Tower `src/project.js`, `src/skin.js`, `src/package-adapter.js` | `npm run studio:apply:test` (disposable editor/API, mounted skin and ZIP; not native-browser or server acceptance) | Kit 0.6.0; Theme SDK 0.3.0 | game-specific | `e944b88`; root-ownership follow-up in Git history | `0a721fbe79d9fce52ef4261314b8b835d17c6d45` |
| Studio playable boundaries | Public rectangle collisions enforce rasterized polygon/grid cells; connected worlds retain section union, gaps and outer edges. | `studio/playable-boundaries.js`, `studio/extensions/connected-play.js`, both game `src/project.js` adapters | `npm run studio:boundaries:test`; `npm run studio:connected-play:test` | Kit 0.3.0; theme SDK 0.1.0 | Engine candidate | this change | `dca3ffc4561c14e0e83968afceabf0e85cddc565` |
| Connected-section public world API | Validated `world` option, signed origins, qualified/resolved starts and continuous union geometry now ship publicly; no oversized maps or geometry replacement workaround. | Generic movement preview and Astraeum Tower combat integration in `studio/extensions/connected-play.js` and main-editor Play; legacy single-section paths retained | `npm run studio:connected-play:test`; `npm run studio:apply:test`; `npm run studio:runtime-sections:test`; browser attempt blocked at startup | Kit 0.3.0; public packages 0.1.0 | migrated | this change | `dca3ffc4561c14e0e83968afceabf0e85cddc565` |

For new rows, record the exact Engine revision that supplied the public API,
not an assumed Engine repository commit. This checkout has no Engine source
history. Update status and commit references only after the work is actually
reviewed, versioned, migrated, or committed.

## Local Generic Grid Heat Field experiment

**Status:** Engine candidate for the reusable pixel/time/decoding contract;
Generic settings, health policy, contact adaptation and tint remain game-owned.
Public `GameModuleInstance.step(dtSeconds, tick)`, entities/snapshots and
Canvas skins are reused; the selected registered Engine package adapter does
not implement pixel heat or Generic health. No installed kit/private Engine
code is modified.

Owners: `studio/extensions/heat-field.js` (color, point/shape sampling,
simulation-time frames/integration), `heat-artwork.js` (bounded PNG and
composited GIF decoding), Generic `src/heat.js` (validated per-placement
configuration, contact/area sources, static health targets and presentation).
The normal editor Inspector/history/Save, Generic single Play and connected
Play compose these owners. The [user guide](../README.md#generic-grid-heat-fields)
records both click-by-click cases and resource/color/target limitations.

Contract: heat is explicit and independent of solid collision. A marked
background renders behind artwork; a solid PNG receiver samples it at actual
grounded feet in world coordinates, not image averages. Per-pixel tint uses
the same sampler. Taking off ends contact damage in that update. An attached
PNG/GIF field uses its artwork footprint; a standalone Game Assets field
chooses source artwork and independent dimensions. Area heat intersects
health-bearing circles/boxes in midair. Strongest intersecting heat is
integrated over elapsed simulation time, splitting at animation frame
boundaries; overlapping boxes do not duplicate a placement's damage.
Distinct sources stack; the same placement's area/contact modes do not.
Brightness/saturation/alpha modulate warm hues; dark/transparent/cool pixels
give zero. Pure yellow/orange/red give 100%/~58%/15% of peak respectively.

Settings persist on existing placements with no reimport/migration.
Unconfigured sources, missing/archived background references, non-solid
receivers and unavailable GIF decoding fail visibly before Play. A saved
standalone source participates in the existing recursive asset-deletion
guard. Level duplication retargets internal background IDs. Player HP is
100 by default; other objects opt into maximum HP and are static targets.
Static targets remain visible at zero HP. The later explicit player-lives
request supersedes the earlier controllable-at-zero experiment for players;
see [Starting lives](#local-generic-grid-starting-lives-and-safe-respawn).

`studio:heat:test` verifies exact colors/alpha, animation boundaries and
elapsed-time invariance, harmless old placements, schema/error paths,
duplicate-box suppression, grounded/takeoff behavior in both public runtime
paths, health-enabled objects, negative origins and cross-seam circle heat,
zero-HP policy and export rejection.
`studio:heat:smoke` passed native Chrome authoring/Undo/Redo/Save/reopen in
disposable game storage, both single-section and connected Play, exact safe
and hot rock pixels, 30 DPS from overlapping source boxes (not 60), immediate
takeoff cessation, non-solid PNG and animated GIF airborne damage and static
target HP. Actual GIF decoding/disposal gave heat `[0, 1, 0.15, 0]`; native
canvas samples matched the same simulation frames rather than wall-clock
image playback. These are automated local browser checks, not manual user
acceptance or an online multiplayer result.

Limits: current browser GIF `ImageDecoder`, 512 frames/16 million decoded
pixels per source, 32 million per prepared level; delay <20ms means 100ms,
matching the player GIF convention. GIF loop count is respected and a
non-looping animation holds its final frame. Imported player playback and
Astraeum's gameplay/cached opened-chest renderer are unchanged. Static object
health adds no AI or movement. Engine ZIP export refuses all heat/health
authoring instead of silently omitting it.

Compatibility/provenance: kit 0.6.0, Theme SDK 0.3.0, game-package SDK 0.4.0,
Engine revision `0a721fbe79d9fce52ef4261314b8b835d17c6d45`; working-tree work on
`feat/ostrich-animation-test` over Studio `140050200f75790cd459a999d07c2847476660e0`,
not committed/pushed or shipped.
Engine handoff requires versioned decoded-frame/color/area/contact contracts,
server-owned health/time/authority and assets/limits, registered module/skin
and campaign settings support, and package round-trip plus authoritative
multiplayer parity tests. Local browser decoding is not a server decoder.
Do not remove export refusal until that public kit exists and is integrated.

## Local Generic Grid scrolling panorama

**Status:** game-specific local Play behavior. The optional
`scrollingBackground` placement flag, proportional span, actor store,
periodic collision and camera belong to Generic
`src/scrolling-background.js`; existing `runtime.js` and Studio
`extensions/connected-play.js` compose it. The shared decoded-frame
experiment remains in `studio/extensions/heat-artwork.js` and `heat-field.js`.
Kit 0.6.0's public map/entity geometry is section-bounded, so panorama actors
use game-owned state rather than oversized public maps or installed-package
edits. Ordinary Generic and Astraeum entity/geometry paths are unchanged.

Contract: fit image height to the level height, preserve source proportions,
and use that full width as the playable period. A 1560 x 156 source on a
2048-high level produces 20480 x 2048, not a rider pinned inside a moving
square viewport. Height-fit camera keeps the rider centered through both
seam directions by drawing neighboring copies of the entire scene, including
props/tint/HP bars. Both seam directions preserve overshoot, horizontal speed, vertical
velocity and flight state. Stopping holds horizontal scenery displacement,
not the simulation/GIF clock. Contact heat/tint and attached area heat sample
the same world projection; straddling bodies sample both ends without
double-counting a source. Existing attached fields need not be removed.

Limits: one background in one active section; custom boundaries fail Play
with a reset instruction. One section stores placements across the full
projected span, retaining its base dimensions. Panel guides, frame scrubbing,
and the heat overlay are editor controls. Optional WebM companions provide
higher resolution imagery synchronized to the imported heat GIF. Source
bytes/credits stay unchanged. Panoramas allow 512 frames/32 million decoded
pixels, within the existing per-level budget; ordinary heat sources retain
16 million per source. Package export rejects the flag explicitly.

Focused checks: `studio:heat:test` exercises both runtime paths, rectangular
levels, signed origins, full traversals/camera, airborne bidirectional seams,
collision at the seam, nonzero periodic heat, stationary clock and export
refusal. `studio:scrolling-background:smoke` covers disposable native Chrome
authoring, Undo/Redo, Save/reopen, full panorama flight, reversal, independently
decoded canvas/HP comparisons and stationary animated lava. See
[verification/provenance](DEVELOPMENT.md#scrolling-panorama-verification) for
the actual execution evidence; a listed check is not itself a pass.

Compatibility: kit 0.6.0, Theme SDK 0.3.0, Engine revision
`0a721fbe79d9fce52ef4261314b8b835d17c6d45`; working-tree continuation on
`feat/ostrich-animation-test` over Studio
`140050200f75790cd459a999d07c2847476660e0`, not committed/pushed or shipped.
An Engine handoff would require a public periodic-world/actor authority
contract, matching server collision/heat/time and camera/asset support,
registered module/skin/package adapters, package round-trip and authoritative
multiplayer parity evidence. This local experiment establishes none of those
delivery gates; T042 remains separate.

## Local Generic Grid Starting lives and safe respawn

**Status:** game-owned local runtime and editor setting, not a public Engine
capability. Existing Player Settings, selected-player/start flow, level-root
history/SQLite persistence, public module lifecycle and heat/collision owners
are reused. `games/generic-grid-v1/src/lives.js` owns the missing gameplay,
composed after heat by standalone and connected modules. Kit 0.6.0's protocol
respawn settings do not automatically implement this game rule.

Each optional `playerLives` / `player2Lives` object stores `{ count, infinite }`.
Count is a safe whole number >=1, default 3, with no artificial 99-life cap.
Infinite disables but retains the number; Player 2 never inherits lives from
artwork. Choices use normal Save/reopen and Undo/Redo, including archived-root
ownership. Run HP/counters/death state are transient; restart resets them.
At 0 HP, finite lives deduct once. Zero remaining freezes that player's run
with a visible Game over status. Infinite shows `∞` and continues respawning.

Safe respawn follows the user-supplied flight preview's nearest-ledge candidate
strategy and centered seam camera, not its embedded media or approximate heat
formula. Solid imported PNG collider tops need full body-width support,
unoccupied physical-circle space, allowed world/boundary geometry and zero
area/contact damage over the next fixed tick. All active sections and shortest
periodic X distance participate. If none qualify, use that player's start.
Health is fully restored; vertical velocity, airtime budget, cooldown and old
wingbeat playback reset. Static target behavior is unchanged.

Focused checks: `studio:player-lives:test`, `studio:apply:test` and
`studio:gif-assets:test`; disposable native browser coverage:
`studio:player-lives:smoke`. Checks cover both movement/runtime paths, 1/3/
Infinite, exact deductions/terminal input, fallback/full health, clearance,
hot-ledge rejection, connected/signed/periodic seams, restart, independent
Player 2 and persistence. A listed check is not execution evidence.

Compatibility/provenance: kit 0.6.0, Theme SDK 0.3.0, game-package SDK 0.4.0,
Engine `0a721fbe79d9fce52ef4261314b8b835d17c6d45`; working-tree continuation on
`feat/ostrich-animation-test` over Studio `140050200f75790cd459a999d07c2847476660e0`,
not committed/pushed or shipped. Engine ZIP export refuses authored lives
settings instead of omitting them. Promotion needs public registered-module/
skin/settings support, server-owned life/death/respawn authority and heat/
collision parity, package round-trip and multiplayer evidence. T042 and
deployment remain separately authorized work.

## Local GIF and Generic Grid player-art experiment

Individual animated GIF import/preview preserves bytes, MIME and attribution;
static PixelLab ZIPs remain PNG-only. Generic Grid root `playerSprites`
assignments accept any imported PNG for Idle, regardless of category, and
imported Character GIF for Walk. Single-section
and connected Studio Play share the canvas Idle / animated DOM Walk renderer,
mirror right-facing movement, and restore Idle on actual movement stop.
Both Walk and Idle use the last nonzero horizontal input direction. Idle is
mirrored after right movement and unmirrored after left movement; neutral and
vertical-only inputs retain that direction in standalone and connected Play.
The facing fix changes rendering/connected facing state only, not movement
geometry, speed, collision or saved artwork assignments. Real Chrome regression
checks use an asymmetric red/blue PNG to verify left-stop and right-stop canvas
pixels and retention through vertical movement in both Play paths.
Per-player extension: legacy `playerSprites` remains Player 1; optional
`player2Sprites` stores Player 2's independent Idle/Walk pair, with absent/null
inheriting Player 1. Both players can reference the same assets. The Player
selector edits a pair and chooses the single preview actor's authored start,
without implying multiplayer support. Existing recursive deletion guards
cover both pairs; export guards reject either player's assignments.
Focused API tests exercise shared IDs, inheritance, save/reopen and deletion
refusal when only one or the other player references an asset. Real Chrome
checks cover distinct red/green Idle PNGs and separate Walk GIFs, reopen,
inherited artwork and both player starts in single/connected Play.
Astraeum retains its existing renderer and ambient settings; the Generic-only
HTML controls remain present for safe event registration.

This uncommitted port on `feat/ostrich-animation-test` reuses changes from the
original checkout's uncommitted `feat/build-capacity-all-games` work, applied
onto destination base `1400502`. Compatible selected kit: 0.6.0, Engine
`0a721fbe79d9fce52ef4261314b8b835d17c6d45`; no installed Engine edits or
public API promotion. The public Engine skin/package contract lacks this
player animation support; package export rejects assignments and placed GIFs
instead of silently dropping them. Local browser evidence does not establish
server multiplayer, upload or deployment support.

Focused checks: `studio:gif-assets:test` covers parser/API and the paired HTML
IDs/bindings, save/reopen, module movement and renderer/export guards.
`studio:gif-assets:smoke` drives real Chrome file selection, import/preview,
Idle/Walk settings, save/reopen and keyboard left/right/release in standalone
and connected Play using disposable storage.
Local Chrome acceptance passed against a consistent read-only backup of saved
Astraeum Floor 1 (3,230 objects), followed by a disposable Generic Grid game:
GIF file selection and animated preview, import, Idle/Walk save/reopen,
left movement, mirrored right movement, key-release Idle restoration, and
toolbar Stop passed in single-section and connected Play without browser
errors. Screenshot samples observed both GIF frames; canvas samples confirmed
the Idle PNG. The original saved database was not used for writes.
The any-category Idle regression also passed in real Chrome using a disposable
database/assets copy of Joust: the existing Prop `Rider idle left.png` appeared
in Idle, saved and reopened with the original Walk asset ID unchanged, and
rendered again after keyboard movement stopped. Import categories and all
other document fields stayed unchanged; the original Joust data was not edited.
To repeat with saved data, set `STUDIO_GIF_SEED_DATABASE`,
`STUDIO_GIF_IDLE_PROJECT` (project ID) and `STUDIO_GIF_IDLE_ASSET` (PNG name)
when running `studio:gif-assets:smoke`; it backs up SQLite and copies that
project's files into its disposable storage before driving the browser.

### Opt-in side-view Jump / Flap

Game-owned `games/generic-grid-v1/src/side-view.js` extends the existing public
module/geometry contract; `flap-animation.js` handles one-cycle GIF playback.
No new kit/private Engine dependency is needed (same 0.6.0 revision above).
Root `movementMode` opts into side-view; absent/top-down retains existing
movement. `jumpsPerAirtime` is one, fixed 2-100, or unlimited. Each Space
press adds an upward impulse; gravity acts between presses, downward contact
resets airtime count, and held/repeat/exhausted presses do not boost or animate.
Each player's optional `flap` field is backward-compatible with existing
Idle/Walk pairs, including Player 2 inheritance, shared assets and recursive
deletion protection. One temporary no-loop GIF Blob per accepted wingbeat
preserves source bytes/attribution. Engine ZIP export explicitly rejects
side-view and flap assignments; no multiplayer/deployment evidence is implied.

`studio:side-view:test` passed platform landing/reset and finite/unlimited
cadence in standalone and connected public local runtimes, plus top-down
input regression and GIF cycle timing/loop removal. Real Chrome
`studio:gif-assets:smoke` also passed on a disposable authored solid platform:
single press rises/lands, holding Space does not retrigger after landing,
three jumps exhaust/reset, and rejected presses do not restart animation.
Over approximately 112 ticks, sparse/balanced/rapid taps respectively descended,
held within 3 pixels, and climbed more than 300 pixels in both preview paths.
Side-view settings and distinct per-player flap assignments saved/reopened.
These are local test fixtures, not modifications to saved Joust/Astraeum.

Air Idle extends the same uncommitted game-owned renderer with optional
per-player `airIdle` (any imported PNG or null). Side-view uses one accepted
wingbeat, then Air Idle (Idle/circle fallback) until another flap or landing,
even while moving horizontally. Walking off a ledge selects Air Idle on the
first airborne rendered frame; landing restores Idle/Walk. Facing, Player 2
inheritance and recursive deletion protection are shared with existing
artwork. Top-down ignores airborne artwork. `studio:gif-assets:test` covers
schema, persistence, Air Idle-only deletion references, export refusal and
renderer precedence/fallback; `studio:gif-assets:smoke` checks per-player
save/reopen, inheritance and native canvas flap/soar/land and ledge transitions
in both Play paths. Same kit/provenance above; no Engine promotion or server
multiplayer support is implied.
Real Chrome acceptance passed for both paths with distinct per-player Air Idle
PNGs: save/reopen and inheritance, flap-to-soar during horizontal movement,
grounded Idle restoration, the first airborne rendered frame after walking
off the platform, and left/right mirrored canvas pixels. Focused API checks
passed Air Idle-only deletion refusal for each player and unsupported export
refusal. All browser writes used disposable storage copied from the original
database read-only; original saved Joust/Astraeum and asset bytes were preserved.

Earlier full-cycle control evidence (superseded by in-cycle lift below): Keyboard Only uses
Space; Keyboard + Mouse uses right-click and suppresses context menus over the
side-view canvas. Both paths share a simulation lock based on the selected
player's GIF timing, discard locked presses without queuing, and let steering
continue. The renderer waits for the full native playback duration, including
load delay, even across a landing; Air Idle resumes between airborne cycles.
The impulse scales to at least gravity times the lock duration plus two ticks,
so Joust's current 19-tick GIF can sustain flight without interrupting cycles.
No-GIF and top-down physics are unchanged. Tests: `studio:side-view:test`
compares spammed versus unspammed flight and proves no unlock queue and
full-cycle flight with 19-tick timing; `studio:gif-assets:smoke` exercises both
control modes in both paths with a read-only copy of Joust's actual assigned
GIF when seeded, or a generated 19-tick fixture otherwise. This remains
local preview behavior, not an Engine multiplayer/input contract.
Seeded real Chrome acceptance passed all four single/connected × keyboard/mouse
cases with Joust's unchanged 39,144-byte, 630ms GIF: 10-13 rapid presses during
the first wingbeat neither restarted it nor changed its accepted count; no
flap fired automatically on unlock, steering continued, native frame captures
advanced, and ten consecutive completed wingbeats sustained/climbed in flight
in every case. The API/renderer, side-view, editor/connected and build checks
also passed. Saved database/artwork/setup hashes remained unchanged.
Live control-mode switching was also checked in all four cases; old bindings
stop working immediately without resetting the running clip. A read-only
nine-frame contact sheet confirmed the source GIF includes the downstroke
and return to wings-up; playback retains those frames and their timing.

Current in-cycle lift update (same uncommitted branch/kit): a valid Space
(Keyboard Only) or right-click (Keyboard + Mouse) during actual playback
applied 10 units of upward impulse immediately (superseded by the slider below). Initial flap strength,
initial-cycle cooldown, airtime budget/reset and velocity caps are unchanged.
Separate visual count/tick prevent extra lift from restarting, interrupting
or queuing wingbeats. Playback still completes all original GIF frames;
Air Idle follows until a fresh valid press starts the next cycle.
Focused tests cover exact impulse/cap, unchanged initial strength/cooldown,
airtime exhaustion and visual completion without replay. Real-browser checks
use a disposable copy of Joust's assigned GIF in both modes and Play paths.
Real Chrome passed on the saved Joust scene copied into disposable storage:
12 in-cycle presses gained about 230 pixels of altitude in each keyboard/mouse
case while retaining the same playing GIF URL and visual serial. The full
630ms down-and-up clip finished; no visual replay occurred without a fresh
press. Single-section/connected fixture checks also passed both modes.
Focused physics/renderer tests and editor/connected/build checks passed;
hashes confirmed the original database, Joust assets and setup were unchanged.

Saved **Bump on Jump** now supersedes the fixed in-cycle impulse: optional root
`bumpOnJump` is an integer 20-100, default 50, mapped linearly by
`5 + (percent - 20) * 5 / 80` (5 / 6.875 / 10 units at 20 / 50 / 100%).
The slider sits directly below Jump / Flap and is level-wide, not a per-player
artwork override. Initial takeoff/cooldown, rise cap and airtime budget remain
unchanged. Both Play skins send held movement on key transitions and just
before a flap, independently of render timing. This is still an uncommitted
Studio-local experiment on the same kit/revision above, not Engine delivery.
Real Chrome acceptance passed on a disposable copy of saved Joust at all
three slider values, in both keyboard/mouse modes and both horizontal
directions: every sampled simulation tick retained 4-pixel steering, boosts
gained altitude, the current GIF completed without replacement/restart, and
Save/reload restored each percentage without changing artwork assignments.
Focused real-runtime tests passed exact lift/default/initial-strength checks
in standalone and connected Play; browser fixture regressions also passed
both paths. Original database/Joust/setup hashes remained unchanged.

## Attached PNG collision authoring

Individual PNG import previews now offer Decorative (default) or Solid, with
an image-coordinate rectangle that moves by dragging inside and resizes from
any edge or corner; there are no numeric preview fields.
The nullable asset `collision_json` default is separate from original bytes,
hashes and source metadata. Legacy assets stay Decorative. New placements
copy the default into their existing collision field; Inspector overrides
belong to one copy. Optional PNG placement `size` scales artwork and collider
together; eight map handles resize proportionally, and each gesture is one Undo
operation restoring both. Existing object move/duplicate/delete ownership retains it.
Shared validation/resize math lives in `studio/imported-collision.js`.
Both model renderers and single/connected geometry consume the same rectangle.
Supported Generic exports represent offset attached colliders as invisible
objects; Astraeum uses its existing separate collision export. Existing
package restrictions remain explicit rather than rounding/dropping shapes.

Placed-box editing extends the existing owner for both editor models.
**Edit Colliders** shows the legacy stock `collision` plus up to 16
identified `attachedColliders`. Inspector selection takes priority when boxes
overlap; exposed boxes can also be selected directly in normal Select, from
no selection or artwork selection, without opening Edit Colliders first.
Imported boxes remain visible while unselected. Clicking artwork outside its
boxes restores artwork selection and yellow proportional-resize handles.
All eight collider handles and
interior movement reuse the import preview's edge/corner math. Edge drags
leave the opposite edge fixed; corner drags leave the opposite corner fixed.
Standalone boxes immediately expose the same controls on selection, draw and
hit-test their entire edited rectangle, and remain independent of PNG
movement/proportional resizing. Every gesture uses existing Undo/history
and Save, with no asset-default change or reimport/migration.
Generic exact local movement now includes standalone boxes in both Play paths.
Tower geometry, start safety, export and capacity counting include additional
attached boxes. Public package dimension restrictions remain explicit.

Regression commands: `studio:apply:test` covers all eight handles, interior
movement, overlap selection, locked layers and per-box Undo/Redo in both
models. `STUDIO_PNG_COLLIDER_ONLY=1` with `studio:gif-assets:smoke` covers
native three-box authoring, independence, artwork transforms, Save/reopen
and exact single/connected Play edges in disposable storage. This extension
remains uncommitted on `feat/ostrich-animation-test`, compatible with the
same kit 0.6.0 / Engine revision below; it is not an Engine promotion,
multiplayer or deployment claim.

2026-12-08 focused and Chrome 158 acceptance passed: all eight box handles,
interior movement and Undo/Redo in both model controllers; native three-box
PNG fixture edits and Save/reopen; independent standalone geometry through
artwork movement and 1.5x proportional resizing; exact landing on all three
edited tops and all four off-grid standalone edges in single/connected Play.
A read-only backup and disposable project copy of saved Joust also passed
its actual 778x153 long-rock stock/additional box edits, native/off-grid
artwork sizing, Save/reopen, both Play paths, raised-boulder landing,
side/underside blocking and walk-off. Original SQLite and every original
Joust file retained their SHA-256 hashes. Schema/API, export endpoint,
campaign/capacity, connected movement, flight and production-build checks
passed separately. These are local automated fixtures, not manual user
acceptance or server multiplayer evidence.

Stock, attached and standalone boxes now use one translucent red fill,
solid border and eight-handle renderer in `studio/src/collider-preview.js`,
also reused by import previews. Standalone boxes are drawn once, rather than
combining their model artwork with a different selected overlay. The active
box draws last above overlapping boxes; collider mode hides artwork bounds
and handles. Overlapping-box priority, document fields and shared drag math
remain unchanged; imported first-click entry now reuses the standalone path.

The `--crowned-rock-only` slice of `studio:gif-assets:smoke`, with
`STUDIO_GIF_SEED_DATABASE` and `STUDIO_GIF_IDLE_PROJECT`, passed native Chrome
acceptance on a disposable copy of the existing **458x156 crowned rock**.
As authorized, the fixture added two attached boulder boxes only in the copy
and retained all three existing standalone boxes. That earlier check opened
Edit Colliders first; it did not establish direct entry from normal Select.
Canvas selection within collider mode and a stock top-edge drag from image
Y=62 to Y=67 kept the PNG, both smaller
boxes, stock sides and bottom fixed. Undo/Redo, Save/reopen, artwork movement
and 2x proportional corner resizing passed; standalone boxes stayed independent.
All eight selected red handles were checked in actual canvas pixels and
captured in a screenshot. Single-section and connected Play both landed the
rider's feet at world Y=1187, exactly the saved edited top. The original SQLite
and all 18 Joust files retained their SHA-256 hashes. `studio:apply:test`,
`studio:gif-assets:test` and `studio:build` passed. This is local automated
evidence on the same kit/revision below, not manual acceptance or Engine delivery.

2026-12-08 direct-entry regression: native Chrome reproduced the first click
selecting artwork with collider editing still off. `pointerDown` only routed
standalone objects into `beginColliderEdit` after the model's artwork hit-test;
the imported PNG fell through to artwork movement. The shared path now accepts
imported PNG boxes too, while clicks outside boxes return to artwork editing.
The updated `--crowned-rock-only` slice starts on the disposable saved rock in
Select with nothing selected, before opening Edit Colliders or using any
Inspector/tree selection. A canvas click at the stock box's middle (image
227,96), away from the three saved small standalone boxes, immediately selected
Stock box and rendered all eight red handle pixels. Dragging its top-center
handle changed only Y=62 to Y=67 and height=68 to height=63. The same sequence
passed with artwork selected by a canvas click outside its boxes. Full-document
comparisons retained artwork, sides, bottom and every other placement. Existing
attached-box, artwork resize, Undo/Redo, Save/reopen and both Play checks also
passed. The original SQLite and all 18 Joust files retained their hashes;
the disposable services/storage were removed. Both-model `studio:apply:test`
and `studio:build` passed. This remains local automated browser evidence,
uncommitted on the same branch and compatible kit/revision, not manual or
multiplayer acceptance.

This is an uncommitted Studio experiment on kit 0.6.0 / Theme SDK 0.3.0,
Engine `0a721fbe79d9fce52ef4261314b8b835d17c6d45`; no installed kit edits,
Engine promotion, server multiplayer or deployment claim. Focused checks:
`studio:gif-assets:test`, `studio:apply:test`, `studio:game-export-endpoint:test`;
native disposable preview/Inspector/PNG platform checks use
`STUDIO_PNG_COLLIDER_ONLY=1` with `studio:gif-assets:smoke`.

Chrome 158 acceptance used a generated padded 256x128 PNG and Joust's assets
from a read-only database backup plus a disposable project copy, never the live
project. Import preview drag-move and all edge/corner resize handles,
Inspector override/resize, duplicate/delete, Save/reopen and a supported
top-down ZIP passed. In both single-section and connected side-view Play, the
rider's center landed at Y=1176 (8px radius against collider top Y=1184); the
Solid side stopped it at X=920 and the Decorative copy allowed X=1344.

The actual saved Joust long rock (778x153; authored rectangle
`10,42,767x99`) was placed in the disposable copy and passed Play at native and
off-grid 601x118 sizes. Single-section and connected Play landed at the exact
authored top (Y=1034 native; Y=1024.392 resized) and blocked at its exact side
(X=302 native; X=299.725 resized). Browser acceptance also verified map side
and corner handles scale artwork/collider together, one Undo restores both,
and Save/reopen retains the off-grid placement. Floor 1 loaded without browser
errors. The harness removed its disposable copy after the run.

Both models' registered editor fixtures cover attached geometry through
resize, duplicate/delete and Undo, including odd-width Astraeum boundary
clamping. Flight, connected Play, export endpoint and production build
regressions passed. Original saved database/Joust/setup hashes remained
unchanged; Studio was left stopped.
The broader `studio:assets:test` ZIP-fixture suite requires the unavailable
`STUDIO_GOPHER_ZIP` fixture and is not claimed as passing.

## Complete-game ZIP: Astraeum and Generic Grid export

The selected kit is 0.6.0, Engine revision
`0a721fbe79d9fce52ef4261314b8b835d17c6d45`, archive SHA-256
`c857054424151bffb450ffc292274abe8f25ce162dee87ff0e4a4bbe21835963`.
Its public package contract includes the registered Astraeum adapter and
campaign validation. Studio's **Export Game** action is implemented for
Astraeum Floor and eligible Generic Grid projects. It exports a saved snapshot, requests a confirmed game
name, package version and author, offers Save then export or Cancel for a dirty draft, reads
the database snapshot transactionally, validates explicit exits and safe
starts, verifies declared artwork hashes, and emits the public package ZIP.
The name does not change the stable `astraeum` package ID. The version updates
the manifest revision and its settings references, not the registered adapter,
module or skin versions. It does not package JavaScript or publish to a server. Generic Grid uses the
same dialog, saved-project endpoint and ZIP builder. The selected 0.6.0 kit's
verified public package exports game-package SDK **0.4.0** (its npm Theme SDK
package version is 0.3.0); no kit upgrade was needed. Generic Grid exports
one active level and section, `{ "playerSpeed": 2 }`, no exits, placed artwork
and generated built-in PNGs with hashes/attribution, two safe player starts and
object-linked rectangle collisions. Extra active levels/sections are rejected.
The Generic Grid adapter, module and skin require the updated local Engine;
the kit's schema alone does not register server gameplay.

The manifest carries author, source and original filename for each
declared artwork; invalid or conflicting attribution blocks export. Export
uses the same floor-grid and boundary blockers as connected Play and searches
active sections for a reserved start. The public validator still requires
two starts in the initial section: a safe neighbor-only start works for later
levels, not the campaign's initial section. The
[Engine capability request](GAME-EXPORT-HANDOFF.md) records that limitation.
The same kit requires collision dimensions to be multiples of 32 pixels.
Export explicitly identifies collision-enabled props/chests whose exact smaller
geometry cannot be represented, rather than dropping or enlarging blockers.
An Engine-owned, versioned contract for exact subcell campaign colliders is
needed before those authored collisions can be exported.

`npm run studio:game-package:test` passes against the selected kit, including
Dots and Squares fixture round-trip, Astraeum sections/archived root/credits/
artwork hashes, explicit-exit ordering independent of input list order, and
missing/incomplete/unreachable exit diagnostics.
`npm run studio:game-export-endpoint:test` exercises the real HTTP ZIP endpoint
with a synthetic SQLite campaign and imported artwork in disposable storage. It
checks the manifest, exact media, unchanged database records, missing artwork,
hash mismatch and recovery. This is not an Engine import or multiplayer test.
With `STUDIO_ENGINE_CHECKOUT` pointing to the updated local Engine,
`npm run studio:game-export-endpoint:test` also creates/imports/saves/exports
Generic Grid in disposable Studio storage, uploads that ZIP as a regular user
to a disposable Engine service, starts a two-player session, checks downloaded
PNG bytes and realtime artwork/spawn snapshots, and drives each player into
an authored blocker. This is local Engine acceptance, not browser rendering,
deployment, or evidence that the Engine's uncommitted changes are shipped.

A disposable copy of the saved Astraeum database reached the actual export
endpoint and returned HTTP 400: active Level2
(`map-d8039084-4bab-4c2a-a320-d9083f4d8ed1`) has no stairs rune, while Level3
(`map-e6445ddd-518f-4399-874b-12064efce066`) remains active. Level1's rune
already targets Level2; the rejection is an incomplete authored connection,
not an ordering assumption. The required authoring choice is whether Level2
should connect to Level3's existing Aries start (`spawn-aries-1` in
`section-map-e6445ddd-518f-4399-874b-12064efce066`). No level or live data was
changed, and no saved-campaign ZIP/hash or Engine import/server verification
exists. See the [current export handoff](GAME-EXPORT-HANDOFF.md) for limits
and provenance.

The **original Engine handoff** used kit 0.3.0/public packages 0.1.0, Engine
`dca3ffc4561c14e0e83968afceabf0e85cddc565`; Studio handoff uncommitted on
`feature/game-export-contract`, no Engine edits. Actual importer/upload suites
passed 11 focused tests and a disposable exact-exporter/media-import probe
passed 18 checks, including compatibility rejection and file/registry rollback.
That historical media-only evidence does not verify 0.4.0 server import,
Studio export or multiplayer. See the handoff for contracts, exclusions,
snapshot/dirty-draft policy and the required round-trip/server acceptance tests.

## Connected-section Play: current integration

The separately scoped Engine handoff below is fulfilled by kit 0.3.0 at
`dca3ffc4561c14e0e83968afceabf0e85cddc565`. Studio's selected-level Play
uses the validated public `world` contract for both models, including all
unsaved section documents, authored primary start, root boundary, neighboring
floor occupancy and continuous world camera. Generic remains movement-only;
Astraeum reuses its existing Tower combat, dodge, lighting, controls and
generated decor. Authored stairs exits now have explicit current-game
destination/start Inspector fields, all-active-slimes gating and automatic
rune entry with arrival-bounce and failed-retry suppression; doors remain
decorative. See `DEVELOPMENT.md`'s Astraeum authored
level progression entry for the original-game finding, state policy and
disposable verification scope.

Per-section map limits are unchanged; aggregate world limits are 4096
objects/collisions, 256 spawns and 1,000,000 bounding navigation cells, across
1-16 sections. Generic keeps both authored starts. Tower keeps its existing
unused compatibility slot on a distinct already walkable cell because the
world schema requires two starts; it never replaces the authored Aries start
or changes a saved design. Public validation rejects invalid/over-budget input.
Single-section Astraeum levels with stairs use the same world-backed progression
path; single-section previews without exits retain their original path.

Earlier movement-focused runtime, controller, rendering-command and boundary
checks passed, including read-only traversal of the preserved two-section
level's disposable copy. The one native-browser attempt stalled at **Opening
Floor 1...**; actual browser acceptance remains open. See `DEVELOPMENT.md`,
Section 5, for the exact provenance, compatibility-slot constraint,
measurements and retained evidence.
**Migrated** records adoption of the shipped API, not browser acceptance,
multiplayer support, publication or completion of T042.

## Historical 0.2.0 public contract audit and Engine handoff

The following records the earlier audit, not the current installed contract.
**Then-next milestone:** movement, camera and collision across the selected level's
sections, not more editor tools. **Disposition:** blocked on a supported
connected-world contract under the existing map limits and stable runtime
world-coordinate requirement. Keep the current explicit multi-section Play
guard and existing single-section adapters. This is not a claim that the
runtime lacks geometry replacement, or a proof that every possible custom
streaming/rebasing implementation is impossible.

### Installed evidence (2026-11-17)

The audited pin is kit 0.2.0 / Engine
`2717a9bc86c2b8db0865a2e37cffa609b0f8a208`. Read the installed `API.md` and the
published entrypoint declarations, resolved by `games\sample\node_modules\`:

| Public surface | Available contract | Missing for this milestone |
| --- | --- | --- |
| `local-preview\dist\index.d.ts`: `LocalGameOptions`, `LocalGame` | One initial `map?: MapDefinition`, or factory `createInitialMap`; isolated fixed-tick simulation, input, snapshots, disposal | No validated section collection, origins or connected world option |
| `theme-sdk\dist\maps.d.ts`: `MapDefinition`, validation, limits | Local width/height <= 2048, cell size 32, <= 4096 objects/collisions and <= 256 spawns | No signed world origin or seam/adjacency semantics; flattening adjacent full sections fails validation |
| `theme-sdk\dist\index.d.ts`: `GeometryService` | Circle movement and walkability against active geometry | No section-aware query/continuous collision over the union of separately bounded maps |
| Same: `MapGeometry`, optional `ModuleContext.maps` | `prepare({bounds, cellSize, obstacles})`, then `commit(token, entities)` replaces geometry and the supplied entity set | A single zero-origin rectangle, not coexisting sections; no origin transform or preserved global-coordinate section handover |
| Same: `SkinHost`, `SkinFactory` | Arbitrary snapshots and Canvas rendering, input, camera anchor | Camera/render composition is Studio/game integration work, not an Engine renderer blocker |

`MapGeometry.bounds` is typed as numbers without the `MapDefinition` schema's
2048 maximum. That does **not** justify claiming `prepare` rejects a 4096-wide
layout. No oversized layout was submitted: using that lower-level path to
flatten a level would bypass the requested map limits. A bounded moving-window
implementation would instead require explicit entity rebasing plus a separate
virtual-world origin, obstacle clipping, navigation and snapshot/camera
coordinate conventions. None is supplied as a connected-world contract by
this pin. Do not silently substitute teleports, recreated games, or undocumented
capacity assumptions for continuous section traversal.

The public-entrypoint contract check `studio\scripts\runtime-sections-contract-test.mjs`
demonstrates both X and Y edges: an authored position at 2000 moves only to
2040 for radius 8; a replacement layout cannot commit that player at global
coordinate 2064; a same-position replacement succeeds; entering the next
map at local coordinate 16 requires an explicit position change. Failed
replacement preserves the entity and active geometry. This is bounded
replacement evidence, **not** connected-section acceptance.

Current adapters also need migration, even after an Engine contract ships:

- `studio\src\main.js` clones only the active document for Play and rejects
  `state.sections.length > 1` before constructing a runtime. Do not remove
  that guard until the entire selected level can be validated and loaded.
- Generic `src\runtime.js` captures one map for initialization and movement;
  its skin draws one design and clamps its camera to that design.
- Astraeum `src\game.js` captures one grid, map, blockers and authored start;
  its local `moveActor`/`isActorBlocked` treats outside-grid cells as walls.
  `src\skin.js` caches one design background and one map's camera bounds.
  Changing only `createLocalGame({map})` cannot fix these independent seams.
- Astraeum's `src\design-render.js` derives Wang floor corners from one
  section's occupancy. Connected rendering must sample neighboring sections'
  occupancy instead of inventing an artwork edge at their shared seam.
- `studio\playable-boundaries.js` already computes section-union cells and
  exposed edges. Reuse that ownership; retain gaps, holes and custom boundaries
  instead of treating a bounding rectangle as playable.

### Proposed Engine-owned package step (subsequently shipped in 0.3.0)

The following is a **proposal**, not callable API in the installed kit. Implement
and review it in Engine, then publish declarations, executable contract tests,
API documentation and checksums in a new versioned kit. No kit rebuild or
upgrade is part of this Studio task.

```ts
interface ConnectedMapDefinition {
  formatVersion: 1;
  id: string;
  name: string;
  cellSize: 32;
  sections: readonly {
    id: string;
    origin: { x: number; y: number };
    map: MapSectionDefinition;
  }[];
}
// New public MapSectionDefinition validator: same local geometry/ID limits as
// MapDefinition; zero local starts are allowed for blank neighbor sections.
// Validate starts globally, once, against roster requirements.
//
// New public validateConnectedMapDefinition(input).
// LocalGameOptions: exactly one of map / world (or legacy createInitialMap).
// world: ConnectedMapDefinition; existing map behavior remains unchanged.
```

Required Engine semantics and deliverables:

1. Validate 1-16 sections, unique section IDs and grid origins (multiples of
   2048, including negative origins), local bounds <= 2048 and existing
   per-section object/collision/spawn limits. Publish explicit aggregate budgets;
   reject excess with section-qualified errors, never truncate or inflate a
   local map's bounds. Keep old `MapDefinition` validation unchanged.
2. Geometry queries and `moveCircle` take stable **world coordinates**.
   Collision broad phase includes every section touched by the circle/swept
   movement, not only the section containing its center. Shared edges of
   adjoining playable areas are open; missing sections, small-root gaps, holes
   and exposed outer edges are blocked. Movement cannot tunnel at seams/corners.
   Document whether lower-level `MapGeometry` remains replacement-only.
3. Namespace geometry/entity references by section while retaining local
   authored IDs. A start is `origin + local position`, resolved once from the
   selected level, never the project's starting level or current editor section.
   Missing/duplicate/blocked starts are explicit errors, not replacement starts.
   Blank neighbor sections do not require duplicated players or reserved starts.
4. Do not recreate the simulation, reset ticks, or reinitialize players on a
   crossing. Entities and snapshots retain world position/identity; navigation
   and entity indexing must agree with the same geometry. If Engine chooses
   internal streaming/rebasing, expose and document its atomic origin semantics
   rather than making Studio depend on private behavior.
5. Add Engine tests for east/west and north/south crossings, negative origins,
   corners, circle straddling a seam, blockers on either side, high-delta sweeps,
   missing-section holes, invalid/over-budget input, failed-load atomicity and
   unchanged legacy one-map movement. Scope gameplay to movement/collision;
   combat, NPC streaming, multiplayer and publishing are separate work.

### Studio adoption after that separate step

Take an immutable snapshot of **all sections of the selected level**, including
unsaved edits, catalog and root-owned playable boundary. Validate it as a whole
before mounting; no save or database write occurs. Translate local geometry
and authored starts using `studio\world-coordinates.js`, namespace IDs, and
compose the union boundary through the new public API. Reject ambiguity rather
than guessing a start or playing the first section.

The fulfilled connected preview retains the current single-section path:
Generic is movement-only, while Astraeum reuses its combat module and skin.
Reuse artwork, collision helpers and renderers; make Astraeum's occupancy
sampling section-aware. Follow the world-coordinate player with the saved
gameplay zoom; do not clamp at interior section edges.
Capture editor pan, zoom, active section and selection before Play; restore
them exactly on Stop and startup failure. Simulation state must never enter
section documents, history, Save, or recovery data.

Acceptance gates at the time of this handoff (all then open): selected-level authored-start loading;
bidirectional seam crossing without reset/artificial wall; continuous floor
and camera; blockers on both sides and enforced outer boundary/holes; exact
Stop view/selection restoration; identical saved design before/after; existing
single-section behavior. Use the user's existing authored level only through
a disposable SQLite/assets snapshot, plus synthetic failure fixtures. Do not
repair saved starts, fill terrain, or change boundaries to make tests pass.

Execution evidence and the single browser-startup blocker are recorded in
`DEVELOPMENT.md`, Section 5. T042 remains open; no publication is implied.

### Skyriders in the main workspace

**Game-specific.** Skyriders supplies a single fixed-size arena to the shared
Studio interface. Ledges use their own playable rectangles, candles and
runes remain ledge attachments, and each PNG replaces an existing art slot.
The editor presents only operations the arena format can save and replay.
The default level editor and Skyriders share project selection, layer
controls, and palette preferences. See the developer guide for the
disposable workspace test. No change to the Engine package format.

## Three-piece Tile Paint

Generic Grid and Astraeum Tower share the Tile Paint planner and renderer in
`studio/extensions/tile-paint.js`. The placement holds three prop IDs in
`tilePaint`, the middle as its existing `assetId`, authored size and normal
placement collision. Studio can restore the recipe, undo a stroke, resize by
either end, and reuse the collider editor. Skyriders keeps its own native
ledge representation. Density Paint and proportional PNG placement are unchanged.

The server verifies the three project PNGs against their saved hashes and
combines them in memory in `tile-package.mjs` for supported game exports.
Output uses ordinary custom artwork, the existing credits map and rectangle
contract from kit 0.6.0 (0a721fbe79d9). The ZIP is for Play. Editing the
recipe requires the Studio source project. No Engine API promotion is needed.

The Studio UI update based on 8869d4e uses the palette renderer for Tile Paint
thumbnails and the existing validated preview response for import filenames.
No saved project, package or kit schema changes are required.

Source baseline 0904b72 on 9097c72. Run `npm run studio:apply:test`,
`npm run studio:game-package:test` and
`node studio/scripts/gif-assets-smoke.mjs --tile-paint-only` with CHROME_PATH.
The browser check uses generated artwork and disposable storage. Set
STUDIO_TILE_TEST_ZIP to a new path to preserve the fixture ZIP for a separate
Engine import test. Browser success alone does not verify hosted deployment.

### Protected Generic Grid starter

Studio can install the original Ostrich project as a hosted starter.
Copying reuses project storage, the full Generic Grid document, the
registered asset catalog, section validation and the current preview.
A read-only source snapshot supplies the design and credit metadata.
The operator controls the source, and the browser cannot upload or
replace a starter. This extends Studio only and requires no Engine API
or schema change. Local Play and multiplayer export retain their existing
capabilities. See the operator instructions in DEVELOPMENT.md.

## Hosted help panel

Studio-only feature on `feat/studio-ai-assistance` over `c573e29` with
kit 0.6.0 / Engine revision `0a721fbe79d9`. Reuses the account boundary and
Inspector for Astraeum, Generic Grid and Skyriders. The assistance extension
retrieves operating-guide excerpts, streams plain text and isolates threads
from game data. See `node studio/scripts/assistance-test.mjs`. No runtime,
kit, export schema or Engine API changes. AI recommendations are unverified
until tested. Code generation, editing and automatic publishing are out of scope.

### Guidance accuracy and opt-in diagnosis

Studio-only extension on `feat/studio-guidance`, based on `939946b` with kit
0.6.0 at `0a721fbe79d9`. Adds structured feature records, constrained selection
and warning summaries and focused checks for common setup mistakes. Run
`npm run studio:assistance:test` for simulated advice and a one-second blue
platform physics comparison. The summary cannot diagnose arbitrary maps or
certify export. No game writes, API additions or Engine migration.

### AI Assistance Daily Usage

Studio-only change on `feat/ai-daily-usage` over `ea8ff3b`, kit 0.6.0 at
`0a721fbe79d9`. An accessible progress bar shows personal usage across games.
Shared exhaustion has a separate message. Existing daily counts, saved threads
and game data require no migration. See `npm run studio:assistance:test`.

### Copy a prompt with its reply

Studio `fix/ai-copy-prompt` over `d0fe0c6`, kit 0.6.0 at `0a721fbe79d9`.
The existing saved messages provide both parts of each exchange. Copy and
Download TXT work locally without another prompt or a data migration.
Run `npm run studio:assistance:test` for formatting and guidance checks.

### Open AI Assistance by default

Hosted Studio `feat/ai-default-tab` over `9e391c0`, kit 0.6.0 at `0a721fbe79d9`.
The shared sidebar opens the current game's conversation on page load.
Inspector remains available in the same tab bar. No Engine or local Vite
change. Run `npm run studio:assistance:test` for startup checks.

### Automatic Inspector switching

Hosted Studio `feat/contextual-inspector` over `3bc43fd`, kit 0.6.0 at
`0a721fbe79d9`. Both editors use the existing sidebar to reveal object
settings after selection or placement. The Heat Field action reveals heat
controls even when the receiving object stays selected. The default tab,
chat history, game data and Engine APIs are unchanged.

### Game-owned adjuncts on the AI Creator branch

Generic Grid is the first adapter for adjunct API 1. It supports tick and zone-entry events, authoritative score additions and normal match completion. Zone references identify placed artwork by level and object ID. Image references identify packaged media. The manifest supports integer, Boolean, choice and reference settings. The game ZIP preserves the source for reviewing a possible native API addition. Supporting another adapter requires corresponding authoritative and preview services and parity tests. Local-only features continue to follow their existing export restrictions.

### Generic Grid Attack and movement export

The companion SDK resolves contact per tick. Studio and Engine both use the same
attack presets. Assigned animations export as bounded PNG sheets. Optional attack
events extend the existing adjunct dispatcher without adding commands. The editor
does not create NPCs, destructible targets or team rules. Preview remains single
player. Other game adapters retain their own controls.

### Follow-up requests and draft tests in AI Creator

**Engine candidate** for review on Studio `feat/ai-creator-adjuncts` over
`c6f0da7`, with Engine `9d272ce`, kit 0.6.0 and companion adjunct API 1.
The Studio editor revises one selected file and can exercise it against
synthetic frames through the existing public interpreter. The API request
TXT records a reported gap for human evaluation. This leaves the command
registry, installed kit and export schema unchanged. The relevant paths are
`src/creator.js`, `extensions/creator-draft.js` and
`extensions/creator-generation.mjs`. Run `npm run studio:creator:test` for
revision identity, quota, context filtering, settings, scoring, completion,
Attack events and invalid output. Review any proposed API expansion against
both preview and authoritative multiplayer requirements separately.
