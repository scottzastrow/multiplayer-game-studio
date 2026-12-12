import {
  adjunctCapabilities,
  adjunctEvents,
  createAdjunctSession,
  prepareAdjuncts,
} from "../../engine/artifacts/adjunct-sdk-v1/index.mjs";

// Never send an entire editor document. Include a selected object and existing
// bindings ahead of unrelated placements even on a densely painted level.
export function draftRequest(game, question, current, previous) {
  const { zones, images } = game.resources();
  const wanted = new Set();
  const d = current?.declaration;
  for (const [key, spec] of Object.entries(d?.settings ?? {})) {
    if (spec?.type !== "ref") continue;
    for (const v of [spec.default, d.values?.[key]]) wanted.add(spec.kind === "zone" ? v?.zoneId : v);
  }
  const chosen = zones.find((z) => z.zoneId === game.selectedZone);
  const priority = [chosen, ...zones.filter((z) => wanted.has(z.zoneId)), ...zones].filter(Boolean);
  return {
    action: "create",
    project: game.project,
    question,
    ...(current ? { current, previous: previous.slice(-2).map((q) => q.slice(0, 600)) } : {}),
    game: {
      movement: game.movement,
      attackEnabled: game.attackEnabled,
      existingIds: game.items.map((item) => item.declaration.id),
    },
    references: {
      selectedZone: chosen?.zoneId,
      zones: [...new Set(priority)].slice(0, 32).map(({ levelId, zoneId }) => ({ levelId, zoneId })),
      images: [...new Set([...images.filter((image) => wanted.has(image)), ...images])].slice(0, 32),
    },
  };
}

export function proposedItems(game, selected, item) {
  const items = [...game.items];
  if (selected) {
    const index = items.findIndex((old) => old.declaration.id === selected);
    if (index < 0) throw new Error("This adjunct was removed. Reopen the draft.");
    items[index] = item;
  } else {
    items.push(item);
  }
  prepareAdjuncts(items, "generic-grid", game.resources());
  return items;
}

export function changes(before, after) {
  const a = before?.declaration,
    b = after.declaration;
  const list = [];
  if (!a) list.push("New file " + b.id + ".js");
  else if (before.source !== after.source) list.push("JavaScript updated");
  for (const [key, title] of [
    ["events", "Events"],
    ["capabilities", "Commands"],
  ]) {
    if (JSON.stringify(a?.[key]) !== JSON.stringify(b[key])) list.push(title + " · " + (b[key].join(", ") || "none"));
  }
  for (const key of new Set([...Object.keys(a?.settings ?? {}), ...Object.keys(b.settings)])) {
    const prior = a?.settings?.[key],
      current = b.settings[key];
    if (!current) list.push("Removed setting · " + prior.label);
    else {
      const value = b.values[key] ?? current.default;
      const old = a?.values?.[key] ?? prior?.default;
      const show = (v) => v?.zoneId ?? String(v);
      if (!prior) list.push("Added " + current.label + " · " + show(value));
      else if (JSON.stringify(old) !== JSON.stringify(value))
        list.push(current.label + " · " + show(old) + " → " + show(value));
      else if (JSON.stringify(prior) !== JSON.stringify(current)) list.push("Updated setting · " + current.label);
    }
  }
  return list.join("\n") || "No changes";
}

// Synthetic frames go through the same constrained interpreter used in Play.
// This never calls the game's apply/save paths, a provider, or native JS eval.
export function testDraft(item, resources, attackEnabled) {
  const session = createAdjunctSession(prepareAdjuncts([item], "generic-grid", resources));
  const { declaration: d } = item;
  const zones = [];
  for (const [key, spec] of Object.entries(d.settings)) {
    if (spec.kind !== "zone") continue;
    const ref = d.values[key] ?? spec.default;
    zones.push(resources.zones.find((z) => z.levelId === ref.levelId && z.zoneId === ref.zoneId));
  }
  const usesZone = d.events.includes("zone.enter");
  if (usesZone && !zones.length) throw new Error("Set a zone reference before testing zone entry.");
  const usesAttack = d.events.some((e) => e.startsWith("attack.") || e === "player.defeated");
  const players = ["one", "two"].map((id) => ({ id, points: 0, x: 0, y: 0 }));
  const outside = Math.min(0, ...zones.map((z) => z.x)) - 100;
  const events = [
    "attack.started",
    "attack.released",
    "attack.hit",
    "player.defeated",
    "attack.expired",
    "attack.ready",
  ];
  let completed = false,
    tick = 0;
  while (!completed && tick < 300) {
    tick++;
    const zone = usesZone && tick % 2 === 0 ? zones[tick / 2 - 1] : null;
    players[0].x = zone ? zone.x + zone.width / 2 : outside;
    players[0].y = zone ? zone.y + zone.height / 2 : 0;
    players[1].x = outside;
    const type = usesAttack && events[tick - 1];
    const damage = type === "attack.hit" || type === "player.defeated";
    session.step({
      tick,
      ticksPerSecond: 30,
      levelId: zone?.levelId ?? "",
      players,
      attackEvents: type
        ? [{ type, playerId: "one", attackId: 1, ...(damage ? { targetId: "two", damage: 20 } : {}) }]
        : [],
      addScore(id, amount) {
        players.find((p) => p.id === id).points += amount;
      },
      finish() {
        completed = true;
      },
    });
  }
  return [
    "Draft only · " + tick + " simulated ticks at 30 Hz",
    "Player 1 · " + players[0].points + " pts    Player 2 · " + players[1].points + " pts",
    completed ? "Match completed." : "Match still running.",
    usesZone ? "Player 1 enters referenced zones." : "",
    usesAttack ? "Sample hit and defeat by Player 1." : "",
    usesAttack && !attackEnabled ? "Enable Attack in Player Settings for real attack events." : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function gapBrief(request, gap) {
  return [
    "AI Creator · Engine API request",
    "Generic Grid · adjunct API 1",
    "Movement · " + request.game.movement + " / Attack " + (request.game.attackEnabled ? "enabled" : "disabled"),
    request.current ? "Editing " + request.current.declaration.id + ".js" : "New feature",
    "",
    "Requested behavior",
    ...(request.previous ?? []),
    request.question,
    "",
    "Reported limitation (AI suggestion, requires review)",
    gap,
    "",
    "Current events",
    adjunctEvents.join(", "),
    "Current commands",
    adjunctCapabilities.join(", "),
    "",
    "Review the smallest shared Engine change and Studio controls needed.",
    "Check Play, save and reopen, ZIP import, two-player authority and backward compatibility.",
  ].join("\r\n");
}
