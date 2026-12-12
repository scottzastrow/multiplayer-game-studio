import { attackPlayer, attackPreview } from "./attack-play.js";
import {
  MAP_CELL_SIZE,
  qualifyConnectedMapReference,
  validateConnectedMapDefinition
} from "@multiplayer-game/theme-sdk";
import * as generic from "../../games/generic-grid-v1/src/project.js";
import { genericPlayerRenderer } from "../../games/generic-grid-v1/src/runtime.js";
import { createCircleMover } from "../../games/generic-grid-v1/src/exact-collision.js";
import { bindFlapPointer, canFlap, handleFlapKey, heldMovement, stepSideView } from "../../games/generic-grid-v1/src/side-view.js";
import { playerWingbeat } from "../../games/generic-grid-v1/src/flap-animation.js";
import { createGenericHeat, mountHeatHud } from "../../games/generic-grid-v1/src/heat.js";
import { createPlayerLives } from "../../games/generic-grid-v1/src/lives.js";
import { createScrollingBackground } from "../../games/generic-grid-v1/src/scrolling-background.js";
import * as tower from "../../games/astraeum-tower/src/project.js";
import { drawDesign as drawTower, fixedDecorations } from "../../games/astraeum-tower/src/design-render.js";
import { createTowerGameModule, towerSettings } from "../../games/astraeum-tower/src/game.js";
import { drawPlayer, towerSkinFactory } from "../../games/astraeum-tower/src/skin.js";
import { ASTRAEUM_MODEL } from "../project-identity.js";
import { sectionOrigin, worldToSection } from "../world-coordinates.js";
import {
  appendCollisionRectangles, blockedSectionCells, cellRectangles, defaultBoundaryCells, playableBoundaryCells
} from "../playable-boundaries.js";

const CELL = MAP_CELL_SIZE;
const metadata = Object.freeze({ id: "studio-connected-movement", version: "1.0.0", stateSchemaVersion: 1 });

