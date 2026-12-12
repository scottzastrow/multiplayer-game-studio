import { compileHandler } from "./language.mjs";
export { maxSourceBytes } from "./language.mjs";
export const adjunctPath = id => `adjuncts/${id}.js`;
export const adjunctEvents = Object.freeze(["tick", "zone.enter", "attack.started", "attack.released", "attack.hit", "attack.expired", "attack.ready", "player.defeated"]);
export const adjunctCapabilities = Object.freeze(["score.add", "match.complete"]);
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const fail = message => { throw new TypeError(message); };
const check = (condition, message) => { if (!condition)
    fail(message); };
const exact = (obj, required, optional = []) => record(obj) &&
    required.every(k => Object.hasOwn(obj, k)) && Object.keys(obj).every(k => required.includes(k) || optional.includes(k));
const text = value => typeof value === "string" && value.length > 0 && value.length <= 160;
const unique = a => Array.isArray(a) && new Set(a).size === a.length;
const zoneKey = (level, zone) => JSON.stringify([level, zone]);
export function campaignResources(campaign, assets) {
    const zones = [];
    for (const level of campaign.levels)
        for (const section of level.map.sections) {
            for (const obj of section.map.objects) {
                const size = obj.properties?.displaySize;
                if (!(size?.width > 0 && size?.height > 0))
                    continue;
                zones.push({ levelId: level.id, zoneId: obj.id, x: section.origin.x + obj.position.x - size.width / 2,
                    y: section.origin.y + obj.position.y - size.height / 2, width: size.width, height: size.height });
            }
        }
    return { zones, images: Object.entries({ ...assets.required, ...assets.optional })
            .filter(([, asset]) => /\.(png|jpe?g|webp)$/i.test(asset.path)).map(([id]) => id) };
}
function settingValue(s, value, resources) {
    if (s.type === "integer")
        return Number.isSafeInteger(value) && value >= s.min && value <= s.max;
    if (s.type === "boolean")
        return typeof value === "boolean";
    if (s.type === "choice")
        return s.options.includes(value);
    if (s.kind === "image")
        return text(value) && (!resources || resources.images.includes(value));
    return exact(value, ["levelId", "zoneId"]) && text(value.levelId) && text(value.zoneId) &&
        (!resources || resources.zones.some(z => z.levelId === value.levelId && z.zoneId === value.zoneId));
}
// Editable games store {declaration,source} pairs. Only the ZIP writer adds hashes.
export function prepareAdjuncts(items, adapter, resources) {
    check(Array.isArray(items) && items.length <= 8, "A game supports up to 8 adjuncts");
    const ids = new Set();
    return items.map(({ declaration: d, source }) => {
        try {
            check(exact(d, ["id", "events", "capabilities", "settings", "values"], ["sha256"]), "Invalid declaration fields");
            check(typeof d.id === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(d.id) && !ids.has(d.id), "Invalid or duplicate adjunct ID");
            ids.add(d.id);
            if (Object.hasOwn(d, "sha256"))
                check(typeof d.sha256 === "string" && /^[a-f0-9]{64}$/.test(d.sha256), "Invalid SHA-256");
            check(adapter === "generic-grid", `Adapter ${adapter} does not provide adjunct API v1`);
            for (const [list, registry] of [[d.events, adjunctEvents], [d.capabilities, adjunctCapabilities]]) {
                check(unique(list) && list.every(x => registry.includes(x)), `Unsupported or duplicate event/capability: ${JSON.stringify(list)}`);
            }
            check(d.events.length > 0, "At least one event is required");
            check(record(d.settings) && record(d.values) && Object.keys(d.settings).length <= 16, "Invalid settings");
            check(Object.keys(d.values).every(k => Object.hasOwn(d.settings, k)), "Unknown setting override");
            const settings = Object.create(null);
            const watched = [];
            for (const [key, s] of Object.entries(d.settings)) {
                check(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(key) && !["prototype", "constructor"].includes(key), "Invalid setting name");
                const extras = { integer: ["min", "max"], boolean: [], choice: ["options"], ref: ["kind"] };
                check(record(s) && Object.hasOwn(extras, s.type) && exact(s, ["type", "default", "label", ...extras[s.type]]) && text(s.label), `Invalid descriptor for ${key}`);
                if (s.type === "integer")
                    check(Number.isSafeInteger(s.min) && Number.isSafeInteger(s.max) && s.min <= s.max, `Invalid range for ${key}`);
                if (s.type === "choice")
                    check(unique(s.options) && s.options.length > 0 && s.options.length <= 32 && s.options.every(text), `Invalid choices for ${key}`);
                if (s.type === "ref")
                    check(["image", "zone"].includes(s.kind), `Invalid reference kind for ${key}`);
                const v = Object.hasOwn(d.values, key) ? d.values[key] : s.default;
                check(settingValue(s, s.default, resources) && settingValue(s, v, resources), `Invalid default, value or reference for ${key}`);
                settings[key] = structuredClone(v);
                if (s.kind === "zone" && resources)
                    watched.push(resources.zones.find(z => z.levelId === v.levelId && z.zoneId === v.zoneId));
            }
            return { id: d.id, events: [...d.events], capabilities: [...d.capabilities], settings, watched, run: compileHandler(source) };
        }
        catch (error) {
            fail(`${d?.id ?? "adjunct"} · validation · ${error.message}`);
        }
    });
}
function boundedJson(value, budget) {
    let nodes = 0, bytes = 0;
    function visit(v, depth) {
        if (--budget.left < 0 || ++nodes > 512 || depth > 16)
            fail("State exceeds its structural limit");
        if (typeof v === "string")
            bytes += v.length;
        else if (Array.isArray(v))
            v.forEach(child => visit(child, depth + 1));
        else if (record(v))
            for (const [key, child] of Object.entries(v)) {
                bytes += key.length;
                visit(child, depth + 1);
            }
        else
            check(v === null || typeof v === "boolean" || Number.isFinite(v), "State requires JSON values");
        check(bytes <= 4096, "State exceeds 4096 characters");
    }
    visit(value, 0);
}
export function createAdjunctSession(programs) {
    const states = programs.map(() => ({}));
    const zones = new Map();
    for (const program of programs)
        for (const z of program.watched)
            zones.set(zoneKey(z.levelId, z.zoneId), z);
    const orderedZones = [...zones.values()].sort((a, b) => compare(a.levelId, b.levelId) || compare(a.zoneId, b.zoneId));
    let inside = new Set(), complete = false, fault;
    function compare(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
    return { step({ tick, ticksPerSecond, levelId, players, addScore, finish, attackEvents = [] }) {
            if (fault)
                throw fault;
            if (complete || !programs.length)
                return;
            const roster = [...players].sort((a, b) => compare(a.id, b.id));
            const points = new Map(roster.map(p => [p.id, p.points]));
            const playerIds = roster.map(p => p.id);
            const budget = { left: 16384 };
            function dispatch(event) {
                for (const [i, p] of programs.entries()) {
                    if (complete || !p.events.includes(event.type))
                        continue;
                    try {
                        const out = p.run({ event, settings: p.settings, state: states[i] }, budget);
                        check(exact(out, [], ["state", "commands"]), "Expected a result with optional state and commands");
                        if (Object.hasOwn(out, "state")) {
                            check(record(out.state), "State must be an object");
                            boundedJson(out.state, budget);
                        }
                        const commands = Object.hasOwn(out, "commands") ? out.commands : [];
                        check(Array.isArray(commands) && commands.length <= 64, "Invalid command list");
                        const next = new Map(points);
                        for (const cmd of commands) {
                            check(record(cmd) && p.capabilities.includes(cmd.type), "Undeclared command");
                            if (cmd.type === "match.complete") {
                                check(exact(cmd, ["type"]), "Invalid match.complete");
                                continue;
                            }
                            check(exact(cmd, ["type", "playerId", "amount"]) && next.has(cmd.playerId) &&
                                Number.isSafeInteger(cmd.amount) && cmd.amount > 0, "Invalid score.add");
                            const score = next.get(cmd.playerId) + cmd.amount;
                            check(Number.isSafeInteger(score), "Score overflow");
                            next.set(cmd.playerId, score);
                        }
                        if (out.state)
                            states[i] = structuredClone(out.state);
                        for (const cmd of commands) {
                            if (cmd.type === "match.complete") {
                                if (!complete)
                                    finish();
                                complete = true;
                                continue;
                            }
                            points.set(cmd.playerId, points.get(cmd.playerId) + cmd.amount);
                            addScore(cmd.playerId, cmd.amount);
                        }
                    }
                    catch (err) {
                        fault = new Error(`${p.id} · tick ${tick} · ${err.message}`);
                        throw fault;
                    }
                }
            }
            dispatch({ type: "tick", tick, ticksPerSecond, playerIds });
            for (const event of attackEvents) dispatch({ ...event, tick, ticksPerSecond, playerIds });
            const next = new Set();
            for (const z of orderedZones) {
                if (complete || z.levelId !== levelId)
                    continue;
                for (const p of roster) {
                    if (p.x < z.x || p.x >= z.x + z.width || p.y < z.y || p.y >= z.y + z.height)
                        continue;
                    const key = JSON.stringify([levelId, z.zoneId, p.id]);
                    next.add(key);
                    if (!inside.has(key))
                        dispatch({ type: "zone.enter", tick, levelId, zoneId: z.zoneId, playerId: p.id });
                }
            }
            inside = next;
        } };
}
