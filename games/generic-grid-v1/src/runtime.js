import { attackPlayer, attackPreview } from "../../../studio/extensions/attack-play.js";
import { prepareAdjuncts, createAdjunctSession } from "../../../engine/artifacts/adjunct-sdk-v1/index.mjs";
import { adjunctResources } from "./project.js";
import { validateMapDefinition } from "@multiplayer-game/theme-sdk";
import { ASSET_CATALOG, collisionRect, createFloorMap, drawDesign, MODEL, placementColliders } from "./project.js";
import { bindFlapPointer, canFlap, handleFlapKey, heldMovement, stepSideView } from "./side-view.js";
import { playerWingbeat } from "./flap-animation.js";
import { createCircleMover } from "./exact-collision.js";
import { createGenericHeat, mountHeatHud } from "./heat.js";
import { createPlayerLives } from "./lives.js";
import { createScrollingBackground } from "./scrolling-background.js";

const metadata = Object.freeze({ id: MODEL, version: "1.0.0", stateSchemaVersion: 1 });
const opaqueBottomOffsets = new WeakMap();

export function opaqueImageBottom(image) {
  if (!image || !Number.isInteger(image.naturalWidth) || !Number.isInteger(image.naturalHeight) ||
      image.naturalWidth < 1 || image.naturalHeight < 1) {
    throw new TypeError("Player artwork must be a decoded image before its visible bounds are measured.");
  }
  const cached = opaqueBottomOffsets.get(image);
  if (cached !== undefined) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not measure the visible bounds of player artwork.");
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let bottom = 0;
  for (let y = canvas.height - 1; y >= 0 && !bottom; y--) {
    for (let x = 0; x < canvas.width; x++) {
      if (pixels[(y * canvas.width + x) * 4 + 3] !== 0) {
        bottom = y + 1;
        break;
      }
    }
  }
  bottom ||= image.naturalHeight;
  opaqueBottomOffsets.set(image, bottom);
  return bottom;
}

