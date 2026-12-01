// Emberwatch renderer: a top-down view that follows the survivor, a dusk/night tint with light
// pools around fires, and the HUD (health, hunger, clock, hotbar). All art is drawn with canvas paths.
import { W, H, DAY_LEN, FIRE_LIGHT, FIRE_LIFE, COST, daylight, day, canAfford } from './sim.js';

const night = document.createElement('canvas');
const nctx = night.getContext('2d');

function hash(i) { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); }

export function draw(ctx, cv, w, ui) {
  const vw = cv.width, vh = cv.height, p = w.player, light = daylight(w.t), tm = performance.now() / 1000;
  const cam = { x: Math.max(0, Math.min(W - vw, p.x - vw / 2)), y: Math.max(0, Math.min(H - vh, p.y - vh / 2)) };
  if (W < vw) cam.x = (W - vw) / 2; if (H < vh) cam.y = (H - vh) / 2;
  ui.cam = cam;
  // ground
  ctx.fillStyle = '#4c8a3c'; ctx.fillRect(0, 0, vw, vh);
  ctx.save(); ctx.translate(-cam.x, -cam.y);
  const gx0 = Math.floor(cam.x / 64), gy0 = Math.floor(cam.y / 64);
  for (let gy = gy0; gy <= gy0 + vh / 64 + 1; gy++) for (let gx = gx0; gx <= gx0 + vw / 64 + 1; gx++) {
    const h = hash(gx * 91 + gy * 17);
    if ((gx + gy) % 2 === 0) { ctx.fillStyle = 'rgba(30,70,25,0.16)'; ctx.fillRect(gx * 64, gy * 64, 64, 64); }
    if (h > 0.55) { ctx.strokeStyle = h > 0.8 ? '#6aae52' : '#3c7a31'; ctx.lineWidth = 2; const x = gx * 64 + h * 50, y = gy * 64 + hash(gx + gy * 3) * 50; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y - 7); ctx.moveTo(x + 4, y); ctx.lineTo(x + 6, y - 8); ctx.stroke(); }
  }
  // world border
  ctx.strokeStyle = '#2a3a22'; ctx.lineWidth = 8; ctx.strokeRect(0, 0, W, H);
  // drawables sorted by y
  const items = [];
  for (const o of w.res) items.push({ y: o.y, k: 'res', o });
  for (const s of w.structs) items.push({ y: s.y, k: 'st', o: s });
  for (const wo of w.wolves) items.push({ y: wo.y, k: 'wolf', o: wo });
  items.push({ y: p.y, k: 'pl', o: p });
  items.sort((a, b) => a.y - b.y);
  for (const it of items) {
    if (it.o.x < cam.x - 80 || it.o.x > cam.x + vw + 80 || it.o.y < cam.y - 80 || it.o.y > cam.y + vh + 80) continue;
    if (it.k === 'res') drawRes(ctx, it.o);
    else if (it.k === 'st') drawStruct(ctx, it.o, tm);
    else if (it.k === 'wolf') drawWolf(ctx, it.o, tm);
    else drawPlayer(ctx, it.o, w);
  }
  for (const f of w.fx) { ctx.globalAlpha = Math.max(0, f.life / f.max); ctx.fillStyle = f.color; ctx.fillRect(f.x - 2, f.y - 2, 4, 4); }
  ctx.globalAlpha = 1;
  // build ghost
  if (ui.sel > 0 && ui.screen === 'play') {
    const kind = ui.sel === 1 ? 'fire' : 'shelter', ok = canAfford(w, kind) && Math.hypot(ui.aimX - p.x, ui.aimY - p.y) <= 150;
    ctx.globalAlpha = 0.55; drawStruct(ctx, { type: kind, x: ui.aimX, y: ui.aimY, life: FIRE_LIFE }, tm, true); ctx.globalAlpha = 1;
    ctx.strokeStyle = ok ? '#9f9' : '#f77'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.arc(ui.aimX, ui.aimY, 26, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
  // night / dusk tint with light pools
  const dark = 1 - light;
  if (dark > 0.02) {
    if (night.width !== vw || night.height !== vh) { night.width = vw; night.height = vh; }
    nctx.globalCompositeOperation = 'source-over'; nctx.clearRect(0, 0, vw, vh);
    nctx.fillStyle = `rgba(${10 + 40 * light | 0},${14 + 30 * light | 0},${40 + 30 * light | 0},${Math.min(0.88, dark * 0.95)})`; nctx.fillRect(0, 0, vw, vh);
    nctx.globalCompositeOperation = 'destination-out';
    const pool = (x, y, r, a) => { const g = nctx.createRadialGradient(x, y, 4, x, y, r); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); nctx.fillStyle = g; nctx.beginPath(); nctx.arc(x, y, r, 0, 7); nctx.fill(); };
    pool(p.x - cam.x, p.y - cam.y, 110, 0.7);
    for (const s of w.structs) if (s.type === 'fire') { const fl = 1 + Math.sin(tm * 9 + s.x) * 0.04; pool(s.x - cam.x, s.y - cam.y, FIRE_LIGHT * fl * Math.min(1, 0.4 + s.life / 20), 0.97); }
    ctx.drawImage(night, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    for (const s of w.structs) if (s.type === 'fire') { const g = ctx.createRadialGradient(s.x - cam.x, s.y - cam.y, 4, s.x - cam.x, s.y - cam.y, 150); g.addColorStop(0, `rgba(255,150,40,${0.28 * dark})`); g.addColorStop(1, 'rgba(255,120,20,0)'); ctx.fillStyle = g; ctx.fillRect(s.x - cam.x - 150, s.y - cam.y - 150, 300, 300); }
    ctx.globalCompositeOperation = 'source-over';
    // wolf eyes glow through the dark
    for (const wo of w.wolves) { ctx.fillStyle = '#ff3b30'; ctx.fillRect(wo.x - cam.x - 7 + wo.fx * 6, wo.y - cam.y - 8 + wo.fy * 3, 3, 3); ctx.fillRect(wo.x - cam.x + 4 + wo.fx * 6, wo.y - cam.y - 8 + wo.fy * 3, 3, 3); }
  }
  if (p.hurt > 0) { ctx.fillStyle = `rgba(200,20,20,${p.hurt * 0.5})`; ctx.fillRect(0, 0, vw, vh); }
  const vg = ctx.createRadialGradient(vw / 2, vh / 2, vh * 0.45, vw / 2, vh / 2, vh * 0.95); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.35)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, vw, vh);
  if (ui.screen !== 'title') hud(ctx, vw, vh, w, ui, light);
  if (ui.screen === 'title') title(ctx, vw, vh, ui);
  if (ui.screen === 'over') gameOver(ctx, vw, vh, w, ui);
}

