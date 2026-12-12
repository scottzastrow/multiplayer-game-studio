// Keep each record in sync with the corresponding operating guide section,
// controls and export adapter. Match goals as well as names of UI controls.
const both = ["generic-grid-v1", "astraeum-floor-v2"];
const grid = ["generic-grid-v1"];
const sky = ["skyriders"];
const all = [...both, ...sky];

export const features = {
  terrain: {
    editors: both, match: /\b(?:floor|tile|terrain|cob+le ?stone|layer|lock\w*|unlock\w*|delet\w*|eras\w*|select\w*)\b/i,
    where: "Layers > Terrain",
    steps: "Show Terrain with the eye, unlock its padlock, then use Select on the map or Hierarchy. Delete removes a selected floor tile. Ctrl+Z undoes it.",
    combines: "Show and unlock the destination layer for painting or filling too.",
    limit: "Terrain starts locked. Hiding a layer does not remove objects. Skyriders has a fixed floor instead.",
    engine: "Layer locks control editing only."
  },
  collision: {
    editors: both, match: /\b(?:colli\w*|solid|decorative|block\w*|hitbox|invisible wall|unresolved|walk through)\b/i,
    where: "Select a placed PNG > Inspector > Solid or Edit Colliders",
    steps: "Use Solid for a blocker. Drag the red box or resize its edges or corners. Add Box Collider adds another. Done Editing Colliders returns to artwork editing.",
    combines: "A Generic Grid PNG can have both a collider and an attached Heat Field. An invisible independent blocker is Game Assets > Collision box.",
    limit: "GIFs have no solid box of their own. For a migration warning use Review next and inspect the blocker before choosing Assign artwork, Keep as collision box or Delete.",
    engine: "Use collider widths and heights in multiples of 32 px for export."
  },
  heat: {
    editors: grid, match: /\b(?:heat\w*|burn\w*|hot|ice|icy|lava|spikes?|hurt\w*|damag\w*|danger\w*|hazard\w*|harm\w*|dps|poison\w*|uniform|electri\w*|los\w* (?:health|hp))\b/i,
    where: "Select an imported PNG or GIF placement > Inspector > Attach Heat Field > Heat mode",
    steps: "Drop a Heat Field on the artwork to open Inspector at the heat settings. For damage independent of appearance choose Uniform. Set Peak damage per second above zero. Edit Heat Area resizes with orange handles independently of the collider. Align a narrow strip with the top surface to limit side contact.",
    combines: "Keep the PNG solid. Uniform requires no recoloring, additional image or background. Color Based samples warm pixels (yellow strongest, then orange and red). Blue, gray and transparent pixels give zero in that mode.",
    limit: "Uniform applies full continuous damage throughout the area, including transparent pixels and any touching sides. It is not a one-time landing trigger. A standalone Game Assets > Heat Field with Uniform and no source is invisible. A standalone Color Based field needs Source artwork.",
    engine: "Generic Grid Studio Play only. Heat and health settings block Engine ZIP export."
  },
  contact: {
    editors: grid, match: /\b(?:tint\w*|grounded|feet|contact heat|heat background|heat from|background heat|heat map|lava)\b/i,
    where: "Inspector > Use as heat background, then the solid PNG > Receive heat from background",
    steps: "Only for heat driven by scenery, choose the Heat background and Peak damage per second (contact). Side-view grounded feet sample its local color. This can tint the receiver.",
    combines: "Configured background contact continues in Color Based and Uniform modes. The stronger effect applies once on that placement.",
    limit: "Heat map only previews background pixels. For unchanged blue artwork use an attached Uniform field alone and leave background reception off.",
    engine: "Local Generic Grid Play only."
  },
  tile: {
    editors: both, match: /\b(?:tile paint|tilepaint|platform\w*|ledge\w*|bridge\w*|repeat\w*|three pieces|middle piece)\b/i,
    where: "Tool > Tile Paint",
    steps: "Import three static PNGs as Prop artwork. Choose Beginning, Middle and End. Drag horizontally. The middle repeats and the last repeat crops to fit. Esc returns to Select.",
    combines: "One platform starts with one collider. Resize with gold end handles. Edit the red collider separately. Done Editing Colliders brings back gold handles.",
    limit: "Each stroke stays within one section or panorama and is at most 2048 px. Longer spans require separate strokes.",
    engine: "Save Level retains the recipe. Export Game packages a PNG per distinct combination of art and size. Keep box dimensions in multiples of 32 px."
  },
  assets: {
    editors: both, match: /\b(?:artwork|palett\w*|asset\w*|pngs?|gifs?|pixellab|import\w*|sprite\w*)\b/i,
    where: "Asset palette > Import Assets",
    steps: "Choose a PNG, animated GIF or supported static PixelLab ZIP. Check its preview and type, supply credits, import and drag the palette card onto the map.",
    combines: "A PNG can start Decorative or Solid. Each new copy inherits that setting. Edit an individual placement in Inspector. A Character GIF can be assigned for Walk in Generic Grid.",
    limit: "Animated PixelLab ZIPs are unsupported. Importing artwork does not create gameplay behavior.",
    engine: "Save the level after placement. Generic Grid Engine export accepts compatible static art and rejects placed GIFs."
  },
  paint: {
    editors: both, match: /\b(?:brush\w*|paint\w*|fill\w*|spacing|density|scatter\w*)\b/i,
    where: "Tool > Paint or Rectangle Fill",
    steps: "Choose an eligible palette asset and drag to paint. For a rectangle preview the area and choose Apply or Cancel.",
    combines: "Paint offers Density and Minimum spacing. Scale with level keeps brushes square and scales with width. Tile Paint builds a single platform instead.",
    limit: "Hidden and locked layers block placement. Use Select for individual edits.",
    engine: "Placed objects count toward capacity. Export depends on their types."
  },
  creator: {
    editors: grid, match: /\b(?:ai[ -]?creator|creator tab|adjuncts?|(?:generate|revis\w*|test|restore|download) (?:a |the |my )?draft|apply to game|use error in request|api request|custom (?:code|rules?)|javascript|write (?:some )?code|(?:award|give|earn|add|score)\b.{0,40}\bpoints?|score\.add|match\.complete|zone\.enter|player\.defeated)\b|\.js\b/i,
    where: "AI Creator is a separate right sidebar tab for single-section Generic Grid. AI Assistance explains controls. Hosted AI Creator drafts one restricted JavaScript file (adjunct) per feature and shares Daily Usage. Local Studio has Import JavaScript, manual editing, Test draft and Apply to game. AI Assistance and AI generation require hosted Studio.",
    steps: "Hosted: New > Feature request > Generate draft. To revise, keep the draft open or select its file under Game adjunct, describe the change and choose Revise draft. Review and Test draft, then Apply to game, adjust exposed settings in Inspector and Save Level. A revision updates the same file. Restore draft steps back through recent AI versions in this editor session. Undo covers applied edits.",
    combines: "Test draft simulates only the edited file for up to ten seconds with two sample players, zone entries and sample Attack events. It costs no prompt and checks neither live physics nor multiplayer. Use error in request prepares an editable repair request. If a capability is missing, Download API request TXT saves the gap for review.",
    limit: "Up to eight files. Events include tick, zone.enter, attack.started, attack.released, attack.hit, attack.expired, attack.ready and player.defeated. Commands can only award positive points (score.add) or end the match (match.complete). Enable Attack for real hits. On a hit or defeat, playerId is the attacker and targetId is the target. Engine handles damage. No new controls, graphics or Engine APIs are installed.",
    engine: "Export Game includes applied and saved files and settings. Download draft ZIP is a handoff, not a playable Engine package."
  },
  attack: {
    editors: grid, match: /\b(?:attack\w*|combat|projectiles?|hitboxes?|fireballs?|(?:on|per|each|every) hit|cooldown|damage per hit|hit players|repeat while held|effect behaviou?r|stationary|travell?ing effect|expanding effect|player\.defeated)\b/i,
    where: "Generic Grid including the Joust starter, both top-down and side-view. Top toolbar > Player Settings > choose Player 1 or Player 2 > Attack > Enable Attack. Off on old levels. For separate Player 2 settings clear Use Player 1 attack.",
    steps: "No artwork needed. Keep Use current pose and Built-in effect or assign a left-facing player PNG or character GIF and a right-facing effect PNG or GIF. Press Preview or scrub Preview time. Drag blue for origin, gold for radius, green for traveling distance or purple for arc. Save Level keeps edits.",
    combines: "Effect behavior: Stationary follows the player at a fixed radius. Expanding grows from Start radius to End radius. Traveling moves forward until Distance or Effect time runs out. Changing behavior resets effect defaults. In focused Play press F, left click to aim and attack, or use controller RT. Jump and flap are separate.",
    limit: "Damage per hit defaults to 20 once per target. Check Hit players, Pass through solids and Pass through targets. Cooldown defaults to 500 ms. Repeat while held is optional. Release (ms) cannot exceed Pose (ms) or Cooldown (ms). Heat Fields are a separate hazard. Studio Play previews one player. Test actual player hits in Engine multiplayer.",
    engine: "Assigned player and Attack GIFs become PNG animation sheets within export limits. A GIF placed directly on the map is different."
  },
  characters: {
    editors:grid,match:/\b(?:npc[s]?|characters?|enemies|enemy|gravity|steering|attraction|players?|run|running|follow)\b/i,
    where:"In Generic Grid use the toolbar Player Settings. Choose Players, NPCs or Enemies. Add or duplicate a character. Choose View and movement to change the view and gravity.",
    steps:"Players has two permanent starts and supports up to eight slots. NPCs and Enemies each allow 16. Use Place start on map or edit Start X and Y for additional characters. Choose Directional artwork and an action, then set All directions or individual directions. Expand Attack to configure effects and damage.",
    combines:"Top-down uses Dots and Squares speed with Shift to run and steering toward aim. Side view has Jump / Flap or Free flight with left, right, up and down. Gravity ranges from 0 to 300 percent. Default enemies detect within 512 px. Attraction tunes pursuit. Start attack within controls the trigger distance.",
    limit:"Studio previews one human with computer characters. NPCs start idle. Enemies pursue directly and can get stuck behind obstacles.",
    engine:"Save Level and Export Game. The lobby reads the available human slots. NPCs and enemies take no seats."
  },
  movement: {
    editors: grid, match: /\b(?:flap\w*|fly\w*|flight|jump\w*|gravity|side[ -]?(?:view|scroll\w*)|speed|move\w*|rider|gif\w*|animat\w*|lives|respawn\w*|player 2)\b/i,
    where: "Player Settings > View and movement > Movement > Side-view Jump / Flap",
    steps: "Choose Jumps per airtime, including Unlimited for repeated flaps. Press Space in Keyboard Only or right-click the Play canvas in Keyboard + Mouse. Each press boosts once.",
    combines: "Player artwork supports Idle, Walk, Jump / Flap and Air Idle slots. Player 2 can inherit Player 1 artwork. Generic Grid Play previews one player at a time.",
    limit: "Two authored starts do not create a network session. Skyriders has separate local paired Play.",
    engine: "Side-view and player artwork export to the matching Engine branch. Character profiles include lives. Safe ledge respawn remains local."
  },
  panorama: {
    editors: grid, match: /\b(?:panorama\w*|backdrop|scroll\w*|wrapp?\w*|loop\w*|background\w*)\b/i,
    where: "Inspector > Use as scrolling background",
    steps: "Select a decorative imported PNG or GIF placement. Enable scrolling and use Backdrop to reselect it.",
    combines: "The image fits level height and wraps horizontally. Side-view Jump / Flap supports a flying preview.",
    limit: "Use a separate placement without solid colliders. Tile Paint platforms cannot be scrolling backgrounds.",
    engine: "Scrolling backgrounds block Generic Grid export."
  },
  export: {
    editors: grid, match: /\b(?:export\w*|engine|publish\w*|online|multiplayer|zip|network\w*|upload\w*|hosting)\b/i,
    where: "Generic Grid > Save Level > Export Game",
    steps: "Check for one active level with one active section at the origin, two distinct unobstructed starts and compatible artwork. Preserve the original draft before simplifying a project.",
    combines: "Tile Paint is supported subject to collider dimensions. Save Level and Play alone do not prove online compatibility.",
    limit: "Engine ZIP rejects heat and object health, legacy lives without profiles, scrolling backgrounds and placed GIF objects. Assigned player and Attack GIF clips must fit 256 frames and a 2048 × 2048 sheet.",
    engine: "Top-down and Side-view Jump / Flap export to an Engine with Attack and adjunct support. Skyriders is a separate project, not a way to convert a Generic Grid game."
  },
  tower: {
    editors: ["astraeum-floor-v2"], match: /\b(?:astraeum|tower|aries|exit\w*|rune\w*|slime\w*|chest\w*|stair\w*|campaign|export\w*|publish\w*)\b/i,
    where: "Astraeum Tower > Select a Stairs rune > Inspector",
    steps: "Set the destination level and a valid player start in the same game. Defeat remaining slimes before entering the rune. Nearby chests open automatically.",
    combines: "Generated doors are decorative. Review unresolved collision boxes if a route is blocked.",
    limit: "Generic Grid Heat Fields and Jump / Flap do not apply here.",
    engine: "Save the campaign and validate active levels, exits and arrivals through Export Game. Generic Grid's single-level limit does not apply."
  },
  skyriders: {
    editors: sky, match: /\b(?:skyriders|ledges?|arena|paired play|save a copy)\b/i,
    where: "Astraeum Skyriders > Save a copy",
    steps: "The floor is fixed. Use Select on a floating ledge and edit its size or position. Save Level keeps edits to your private copy.",
    combines: "Player Settings allows solo or paired local Play. Local paired Play and online multiplayer are separate.",
    limit: "One 960 × 540 arena, up to 31 floating ledges and at least one rune. Generic Grid Heat Fields and Tile Paint are unavailable.",
    engine: "Save the copy, then Export Game to download a ZIP or Publish to Engine in hosted Studio. Increase the version for a changed release. This does not convert another project."
  },
  build: {
    editors: both, match: /\b(?:section\w*|capacity|limit|expand\w*|level\w*|new game|resize map)\b/i,
    where: "New Game or Level > Add Level, Selected section > Add Section",
    steps: "Choose Start a new game, then 2D Top-Down or 2D Side View for Generic Grid. Open existing game lists saved games and starters. Add Level creates a separate empty stage. To grow the same level save the template, select an anchor, preview the direction and Confirm Add Section.",
    combines: "Build Capacity tracks the active section. Tower includes generated collision objects. Generic Grid counts design objects.",
    limit: "Up to 16 active sections in Studio. Add player starts to an empty level before Play.",
    engine: "Multiple sections in Generic Grid prevent Engine export."
  },
  support: {
    editors: all, match: /\b(?:error|fail\w*|save\w*|broken|invalid|stuck|start\w*|undo|help|assistance|inspector|thread|txt|quota|clipboard|copy my (?:prompt|question))\b/i,
    where: "Save Level, Play and AI Assistance. Hosted Studio opens AI Assistance by default. Selecting or placing an object opens Inspector. Select Inspector beside it for manual access. Return to AI Assistance to resume your draft. Opening a tab uses no prompts.",
    steps: "Preserve unsaved edits on an error. Ask for the specific warning without secrets. Check missing or blocked starts and collision boxes when Play fails. Never recommend reloading an unsaved draft.",
    combines: "Copy and Download TXT under a reply include your prompt and that answer. Thread TXT downloads all saved exchanges in order. Include editor context is optional.",
    limit: "AI Assistance provides guidance only. AI Creator can draft game rules in supported Generic Grid games. One active request per account, 100 prompts per account and 1,000 shared per day. Daily Usage shows personal usage. Green through 90%, yellow above 90%, red at full. Limits reset at midnight UTC. Failed or stopped attempts can count.",
    engine: "Saving a draft is separate from exporting or publishing."
  }
};