export function genericPreview(design, assetCatalog = ASSET_CATALOG, playerIndex = 0, artwork = null) {
  const wingbeat = design.movementMode === "side-view" ? playerWingbeat(design, artwork, playerIndex) : null;
  const flapTicks = wingbeat ? wingbeat.ticks + 1 : 0;
  const exactCollisions = design.objects.filter(object =>
    object.type === "collision" ||
    (assetCatalog[object.assetId]?.imported && assetCatalog[object.assetId]?.collision === "optional"))
    .flatMap(placementColliders);
  const map = validateMapDefinition(createFloorMap(design, assetCatalog));
  const start = design.objects.find(object =>
    object.assetId === (playerIndex === 1 ? "generic-player-2" : "generic-player"));
  const profile=design.characters?.players[playerIndex];
  const mapSpawn = profile && playerIndex>=2 ? {position:{x:profile.x,y:profile.y},radius:8}
    : map.spawns.find(spawn => spawn.id === start?.id);
  if (!mapSpawn) throw new Error(`Player ${playerIndex + 1} start is missing. Add its player start before Play.`);
  return {
    map, settings: { moveDistance: 4 }, seed: 1,
    roster: [{ accountId: "player", username: "Player", joinedOrder: 0 }],
    viewer: { accountId: "player", role: "player" },
    moduleFactory: {
      metadata,
      validateSettings: settings => settings?.moveDistance === 4,
      create(context, settings, roster) {
        const scrolling = createScrollingBackground([{ document: design }], assetCatalog, artwork, playerIndex);
        const heat = createGenericHeat([{ document: design }], assetCatalog, artwork, scrolling);
        const entities = scrolling?.entities ?? context.entities;
        const attacks = attackPreview(design, playerIndex, context, scrolling, exactCollisions, artwork?.attackSheets);
        const inputs = new Map();
        const presses = new Map();
        const moveCircle = scrolling?.moveCircle ?? createCircleMover((position, delta, radius) =>
          context.geometry.moveCircle(position, delta, radius), exactCollisions);
        const spawn = scrolling?.authoredSpawn(mapSpawn) ?? mapSpawn;
        const lives = createPlayerLives([{ document: design }], assetCatalog, design, playerIndex, spawn, heat, scrolling,
          (position, radius) => scrolling ? scrolling.isWalkable(position, radius)
            : context.geometry.isWalkable(position.x, position.y, radius));
        const adjuncts = design.adjuncts?.length ? createAdjunctSession(
          prepareAdjuncts(design.adjuncts,"generic-grid",adjunctResources(design,assetCatalog))) : null;
        const scores = new Map(roster.map(p=>[p.accountId,0]));
        let completed = false;
        let tick = 0;
        return {
          stateSchemaVersion: 1,
          get state() { return { tick }; },
          initialize() {
            if (scrolling && !scrolling.isWalkable(spawn.position, spawn.radius)) {
              throw new Error("Player start is blocked or outside the height-fitted panorama. Move the start before Play.");
            }
            roster.forEach(player => entities.add({
              id: `player:${player.accountId}`, typeId: "generic-player", radius: 8,
              position: spawn.position,
              state: { accountId: player.accountId, facing: "west", moving: false,
                ...lives.initialState(profile?.hp ?? start.health?.maxHp ?? 100) }
            }));
          },
          validateInput: input => (design.movementMode === "side-view" && input?.type === "flap" &&
            (input.duringWingbeat === undefined || typeof input.duringWingbeat === "boolean")) ||
            (input?.type === "move" && [input.x, input.y].every(value => Number.isFinite(value) && Math.abs(value) <= 1)),
          applyInput(accountId, input) {
            const state=entities.get(`player:${accountId}`)?.state;
            if (state?.gameOver || state?.respawning) return;
            if (input.type === "flap") {
              const player = entities.get(`player:${accountId}`);
              if (player && canFlap(player, tick, input.duringWingbeat)) {
                presses.set(accountId, { duringWingbeat: input.duringWingbeat ?? false });
              }
            }
            else {
              attacks?.input(input);
              inputs.set(accountId, { x: input.x, y: input.y });
            }
          },
          setPlayerPresence() {},
          step(dt, nextTick) {
            if (completed) return;
            tick = nextTick;
            for (const player of entities.values()) {
              if (player.state.gameOver || player.state.respawning) continue;
              const account = player.state.accountId;
              let input = inputs.get(account) ?? (attacks || design.movementMode === "side-view" ? { x: 0, y: 0 } : null);
              if (!input) continue;
              if (attacks?.advance) {
                const next=attacks.advance(tick,dt,player,input,!!presses.get(account),moveCircle);
                presses.delete(account);
                scores.set(account,scores.get(account)+next.points);
                entities.update(player.id,current=>({...current,position:next.position,state:{...current.state,...next.state}}));
                continue;
              }
              if (attacks?.begin(tick, dt, player, input)) {
                input = { x: 0, y: 0 };
                presses.delete(account);
              }
              if (design.movementMode === "side-view") {
                const press = presses.get(account);
                const next = stepSideView(player, input, press ? 1 : 0, design, tick,
                  moveCircle, flapTicks,
                  press?.duringWingbeat);
                presses.delete(account);
                entities.update(player.id, current => ({ ...current, ...next }));
                continue;
              }
              const scale = settings.moveDistance / Math.max(1, Math.hypot(input.x, input.y));
              const position = moveCircle(player.position,
                { x: input.x * scale, y: input.y * scale }, player.radius);
              const facing = input.x ? input.x > 0 ? "east" : "west" : player.state.facing;
              const next = { position,
                state: { ...player.state, facing,
                  moving: position.x !== player.position.x || position.y !== player.position.y } };
              entities.update(player.id, current => ({ ...current, ...next }));
            }
            scrolling?.step(dt);
            heat?.step(dt, entities);
            attacks?.finish?.(entities.get("player:player"));
            lives.step(entities, tick, player => { presses.delete(player.state.accountId); attacks?.reset(); });
            adjuncts?.step({tick,attackEvents:attacks?.events,ticksPerSecond:Math.round(1/dt),levelId:design.id,
              players:entities.values().map(p=>({id:p.state.accountId,...p.position,points:scores.get(p.state.accountId)})),
              addScore(id,n) { scores.set(id,scores.get(id)+n); },
              finish() { completed=true; context.requestCompletion({kind:"match",reason:"adjunct-complete"}); }
            });
          },
          snapshot() { return { tick, ...(attacks ? {attack:attacks.view} : {}), ...(adjuncts || profile ? {scores:Object.fromEntries(scores),completed} : {}), ...(heat ? { heat: heat.snapshot() } : {}),
            ...(scrolling ? { scrollingBackground: scrolling.snapshot() } : {}), players: entities.values().map(player =>
            ({ position: player.position, state: player.state })) }; },
          results() { return { tick, ...(adjuncts || profile ? {scores:Object.fromEntries(scores),completed} : {}) }; },
          dispose() { inputs.clear(); presses.clear(); }
        };
      }
    }
  };
}
export function genericPlayerRenderer(slot, design, artwork, playerIndex = 0) {
  const { idle, walk, flap, airIdle } = (playerIndex === 1 ? design.player2Sprites ?? design.playerSprites : design.playerSprites) ?? {};
  const idleImage = idle ? artwork?.imported[idle] : null;
  const walkImage = walk ? artwork?.imported[walk] : null;
  const flapImage = flap ? artwork?.imported[flap] : null;
  const airIdleImage = airIdle ? artwork?.imported[airIdle] : null;
  if ((idle && !idleImage) || (walk && !walkImage) || (flap && !flapImage) || (airIdle && !airIdleImage)) {
    throw new Error("Assigned Generic Grid player artwork is missing; reopen the project and check its imported assets.");
  }
  let animation = null;
  let animationKind = null, flapSerial = 0, flapUrl = null, playbackUntil = 0, playbackEndTick = 0, deaths = 0;
  const wingbeat = flapImage ? playerWingbeat(design, artwork, playerIndex) : null;
  const clearAnimation = () => {
    animation?.remove();
    animation = null;
    animationKind = null;
    if (flapUrl) URL.revokeObjectURL(flapUrl);
    flapUrl = null;
  };
  const isSideView = design.movementMode === "side-view";
  const sideViewFoot = player => player.position.y + (player.radius ?? 8);
  return {
    get flapping() { return animationKind === "flap"; },
    draw(context, player, camera, zoom, tick = 0) {
      if ((player.state.deaths ?? 0) !== deaths) {
        clearAnimation();
        deaths = player.state.deaths;
        flapSerial = player.state.wingbeatCount ?? player.state.flapCount ?? 0;
        playbackUntil = playbackEndTick = 0;
      }
      const airborne = design.movementMode === "side-view" && player.state?.grounded === false;
      const serial = player.state?.wingbeatCount ?? player.state?.flapCount ?? 0;
      const flapping = design.movementMode === "side-view" && wingbeat &&
        ((animationKind === "flap" && (tick < playbackEndTick || performance.now() < playbackUntil)) ||
          serial > flapSerial);
      const moving = Boolean(!airborne && player.state?.moving && walkImage);
      const pose = airborne ? airIdleImage ?? idleImage : idleImage;
      const kind = flapping ? "flap" : moving ? "walk" : null;
      if (animationKind !== kind) clearAnimation();
      if (!flapping) flapSerial = serial;
      if (kind) {
        const image = flapping ? flapImage : walkImage;
        if (!animation) {
          animation = document.createElement("img");
          animationKind = kind;
          if (flapping) {
            flapSerial = serial;
            playbackEndTick = tick + wingbeat.ticks + 1;
            flapUrl = URL.createObjectURL(wingbeat.blob);
            playbackUntil = performance.now() + wingbeat.durationMs + 1000 / 30;
            animation.onload = () => { playbackUntil = Math.max(playbackUntil, performance.now() + wingbeat.durationMs); };
          }
          animation.src = flapping ? flapUrl : image.src;
          animation.dataset.animation = kind;
          animation.dataset.press = String(player.state.flapCount ?? 0);
          animation.alt = "";
          Object.assign(animation.style, { position: "absolute", pointerEvents: "none", imageRendering: "pixelated" });
          slot.append(animation);
        }
        Object.assign(animation.style, {
          left: `${(player.position.x - image.naturalWidth / 2 - camera.x) * zoom}px`,
          top: `${((isSideView ? sideViewFoot(player) - image.naturalHeight : player.position.y - image.naturalHeight / 2) - camera.y) * zoom}px`,
          width: `${image.naturalWidth * zoom}px`,
          height: `${image.naturalHeight * zoom}px`,
          transform: player.state.facing === "east" ? "scaleX(-1)" : "none"
        });
      } else if (pose) {
        context.save();
        context.translate(player.position.x, player.position.y);
        context.scale(player.state?.facing === "east" ? -1 : 1, 1);
        const top = isSideView ? (player.radius ?? 8) - opaqueImageBottom(pose) : -pose.naturalHeight / 2;
        context.drawImage(pose, -pose.naturalWidth / 2, top);
        context.restore();
      } else {
        context.fillStyle = "#087f5b";
        context.beginPath();
        context.arc(player.position.x, player.position.y, 8, 0, Math.PI * 2);
        context.fill();
      }
    },
    dispose() { clearAnimation(); }
  };
}
export function genericSkin(design, assetCatalog = ASSET_CATALOG, artwork = null, playerIndex = 0,
  preferredControlMode = "keyboard-only") {
  const cameraZoom = design.cameraZoom ?? 1;
  return {
    metadata: { id: `${MODEL}-skin`, version: "1.0.0", acceptedModuleId: MODEL, acceptedStateSchemaVersions: [1] },
    mount(host) {
      const slot = host.slots.get("world");
      if (!slot) throw new Error("Generic preview requires a world slot.");
      const canvas = document.createElement("canvas");
      canvas.tabIndex = 0;
      canvas.setAttribute("aria-label", "Generic movement preview");
      canvas.dataset.testid = "generic-preview";
      Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", outline: "none" });
      slot.append(canvas);
      const context = canvas.getContext("2d");
      const playerRenderer = genericPlayerRenderer(slot, design, artwork, playerIndex);
      const scrolling = createScrollingBackground([{ document: design }], assetCatalog, artwork, playerIndex);
      const heatScene = createGenericHeat([{ document: design }], assetCatalog, artwork, scrolling);
      const heatHud = mountHeatHud(slot);
      const scoreHud = design.adjuncts?.length || design.characters?.enemies?.length ? document.createElement("output") : null;
      if (scoreHud) { scoreHud.className="creator-score"; slot.append(scoreHud); }
      let controlMode = preferredControlMode;
      const keys = new Set();
      const dispatchMovement = () => host.dispatchInput({ ...heldMovement(keys), ...attack?.intent() });
      const dispatchFlap = input => {
        dispatchMovement();
        host.dispatchInput({ ...input, duringWingbeat: playerRenderer.flapping });
      };
      const listeners = new AbortController();
      const attack = attackPlayer(canvas, listeners.signal, design, playerIndex, artwork);
      const neutral = () => { keys.clear(); host.dispatchInput({ type: "move", x: 0, y: 0 }); };
      window.addEventListener("studio:player-settings-mode-change", event => {
        if (!["keyboard-only", "keyboard-mouse", "game-controller"].includes(event.detail?.mode)) return;
        neutral();
        controlMode = event.detail.mode;
      }, { signal: listeners.signal });
      const codes = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
        ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
      for (const eventName of ["keydown", "keyup"]) canvas.addEventListener(eventName, event => {
        if (handleFlapKey(event, eventName, keys, dispatchFlap,
          design.movementMode === "side-view", controlMode)) return;
        if (!codes[event.code]) return;
        event.preventDefault();
        if (eventName === "keydown") keys.add(event.code);
        else keys.delete(event.code);
        if (design.movementMode === "side-view") dispatchMovement();
      }, { signal: listeners.signal });
      bindFlapPointer(canvas, keys, dispatchFlap,
        design.movementMode === "side-view", () => controlMode, listeners.signal);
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
          if (scoreHud) scoreHud.textContent = (snapshot.completed ? "Match complete · " : "") +
            "Score " + (snapshot.scores?.player ?? 0);
          if (!snapshot.completed) dispatchMovement();
          const viewportWidth = Math.max(1, canvas.clientWidth);
          const viewportHeight = Math.max(1, canvas.clientHeight);
          const pixelRatio = window.devicePixelRatio || 1;
          canvas.width = Math.max(1, Math.round(viewportWidth * pixelRatio));
          canvas.height = Math.max(1, Math.round(viewportHeight * pixelRatio));
          const player = snapshot.players[0]?.position;
          if (scrolling) scrolling.restore(snapshot.scrollingBackground);
          const panoramaView = scrolling?.view(viewportWidth, viewportHeight, player);
          const zoom = panoramaView?.zoom ?? cameraZoom;
          const worldViewportWidth = viewportWidth / zoom;
          const worldViewportHeight = viewportHeight / zoom;
          const cameraAxis = (position, worldSize, viewportSize) => worldSize <= viewportSize
            ? (worldSize - viewportSize) / 2
            : Math.max(0, Math.min(worldSize - viewportSize, position - viewportSize / 2));
          const cameraX = panoramaView?.x ?? cameraAxis(player?.x ?? design.bounds.width / 2, design.bounds.width, worldViewportWidth);
          const cameraY = panoramaView?.y ?? cameraAxis(player?.y ?? design.bounds.height / 2, design.bounds.height, worldViewportHeight);
          context.fillStyle = "#22252b";
          context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
          context.fillRect(0, 0, viewportWidth, viewportHeight);
          context.imageSmoothingEnabled = false;
          context.setTransform(pixelRatio * zoom, 0, 0, pixelRatio * zoom,
            -cameraX * pixelRatio * zoom, -cameraY * pixelRatio * zoom);
          drawDesign(context, artwork, design, {
            mode: "play", assetCatalog, heatScene, heatSeconds: snapshot.heat?.seconds ?? 0,
            scrollingBackground: scrolling
          });
          canvas.dataset.importedAssetIds = JSON.stringify(design.objects
            .filter(object => assetCatalog[object.assetId].imported).map(object => object.assetId));
          for (const activePlayer of snapshot.players) {
            if(activePlayer.state.respawning) continue;
            if (attack) attack.draw(context, playerRenderer, activePlayer, {x:cameraX, y:cameraY}, zoom, snapshot);
            else playerRenderer.draw(context, activePlayer, { x: cameraX, y: cameraY }, zoom, snapshot.tick);
          }
          if (snapshot.heat) {
            if (scrolling) scrolling.drawCopies(context, () => heatScene.drawHealth(context, snapshot.heat));
            else heatScene.drawHealth(context, snapshot.heat);
          }
          heatHud.update(snapshot.players[0]);
          canvas.dataset.heat = JSON.stringify(snapshot.heat ?? null);
          canvas.dataset.scrollingBackground = JSON.stringify(snapshot.scrollingBackground ?? null);
          canvas.dataset.position = JSON.stringify(player);
          canvas.dataset.playerState = JSON.stringify(snapshot.players[0]?.state);
          canvas.dataset.worldWidth = String(scrolling?.bounds.width ?? design.bounds.width);
          canvas.dataset.worldHeight = String(design.bounds.height);
          canvas.dataset.cameraX = String(cameraX);
          canvas.dataset.cameraY = String(cameraY);
          canvas.dataset.cameraZoom = String(zoom);
          canvas.dataset.worldScale = String(context.getTransform().a * canvas.getBoundingClientRect().width / canvas.width);
          canvas.dataset.pixelRatio = String(pixelRatio);
          canvas.dataset.tick = String(snapshot.tick);
        },
        dispose() { neutral(); listeners.abort(); playerRenderer.dispose(); heatHud?.dispose(); scoreHud?.remove(); canvas.remove(); }
      };
    }
  };
}
