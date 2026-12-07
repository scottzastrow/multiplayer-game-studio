# Generic Grid v1 model

Shared, versioned starter code, not a saved game or an Astraeum template.
`src/project.js` owns the independent primitive catalog, document validation,
placement geometry, renderer and runtime-map derivation.
`src/runtime.js` adapts that document to the installed public
`@multiplayer-game/local-preview` and `@multiplayer-game/theme-sdk` exports.
It implements only radius-8 player movement (4 pixels per fixed tick),
bounded by the map and explicitly placed 32-pixel blockers. No Tower artwork,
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
Imported PNG assets are stored under the saved project's `assets/` directory;
the shared starter code retains the built-in primitive catalog.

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
