// Canvas presentation adapted from Anh Nguyen's Skyriders prototype.
import {W,H,BOX_W,BOX_H,TIERS,scenery} from "./arena.js";
export function painter(ctx,IMG) {
  let game,LEDGES,RUNES,CANDLES,seed=197;
  const starRandom = () => ((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const teamScore=()=>game.players.reduce((s,p)=>s+p.score,0);
  const STARS = Array.from({ length: 120 }, () => ({ x: starRandom() * W, y: starRandom() * 470, s: starRandom() }));

  function drawBackground(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0b0a1d"); g.addColorStop(1, "#1d1630");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const s of STARS) {
      ctx.globalAlpha = 0.35 + 0.4 * Math.sin(t * 0.03 + s.s * 20) ** 2;
      ctx.fillStyle = s.s > 0.85 ? "#c9b6ff" : "#ffffff";
      ctx.fillRect(s.x, s.y, s.s > 0.9 ? 2 : 1, s.s > 0.9 ? 2 : 1);
    }
    ctx.globalAlpha = 1;
    // distant tower pillars
    ctx.fillStyle = "rgba(60, 50, 85, 0.35)";
    for (const x of [120, 470, 820]) ctx.fillRect(x, 60, 26, 440);
  }

  function drawLedges(t) {
    for (const L of LEDGES) {
      for (let x = L.x; x < L.x + L.w; x += 32) {
        const w = Math.min(32, L.x + L.w - x);
        for (let y = L.y; y < L.y + L.h; y += 32) {
          const h = Math.min(32, L.y + L.h - y);
          ctx.drawImage(IMG["stone"], 0, 0, w, h, x, y, w, h);
        }
        ctx.drawImage(IMG["stone-top"], 0, 0, w, 6, x, L.y, w, 6);
      }
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(L.x, L.y + L.h - 3, L.w, 3);
    }
    for (const r of RUNES) {
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 0.06 + r.x);
      ctx.drawImage(IMG.rune, r.x - 28, r.y - 14, 56, 14);
      ctx.globalAlpha = 1;
    }
    for (const [x, y] of CANDLES) {
      const glow = ctx.createRadialGradient(x + 9, y - 18, 2, x + 9, y - 18, 46);
      glow.addColorStop(0, `rgba(255,190,110,${0.28 + 0.06 * Math.sin(t * 0.2 + x)})`);
      glow.addColorStop(1, "rgba(255,190,110,0)");
      ctx.fillStyle = glow; ctx.fillRect(x - 40, y - 64, 98, 90);
      ctx.drawImage(IMG.candle, x, y - 27);
    }
  }

  function drawRider(r, dragonImg, riderImg, lanceColor) {
    const frame = r.onGround && Math.abs(r.vx) < 0.3 ? 0 : Math.floor(r.anim) % 9;
    for (const shift of [0, -W, W]) {
      const cx = r.x + BOX_W / 2 + shift;
      if (cx < -80 || cx > W + 80) continue;
      ctx.save();
      ctx.translate(cx, r.y);
      ctx.scale(r.facing, 1);
      ctx.drawImage(IMG[dragonImg], frame * 92, 0, 92, 92, -38, -8, 69, 69); // 0.75 scale
      ctx.drawImage(IMG[riderImg], -27, -6, 38, 29);
      ctx.strokeStyle = lanceColor; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-8, 14); ctx.lineTo(28, 6); ctx.stroke();
      ctx.fillStyle = lanceColor; ctx.fillRect(26, 4, 5, 4);
      ctx.restore();
    }
  }

  function drawWorld() {
    for (const c of game.crystals) {
      if (c.life < 180 && Math.floor(c.life / 8) % 2) continue;
      ctx.drawImage(IMG[c.kind], c.x, c.y, 20, 26);
    }
    for (const e of game.enemies) {
      const tier = TIERS[e.tier];
      if (e.rise > 0) {
        ctx.save(); ctx.globalAlpha = 1 - e.rise / 50;
        ctx.beginPath(); ctx.rect(e.x - 30, 0, BOX_W + 60, e.y + BOX_H); ctx.clip();
        ctx.translate(0, e.rise * 0.8);
        drawRider(e, tier.dragon, tier.rider, "#9aa0b5");
        ctx.restore();
      } else drawRider(e, tier.dragon, tier.rider, "#9aa0b5");
    }
    for (const p of game.players) {
      if (p.dead || p.out) continue;
      if (p.shield > 0 && Math.floor(p.shield / 5) % 2) ctx.globalAlpha = 0.45;
      drawRider(p, p.cfg.dragon, p.cfg.rider, "#f2d17a");
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.cfg.color; ctx.font = "bold 11px monospace"; ctx.textAlign = "center";
      ctx.fillText(`P${p.index + 1}`, p.x + BOX_W / 2, p.y - 14);
    }
    for (const q of game.particles) { ctx.globalAlpha = Math.min(1, q.life / 20); ctx.fillStyle = q.color; ctx.fillRect(q.x, q.y, 3, 3); }
    ctx.globalAlpha = 1;
    ctx.font = "bold 14px monospace"; ctx.textAlign = "center";
    for (const q of game.popups) { ctx.globalAlpha = Math.min(1, q.life / 20); ctx.fillStyle = q.color; ctx.fillText(q.text, q.x, q.y); }
    ctx.globalAlpha = 1;
  }

  function drawHud() {
    ctx.fillStyle = "rgba(7,6,13,0.7)"; ctx.fillRect(0, 0, W, 26);
    ctx.font = "bold 14px monospace"; ctx.textBaseline = "middle";
    game.players.forEach((p, i) => {
      ctx.textAlign = i === 0 ? "left" : "right";
      ctx.fillStyle = p.cfg.color;
      const hearts = "Lives " + p.lives;
      const status = p.out ? "OUT" : p.dead ? `back in ${Math.ceil(p.respawn / 60)}` : hearts;
      ctx.fillText(`P${i + 1} ${p.cfg.name} ${String(p.score).padStart(6, "0")}  ${status}`, i === 0 ? 10 : W - 10, 13);
    });
    ctx.textAlign = "center"; ctx.fillStyle = "#e9e2ff";
    const left = game.enemies.length + game.queue.length;
    ctx.fillText(`WAVE ${game.wave}  ·  TEAM ${teamScore()}  ·  FOES ${left}`, W / 2, 13);
    ctx.textBaseline = "alphabetic";
    if (game.banner > 0) bigText(`WAVE ${game.wave}`, game.wave > 1 ? "Clear the skies!" : "Ride higher than your foe to win a clash");
    if (game.paused) bigText("PAUSED", "Press P to continue");
  }

  function bigText(title, sub) {
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(7,6,13,0.55)"; ctx.fillRect(0, H / 2 - 60, W, 100);
    ctx.fillStyle = "#f2d17a"; ctx.font = "bold 40px monospace"; ctx.fillText(title, W / 2, H / 2 - 10);
    ctx.fillStyle = "#e9e2ff"; ctx.font = "16px monospace"; ctx.fillText(sub, W / 2, H / 2 + 22);
  }


  return (arena,scene,edit=false) => {
    ({LEDGES,RUNES,CANDLES}=scenery(arena));
    game=scene;
    ctx.save();
    ctx.imageSmoothingEnabled=false;
    drawBackground(scene.tick); drawLedges(scene.tick); drawWorld();
    if(!edit) drawHud();
    if(scene.mode==="over") bigText("GAME OVER","Team score "+teamScore()+"   ·   Wave "+scene.wave);
    ctx.restore();
  };
}
