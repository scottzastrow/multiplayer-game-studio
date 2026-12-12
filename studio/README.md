# Studio user guide

For Anh and assistants helping her use Studio or develop Astraeum.
This is the authoritative operating guide for the current editor.
[Root setup/start/stop](../README.md) |
[Developer guide and evidence](docs/DEVELOPMENT.md) |
[Enhancement register](docs/ENHANCEMENTS.md).

The [2026-11-18 developer handoff](docs/DEVELOPER-HANDOFF-2026-11-18.md)
records the earlier shared 0.4.0 baseline, not acceptance of this branch.

## How do I...?

| Task | Instructions |
| --- | --- |
| Log out of hosted Studio? | [Signing out of Studio](#signing-out-of-studio) |
| Ask for guidance in hosted Studio? | [AI Assistance](#ai-assistance) |
| Try an attack without importing artwork? | [Attack in Generic Grid](#attack-in-generic-grid) |
| Write, revise and test a game rule? | [AI Creator](#ai-creator) |
| Install, start or safely stop Studio? | [Root quick start](../README.md#prerequisites-and-setup) |
| Set up the kit or restore Astraeum data? | [Kit setup and starter-data status](../README.md#prerequisites-and-setup) |
| Edit Anh’s Skyriders sample? | [Astraeum Skyriders](#astraeum-skyriders) |
| Open/create a game or another level? | [Games and levels](#games-and-levels) |
| Make the same level larger? | [Sections and dimensions](#sections-and-dimensions) |
| Import PNG/GIF/PixelLab artwork? | [Assets](#assets) |
| Import an entire source game ZIP? | [Assistant-guided adaptation](docs/DEVELOPMENT.md#source-game-import-and-adaptation) |
| Select/move objects or unlock terrain? | [Layers, selection and editing](#layers-selection-and-editing) |
| Make a platform from three PNG pieces? | [Tile Paint](#tile-paint) |
| Paint sparse props or change brush size? | [Paint](#paint) |
| Fill a rectangle or add a decorative border? | [Rectangle Fill](#rectangle-fill) |
| Limit the playable area? | [Boundaries](#boundaries) |
| Change camera scale or controls? | [Camera and Player Settings](#camera-and-player-settings) |
| Add side-view Jump / Flap or choose player artwork? | [Camera and Player Settings](#camera-and-player-settings) |
| Set separate lives or Infinite lives and respawn? | [Generic Grid player lives](#generic-grid-player-lives) |
| Make a locally heated rock or a non-solid explosion? | [Generic Grid Heat Fields](#generic-grid-heat-fields) |
| Fly across a looping panorama? | [Scrolling backgrounds](#scrolling-backgrounds) |
| Collect items/use herbs/open chests, fight slimes or connect levels? | [Play, combat and rune destinations](#play-combat-and-rune-destinations) |
| Recover from a failed Save or Play? | [Save and error recovery](#save-and-error-recovery) |
| Add gameplay or configure match rules? | [Reuse-first development](docs/DEVELOPMENT.md#4-claude-reuse-first-workflow) |
| Decide multiplayer game rules with Claude? | [Optional baseline and decisions](#choosing-multiplayer-rules-with-claude) |
| Export a saved Astraeum campaign ZIP? | [Export status and required authoring](#evidence-and-unfinished-features) |
| Upload/deploy/play online? | [Actual status](#evidence-and-unfinished-features) |
| How does the ZIP map to the Engine contract? | [Inspected contracts and Engine handoff](docs/GAME-EXPORT-HANDOFF.md) |
| Prepare Wednesday's handoff? | [Delivery checklist](docs/DEVELOPMENT.md#wednesday-delivery-checklist) |

## Signing out of Studio

Click **Log out** beside **Go to Engine** in the top toolbar. Studio ends your shared Engine session and returns you to the sign-in page. With unsaved game edits, choose **Save and log out**, **Discard and log out**, or **Cancel** to keep editing.

## AI Assistance

The signed-in web editor opens **AI Assistance** by default. Selecting or placing
an object opens **Inspector**. Choose **AI Assistance** again to return to your
conversation and draft. Opening either tab costs no prompts.
Pick a suggested question to put it in the prompt box, then edit it or press
**Send**. Try “How do I enable Attack?” or “How do I use AI Creator?”
The assistant gives directions and suggests workarounds. It has no editing,
code execution or publishing tools. Check advice against the controls in your game.

For an attack, use **Player Settings** to choose the effect and damage.
For a scoring rule, switch to [AI Creator](#ai-creator). In a single-section
Generic Grid game, try “Give the attacker five points for each hit. Let me
change the points in Inspector.” The local editor has manual AI Creator
tools. Sign in to hosted Studio to chat, generate or revise with AI.

- Type below the conversation. **Enter** sends, **Shift + Enter** adds a line.
  **Stop** cancels a reply. Switching tabs keeps your selection and draft.
  Drag the left edge of the open chat to resize it on a desktop.
- **Copy** and **Download TXT** under a reply include your prompt followed by
  that answer. **Thread TXT** downloads all saved exchanges in order.
  **Clear** removes it from the active Studio database for this account and game.
- Studio answers common control locations directly. Other questions go to
  OpenAI with up to two recent exchanges. Both count toward Daily Usage.
  **Include editor context** starts off. Turn it on to share a summary when
  you send, including the editor, tool, selection type, layer locks, number
  of colliders, heat mode and damage, movement, level, section or player
  counts and warning flags for Play, Save, capacity and export. In Generic
  Grid the summary also includes each player's Attack mode, whether Player 2
  inherits it and the number of applied adjunct files. Studio omits names,
  source code, drafts, files, coordinates and raw error messages from that summary.
  Replies may mention shared settings in your history. Avoid private data
  and secrets. Studio saves up to 20 completed
  exchanges per account and game separately from level saves and game ZIPs.
  Workspace backups can retain older history.
- **Daily Usage** tracks your account across all games. The bar fills green
  through 90 prompts, turns yellow at 91 and red at 100. You can still
  copy exchanges, draft a question or download a conversation at the limit.
  Studio shows a separate notice if all users together reach 1,000 prompts.
  Both limits reset at midnight UTC. Clearing a chat leaves usage unchanged.
  One question per account can run at a time. Stopped or failed attempts may count.

For selected questions about heat, locked terrain, flying game export,
long platforms, Attack and AI Creator, Studio checks the answer before displaying it.
If the answer misses a key step or conflicts with a known rule, **Studio guide**
labels the replacement instructions. The question still counts once.
Other answers stream as they arrive. Always test the result in Play.

## First checkout: restore Astraeum

The starter was captured with Engine kit 0.4.0 and has separately been
verified for restore with the selected 0.6.0 kit. Follow the root bootstrap
instructions for a fresh checkout, then open the existing game with
**Open Game > Astraeum Tower** and
continue in its saved levels. Do not choose **New Game**, recreate Floor 1, or
re-import the original source game. Starter-data restoration is not an import
of a complete Engine game package or a server deployment. An existing database
is never overwritten silently.

## Astraeum Skyriders

Choose **Open Game → Astraeum Skyriders**. The original 1.0.0 sample is
protected. You can try edits immediately. Choose **Save a copy** to keep
them under your account. Reopen that copy from **Open Game** and use
**Save Level** for later edits. Old links to individual copies still work.

- Drag a ledge or player start from the asset palette. A start moves the
  existing rider. Drop a candle or rune on a floating ledge. Select an
  object on the canvas or in Hierarchy to edit it in the Inspector.
- Drag a ledge by the center to move it. Its edges and corners resize both
  the picture and its collision bounds. Turn off Snap for single pixels.
  Snap uses 8 px increments with grid lines every 32 px.
  Toggle visibility and locking in Layers. These switches affect editing only.
- Use **Player Settings** for solo or paired Play, forward speed, lives,
  gravity, flap power, respawn delay and shield time. The Inspector holds the
  enemy cap. Press **P** to pause, **R** to restart, or **Stop** to edit.
- Select any of the 16 pictures to download its PNG, restore it, or import
  a credited replacement at the same dimensions. Dragon strips use nine
  horizontal frames. The original game and artwork credit stays with Anh Nguyen.
- Save your copy, then choose **Export Game**. Download the versioned ZIP
  or use **Publish to Engine** on hosted Studio. Increase the version for a
  changed release. Each copy has its own identity and version history.

Skyriders supports one 960 × 540 level, a fixed floor and up to 31 floating
ledges. Keep a clear space above each rune and at least one rune on the map.

## Games and levels

Studio starts at **Open existing game** or **Start a new game**. An explicit game link still opens that game. For a new project choose **2D Top-Down** or **2D Side View**. You can switch later under **Player Settings → View and movement**.

## Generic Grid characters

Open **Player Settings** on the root section. The Players, NPCs and Enemies tabs share health, movement, directional PNG/GIF artwork and Attack. Set an action in **Directional artwork** and choose a fallback for all directions or assign one file per facing. Direction assignments take priority. No art is required to test.

- **Players** starts with two editable profiles. Add or duplicate up to eight. Choose the human to preview. The first two starts stay on the canvas. For additional characters click **Place start on map** or edit Start X and Start Y in pixels from the top left. Use distinct, walkable positions.
- **NPCs** can stand guard, patrol or follow the nearest player. They can pursue enemies with Dots and Squares or Chase and run. Follow is passive.
- **Enemies** use Dots and Squares attraction by default. They move at 67.5 pixels per second and detect players within 512 pixels. Closer players are more likely to trigger pursuit. Detection, attraction, speed, attack distance, damage, cooldown, points and respawn can all change. Computer characters steer directly and can get stuck behind scenery. Each computer tab allows 16 characters. Players and NPCs share a team when computer characters are present.

Top-down players move north, south, east or west at 180 pixels per second. Hold Shift to run. Steering blends motion toward active aim by 40 percent. In side view use left and right plus Jump / Flap, or select Free flight for four-way movement including up and down. Set level gravity from 0 to 300 percent. The default 100 percent keeps the existing pull. Zero permits weightless movement.

Save Level keeps profiles and placements. Play tests one human slot alongside computer characters. Export Game includes character profiles, attacks and credited animation sheets in the single-section Generic Grid ZIP. Engine sets the lobby limit from the human roster. NPCs and enemies use no seats. The host may reduce the limit. Test networking in Engine. Existing games retain their legacy movement until you edit a profile or gravity.

## Creating a project

**New Game** creates an independent **Generic Grid v1** project with a name,
author/credits, one 2048 x 2048 section and two safe player starts. It does
not copy Astraeum or add combat. Names/credits must be nonblank; normalized
duplicate game names are rejected. **Open Game** opens a saved project's
designated starting level. Use **Current level** in the left panel for other
levels of that game.

The compact **Level** menu acts on the current level:

| Action | Result |
| --- | --- |
| Add Level | Separate blank level: one empty 2048 x 2048 section, no copied or generated terrain, props, enemies, pickups, exits or starts; place required starts before Play |
| Duplicate | Independent copy of the saved design; Save first to include dirty changes |
| Rename | Changes the name, not stable identity |
| Set as start | Changes the game's saved starting level; Play still tests the currently selected level |
| Delete | Confirmation required; the last active level cannot be deleted; deleting the start requires a replacement in this game |
| Deleted levels (recover) | Restores a soft-deleted level's identity/content, without changing the current start |

Game/level switching and relevant actions protect dirty changes with
Save/Discard/Cancel. Cancel or a failed operation retains the current draft.
Level lifecycle operations persist separately; **Add/Remove Section** are
draft edits until Save. Existing saved maps keep their own dimensions.
Unsupported models cannot be opened/overwritten. A compatible legacy
untyped Astraeum document requires explicit **Assign Astraeum and Open**;
do not use that to convert arbitrary games.

## Sections and dimensions

A **level** is a stage; its **sections** form one continuous world. To expand
that world, choose **Selected section** (or click its canvas area), **Add
Section**, then an available **North/East/South/West** preview and **Confirm
Add Section**. Cancel makes no changes. The new section is empty; it never
copies starts or clears existing content. Addition preserves pan/zoom and is
one undoable draft edit. Save the initial template before adding sections.
At most 16 active sections are supported.

The Connected Play message over the map can be closed with its **×** button.
It stays closed until the page is reloaded.

**Remove Section** previews identity, position and object count. Review start
and boundary warnings before confirming. Other sections are not moved.
At least one must remain; edit/reset a custom boundary first if it includes
the section. Removal is undoable, including after Save in the same session.
Up to 16 removed sections are retained, not evicted. Reopening retains archive
data but does not restore Undo history; there is no general archive-browser
restore workflow. See [developer invariants](docs/DEVELOPMENT.md#2-building-in-web-studio).

The Inspector's **Map Width/Map Height > Apply expansion** expands the
selected section's existing smaller map in 32-pixel increments up to 2048
per axis. Expansion is explicit and undoable; it adds empty space without
moving/scaling existing objects. There is no contraction control. Use a
boundary for a smaller playable region, or Add Section for another full area.

Astraeum's original Floor 1 footprint requires floor for walkability; an
empty section is not a promise of traversable terrain. Paint the intended
floor route, place starts on it and test both directions across a seam.
Objects cannot be moved across section ownership seams; place them in the
target section instead. The old standalone World workspace is retired;
its stored records remain separate and are not automatically attached.

For Astraeum, **Build Capacity** in the top toolbar shows a bar for the selected
section's current draft export-object count against the per-section limit.
It includes generated collision and blocked-area objects, turns amber at 90%,
and red above the limit. Screen readers can access the count and status. The
count updates with edits and Undo/Redo; it does not guarantee that other export validation, including
the combined level-wide object limit, will pass.
Generic Grid export is limited to one active level and section. Its Build
Capacity meter shows the selected section's authored object count.

## Assets

The bottom **Asset palette** is model-specific. Click a card to arm placement
and click the map, or drag it onto the canvas. Green/red previews show valid
placement or the reason for rejection. **Large/Medium/Small/List** changes
palette presentation only, remembered in this browser.

**Import Assets** accepts an individual PNG, animated GIF, or supported
static **PixelLab ZIP**.
Your system controls the file chooser. After validation, Studio shows artwork
to the left of each filename and its dimensions. ZIP entries include their
path and direction when available. Check the preview, enter asset name, type (**Prop artwork**,
**Character artwork**, **Item artwork**), artist and source/license credit,
then Import. Each declared static direction becomes a palette asset.
Animated PixelLab ZIP exports are rejected, not converted. GIF previews animate
and default to Character artwork. Import writes project-scoped
assets/catalog records; Save then persists placements in the level.

For an individual **PNG**, collision starts **Decorative**. Choose **Solid**
to see a translucent red rectangle over the image. Drag inside the rectangle to move it;
drag any edge or corner to resize it. Put its top edge on the visible landing
surface, not the transparent padding. Import saves this default; new
placements copy it. GIF/PixelLab ZIP imports remain Decorative.

The selected PNG placement's Inspector has a **Solid/Decorative** checkbox
and **Edit Colliders**. Its **Stock box** and additional attached boxes are
visible on the canvas, including existing placements without reimporting.
In normal **Select**, clicking a box immediately enters collider editing and
shows its eight handles, whether nothing or the artwork was selected before.
There is no need to open **Edit Colliders** first. Choose a box in the Inspector when boxes overlap;
all boxes use the same translucent red fill and solid red border, and the
chosen box has eight red handles. Only that box has handles; the artwork's
yellow handles are hidden while editing colliders. **Add Box Collider** adds a box to
that placement (up to 16 additional boxes); **Remove Selected Box** removes
only the chosen box. Numeric collider coordinates use the artwork's top-left.
These edits affect only that placement, never the imported asset default.

For any selected box, drag an edge to move only that edge, drag a corner to
resize both dimensions with the opposite corner fixed, or drag inside to
move the whole box. Click the artwork outside its boxes, or choose
**Done Editing Colliders**, to return to artwork editing and its yellow handles.
Moving the artwork carries every attached box; its yellow map
handles proportionally resize the artwork and all attached boxes together.
Artwork Width/Height also scales attached boxes.

A standalone **Collision box** from Game Assets needs no Edit Colliders
step: in Select, clicking anywhere inside its current rectangle immediately
shows the same red resize handles. It uses the same edge, corner and
interior drags, remains independent of artwork, and blocks at the edited
edges in Play. Both kinds stay inside their owning artwork/map bounds.
Each gesture is one Undo/Redo edit; **Save** and reopen retain all box
positions and sizes. Existing Decorative imports stay Decorative until a
placement is explicitly changed.

Source PNG/GIF/ZIP metadata bytes and credit/hash records are preserved.
Artwork does not gain AI, combat or exit behavior from its appearance.
Generic Grid can explicitly opt into the Heat Field behavior below.
Solid PNGs add only rectangular blocking. GIFs retain their animation; assigning
Generic Grid player playback is a separate setting below. Use built-in Aries/slime
spawns and the canonical stairs rune for supported gameplay. Imported prop
artwork can use static Paint/Fill; character/item artwork remains single-place.
Image pixels retain their world size; transparent margins can make visible
art look smaller than its placed bounds. PNG copies can be explicitly resized
in the Inspector; thumbnails do not define world size.

Limits: ZIP <=16 MiB, <=40 entries, <=16 MiB uncompressed total; PNG/GIF <=4 MiB,
dimensions <=2048 x 2048; <=32 images. GIFs require at least two complete frames.
ZIPs accept only PNGs and
`metadata.json` (metadata limit 1,000,000 bytes). Unsafe paths, duplicates,
unreferenced images and invalid dimensions/data are rejected. Identical images
in a project are rejected without overwriting existing files.
This is **asset import, not universal source-game ZIP import**.

To remove an imported asset, click its palette card, then **Delete Asset**
beside **Import Assets** and confirm. Remove existing placements or player
assignments and save their levels first. Studio checks recoverable maps too.
Deletion removes the selected palette entry and preserves the original import
files and credits.

## Generic Grid Heat Fields

Drop a Heat Field onto a PNG/GIF placement to reuse the covered artwork, or
use **Attach Heat Field** in the Inspector. Online Studio opens Inspector at
the heat settings when you drop a field, even on an already selected object.
Choose **Heat mode** and **Peak damage per second** and resize with the orange
handles.
A solid PNG keeps its collider. Choose **Color Based** for the warm pixel
rules below or **Uniform** for full damage across the field regardless of
color. Configured background contact heat still applies in either mode.
The stronger effect applies once on the same object.

These are opt-in **Generic Grid** experiments in local Studio Play, not
Astraeum behavior or an Engine export/multiplayer feature. Existing artwork
stays harmless without reimporting.

**Try blue ice that hurts on contact without changing color.** Select the solid
PNG in Generic Grid. Check **Attach Heat Field**, choose **Heat mode > Uniform**
and set **Peak damage per second** to 20. Keep the collider. Leave **Receive
heat from background** off. Use **Edit Heat Area** to align the orange handles
with the landing surface. A player standing on the field for one second loses
20 HP. Color Based ignores blue pixels. Uniform applies continuously while
the player touches the field and can also affect the sides.

**Try a lava-heated platform:**

1. Place an imported lava/background PNG or GIF behind the intended platform.
   In **Select**, select that placement, scroll to the Inspector's **Heat and
   health**, and check **Use as heat background**. Keep it **Decorative** if
   it should not block movement. Marked backgrounds draw behind other objects.
2. Select the placed solid rock. Check **Receive heat from background**,
   choose that placement in **Heat background**, and set **Peak damage per
   second (contact)** (for example 30). Its stock and additional boxes remain
   independently editable; heat does not change them.
3. Choose **Player Settings > Movement > Side-view Jump / Flap**. In Play,
   land on different ends of the rock. Each contact samples the designated
   background at the player's actual feet in world coordinates, not its
   average color. Tint is also local: a dark end stays safe/untinted while
   a yellow end heats the rock. Space in Keyboard Only, or right-click in
   Keyboard + Mouse, takes off and immediately ends contact damage.

**Try a PNG/GIF explosion:**

1. Select a placed PNG/GIF and check **Attach Heat Field**, then set
   **Peak damage per second**. For a PNG, uncheck its Solid/Collision checkbox
   if it should be traversable; attaching heat never adds/removes collision.
   GIFs already have no solid collision.
2. Alternatively choose **Game Assets > Heat Field**, click an empty map
   position, then choose its **Source artwork** in the Inspector. Set field
   width/height and peak DPS. This independent placement displays its source
   artwork inside those bounds without adding a blocker.
3. Fly through it in Play. Its current decoded animation frame controls both
   the visible artwork and heat, including growth, fading, transparency and
   GIF disposal. Original frame delays/loop count are retained (sub-20ms
   delays use the same 100ms minimum-delay convention as player GIFs).
   A non-looping GIF holds its last frame: use a dark/transparent last frame
   to end its heat.

Pure bright yellow reaches peak DPS, orange is weaker, and pure bright red
deals 15% of peak. Dark (red channel <=64), transparent, gray, blue and green
pixels give zero; brightness, saturation and alpha reduce warm-pixel heat.
Area heat uses the strongest intersecting pixel of the target's physical
circle/boxes (or artwork bounds for a non-solid object), not an image-wide
average. Several touching boxes from one placement cannot multiply its
damage. Different heat-source placements can stack. Damage uses elapsed
**simulation** time, not render rate.

Players start at 100 HP; select a player start to
change **Maximum health**. Select another object and check **Enable health**
to make it a target. Player health appears above the Play view; placed
health-enabled objects show HP above their artwork. At **0 HP** static objects stay
visible; players die and use the Starting lives rule below. Restart Play to reset HP.
Other objects are static targets, not new AI/physics actors.

All heat settings, source choices and maximum HP use normal Undo/Redo,
**Save** and reopen. Current Play HP is not saved. Moving/scaling a PNG carries
its attached heat with the artwork; standalone fields stay independent.
A deleted/archived background or unassigned source produces a visible Play
error, not silently harmless heat. Animated heat requires current Chrome/Edge
with GIF `ImageDecoder`; limits are 512 frames/16 million decoded pixels per
source (32 million for a scrolling background) and 32 million per prepared
level. Original files/credits are unchanged.

**Verified:** focused simulation checks and real Chrome authoring/Play checks
using disposable games cover save/reopen, Undo/Redo, local safe/hot tint and
contact, takeoff, non-solid PNG/GIF airborne damage, health-enabled objects
and animation pixels in single-section and connected Play.
**Engine ZIP export is not supported:** it explicitly rejects heat/health
settings instead of exporting a harmless or incorrect approximation.

## Generic Grid player lives

Open **Player Settings**, select **Player 1** or **Player 2**, and set
**Starting lives** with the number field's up/down arrows (minimum 1, default 3).
Each player has an independent setting, even when Player 2 inherits artwork.
Check **Infinite** beside the number to disable it; unchecking restores the
previous number. **Save** and reopen retain both choices on the level root,
including while editing another section. Current run counters are not saved.

At 0 HP a finite player loses exactly one life. Starting with **1** means the
first death ends that player's run. With lives left, the player respawns at
full health on the nearest safe solid imported PNG ledge. Selection considers
the shortest horizontal distance across a scrolling panorama's seam and all
active connected sections. It checks physical body clearance, full-width foot
support, playable geometry and area/contact heat over the next simulation tick.
If there is no safe ledge, the authored start for that player is used.
Respawning resets vertical velocity, flap budget and the old wingbeat clip.
Infinite players keep respawning and the lives display shows **∞**.
At zero finite lives, the player stays defeated and cannot move/flap; the HUD
says **Game over**. Stop and start **Play** to restore the configured lives.

Safe ledge selection is local to Studio. Engine uses authored starts for respawning. New character profiles include lives in export. For old games with custom lives, edit a profile in Player Settings and save to include profiles first.

## Scrolling backgrounds

In Generic Grid, select a placed imported PNG/GIF and check
**Inspector > Background, heat and health > Use as scrolling background**.
Use **Player Settings > Movement > Side-view Jump / Flap** for a flying rider.
Undo/Redo, **Save** and reopen retain the setting on that placement.

The editor and Play fit the artwork to the **level height**, preserve its proportions,
and use its resulting width as the playable span. For a 1560 x 156
ten-panel image and a 2048-high level, that span is **20480 x 2048**.
The camera keeps the rider centered horizontally, including across the seam;
this height-fit view takes precedence over the normal camera zoom.
Crossing the far right wraps the rider to the left without resetting height,
vertical velocity, flight state or horizontal speed. Reversing crosses the
same seam back. Releasing horizontal input holds scenery displacement while
the GIF keeps animating; gravity and heat still run.

**Use as heat background** lets a solid PNG receiver sample the visible
panorama at its contact point. **Attach Heat Field** makes the panorama's
warm pixels affect airborne bodies too, including bodies straddling the
wrap seam. Both use the same height-fit coordinates and decoded GIF clock
as drawing; neither requires reimporting existing artwork.

Keep **one active section** and reset custom boundaries before enabling scrolling.
Studio opens on the selected player's starting panel. **Fit all** shows the
entire loop. Jump with **Panel**, zoom with the wheel, and middle-drag to pan.
The numbered square guides appear with Grid. Place or drag across the guides,
turn Snap off for free placement, or enter exact X and Y in the Inspector.
Each placement appears once per loop. The background stays behind the scene
and ignores canvas clicks. Select it with **Backdrop** or in the hierarchy.
Move outlying objects inside the original map before disabling the panorama.

**Heat map** previews the backdrop alone. Move the pointer to read the
world coordinates and heat percentage. Cool pixels darken, red indicates a
weak source and yellow indicates peak heat. Drag **Frame** to freeze any
phase for placement. The overlay never enables damage. Each Play session
starts its own animation clock. Use Chrome or Edge for animated heat.

For the supplied higher-resolution example, import
`studio/panoramas/lava-heat-1280x128.gif` as Prop artwork. On an existing
scrolling GIF select **Backdrop → Panorama GIF** and choose the entry
marked **HD**. This updates the attached field and preserves the placement
ID used by heated rocks. Save the level. For a new level, place the GIF
once and check **Use as scrolling background**. Studio pairs this file with
a 3840 × 384 WebM automatically. The 20480 × 2048 span is in world units.
The GIF defines the heat pixels and timing. The larger visual supplies the
scenery, with GIF fallback while buffering. Other GIFs still work on their own.

Engine ZIP export rejects scrolling backgrounds. This feature runs in Studio Play.

## Layers, selection and editing

**Layers** has visibility and lock toggles; terrain starts locked. Show and
unlock the target layer before selecting, painting or filling. Visibility
affects editor presentation, not a way to delete runtime content. Layer/type
and draw order are model-defined; moving an object retains them.

Use **Select**, then click on the canvas or hierarchy; Shift-click toggles,
empty-canvas drag makes a marquee, and Ctrl+A with the canvas focused selects
visible/unlocked objects in the active section. Hierarchy layer headings
expand/collapse. Inspector transforms refer to the asset pivot in world
pixels, not necessarily its top-left corner. It shows common/mixed values
for multiple selections and supports shared offsets/compatible collision.

Drag, nudge, **Duplicate**/Ctrl+D, Delete or Inspector edits use Undo/Redo
(Ctrl+Z / Ctrl+Y). Arrow nudges are normally 5 world pixels, but a selection
containing forced-grid assets nudges by 32. **Snap** controls supported
transforms; terrain, spawns and stairs always obey their required alignment.
**Grid** visibility is independent.

**Clear Level Contents** previews category counts and skipped locked content;
choose categories and confirm. Hidden layers are included, locked layers
preserved. One Undo restores the operation. Empty/start-free drafts can be
saved, but Play fails explicitly until required starts are restored.

An **Unresolved collision** from a historical migration remains a real
invisible blocker in Play. Use **Review next**, then **Assign artwork**,
**Keep as collision box**, or **Delete (removes collision)** after reviewing
the stated outcome. These actions are undoable; migration history is not a
command to erase original backups.

## Tile Paint

In Generic Grid or Astraeum Tower, import three static PNGs as **Prop artwork**.
Choose **Tool → Tile Paint**, then choose **Beginning**, **Middle** and **End**.
Each menu shows the PNG next to its asset name, source filename and dimensions.
Click a row or use the arrow keys and Enter. Esc closes the open menu without
changing the piece. The chosen thumbnail stays visible beside each name.
Browsers without popover support use a standard text menu. Drag horizontally in
either direction. Studio aligns the tops, repeats the middle at native resolution
and crops only the last repeat to fit. Art with matching edges works best.
Each stroke must fit inside one section or panorama and can reach 2048 px.

Each drag creates one editable platform and one red box. The individual pieces'
stock boxes do not stack. With **Snap** on, the length follows the 32 px grid.
The box covers whole 32 px rows from the top. Shorter artwork gets transparent
space to fit a single row. With Snap off, a new box matches the full artwork.

Press **Esc** to return to Select. Drag either gold end handle to lengthen or
shorten the platform. Click the red box to move it or drag its sides or corners.
**Done Editing Colliders** brings back the gold handles. Length changes keep
the box's left and right margins. To paint another platform with the same
pieces, select one and return to Tile Paint. Each stroke or edit takes one Undo.

**Save Level** keeps the recipe editable. **Export Game** packages a PNG for
each distinct combination of artwork and size, with credits and the authored
collision geometry. Repeats use no additional placements. Generic Grid counts
one object per stroke. Tower counts the platform and its collision in Build
Capacity. Keep collider widths and heights in multiples of 32 px for Engine
export. Existing game export restrictions still apply, including the local
Generic Grid heat and side-view features.

## Paint

Choose **Tool > Paint**, explicitly choose an eligible asset in the palette,
then drag. The Paint panel names the current asset:

| Setting | Meaning |
| --- | --- |
| Brush size | 1 x 1, 2 x 2, 4 x 4 or 8 x 8 cells: 32, 64, 128 or 256 world pixels per side, not artwork scaling |
| Density (%) | Integer 1-100; default 100. Placement probability, not opacity or image size |
| Minimum spacing | Integer 0-2048 world-pixel gap between same-layer footprints; default 0. Floor on another layer does not exclude props |

Terrain, opted-in walls/static props and imported prop artwork are brush
eligible. Spawns, characters, items, unique gameplay objects, stairs and
collision boxes remain single-place. Unsupported brush controls explain why
they are disabled; palette click/drag placement still works.

The cursor outline is the brush influence area; artwork previews show actual
footprints, which can extend beyond it. Density is stable during a stroke:
retracing does not reroll or stack. Spacing checks neighboring sections too.
Fast strokes cover intermediate cells. At 100% density/zero spacing, floor
terrain uses continuous cell replacement; identical cells are no-ops.
Static copies retain footprint, pivot and collision defaults.

Green previews are valid; red rejects the whole stroke for locks, hidden
layers, missing bounds or capacity. A static footprint straddling a seam is
skipped/countable, never split or resized. The brush itself must stay within
existing sections even at low density. Escape cancels. One Undo covers a
committed stroke across the supported working set (at most two sections).
Save is still required.

## Rectangle Fill

Choose **Tool > Rectangle Fill**, select an eligible palette asset, drag the
rectangle, review the preview/counts, then **Apply fill** or **Cancel fill**.
Choosing an asset in Fill selects it without placing a stray object; no
default asset is silently chosen. Cancel/Escape returns to Select.

Fill repeats terrain, walls and static props at their configured footprint.
Horizontal/vertical gaps are integers 0-2048 world pixels. **Skip overlaps**
preserves same-layer objects; **Allow overlaps** keeps both. Other layers do
not block object fill. Optional collision can be enabled on new copies;
required collision stays required and existing objects are not overwritten.
Terrain instead replaces cells.

**Generate border** is off by default. Choose a separate 32 x 32 terrain/wall
asset for a one-cell ring **inside** the rectangle. Unlock/show both target
layers. There is no internal border at section seams. This decorative ring
does not define a playable boundary; Astraeum's Wang autotile edges are also
not newly generated collision.

Partial edge footprints and seam-straddling object slots are left empty and
counted. Preview reports targets, borders and skipped/allowed overlaps.
Apply revalidates locks, bounds, capacity and stale previews atomically;
one Undo covers changed sections (at most two per working set). Pending
Fill blocks conflicting edits, Save and Play until Apply/Cancel.

## Boundaries

Choose **Tool > Boundary**, then **Grid area** or **Lasso polygon**. Drag a
grid rectangle or trace a closed polygon; points snap to the 32-pixel grid.
Review the playable-cell preview, then **Apply boundary**, **Cancel preview**
or **Reset to default**. Escape cancels the draft.

The default playable area follows the active-section union; custom boundaries
restrict it, including holes. Boundaries are root-owned and enforced in Play,
separate from decorative floor/wall borders. Applying/resetting uses history
and remains draft-only until Save. Repair an invalid boundary/start rather
than expecting Play to relocate the player.

## Camera and Player Settings

Middle-drag or Space-drag pans the editor; wheel and +/- change editor zoom.
These do not resize artwork or change gameplay camera settings.

**Player Settings > Gameplay camera zoom** is 0.5-2.0 in 0.1 steps (default
1.0), saved with the level. Change it in Edit mode and Save. Larger values
show less world at larger apparent size; smaller values show more. Play
follows the player, clamps to world bounds and centers a world smaller than
the viewport, without automatic fit-to-window scaling. Connected Play uses
the level root's camera zoom, not whichever section happens to be selected.

Astraeum's **Level ambient brightness** is an integer percentage from 0 to
100 (default 20). Change it in Edit mode and Save; it applies to the whole
level regardless of the selected section, including when its original root
section is archived. Studio Play uses the authored value, and exporting a
saved campaign includes it in the level's lighting.

**Control mode** is a local browser preference, not per-character
or server match configuration. Opening settings clears held input.

Generic Grid instead exposes **Player artwork**: select any imported PNG for
**Idle**, regardless of its Prop/Character/Item category, and an animated
Character GIF for **Walk** on the root section. Existing PNGs do not need to
be reimported or recategorized. Save persists these assignments; Default keeps the built-in player.
Choose **Player 1 / Player 2** to edit each player's Idle/Walk pair and select
which authored player start Studio Play previews. Existing assignments remain
Player 1's. Player 2 defaults to **Use Player 1 artwork**; uncheck it to start
with a copy and edit Player 2 independently. Recheck it to inherit Player 1's
current artwork again. Both players may use the same assets. Save keeps both
pairs, while the preview-player selection is local to the current editor session.
Studio still previews only one player at a time, not two-player networking.
Delete Asset refuses assets used by either player's saved or current assignments.
For platform/flying previews, choose **Movement > Side-view Jump / Flap**
in Player Settings on the level root, then Save. Existing levels stay
**Top-down** unless changed. Left/Right or A/D moves horizontally.
**Keyboard Only:** press **Space** to jump/flap.
**Keyboard + Mouse:** **right-click the Play canvas** to jump/flap; Space
does not flap, and the canvas context menu is suppressed.
Mode changes take effect immediately in Play and clear held controls.
Each accepted press adds one upward boost. Holding does not repeat; Up/Down
controls flight when you select Free flight. Gravity continues between presses.
**Jumps per airtime** offers One (default), Fixed number (2-100), or Unlimited.
Landing on Solid blocks, Collision boxes or the bottom playable boundary
resets the budget; hitting a ceiling does not. These are solid platforms,
not one-way platforms. Unlimited is not hover: sparse taps descend, balanced
taps hold roughly level, and quicker taps climb, subject to world collision.
Each player's optional **Jump / Flap** Character GIF includes the downstroke
and return frames in the assigned GIF. During a playing wingbeat, each valid
Space/right-click press immediately adds the saved **Bump on Jump** boost, subject
to the existing rise-speed cap and jumps-per-airtime limit. These presses do
not restart, interrupt, extend, or queue the visual cycle or its cooldown.
The slider directly below Jump / Flap is level-wide: **20% = 5 units**,
**50% (default) = 6.875**, and **100% = 10**, with linear interpolation.
Save the level to retain it. The initial flap strength is unchanged.
Held Left/Right continues diagonally through each boost. Landing does not
cut a wingbeat short. Once it finishes, a fresh press can start the next one.
Rejected/exhausted presses do not animate. The initial side-view impulse accounts for
the selected GIF cycle duration so full Joust wingbeats can sustain flight;
top-down movement and horizontal speed are unchanged.
Next to Jump / Flap, optional **Air Idle** accepts any imported PNG regardless
of category: use a wings-up soaring pose. In side-view, a wingbeat takes priority
while airborne; after its cycle ends, Air Idle appears even during horizontal
movement. Walking off a ledge shows Air Idle immediately, without a flap.
Leave Air Idle unassigned to use Idle (or the default circle) while airborne.
After any active wingbeat finishes, landing restores Idle or Walk according to movement. Air Idle keeps the last
horizontal facing and mirrors after moving right, just like Idle.
Player 2's Use Player 1 artwork includes both Jump / Flap and Air Idle.
Both assignments persist per player and block asset deletion while referenced.
Top-down ignores these airborne poses.
Artwork files/credits and existing Idle/Walk assignments are preserved.
Play uses Walk during actual movement, mirrors it when facing right, and
restores Idle when stopped, keeping it mirrored after moving right and
unmirrored after moving left. Both use the last nonzero horizontal direction;
vertical movement does not change it, including in connected sections. These controls are
hidden in Astraeum; ambient brightness remains Astraeum-only.
The matching Engine feature branch supports both movement modes and assigned
player animations. GIFs placed directly as map objects still block export.

### Attack in Generic Grid

Open **Player Settings**, pick Player 1 or Player 2, expand **Attack** and check
**Enable Attack**. Player 2 uses Player 1's attack until you clear **Use Player 1
attack**. Old levels open with Attack off. Changing behavior loads its effect
defaults. Your choice of artwork, damage and cooldown stays in place.

| Effect | Default reach and timing |
| --- | --- |
| Stationary | Follows the player for 200 ms, 24 px ahead with a 20 px radius and 90° arc |
| Expanding | Grows from 20 to 70 px over 400 ms in a 120° arc |
| Traveling | Moves at 400 px/s for up to 800 px or 2 seconds, with a 16 px radius and full circle |

Try **Use current pose** and **Built-in effect** first. For custom art, choose
a PNG or character GIF for the player pose and a separate PNG or GIF for
the effect. Both are optional. Player poses face left and can mirror to the
right. Effect images face right. Press **Preview** or scrub through the timing.
Drag the colored handles or enter exact values. **Save Level** keeps your changes.

In **Play**, use **F**, **left click** to aim and attack, or **RT** on a standard
controller with the canvas focused. Side-view jumps remain separate. The
default pose lasts 300 ms, releases after 100 ms and allows movement. Each
attack deals 20 damage once per target and has a 500 ms cooldown. Holding the
button repeats only when enabled.

Studio previews one player. Test damage with two people on the matching Engine
branch. Generic Grid currently supplies player targets. For **Export Game** use
one level and one section with two open starts. GIFs assigned to player slots or
effects become credited PNG animation sheets with timing data. Each clip must
fit 256 frames and a 2048 × 2048 sheet. Heat, custom lives, scrolling backgrounds
and placed GIF objects still block export. Existing collider restrictions apply.
Older Engine builds lack these settings.

### Astraeum controls

| Astraeum mode | Controls |
| --- | --- |
| Keyboard Only | WASD move; arrows dodge; Space attacks; H uses a healing herb |
| Keyboard + Mouse | Arrows move; pointer aims; left click attacks; hold right mouse + arrow to dodge; H uses a herb |
| Game Controller | Standard pad: left stick moves; right stick aims; RT attacks; B/Circle + direction dodges; Y uses a herb |

Focus/click the Play canvas. Blur/disconnect clears input; after transitions,
release held controls to neutral before continuing. Physical controller
hardware remains unverified. Generic Grid supports WASD/arrows movement;
choosing a Tower mode does not give it Tower combat/controller gameplay.
Chests open automatically once when a player approaches within 46 world pixels;
no chest Interact key or controller button is used.

## Choosing multiplayer rules with Claude

Before implementing rules, discuss cooperative versus competitive play,
unlimited versus limited lives, respawn delay/safety, completion conditions,
shared versus individual progression, scoring/rewards/HUD, and player-start
assignment/maximum players with Claude.

An **optional Dots and Squares baseline** is to clear all enemies, advance
together, increase difficulty, respawn after a configurable delay, and show
player/team stats. Claude should explain the tradeoffs and actual support,
recommend a coherent starting point, and let **you decide before changes**.
This is not an Astraeum requirement or a ready-made Studio mode.

See the [decision guide and source-confirmed support](docs/DEVELOPMENT.md#multiplayer-game-rule-discussion-with-anh).
Some protocol settings exist, but game code must consume them; Player Settings
does not configure multiplayer rules. Current local Play is not verified
multiplayer, and two authored starts do not prove two-player support.

## Play, combat and rune destinations

**Play** uses the selected level, including unsaved edits and **all active
sections**, not just the selected section or the game's designated start.
Generic includes movement/camera/collision and opt-in Heat Fields/health.
Astraeum uses its combat, dodge,
lighting, Halberd and authored slimes. Aries starts with 500 HP/100 stamina;
slimes have 36 HP. Inspector combat values are **read-only**, fixed in the
Tower module; positioning/removing starts/spawns is authored, per-character
stats, AI, weapons and match rules are not.
An empty Add Level draft has no player starts; Play reports the missing start
instead of generating one. Astraeum needs an Aries start; Generic Grid needs
both player starts.

Play's lighting controls adjust ambient brightness, player light radius,
intensity/softness and **Fully lit** for that mounted preview. They are not
per-character stats or saved level-light authoring controls.

Astraeum's built-in herbs, glowcaps and gems auto-collect once when nearby.
Herbs add one inventory item; H uses one to restore up to 30 HP, but does not
consume it at full health. Glowcaps and gems are tracked in the original run
inventory; no mushroom use, crafting or shop is implemented. Approaching within
46 world pixels opens a closed chest once and spills pickups; no Interact input
is required. The Inspector selects **Normal** (2-4 items) or **Treasure** (4-6 items). Normal
rewards choose herb twice-weighted, mushroom, amethyst twice-weighted, sapphire,
ruby or emerald, plus 10-16 Floor 1 baseline gold. Treasure rewards choose
herb, sapphire, ruby, emerald, mana crystal twice-weighted or amethyst, plus
24-39 gold. New chests default to Normal. Barrels, crates and pots remain
decorative because the original defines no attack durability or drops.
Collected/opened state and run inventory persist across connected level
transitions and revisits in the same Play run; Stop or a new Play resets them.
They are runtime-only and never change the editor draft or saved design.
The existing opened-chest renderer caches the filtered artwork instead of
applying a Canvas filter every frame; preserve this fix when changing skin
rendering. Its focused checks are recorded in the
[developer guide](docs/DEVELOPMENT.md#astraeum-collectible-and-chest-interactions-current-implementation).

To connect Astraeum levels:

1. Prepare and Save the destination in the same game, with exactly one active
   Aries start on safe walkable ground.
2. Select the built-in **Stairs rune** on the canvas/hierarchy (unlock its
   layer if needed). In the behavior-first Inspector choose **Destination
   level (this game)**, then **Arrival player start (active section)**.
   Choosing the level clears the old start; it does not choose one for you.
3. Check the validation message and Save the source level. Play may also test
   an unsaved source reference; other destination levels load their saved
   complete active sections.

The violet rune, not a decorative/generated door, is the exit. Every living
authored slime across active sections keeps it locked; archived sections do
not contribute. Nearby prompt: **Defeat N remaining slimes**. Once unlocked:
**Enter the rune to continue**. Entering strictly within 40 world pixels
activates automatically; if already there when the last slime dies, it
activates then. **No E/X/Square Interact is required.** The Inspector and
help describe automatic entry.

One attempt per entry prevents duplicate requests. A destination spawn already
inside a rune does not bounce: leave and re-enter to arm it. Missing/deleted
destinations, blocked/missing/ambiguous starts and invalid worlds show specific
errors. A failed load retains the source encounter and visible error; it
does **not** retry every tick. Leave/re-enter to retry, or Stop and repair.
No fallback arrival tile is invented.

Transitions preserve HP, stamina and facing, reset held/combat transient state,
and create a fresh authored encounter. Revisiting the original level uses
the captured unsaved source draft; gameplay does not save progress.
**Stop** (or Escape during active Play) restores the original editor draft,
active section, selection, pan/zoom, history and saved baselines, even after
visiting another level. Stop also cancels an in-flight load.

## Save and error recovery

**Save / Ctrl+S** persists the complete selected level: active/archive
membership and documents atomically to the local SQLite store. It is not a
Git commit, export or upload. Confirm **Saved** before leaving. Undo/Redo
history is session-local; saved state and a browser preference are different.
Draft edits are not a durable autosave/recovery guarantee.

| Symptom | Safe response |
| --- | --- |
| **Save failed - unsaved** and alert | Read/capture the specific HTTP/network error; the draft/history remain. A refresh of other UI must not hide this failure |
| Lost response/network/5xx uncertainty | Retry Save to reconcile the same pending operation; edits made meanwhile remain dirty. Do not undo/remove an uncertain newly added section first |
| HTTP 409 conflict | Do not overwrite revisions, discard or reload. Preserve the draft/request and error, compare the current server baseline with developer help, then reconcile intentionally |
| HTTP 400 validation | Repair the named field/object. If a valid current document is rejected by an older running API, preserve it before arranging an authorized API restart |
| Play fails to start | Read the visible Play error, return to editing, repair starts/floor/collisions/boundary/capacity and try again |
| Exit error | Keep the source encounter; leave/re-enter for a deliberate retry or Stop to repair. Do not re-save a destination already confirmed saved as a generic cure |
| Blank/loading tab or busy port | Preserve a dirty draft first; inspect web/API logs, network errors and owning process. Do not start browser retry loops or kill/restart someone else's service |

There is no general UI "download dirty draft" feature. If Save cannot succeed,
keep the tab alive and have an assistant preserve the **exact** pending level
payload/documents, membership/revisions and identity to a separate recovery
artifact, verify it, and arrange a consistent database backup before a risky
reload/restart. A screenshot or a stale checked-in template is not the draft.
Do not post credentials or unrelated private data with diagnostics. Vite can
reload served-source edits too: preserve first, not only before manual reload.

Migration backups are SQLite-owned; use consistent SQLite backup procedures
(accounting for WAL), not live-file replacement. Unknown/failed migrations
must remain explicit errors, never silently rewritten. Detailed recovery
evidence in the developer guide is historical, not an instruction to replay
an old Save against the current database.

## Evidence and unfinished features

**Confirmed implementation** means source/controller/public-contract inspection.
**Focused-test evidence** means only the tested runtime/event/API behavior;
substituted DOM/Canvas I/O is not native-browser visual acceptance.
**Manual verification** means the user's specifically recorded observation.
**Unfinished** is not a claim that no supporting public API exists.

| Capability | Current scope and evidence |
| --- | --- |
| Editor, levels, assets, Paint/Fill, boundaries and Save | Implemented; focused checks and historical segmented browser evidence in [DEVELOPMENT.md Section 5](docs/DEVELOPMENT.md#5-verification), not a fresh full acceptance pass |
| Section movement/camera/collision, explicit-Save section edits, asset painting | Separate user manual confirmations recorded; do not broaden them to every feature |
| Automatic Astraeum progression and exact Stop restoration | Focused disposable real-runtime/registered-input fixtures passed; native-browser acceptance not established |
| Connected native-browser acceptance | Still open; recorded startup attempts blocked at **Opening Floor 1...**. Do not relaunch loops or call this passed |
| Arbitrary source-game ZIP adaptation | Assistant-guided inspection/extraction/porting, not an implemented universal importer |
| Complete-game export | Export Game is available for saved Astraeum campaigns and Generic Grid projects with exactly one active level and section. Enter **Game Name**, **Version** (for example `1.0.1`) and **Author**; package IDs remain `astraeum` and `generic-grid`, respectively, and individual artwork credits are preserved. Save and export or Cancel when the draft is dirty. Generic Grid exports placed artwork, built-in shapes, both player starts and authored blockers with no exits; extra active content produces an actionable error in the dialog. A disposable copy of the saved Astraeum campaign was rejected because active Level2 has no authored exit to Level3; add the intended explicit rune destination in the Inspector and Save. No saved Astraeum ZIP has been produced; see the [Engine handoff](docs/GAME-EXPORT-HANDOFF.md) |
| Export reports no safe reserved start | Provide a second safe floor cell within the playable boundary. For the campaign's starting level, the selected kit requires that cell in the same section as Aries; later levels can use another active section. |
| Export reports an unsupported object collision | The selected kit cannot represent the exact small optional collision on barrels, crates, pots or chests. The error identifies the level, section and object; change or disable its collision before exporting. Studio does not silently resize it. |
| Server upload / deployment | No Studio upload/publish workflow or verified Astraeum server installation. A disposable Generic Grid ZIP was uploaded by a regular user to an updated local Engine; no deployment was performed |
| Multiplayer / online play | No established Astraeum multiplayer, authoritative-server, online lobby or collaborative editing support. Local preview proves none of these |
| Configurable match rules | No Studio match-rule authoring or Tower consumption of generic protocol defaults; Player Settings is controls/camera, not rounds, teams, wins or lobby settings |
| Other gameplay/tooling | Astraeum's source-backed pickups and chest loot are implemented game-specifically; imported animation/AI, player death/respawn, other enemies, spells, crafting/shops, procedural generation, audio authoring, shared gameplay libraries and PixelLab API integration remain unfinished here |

**Engine web-client release (2026-11-18):** Engine
[PR #8](https://github.com/scottzastrow/multiplayer-game-engine/pull/8)
updates the production host's session-creation selector; it does not change
the public SDK or Developer Kit. Studio was then pinned to kit 0.5.0 at Engine
revision `d0f46931f56b90298b3209010581a0ffd7f79561`; no kit upgrade or Studio
application change was part of that release. The Engine's authenticated deployed
browser acceptance is still pending, and this note does not claim Studio or
multiplayer acceptance.

The [Wednesday checklist](docs/DEVELOPMENT.md#wednesday-delivery-checklist)
separates demo evidence from delivery promises. **T042 stays open.**

## Joust starter in hosted Studio

When the operator installs the original Ostrich project, sign in and choose
**Open Game → Joust**. Look for **Sample** beside the saved project title.
Opening it creates one private editable copy in your own account. Choose
**Save Level** to keep changes. Use **Open Game** again and look for **Your
copy** to resume. Opening the list alone does not create a copy. If you
already have a different game with this name, it stays intact and the new
copy gets a numbered suffix.

Published Joust artwork is delivered automatically to every existing starter
copy and is included when a new account opens Joust. Refresh an open editor
after saving drafts to see newly delivered pieces in the asset palette.
Your levels, imported artwork and existing collider settings stay yours.
If you later remove a starter piece, **Get starter artwork** lets you add it
back whenever you choose.

Use Studio **Play** for the preview. The existing Generic Grid export limits
still apply to side-view games. The sample does not create an Engine lobby.

## AI Creator

Open a **single-section Generic Grid** game and choose **AI Creator** in the
right sidebar. Each feature has its own small JavaScript file (an adjunct),
events, allowed commands and Inspector settings. A game can use up to eight.

### Make and revise a rule

1. In hosted Studio, choose **New**, type “Give each player one point every
   second. Make the point value editable.” and choose **Generate draft**.
2. Review the code and settings. Try **Test draft**. In this example, a
   ten-second simulation should give each sample player ten points.
3. Type “Make it five points instead” and choose **Revise draft**. Check the
   changes and test again. The expected total is now 50 each. Use **Restore
   draft** to step back through revisions while this feature stays open.
4. Choose **Apply to game**, check the new controls in **Inspector**, then
   choose **Save Level**. Use **Play** to check real behavior. To edit it later,
   select that file in **Game adjunct**. Applying a revision updates the same
   file. Studio Undo covers applied changes.
5. **Export Game** packages saved files and settings for an adjunct-enabled
   Engine. **Download draft ZIP** is a separate handoff with the current
   draft, active design, saved levels, artwork and credits.

Local Studio lets you import a .js file, edit, test, apply and play without a
provider. The initial time bonus is an example. Adjust the declaration when
importing your own code. **Test draft** checks the proposed set of files and
simulates just the edited file at 30 ticks per second for up to ten seconds.
It uses two sample players, sample attack events and entries into referenced
zones. No saved scores or levels change. Live multiplayer, physics, and
interactions among files still need gameplay testing.

If a test fails, **Use error in request** prepares an editable follow-up in
hosted Studio. For a reported API gap, **Download API request TXT** saves the
request, suggested gap and available events and commands for human review.
The current commands award points and complete a match. They can respond to
ticks, zone entry and Attack events. Use **attack.hit** for points on each
hit or **player.defeated** for points on a defeat. Both identify the attacker
as **playerId** and the other player as **targetId**. **Test draft** supplies
sample events even with Attack off. For real hits, enable Attack and **Hit
players** in Player Settings and play with two players in Engine.
A generated request never installs a new Engine capability.

### What gets shared

Hosted generation shares AI Assistance's Daily Usage allowance. **Stop** can
still count. Import, testing, restoring and downloading use no prompts.
Generation sends the request, movement mode, Attack status and a limited
list of file and resource IDs to OpenAI. Select a placed object before asking
about “this object” to prioritize its zone. **Revise draft** also sends the
current JavaScript, its declaration and up to two recent requests for this
draft. Other source files, artwork bytes, chat history and full maps stay out
of the request. Remove private data from your prompt, settings and code first.

Recent requests and up to five draft versions stay in this editor session
for the current feature. Save applied changes or download a draft before
switching games, levels or files, or reloading. If Inspector or Undo changes
the same file while you edit, download your draft before choosing **Reload
applied version**.
