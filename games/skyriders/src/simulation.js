// Adapted from Anh Nguyen’s Astraeum Skyriders, SEIS 606.
// One isolated simulation per session. UI and input ownership stay outside it.
import { W,H,BOX_W,BOX_H,PLAYERS,TIERS,validateArena,scenery } from "./arena.js";

export function simulation(arena, playerCount, random) {
  validateArena(arena);
  const { LEDGES, RUNES } = scenery(arena);
  const players = PLAYERS.map((cfg,i)=>({...cfg,spawn:arena.starts[i]}));
  const inputs = players.map(()=>({dir:0,flap:false,tap:false}));
  const T = {
    maxRise:-5.5, maxFall:6.5, airAccel:0.16, groundAccel:0.3, maxSpeed:3.6,
    airDrag:0.996, groundDrag:0.82, flapRepeat:12, clashMargin:6,
    crystalLife:600, killPoints:[500,750,1000], crystalPoints:250, crystalAirBonus:250,
    waveBonus:1000, ...arena
  };
  let game;
  const rand = (a,b) => a + random() * (b-a);
  const wrapDx = (from,to) => { let d=to-from; if (d>W/2) d-=W; if (d< -W/2) d+=W; return d; };

  function newRider(x, y, extra) {
    return { x, y, vx: 0, vy: 0, facing: 1, onGround: false, flapTimer: 0, anim: 0, ...extra };
  }

  function newGame(playerCount) {
    game = {
      mode: "play", tick: 0, wave: 0, banner: 0, paused: false,
      players: players.slice(0, playerCount).map((cfg, i) => newRider(cfg.spawn[0], cfg.spawn[1] - BOX_H, {
        cfg, index: i, score: 0, kills: 0, deaths: 0, lives: T.lives, dead: false, out: false, respawn: 0, shield: T.shieldTicks,
      })),
      enemies: [], crystals: [], particles: [], popups: [], queue: [], spawnTimer: 0,
    };
    startWave();
  }

  function startWave() {
    game.wave++;
    const n = game.wave;
    const count = Math.min(2 + n, T.waveCap);
    game.queue = [];
    for (let i = 0; i < count; i++) {
      const r = random();
      const t3 = n >= 4 ? Math.min(0.12 * (n - 3), 0.4) : 0;
      const t2 = Math.min(0.15 * (n - 1), 0.5);
      game.queue.push(r < t3 ? 2 : r < t3 + t2 ? 1 : 0);
    }
    game.spawnTimer = 90;
    game.banner = 120;

  }

  function spawnEnemy(tier) {
    const alive = game.players.filter(p => !p.dead && !p.out);
    const safe = RUNES.filter(r => alive.every(p => Math.hypot(wrapDx(p.x, r.x), p.y - r.y) > 140));
    const rune = (safe.length ? safe : RUNES)[Math.floor(random() * (safe.length || RUNES.length))];
    const speedUp = Math.min(1 + 0.03 * (game.wave - 1), 1.3);
    game.enemies.push(newRider(rune.x - BOX_W / 2, rune.y - BOX_H, {
      tier, rise: 50, speedUp, facing: random() < 0.5 ? -1 : 1,
      flapTimer: Math.floor(rand(0, TIERS[tier].flapEvery)), wander: rand(-1, 1), wanderTimer: 0,
    }));
  }

  // ---------- Physics ----------
  function flap(r) {
    r.vy = Math.max(T.maxRise, r.vy - T.flapPower);
    r.onGround = false;
    r.anim += 3;
  }

  function move(r, dir, accelScale = 1, maxSpeed = T.maxSpeed) {
    if (dir) {
      r.vx += dir * (r.onGround ? T.groundAccel : T.airAccel) * accelScale;
      r.facing = dir;
    } else {
      r.vx *= r.onGround ? T.groundDrag : T.airDrag;
    }
    r.vx = Math.max(-maxSpeed, Math.min(maxSpeed, r.vx));
    r.vy = Math.min(T.maxFall, r.vy + T.gravity);

    const px = r.x, py = r.y;
    r.x += r.vx; r.y += r.vy;
    if (r.x > W) r.x -= W; if (r.x < -BOX_W) r.x += W;
    if (r.y < 0) { r.y = 0; r.vy = Math.abs(r.vy) * 0.5; }
    r.onGround = false;
    for (const L of LEDGES) {
      for (const shift of [0, -W, W]) { // check wrapped copies near the edges
        const lx = L.x + shift;
        if (r.x + BOX_W <= lx || r.x >= lx + L.w || r.y + BOX_H <= L.y || r.y >= L.y + L.h) continue;
        if (py + BOX_H <= L.y + 0.01) { r.y = L.y - BOX_H; r.vy = 0; r.onGround = true; }
        else if (py >= L.y + L.h - 0.01) { r.y = L.y + L.h; r.vy = Math.abs(r.vy) * 0.3; }
        else { r.x = px; r.vx = -r.vx * 0.6; }
      }
    }
    if (r.y > H) { r.y = H - BOX_H - 40; r.vy = 0; } // safety net
    r.anim += r.onGround ? (dir ? 0.25 : 0) : 0.2;
  }

  function overlap(a, b) {
    const dx = Math.abs(wrapDx(a.x, b.x));
    return dx < BOX_W - 6 && Math.abs(a.y - b.y) < BOX_H - 8;
  }

  function bounceApart(a, b) {
    const dir = Math.sign(wrapDx(a.x, b.x)) || 1;
    a.vx = -dir * 3; b.vx = dir * 3;
    a.x -= dir * 3; b.x += dir * 3;
    a.vy = Math.min(a.vy, -1); b.vy = Math.min(b.vy, -1);

  }

  // ---------- Update ----------
  function updatePlayer(p) {
    if (p.out) return;
    if (p.dead) {
      if (--p.respawn <= 0) {
        if (p.lives <= 0) { p.out = true; return; }
        Object.assign(p, newRider(p.cfg.spawn[0], p.cfg.spawn[1] - BOX_H, {}), { dead: false, shield: T.shieldTicks });
      }
      return;
    }
    const k = inputs[p.index];
    const dir = k.dir;
    if (k.tap || (k.flap && --p.flapTimer <= 0)) { flap(p); p.flapTimer = T.flapRepeat; }
    if (p.shield > 0 && (dir || k.flap || k.tap)) p.shield = Math.min(p.shield, 60);
    if (p.shield > 0) p.shield--;
    const speed=(T.forwardSpeed??100)/100;
    move(p, dir, speed, T.maxSpeed*speed);
  }

  function updateEnemy(e) {
    if (e.rise > 0) { e.rise--; return; }
    const tier = TIERS[e.tier];
    const targets = game.players.filter(p => !p.dead && !p.out);
    let target = null, best = Infinity;
    for (const p of targets) {
      const d = Math.hypot(wrapDx(e.x, p.x), p.y - e.y);
      if (d < best) { best = d; target = p; }
    }
    let dir;
    if (target && random() < tier.aim) {
      dir = Math.sign(wrapDx(e.x, target.x)) || e.facing;
    } else {
      if (--e.wanderTimer <= 0) { e.wander = random() < 0.5 ? -1 : 1; e.wanderTimer = rand(60, 160); }
      dir = e.wander;
    }
    const wantY = target ? target.y - 30 : 200;
    if (--e.flapTimer <= 0) {
      if (e.y > wantY || e.onGround || e.vy > 3) flap(e);
      e.flapTimer = tier.flapEvery + Math.floor(rand(-4, 5));
    }
    move(e, dir, e.speedUp, tier.speed * e.speedUp);
  }

  function killEnemy(e, p) {
    game.enemies.splice(game.enemies.indexOf(e), 1);
    p.kills++; const pts = T.killPoints[e.tier];
    p.score += pts;
    popup(e.x + BOX_W / 2, e.y, `+${pts}`, p.cfg.color);
    burst(e.x + BOX_W / 2, e.y + BOX_H / 2, ["#b58cff", "#7fd3ff", "#6a4a7a"][e.tier], 18);
    game.crystals.push({ x: e.x + BOX_W / 2 - 10, y: e.y + 10, vy: -2, vx: e.vx * 0.5, life: T.crystalLife,
      kind: e.tier === 2 ? "sapphire" : "amethyst", landed: false, wait: 40 });

  }

  function killPlayer(p) {
    p.deaths++; p.dead = true; p.lives--; p.respawn = T.respawnTicks;
    burst(p.x + BOX_W / 2, p.y + BOX_H / 2, p.cfg.color, 24);
    popup(p.x + BOX_W / 2, p.y, p.lives > 0 ? `${p.lives} left` : "out!", "#ff6b6b");

  }

  function updateCrystals() {
    for (const c of game.crystals) {
      c.life--;
      if (!c.landed) {
        c.vy = Math.min(T.maxFall, c.vy + T.gravity); c.y += c.vy; c.x += c.vx; c.vx *= 0.98;
        if (c.x > W) c.x -= W; if (c.x < -20) c.x += W;
        for (const L of LEDGES) {
          if (c.vy > 0 && c.x + 16 > L.x && c.x < L.x + L.w && c.y + 26 >= L.y && c.y + 26 - c.vy <= L.y + 1) {
            c.y = L.y - 26; c.landed = true;
          }
        }
      }
      if (c.wait > 0) { c.wait--; continue; } // can't be grabbed the instant it drops
      for (const p of game.players) {
        if (p.dead || p.out) continue;
        if (Math.abs(wrapDx(p.x + BOX_W / 2, c.x + 10)) < 28 && Math.abs(p.y + BOX_H / 2 - (c.y + 13)) < 32) {
          const pts = T.crystalPoints + (c.landed ? 0 : T.crystalAirBonus);
          p.score += pts; c.life = 0;
          popup(c.x + 10, c.y, c.landed ? `+${pts}` : `catch! +${pts}`, "#c9b6ff");

          break;
        }
      }
    }
    game.crystals = game.crystals.filter(c => c.life > 0);
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(1, 4);
      game.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, life: rand(25, 50), color });
    }
  }
  function popup(x, y, text, color) { game.popups.push({ x, y, text, color, life: 60 }); }

  function update() {
    if (game.mode === "over") return;
    game.tick++;
    if (game.banner > 0) game.banner--;

    if (game.queue.length && --game.spawnTimer <= 0) {
      spawnEnemy(game.queue.shift());
      game.spawnTimer = 50;
    }
    game.players.forEach(updatePlayer);
    game.enemies.forEach(updateEnemy);

    const live = game.players.filter(p => !p.dead && !p.out);
    for (const p of live) {
      for (const e of [...game.enemies]) {
        if (e.rise > 0 || p.dead || !overlap(p, e)) continue;
        const dy = e.y - p.y; // positive: player rides higher
        if (p.shield > 0 || Math.abs(dy) <= T.clashMargin) bounceApart(p, e);
        else if (dy > 0) killEnemy(e, p);
        else killPlayer(p);
      }
    }
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) if (overlap(live[i], live[j])) bounceApart(live[i], live[j]);
    }
    updateCrystals();
    for (const q of game.particles) { q.x += q.vx; q.y += q.vy; q.vy += 0.1; q.life--; }
    game.particles = game.particles.filter(q => q.life > 0);
    for (const q of game.popups) { q.y -= 0.6; q.life--; }
    game.popups = game.popups.filter(q => q.life > 0);

    if (!game.queue.length && !game.enemies.length && game.players.some(p => !p.out && p.lives > 0)) {
      const survivors = game.players.filter(p => !p.out && p.lives > 0);
      for (const p of survivors) { p.score += T.waveBonus; popup(p.x + BOX_W / 2, p.y - 10, `wave +${T.waveBonus}`, "#9effa0"); }
      startWave();
    }
    if (game.players.every(p => p.out)) { game.mode = "over"; game.final = teamScore(); }
  }

  const teamScore = () => game.players.reduce((s, p) => s + p.score, 0);


  newGame(playerCount);
  return { game, inputs, step() {
    update();
    for (const input of inputs) input.tap = false;
  }};
}