function drawRes(ctx, o) {
  const sh = o.shake ? Math.sin(o.shake * 90) * 3 : 0;
  ctx.save(); ctx.translate(o.x + sh, o.y);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(0, o.r * 0.7, o.r * 1.1, o.r * 0.45, 0, 0, 7); ctx.fill();
  if (o.type === 'tree') {
    if (o.hp <= 0) { ctx.fillStyle = '#7a4e26'; ctx.beginPath(); ctx.ellipse(0, 6, 9, 6, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#b98650'; ctx.beginPath(); ctx.ellipse(0, 4, 6, 4, 0, 0, 7); ctx.fill(); }
    else {
      ctx.fillStyle = '#6b4423'; ctx.fillRect(-5, -4, 10, 26);
      const c = o.v > 0.5 ? ['#2f7d32', '#3f9a3f', '#58b84f'] : ['#276b3a', '#33854a', '#4aa55e'];
      ctx.fillStyle = c[0]; ctx.beginPath(); ctx.arc(0, -16, 27, 0, 7); ctx.fill();
      ctx.fillStyle = c[1]; ctx.beginPath(); ctx.arc(-6, -22, 19, 0, 7); ctx.fill();
      ctx.fillStyle = c[2]; ctx.beginPath(); ctx.arc(-9, -27, 9, 0, 7); ctx.fill();
    }
  } else if (o.type === 'rock') {
    if (o.hp <= 0) { ctx.fillStyle = '#777'; ctx.fillRect(-6, 4, 6, 4); ctx.fillRect(2, 6, 5, 3); }
    else {
      ctx.fillStyle = '#7d8590'; ctx.beginPath(); ctx.moveTo(-22, 10); ctx.lineTo(-15, -12); ctx.lineTo(4, -20); ctx.lineTo(22, -4); ctx.lineTo(18, 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a4acb6'; ctx.beginPath(); ctx.moveTo(-15, -12); ctx.lineTo(4, -20); ctx.lineTo(8, -6); ctx.lineTo(-8, -2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#4b5159'; ctx.lineWidth = 2; ctx.stroke();
    }
  } else {
    ctx.fillStyle = o.hp > 0 ? '#2e8b3a' : '#4a6b3a'; ctx.beginPath(); ctx.arc(-7, 0, 13, 0, 7); ctx.arc(8, 2, 12, 0, 7); ctx.arc(0, -8, 12, 0, 7); ctx.fill();
    if (o.hp > 0) { ctx.fillStyle = '#e0405a'; for (const [bx, by] of [[-8, -2], [6, -6], [10, 5], [-1, 6], [2, -12]]) { ctx.beginPath(); ctx.arc(bx, by, 3.2, 0, 7); ctx.fill(); } ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(-9, -4, 2, 2); }
  }
  ctx.restore();
  if (o.hp > 0 && o.hp < o.max) { ctx.fillStyle = '#0008'; ctx.fillRect(o.x - 15, o.y - o.r - 34, 30, 5); ctx.fillStyle = '#ffd36b'; ctx.fillRect(o.x - 14, o.y - o.r - 33, 28 * o.hp / o.max, 3); }
}

function drawStruct(ctx, s, tm, ghost) {
  ctx.save(); ctx.translate(s.x, s.y);
  if (s.type === 'fire') {
    ctx.fillStyle = '#444'; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; ctx.beginPath(); ctx.arc(Math.cos(a) * 15, Math.sin(a) * 9 + 6, 5, 0, 7); ctx.fill(); }
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-12, 8); ctx.lineTo(12, 2); ctx.moveTo(-12, 2); ctx.lineTo(12, 8); ctx.stroke();
    const f = 1 + Math.sin(tm * 14 + s.x) * 0.12, k = ghost ? 1 : Math.min(1, s.life / 10 + 0.3);
    ctx.fillStyle = '#ff6a1a'; ctx.beginPath(); ctx.moveTo(-10, 6); ctx.quadraticCurveTo(-12, -14 * f * k, 0, -26 * f * k); ctx.quadraticCurveTo(12, -14 * f * k, 10, 6); ctx.fill();
    ctx.fillStyle = '#ffc233'; ctx.beginPath(); ctx.moveTo(-6, 6); ctx.quadraticCurveTo(-7, -8 * f * k, 0, -16 * f * k); ctx.quadraticCurveTo(7, -8 * f * k, 6, 6); ctx.fill();
    ctx.fillStyle = '#fff6c9'; ctx.beginPath(); ctx.ellipse(0, 2, 3, 5 * k, 0, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 24, 42, 12, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#9b6b3a'; ctx.beginPath(); ctx.moveTo(-42, 24); ctx.lineTo(0, -34); ctx.lineTo(42, 24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c4915b'; ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(42, 24); ctx.lineTo(8, 24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2c1a0c'; ctx.beginPath(); ctx.moveTo(-12, 24); ctx.lineTo(0, -4); ctx.lineTo(12, 24); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-42, 24); ctx.lineTo(0, -34); ctx.lineTo(42, 24); ctx.stroke();
  }
  ctx.restore();
}

function drawWolf(ctx, wo, tm) {
  ctx.save(); ctx.translate(wo.x, wo.y);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 12, 22, 7, 0, 0, 7); ctx.fill();
  const flip = wo.fx < 0 ? -1 : 1; ctx.scale(flip, 1);
  const run = Math.sin(tm * 12 + wo.ph) * 3;
  ctx.fillStyle = '#4b4f5a'; ctx.beginPath(); ctx.ellipse(0, 0, 21, 11, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#3a3d46'; ctx.fillRect(-14, 6, 5, 9 + run); ctx.fillRect(8, 6, 5, 9 - run);
  ctx.beginPath(); ctx.moveTo(-18, -2); ctx.quadraticCurveTo(-34, -8, -30, 6); ctx.lineTo(-18, 4); ctx.fill();
  ctx.fillStyle = '#5d626e'; ctx.beginPath(); ctx.ellipse(19, -5, 11, 8, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#2d3038'; ctx.beginPath(); ctx.moveTo(16, -11); ctx.lineTo(18, -19); ctx.lineTo(23, -11); ctx.fill();
  ctx.fillStyle = '#e8e8ee'; ctx.beginPath(); ctx.moveTo(26, -3); ctx.lineTo(29, 2); ctx.lineTo(23, 0); ctx.fill();
  ctx.fillStyle = '#ff3b30'; ctx.fillRect(20, -8, 3, 3);
  ctx.restore();
  if (wo.hp < 3) { ctx.fillStyle = '#0008'; ctx.fillRect(wo.x - 14, wo.y - 26, 28, 5); ctx.fillStyle = '#ff5a4a'; ctx.fillRect(wo.x - 13, wo.y - 25, 26 * wo.hp / 3, 3); }
}

function drawPlayer(ctx, p, w) {
  ctx.save(); ctx.translate(p.x, p.y);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 14, 13, 5, 0, 0, 7); ctx.fill();
  const bob = Math.sin(p.step) * 2;
  ctx.fillStyle = '#2b5fb3'; ctx.fillRect(-8, -4 + bob * 0.3, 16, 18);
  ctx.fillStyle = '#1d3f7a'; ctx.fillRect(-8, 8, 7, 7 + (bob > 0 ? 2 : 0)); ctx.fillRect(1, 8, 7, 7 + (bob < 0 ? 2 : 0));
  ctx.fillStyle = '#e8b98d'; ctx.beginPath(); ctx.arc(0, -11 + bob * 0.3, 9, 0, 7); ctx.fill();
  ctx.fillStyle = '#a0432a'; ctx.beginPath(); ctx.arc(0, -15 + bob * 0.3, 9, Math.PI, 0); ctx.fill(); ctx.fillRect(-9, -15, 18, 3);
  ctx.fillStyle = '#222'; ctx.fillRect(p.fx * 3 - 4, -12, 2, 3); ctx.fillRect(p.fx * 3 + 2, -12, 2, 3);
  // tool: swings toward the aim direction
  const a = Math.atan2(p.fy, p.fx) + (p.swing > 0 ? (p.swing / 0.2 - 0.5) * 1.8 : -0.5);
  ctx.save(); ctx.translate(p.fx * 6, 2); ctx.rotate(a);
  ctx.strokeStyle = '#7a4e26'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(26, 0); ctx.stroke();
  ctx.fillStyle = '#b9c0c9'; ctx.fillRect(22, -6, 8, 12);
  ctx.restore(); ctx.restore();
}

function bar(ctx, x, y, w, h, v, col, label) {
  ctx.fillStyle = 'rgba(8,10,16,0.75)'; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = '#2a2f3a'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = col; ctx.fillRect(x, y, w * Math.max(0, v) / 100, h);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x, y, w * Math.max(0, v) / 100, h / 2);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(label + ' ' + Math.ceil(v), x + 8, y + h / 2 + 1);
}

function panel(ctx, x, y, w, h) { ctx.fillStyle = 'rgba(12,16,26,0.78)'; ctx.strokeStyle = 'rgba(255,200,120,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke(); }

function hud(ctx, vw, vh, w, ui, light) {
  const p = w.player;
  panel(ctx, 12, 12, 250, 92);
  bar(ctx, 26, 24, 222, 22, p.hp, p.hp < 30 ? '#e23b3b' : '#d9473f', 'HEALTH');
  bar(ctx, 26, 58, 222, 22, p.hunger, p.hunger < 25 ? '#e0861a' : '#e8a93a', 'HUNGER');
  // clock
  const d = day(w), ph = (w.t / DAY_LEN) % 1, isNight = light < 0.4;
  panel(ctx, vw - 232, 12, 220, 92);
  ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 22px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('Day ' + d, vw - 218, 42);
  ctx.font = '13px system-ui, sans-serif'; ctx.fillStyle = isNight ? '#9fb4ff' : '#ffe9b0'; ctx.fillText(isNight ? 'NIGHT - wolves hunt' : light < 0.6 ? 'Dusk / dawn' : 'Daytime', vw - 218, 62);
  ctx.fillStyle = '#fff'; ctx.fillText('Score ' + Math.floor(w.score + (d - 1) * 100), vw - 218, 82);
  // sun/moon arc
  const ax = vw - 62, ay = 56, ang = ph * 2 * Math.PI;
  ctx.strokeStyle = '#ffffff44'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ax, ay, 26, 0, 7); ctx.stroke();
  const sx = ax + Math.cos(ang - Math.PI / 2 + Math.PI / 2 * 0) * 26 * 0, sy = 0; void sx; void sy;
  const bx = ax + Math.sin(ang) * 26, by = ay - Math.cos(ang) * 26;
  ctx.fillStyle = isNight ? '#dfe6ff' : '#ffd34d'; ctx.beginPath(); ctx.arc(bx, by, 6, 0, 7); ctx.fill();
  // hotbar
  const slots = [['1', 'Hand', null], ['2', 'Campfire', 'fire'], ['3', 'Shelter', 'shelter']];
  const sw = 92, gap = 8, total = slots.length * sw + (slots.length - 1) * gap + 330, x0 = vw / 2 - total / 2, y0 = vh - 86;
  panel(ctx, x0 - 10, y0 - 10, total + 20, 86);
  slots.forEach((s, i) => {
    const x = x0 + i * (sw + gap), on = ui.sel === i, ok = !s[2] || canAfford(w, s[2]);
    ctx.fillStyle = on ? 'rgba(255,190,90,0.35)' : 'rgba(255,255,255,0.07)'; ctx.strokeStyle = on ? '#ffbe5a' : '#ffffff33'; ctx.lineWidth = on ? 3 : 1;
    ctx.beginPath(); ctx.roundRect(x, y0, sw, 66, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = ok ? '#fff' : '#ff9b8a'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(s[1], x + sw / 2, y0 + 24);
    ctx.font = '12px system-ui, sans-serif'; ctx.fillStyle = '#c9d3e6';
    ctx.fillText(s[2] ? (COST[s[2]].wood + 'W' + (COST[s[2]].stone ? ' ' + COST[s[2]].stone + 'S' : '')) : 'gather/fight', x + sw / 2, y0 + 44);
    ctx.fillStyle = '#ffbe5a'; ctx.fillText('[' + s[0] + ']', x + sw / 2, y0 + 59);
  });
  const ix = x0 + slots.length * (sw + gap) + 8;
  [['Wood', w.inv.wood, '#b07a3a'], ['Stone', w.inv.stone, '#9aa4b0'], ['Berries', w.inv.berry, '#e0405a']].forEach((it, i) => {
    const x = ix + i * 108;
    ctx.fillStyle = it[2]; ctx.beginPath(); ctx.roundRect(x, y0 + 4, 26, 26, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillText('x' + it[1], x + 32, y0 + 25);
    ctx.font = '12px system-ui, sans-serif'; ctx.fillStyle = '#c9d3e6'; ctx.fillText(it[0], x, y0 + 50);
  });
  ctx.fillStyle = '#c9d3e6'; ctx.font = '12px system-ui, sans-serif'; ctx.fillText('[E] eat berry', ix, y0 + 64);
  // message
  if (w.msgT > 0) { ctx.textAlign = 'center'; ctx.font = 'bold 18px system-ui, sans-serif'; ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillText(w.msg, vw / 2 + 1, 130 + 1); ctx.fillStyle = '#fff3c4'; ctx.fillText(w.msg, vw / 2, 130); }
  ctx.textAlign = 'left';
}

function center(ctx, text, x, y, size, color, weight) { ctx.font = (weight || 'bold') + ' ' + size + 'px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; ctx.fillText(text, x, y); }

function title(ctx, vw, vh, ui) {
  ctx.fillStyle = 'rgba(8,12,24,0.62)'; ctx.fillRect(0, 0, vw, vh);
  center(ctx, 'EMBERWATCH', vw / 2, vh / 2 - 90, 72, '#ffb347');
  center(ctx, 'Survive the long night', vw / 2, vh / 2 - 50, 24, '#ffe9b0', 'normal');
  const lines = ['WASD / arrows: move      Mouse: aim      Hold left click or Space: chop, mine, pick, fight', '1 / 2 / 3: hand, campfire, shelter - click to place      E: eat berries', 'Fires keep wolves away. Shelters heal you. Hunger and the cold will not wait.'];
  lines.forEach((l, i) => center(ctx, l, vw / 2, vh / 2 + 4 + i * 28, 17, '#e6ecf8', 'normal'));
  const pulse = 0.65 + 0.35 * Math.sin(performance.now() / 300);
  ctx.globalAlpha = pulse; center(ctx, 'Press Enter or click to begin', vw / 2, vh / 2 + 130, 26, '#fff', 'bold'); ctx.globalAlpha = 1;
  if (ui.best) center(ctx, 'Best: ' + ui.best + ' points', vw / 2, vh / 2 + 165, 16, '#9fb4ff', 'normal');
}

function gameOver(ctx, vw, vh, w, ui) {
  ctx.fillStyle = 'rgba(30,6,8,0.7)'; ctx.fillRect(0, 0, vw, vh);
  panel(ctx, vw / 2 - 250, vh / 2 - 170, 500, 340);
  center(ctx, 'YOU DID NOT SURVIVE', vw / 2, vh / 2 - 110, 38, '#ff6a5a');
  center(ctx, 'The wolves, hunger and cold won this time', vw / 2, vh / 2 - 78, 16, '#e6ecf8', 'normal');
  const d = day(w);
  const rows = [['Days survived', d], ['Wolves driven off', w.wolvesSlain], ['Resources gathered', w.gathered], ['FINAL SCORE', w.finalScore]];
  rows.forEach((r, i) => { const y = vh / 2 - 36 + i * 38; ctx.textAlign = 'left'; ctx.font = (i === 3 ? 'bold 24' : '19') + 'px system-ui, sans-serif'; ctx.fillStyle = i === 3 ? '#ffd98a' : '#fff'; ctx.fillText(r[0], vw / 2 - 190, y); ctx.textAlign = 'right'; ctx.fillText(String(r[1]), vw / 2 + 190, y); });
  center(ctx, ui.best ? 'Best: ' + ui.best : '', vw / 2, vh / 2 + 120, 15, '#9fb4ff', 'normal');
  center(ctx, 'Press R, Enter or click to restart', vw / 2, vh / 2 + 150, 20, '#fff', 'bold');
}
