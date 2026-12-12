import { isEditablePng, placementColliders } from "../../../studio/imported-collision.js";

export function playerLivesSettings(document, playerIndex = 0) {
  const p = document?.characters?.players[playerIndex];
  if (p && (playerIndex>=2 || !document[playerIndex===1?"player2Lives":"playerLives"])) {
    return {count:p.lives,infinite:p.infinite};
  }
  return document?.[playerIndex === 1 ? "player2Lives" : "playerLives"] ?? { count: 3, infinite: false };
}

export function validatePlayerLives(settings) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings) ||
      Object.keys(settings).sort().join(",") !== "count,infinite" ||
      !Number.isSafeInteger(settings.count) || settings.count < 1 || typeof settings.infinite !== "boolean") {
    throw new TypeError("Starting lives must be a whole number of at least 1, with an Infinite checkbox choice.");
  }
}

export function createPlayerLives(sections, catalog, document, playerIndex, start, heat, scrolling, isWalkable) {
  const settings = playerLivesSettings(document, playerIndex);
  const delay=(document.characters?.players[playerIndex]?.respawn??0)*30;
  const colliders = [], ledges = [];
  for (const { document: design, origin = { x: 0, y: 0 } } of sections) {
    for (const object of design.objects) {
      for (const rect of placementColliders(object)) {
        const box = { ...rect, x: rect.x + origin.x, y: rect.y + origin.y };
        colliders.push(box);
        if (isEditablePng(catalog[object.assetId])) ledges.push(box);
      }
    }
  }
  const nearestX = (x, around) => scrolling ? scrolling.nearestX(x, around) : x;
  const clear = (point, radius) => isWalkable(point, radius) && !colliders.some(box => {
    const x = nearestX(point.x, box.x + box.width / 2);
    const dx = x - Math.max(box.x, Math.min(x, box.x + box.width));
    const dy = point.y - Math.max(box.y, Math.min(point.y, box.y + box.height));
    return dx * dx + dy * dy < radius * radius - 1e-7;
  });
  const chooseLedge = player => {
    let best = null;
    for (const box of ledges) {
      if (box.width < player.radius * 2) continue;
      const left = nearestX(box.x + box.width / 2, player.position.x) - box.width / 2;
      const min = left + player.radius, max = left + box.width - player.radius;
      for (const x of [Math.max(min, Math.min(max, player.position.x)), (min + max) / 2, min, max]) {
        const position = { x: scrolling ? scrolling.wrapX(x) : x, y: box.y - player.radius };
        if (!clear(position, player.radius) || heat && !heat.isSafe(position, player.radius)) continue;
        const distance = (x - player.position.x) ** 2 + (position.y - player.position.y) ** 2;
        if (!best || distance < best.distance) best = { position, distance };
      }
    }
    return best ? { position: best.position, grounded: true } : { position: { ...start.position }, grounded: false };
  };
  return {
    initialState(maxHp = 100) {
      return { hp: maxHp, maxHp, livesRemaining: settings.infinite ? "infinite" : settings.count,
        deaths: 0, gameOver: false };
    },
    step(entities, tick, onDeath) {
      for (const player of entities.values()) {
        if (player.state.gameOver || player.state.hp > 0) continue;
        if(player.state.respawning) {
          if(tick>=player.state.respawning) entities.update(player.id,current=>({...current,
            state:{...current.state,respawning:0,hp:current.state.maxHp}}));
          continue;
        }
        const livesRemaining = settings.infinite ? "infinite" : player.state.livesRemaining - 1;
        const gameOver = livesRemaining === 0;
        const { position, grounded } = gameOver ? { position: player.position, grounded: false } : chooseLedge(player);
        entities.update(player.id, current => ({ ...current, position,
          state: { ...current.state, hp: gameOver || delay ? 0 : current.state.maxHp, livesRemaining, gameOver,
            ...(!gameOver && delay ? {respawning:tick+delay}:{}),
            deaths: current.state.deaths + 1, moving: false, velocityY: 0, jumpsUsed: 0,
            grounded,
            flapUntilTick: tick }
        }));
        onDeath(player);
      }
    }
  };
}