export function createConnectedPreview(sourceSections, { mapId, model, assetCatalog, rootDocument,
  arrival, playerState, interactionState, requireNeutral = false, playerIndex = 0, artwork = null }) {
  if (![generic.MODEL, ASTRAEUM_MODEL].includes(model)) throw new Error("Unsupported connected Play model.");
  const isTower = model === ASTRAEUM_MODEL;
  const project = isTower ? tower : generic;
  const sections = sourceSections.map(({ sectionId, mapId, gridX, gridY, document }) => ({
    sectionId, mapId, gridX, gridY, origin: sectionOrigin(gridX, gridY),
    document: project.validateFloorDocument(structuredClone(document), assetCatalog)
  }));
  const root = sections.find(section => section.mapId === mapId) ??
    (rootDocument?.id === mapId ? { document: project.validateFloorDocument(structuredClone(rootDocument), assetCatalog) } : null);
  if (!root) throw new Error("The selected level's root section is missing. Reopen the level before Play.");
  const wingbeat = !isTower && root.document.movementMode === "side-view"
    ? playerWingbeat(root.document, artwork, playerIndex) : null;
  const flapTicks = wingbeat ? wingbeat.ticks + 1 : 0;
  const requiredStarts = isTower ? ["spawn-aries"] : ["generic-player", "generic-player-2"];
  for (const assetId of requiredStarts) {
    const count = sections.reduce((sum, section) =>
      sum + section.document.objects.filter(object => object.assetId === assetId).length, 0);
    if (count !== 1) throw new Error(`Connected Play needs exactly one ${assetCatalog[assetId].label} across the selected level (found ${count}).`);
  }
  const playable = root.document.playableBoundary
    ? playableBoundaryCells(root.document.playableBoundary, sections) : defaultBoundaryCells(sections);
  const blockers = [];
  const occupancies = new Map();
  const blockedCells = new Map();
  const blockedByObject = (position, radius) => blockers.some(rect => {
    const x = Math.max(rect.x, Math.min(position.x, rect.x + rect.width));
    const y = Math.max(rect.y, Math.min(position.y, rect.y + rect.height));
    return (position.x - x) ** 2 + (position.y - y) ** 2 < radius ** 2;
  });
  const maps = sections.map(section => {
    const { document, origin } = section;
    const { bounds, cellSize, objects, collisions, spawns } = project.createFloorSection(document, assetCatalog);
    const grid = isTower ? tower.floorDocumentGrid(document, assetCatalog) : null;
    const blocked = blockedSectionCells(bounds, origin, playable, grid);
    if (isTower) {
      occupancies.set(`${section.gridX},${section.gridY}`, tower.cellOccupancy(document));
      blockers.push(...tower.collisionRects(document).map(rect => ({
        ...rect, x: rect.x + origin.x, y: rect.y + origin.y
      })));
    } else {
      blockers.push(...document.objects.filter(object =>
        object.type === "collision" ||
        (assetCatalog[object.assetId]?.imported && assetCatalog[object.assetId]?.collision === "optional"))
        .flatMap(object => generic.placementColliders(object).map(rect => ({
          ...rect, x: rect.x + origin.x, y: rect.y + origin.y
        }))));
    }
    const rectangles = cellRectangles(blocked).map(rect => ({
      x: rect.x * CELL, y: rect.y * CELL, width: rect.width * CELL, height: rect.height * CELL
    }));
    blockedCells.set(section.sectionId, blocked);
    return {
      id: section.sectionId, origin,
      map: appendCollisionRectangles({
        bounds, cellSize, objects, collisions,
        spawns: isTower ? spawns.filter(spawn => spawn.id !== "reserved-player-spawn") : spawns
      }, rectangles)
    };
  });
  if (isTower) {
    const owner = maps.find(section => section.map.spawns.length);
    const start = owner.map.spawns[0].position;
    const primaryPosition = { x: owner.origin.x + start.x, y: owner.origin.y + start.y };
    let reserved = false;
    // The public world requires two distinct walkable starts, even for one actor.
    // Keep Tower's unused compatibility slot on existing playable geometry.
    reserve: for (const section of maps) {
      for (let y = CELL / 2; y < section.map.bounds.height; y += CELL) {
        for (let x = CELL / 2; x < section.map.bounds.width; x += CELL) {
          const position = { x: section.origin.x + x, y: section.origin.y + y };
          if (blockedCells.get(section.id).has(`${(x - CELL / 2) / CELL},${(y - CELL / 2) / CELL}`) ||
              (position.x === primaryPosition.x && position.y === primaryPosition.y) ||
              blockedByObject(position, 4)) continue;
          section.map.spawns.push({ id: "reserved-player-spawn", kind: "player", position: { x, y }, radius: 4 });
          reserved = true;
          break reserve;
        }
      }
    }
    if (!reserved) throw new Error("The public connected runtime requires two distinct walkable start cells. Keep the Aries start and provide another open cell inside the playable boundary.");
  }
  const world = validateConnectedMapDefinition({
    formatVersion: 1, id: root.document.id, name: root.document.name, cellSize: CELL, sections: maps
  });
  const previewStart = requiredStarts[isTower || playerIndex>=2 ? 0 : playerIndex];
  const primarySection = sections.find(section =>
    section.document.objects.some(object => object.assetId === previewStart));
  const primary = primarySection.document.objects.find(object => object.assetId === previewStart);
  if (arrival && (arrival.sectionId !== primarySection.sectionId || arrival.startId !== primary.id)) {
    throw new Error("The destination player start is missing, deleted or inactive. Select an active Aries start in the exit Inspector.");
  }
  const startId = qualifyConnectedMapReference(primarySection.sectionId, isTower ? "aries-start" : primary.id);
  const bounds = {
    x: Math.min(...sections.map(section => section.origin.x)),
    y: Math.min(...sections.map(section => section.origin.y)),
    right: Math.max(...sections.map(section => section.origin.x + section.document.bounds.width)),
    bottom: Math.max(...sections.map(section => section.origin.y + section.document.bounds.height))
  };
  const options = {
    world,
    settings: isTower ? towerSettings : { moveDistance: 4 },
    seed: 1,
    roster: [isTower
      ? { accountId: "aries", username: "Aries", joinedOrder: 0 }
      : { accountId: "player", username: "Player", joinedOrder: 0 }],
    viewer: { accountId: isTower ? "aries" : "player", role: "player" },
    moduleFactory: isTower
      ? createTowerGameModule(primarySection.document, assetCatalog, {
        mapId,
        interactionState,
        primaryStartId: startId,
        playerState,
        strictArrival: Boolean(arrival),
        sections: sections.map(({ sectionId, origin, document }) => ({ sectionId, origin, document }))
      })
      : {
      metadata,
      validateSettings: settings => settings?.moveDistance === 4,
      create(context, settings) {
        const scrolling = createScrollingBackground(sections, assetCatalog, artwork, playerIndex);
        const heat = createGenericHeat(sections, assetCatalog, artwork, scrolling);
        const entities = scrolling?.entities ?? context.entities;
        const attacks = attackPreview(root.document, playerIndex, context, scrolling, blockers, artwork?.attackSheets);
        let input = { x: 0, y: 0 };
        let press = null;
        let tick = 0;
        const moveCircle = scrolling?.moveCircle ?? createCircleMover((position, delta, radius) =>
          context.geometry.moveCircle(position, delta, radius), blockers);
        let lives;
        return {
          stateSchemaVersion: 1,
          initialize() {
            if (!context.connectedMap) throw new Error("Connected Play requires the public world runtime.");
            const starts = scrolling ? context.connectedMapSpawns.map(scrolling.authoredSpawn) : context.connectedMapSpawns;
            const profile=root.document.characters?.players[playerIndex];
            const start = profile && playerIndex>=2 ? {radius:8,position:{x:profile.x,y:profile.y}}
              : starts.find(spawn => spawn.qualifiedId === startId);
            if (!start) throw new Error("The authored player start was not resolved by the runtime.");
            lives = createPlayerLives(sections, assetCatalog, root.document, playerIndex, start, heat, scrolling,
              (position, radius) => scrolling ? scrolling.isWalkable(position, radius)
                : context.geometry.isWalkable(position.x, position.y, radius));
            for (const spawn of starts.filter(spawn => spawn.kind === "player")) {
              if ((scrolling ? !scrolling.isWalkable(spawn.position, spawn.radius)
                : !context.geometry.isWalkable(spawn.position.x, spawn.position.y, spawn.radius)) ||
                  blockedByObject(spawn.position, spawn.radius)) {
                throw new Error(`Player start ${spawn.sectionId}/${spawn.id} is blocked or outside the playable boundary. Move the start or edit the boundary before Play.`);
              }
            }
            entities.add({
              id: "player", typeId: "connected-player", position: start.position, radius: start.radius,
              state: { facing: "west", moving: false, startId, ...lives.initialState(profile?.hp ?? primary.health?.maxHp ?? 100) }
            });
          },
          validateInput: value => (root.document.movementMode === "side-view" && value?.type === "flap" &&
            (value.duringWingbeat === undefined || typeof value.duringWingbeat === "boolean")) ||
            (value?.type === "move" && [value.x, value.y].every(component => Number.isFinite(component) && Math.abs(component) <= 1)),
          applyInput(_accountId, value) {
            if (entities.get("player").state.gameOver) return;
            if (value.type === "flap") {
              if (canFlap(entities.get("player"), tick, value.duringWingbeat)) {
                press = { duringWingbeat: value.duringWingbeat ?? false };
              }
            }
            else { attacks?.input(value); input = { x: value.x, y: value.y }; }
          },
          step(dt, nextTick) {
            tick = nextTick;
            const player = entities.get("player");
            if (player.state.respawning) {
              lives.step(entities,tick,()=>attacks.reset());
              return;
            }
            if (player.state.gameOver) {
              scrolling?.step(dt);
              heat?.step(dt, entities);
              return;
            }
            if (attacks?.advance) {
              const next=attacks.advance(tick,dt,player,input,!!press,moveCircle);
              press=null;
              entities.update(player.id,current=>({...current,position:next.position,state:{...current.state,...next.state}}));
              scrolling?.step(dt);
              heat?.step(dt,entities);
              lives.step(entities,tick,()=>attacks.reset());
              return;
            }
            const locked = attacks?.begin(tick, dt, player, input);
            const movement = locked ? { x:0, y:0 } : input;
            if (root.document.movementMode === "side-view") {
              const next = stepSideView(player, movement, press && !locked ? 1 : 0, root.document, tick,
                moveCircle, flapTicks,
                press?.duringWingbeat);
              press = null;
              entities.update(player.id, current => ({ ...current, ...next }));
              scrolling?.step(dt);
              heat?.step(dt, entities);
              attacks?.finish(entities.get("player"));
              lives.step(entities, tick, () => { press = null; attacks?.reset(); });
              return;
            }
            const scale = settings.moveDistance / Math.max(1, Math.hypot(movement.x, movement.y));
            let position = player.position;
            for (const axis of ["x", "y"]) {
              const candidate = moveCircle(position,
                { x: 0, y: 0, [axis]: movement[axis] * scale }, player.radius);
              if (!blockedByObject(candidate, player.radius)) position = candidate;
            }
            const facing = input.x ? input.x > 0 ? "east" : "west" : player.state.facing;
            const next = { position,
              state: { ...player.state, facing,
                moving: position.x !== player.position.x || position.y !== player.position.y }
            };
            entities.update(player.id, current => ({ ...current, ...next }));
            scrolling?.step(dt);
            heat?.step(dt, entities);
            attacks?.finish(entities.get("player"));
            lives.step(entities, tick, () => { press = null; attacks?.reset(); });
          },
          snapshot() { return { tick, player: entities.get("player"), ...(attacks ? {attack:attacks.view} : {}),
            ...(scrolling ? { scrollingBackground: scrolling.snapshot() } : {}),
            ...(heat ? { heat: heat.snapshot() } : {}) }; },
          results() { return { tick }; },
          dispose() { input = { x: 0, y: 0 }; }
        };
      }
    }
  };
  const sampleCell = (section, x, y) => {
    const point = worldToSection(section.origin.x + x * CELL, section.origin.y + y * CELL);
    const occupancy = occupancies.get(`${point.gridX},${point.gridY}`);
    return { floor: occupancy?.floor[point.y / CELL]?.[point.x / CELL] ?? false,
      wall: occupancy?.wall[point.y / CELL]?.[point.x / CELL] ?? false };
  };
  const scrolling = isTower ? null : createScrollingBackground(sections, assetCatalog, artwork, playerIndex);
  const heatScene = isTower ? null : createGenericHeat(sections, assetCatalog, artwork, scrolling);
  const drawWorld = (context, artwork, heatSeconds = 0, scrollingSnapshot = null) => {
    if (scrolling) scrolling.restore(scrollingSnapshot);
    for (const section of sections) {
      context.save();
      context.translate(section.origin.x, section.origin.y);
      context.beginPath();
      context.rect(scrolling?.viewport.x ?? 0, 0,
        scrolling?.viewport.width ?? section.document.bounds.width, section.document.bounds.height);
      context.clip();
      if (isTower) {
        drawTower(context, artwork, section.document, {
          grid: tower.floorDocumentGrid(section.document, assetCatalog),
          mode: "play", assetCatalog,
          sampleCell: (x, y) => sampleCell(section, x, y)
        });
      } else generic.drawDesign(context, artwork, section.document, {
        mode: "play", assetCatalog, heatScene, heatSeconds, scrollingBackground: scrolling
      });
      context.restore();
    }
  };
  return {
    options, sections, bounds, playerIndex, cameraZoom: root.document.cameraZoom ?? 1,
    isTower, primaryDocument: {
      ...primarySection.document,
      cameraZoom: root.document.cameraZoom ?? 1,
      ...(isTower ? {} : { characters:root.document.characters, playerAttack: root.document.playerAttack, player2Attack: root.document.player2Attack,
        playerSprites: root.document.playerSprites, player2Sprites: root.document.player2Sprites,
        movementMode: root.document.movementMode, jumpsPerAirtime: root.document.jumpsPerAirtime,
        forwardSpeed: root.document.forwardSpeed, bumpOnJump: root.document.bumpOnJump, playerLives: root.document.playerLives,
        player2Lives: root.document.player2Lives }),
      ambientBrightness: root.document.ambientBrightness
    },
    assetCatalog, drawWorld, requireNeutral, heatScene, scrolling,
    drawActor(context, artwork, player, tick) {
      if (isTower) {
        drawPlayer(context, artwork, {
          x: player.position.x, y: player.position.y + 8,
          facing: player.state.facing, moving: player.state.moving, frame: Math.floor(tick / 4)
        });
      } else {
        context.fillStyle = "#087f5b";
        context.beginPath();
        context.arc(player.position.x, player.position.y, player.radius, 0, Math.PI * 2);
        context.fill();
      }
    }
  };
}

export function connectedCamera(bounds, position, width, height, zoom) {
  const axis = (value, min, max, size) => max - min <= size
    ? (min + max - size) / 2 : Math.max(min, Math.min(max - size, value - size / 2));
  return { x: axis(position.x, bounds.x, bounds.right, width / zoom),
    y: axis(position.y, bounds.y, bounds.bottom, height / zoom) };
}

export function connectedSkin(preview, artwork, preferredControlMode) {
  if (preview.isTower) {
    const candles = [];
    const placedLights = [];
    for (const section of preview.sections) {
      const start = section.document.objects.find(object => object.assetId === "spawn-aries")?.transform;
      const decor = fixedDecorations(artwork,
        tower.floorDocumentGrid(section.document, preview.assetCatalog), start);
      candles.push(...decor.candles.map(candle => ({
        ...candle.light,
        x: candle.light.x + section.origin.x,
        y: candle.light.y + section.origin.y
      })));
      placedLights.push(...tower.objectLights(section.document, preview.assetCatalog).map(light => ({
        ...light, x: light.x + section.origin.x, y: light.y + section.origin.y
      })));
    }
    const collisionCount = preview.options.world.sections.reduce(
      (count, section) => count + section.map.collisions.length, 0
    );
    return towerSkinFactory(artwork, undefined, preview.primaryDocument, preview.assetCatalog,
      preferredControlMode, {
        bounds: preview.bounds, candles, placedLights, collisionCount, requireNeutral: preview.requireNeutral,
        draw: context => preview.drawWorld(context, artwork)
      });
  }
  return {
    metadata: { id: "studio-connected-movement-skin", version: "1.0.0",
      acceptedModuleId: metadata.id, acceptedStateSchemaVersions: [1] },
    mount(host) {
      const slot = host.slots.get("world");
      if (!slot) throw new Error("Connected Play requires a world slot.");
      const canvas = document.createElement("canvas");
      canvas.tabIndex = 0;
      canvas.dataset.testid = "connected-preview";
      canvas.setAttribute("aria-label", "Connected level movement preview");
      Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", outline: "none" });
      slot.append(canvas);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas 2D rendering is unavailable.");
      const playerRenderer = genericPlayerRenderer(slot, preview.primaryDocument, artwork, preview.playerIndex);
      const heatHud = mountHeatHud(slot);
      let controlMode = preferredControlMode ?? "keyboard-only";
      const help = document.createElement("p");
      const updateHelp = () => {
        help.textContent = preview.primaryDocument.movementMode === "side-view"
          ? `Side-view preview: Left/Right or A/D move; ${controlMode === "keyboard-mouse" ? "right-click jumps/flaps"
            : controlMode === "keyboard-only" ? "Space jumps/flaps" : "select Keyboard Only or Keyboard + Mouse to jump/flap"}; in-cycle presses add lift without restarting the wings.`
          : "Connected preview: Arrows/WASD move. Opt-in Heat Fields affect health; F / left click / RT attacks when enabled.";
      };
      updateHelp();
      host.slots.get("controls")?.append(help);
      const keys = new Set();
      const dispatchMovement = () => host.dispatchInput({ ...heldMovement(keys), ...attack?.intent() });
      const dispatchFlap = input => {
        dispatchMovement();
        host.dispatchInput({ ...input, duringWingbeat: playerRenderer.flapping });
      };
      const listeners = new AbortController();
      const attack = attackPlayer(canvas, listeners.signal, preview.primaryDocument, preview.playerIndex, artwork);
      const codes = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
        ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
      const neutral = () => { keys.clear(); host.dispatchInput({ type: "move", x: 0, y: 0 }); };
      window.addEventListener("studio:player-settings-mode-change", event => {
        if (!["keyboard-only", "keyboard-mouse", "game-controller"].includes(event.detail?.mode)) return;
        neutral();
        controlMode = event.detail.mode;
        updateHelp();
      }, { signal: listeners.signal });
      for (const name of ["keydown", "keyup"]) canvas.addEventListener(name, event => {
        if (handleFlapKey(event, name, keys, dispatchFlap,
          preview.primaryDocument.movementMode === "side-view", controlMode)) return;
        if (!codes[event.code]) return;
        event.preventDefault();
        if (name === "keydown") keys.add(event.code); else keys.delete(event.code);
        if (preview.primaryDocument.movementMode === "side-view") dispatchMovement();
      }, { signal: listeners.signal });
      bindFlapPointer(canvas, keys, dispatchFlap,
        preview.primaryDocument.movementMode === "side-view", () => controlMode, listeners.signal);
      for (const target of [canvas, window]) target.addEventListener("blur", neutral, { signal: listeners.signal });
      canvas.addEventListener("pointerdown", () => canvas.focus(), { signal: listeners.signal });
      document.addEventListener("visibilitychange", () => { if (document.hidden) neutral(); }, { signal: listeners.signal });
      let snapshot;
      return {
        handleSnapshot(value) { snapshot = value; },
        handleEvents() {},
        handleViewport() {},
        render() {
          if (!snapshot) return;
          dispatchMovement();
          const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
          const ratio = window.devicePixelRatio || 1;
          const panoramaView = preview.scrolling?.view(width, height, snapshot.player.position);
          const zoom = panoramaView?.zoom ?? preview.cameraZoom;
          canvas.width = Math.round(width * ratio);
          canvas.height = Math.round(height * ratio);
          const camera = panoramaView ?? connectedCamera(preview.bounds, snapshot.player.position, width, height, zoom);
          context.setTransform(ratio, 0, 0, ratio, 0, 0);
          context.fillStyle = "#22252b";
          context.fillRect(0, 0, width, height);
          context.imageSmoothingEnabled = false;
          context.setTransform(ratio * zoom, 0, 0, ratio * zoom, -camera.x * ratio * zoom, -camera.y * ratio * zoom);
          preview.drawWorld(context, artwork, snapshot.heat?.seconds ?? 0, snapshot.scrollingBackground);
          if (attack) attack.draw(context, playerRenderer, snapshot.player, camera, zoom, snapshot);
          else playerRenderer.draw(context, snapshot.player, camera, zoom, snapshot.tick);
          if (snapshot.heat) {
            if (preview.scrolling) preview.scrolling.drawCopies(context, () => preview.heatScene.drawHealth(context, snapshot.heat));
            else preview.heatScene.drawHealth(context, snapshot.heat);
          }
          heatHud.update(snapshot.player);
          canvas.dataset.heat = JSON.stringify(snapshot.heat ?? null);
          canvas.dataset.scrollingBackground = JSON.stringify(snapshot.scrollingBackground ?? null);
          Object.assign(canvas.dataset, { position: JSON.stringify(snapshot.player.position),
            playerState: JSON.stringify(snapshot.player.state),
            worldWidth: String(preview.scrolling?.bounds.width ?? preview.bounds.right - preview.bounds.x),
            worldHeight: String(preview.scrolling?.bounds.height ?? preview.bounds.bottom - preview.bounds.y),
            tick: String(snapshot.tick), cameraX: String(camera.x), cameraY: String(camera.y),
            cameraZoom: String(zoom), sectionCount: String(preview.sections.length) });
        },
        dispose() { neutral(); listeners.abort(); playerRenderer.dispose(); heatHud?.dispose(); canvas.remove(); help.remove(); }
      };
    }
  };
}
