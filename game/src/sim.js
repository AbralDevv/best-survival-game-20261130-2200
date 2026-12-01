// Emberwatch rules: a fixed-step, seeded simulation with no drawing or input code in it.
export const DT = 1 / 60;
export const DAY_LEN = 100; // seconds per full day/night cycle
export const W = 2400;
export const H = 1800;
export const COST = { fire: { wood: 3, stone: 2 }, shelter: { wood: 6, stone: 0 } };
export const FIRE_LIFE = 75;
export const FIRE_LIGHT = 190;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Daylight 0..1 for a time in seconds: dawn at 0, noon at a quarter, dusk at half, night after. */
export function daylight(t) {
  const p = (t / DAY_LEN) % 1;
  return Math.max(0, Math.min(1, 0.5 + 0.9 * Math.sin(2 * Math.PI * p)));
}

export function createWorld(seed) {
  const r = rng(seed);
  const w = {
    seed, rnd: r, t: 8, over: false, score: 0, wolvesSlain: 0, gathered: 0, msg: '', msgT: 0,
    player: { x: W / 2, y: H / 2, hp: 100, hunger: 85, fx: 1, fy: 0, cd: 0, hurt: 0, step: 0, swing: 0 },
    inv: { wood: 0, stone: 0, berry: 0 },
    res: [], structs: [], wolves: [], fx: [],
  };
  const place = (type, count, minD) => {
    for (let i = 0; i < count; i++) {
      let x, y, tries = 0;
      do {
        x = 80 + r() * (W - 160); y = 80 + r() * (H - 160); tries++;
      } while (tries < 30 && (Math.hypot(x - W / 2, y - H / 2) < minD || w.res.some((o) => Math.hypot(o.x - x, o.y - y) < 46)));
      const rad = type === 'tree' ? 22 : type === 'rock' ? 20 : 16;
      const hp = type === 'tree' ? 4 : type === 'rock' ? 5 : 1;
      w.res.push({ type, x, y, r: rad, hp, max: hp, regrow: 0, v: r() });
    }
  };
  place('tree', 95, 110); place('rock', 42, 100); place('bush', 34, 90);
  // a few starter resources close to the camp so the first minute is never empty
  for (const [type, dx, dy] of [['tree', -120, -40], ['tree', 140, -70], ['rock', 90, 110], ['bush', -80, 100], ['tree', -60, -130], ['rock', -170, 70]]) {
    const rad = type === 'tree' ? 22 : type === 'rock' ? 20 : 16;
    const hp = type === 'tree' ? 4 : type === 'rock' ? 5 : 1;
    w.res.push({ type, x: W / 2 + dx, y: H / 2 + dy, r: rad, hp, max: hp, regrow: 0, v: r() });
  }
  return w;
}

export function say(w, m) { w.msg = m; w.msgT = 3; }
export function canAfford(w, kind) { const c = COST[kind]; return w.inv.wood >= c.wood && w.inv.stone >= c.stone; }
export function day(w) { return Math.floor(w.t / DAY_LEN) + 1; }

function puff(w, x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = w.rnd() * 6.283, s = 30 + w.rnd() * 70;
    w.fx.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: 0.5, max: 0.5, color });
  }
}

export function build(w, kind, x, y) {
  const p = w.player;
  if (!canAfford(w, kind)) { say(w, kind === 'fire' ? 'Need 3 wood + 2 stone' : 'Need 6 wood'); return false; }
  const d = Math.hypot(x - p.x, y - p.y);
  if (d > 150) { say(w, 'Too far - move closer'); return false; }
  if (w.res.some((o) => o.hp > 0 && Math.hypot(o.x - x, o.y - y) < o.r + 14) || w.structs.some((s) => Math.hypot(s.x - x, s.y - y) < 40)) { say(w, 'Something is in the way'); return false; }
  w.inv.wood -= COST[kind].wood; w.inv.stone -= COST[kind].stone;
  w.structs.push({ type: kind, x, y, life: kind === 'fire' ? FIRE_LIFE : 1e9 });
  puff(w, x, y, kind === 'fire' ? '#ffb347' : '#d9b27c', 12);
  say(w, kind === 'fire' ? 'Campfire lit - wolves fear the light' : 'Shelter built - safe inside');
  return true;
}

export function eat(w) {
  if (w.inv.berry <= 0) { say(w, 'No berries'); return false; }
  w.inv.berry--; w.player.hunger = Math.min(100, w.player.hunger + 22); w.player.hp = Math.min(100, w.player.hp + 4);
  puff(w, w.player.x, w.player.y - 20, '#e0405a', 6);
  return true;
}

function attack(w, ax, ay) {
  const p = w.player;
  let dx = ax - p.x, dy = ay - p.y; const d = Math.hypot(dx, dy) || 1;
  p.fx = dx / d; p.fy = dy / d; p.cd = 0.34; p.swing = 0.2;
  let best = null, bd = 70;
  for (const wo of w.wolves) { const dd = Math.hypot(wo.x - p.x, wo.y - p.y); if (dd < bd) { bd = dd; best = wo; } }
  if (best) {
    best.hp -= 1; best.kx = (best.x - p.x) / bd * 160; best.ky = (best.y - p.y) / bd * 160; puff(w, best.x, best.y, '#c33', 5);
    if (best.hp <= 0) { w.wolves.splice(w.wolves.indexOf(best), 1); w.wolvesSlain++; w.score += 25; say(w, 'Wolf driven off! +25'); }
    return;
  }
  let tgt = null, td = 1e9;
  for (const o of w.res) {
    if (o.hp <= 0) continue;
    const dp = Math.hypot(o.x - p.x, o.y - p.y), da = Math.hypot(o.x - ax, o.y - ay);
    if (dp < o.r + 52 && da < o.r + 46 && da < td) { td = da; tgt = o; }
  }
  if (!tgt) return;
  tgt.hp -= 1; tgt.shake = 0.15;
  puff(w, tgt.x, tgt.y, tgt.type === 'tree' ? '#8a5a2b' : tgt.type === 'rock' ? '#aab' : '#6c4', 4);
  if (tgt.hp <= 0) {
    const n = tgt.type === 'tree' ? 3 : tgt.type === 'rock' ? 2 : 3;
    const key = tgt.type === 'tree' ? 'wood' : tgt.type === 'rock' ? 'stone' : 'berry';
    w.inv[key] += n; w.gathered += n; w.score += n * 2;
    tgt.regrow = tgt.type === 'bush' ? 35 : tgt.type === 'tree' ? 80 : 110;
    say(w, '+' + n + ' ' + key);
  }
}

/** One fixed step. inp: { mx, my, aimX, aimY (world), attack }. */
export function step(w, inp) {
  if (w.over) return;
  const p = w.player;
  w.t += DT; w.msgT -= DT; p.cd -= DT; p.hurt = Math.max(0, p.hurt - DT); p.swing = Math.max(0, p.swing - DT);
  const light = daylight(w.t);
  // movement
  let mx = inp.mx, my = inp.my; const ml = Math.hypot(mx, my);
  if (ml > 0) { mx /= ml; my /= ml; p.fx = mx; p.fy = my; p.step += DT * 9; }
  const sp = 150;
  p.x += mx * sp * DT; p.y += my * sp * DT;
  for (const o of w.res) {
    if (o.hp <= 0) continue;
    const dx = p.x - o.x, dy = p.y - o.y, dd = Math.hypot(dx, dy), m = o.r * (o.type === 'bush' ? 0.5 : 0.8) + 10;
    if (dd < m && dd > 0) { p.x = o.x + dx / dd * m; p.y = o.y + dy / dd * m; }
  }
  p.x = Math.max(20, Math.min(W - 20, p.x)); p.y = Math.max(20, Math.min(H - 20, p.y));
  if (inp.attack && p.cd <= 0) attack(w, inp.aimX, inp.aimY);
  // hunger, warmth, hunger damage
  p.hunger = Math.max(0, p.hunger - 0.62 * DT);
  const nearFire = w.structs.some((s) => s.type === 'fire' && Math.hypot(s.x - p.x, s.y - p.y) < 120);
  const inShelter = w.structs.some((s) => s.type === 'shelter' && Math.hypot(s.x - p.x, s.y - p.y) < 52);
  if (p.hunger <= 0) p.hp -= 3 * DT;
  else if (p.hunger > 30 && (nearFire || inShelter)) p.hp = Math.min(100, p.hp + (inShelter ? 3 : 1.6) * DT);
  else if (p.hunger > 60) p.hp = Math.min(100, p.hp + 0.25 * DT);
  if (light < 0.25 && !nearFire && !inShelter) p.hp -= 0.6 * DT; // the cold bites in the open at night
  // structures
  for (let i = w.structs.length - 1; i >= 0; i--) { const s = w.structs[i]; s.life -= DT; if (s.life <= 0) { w.structs.splice(i, 1); say(w, 'A campfire burned out'); } }
  // resources regrow
  for (const o of w.res) { if (o.hp <= 0) { o.regrow -= DT; if (o.regrow <= 0) o.hp = o.max; } if (o.shake) o.shake = Math.max(0, o.shake - DT); }
  // wolves
  const d = day(w);
  const target = Math.min(11, light < 0.45 ? 2 + Math.round(d * 1.6) : ((d > 1 || w.t > 30) ? 1 : 0));
  w.spawnT = (w.spawnT || 0) - DT;
  if (w.wolves.length < target && w.spawnT <= 0) {
    w.spawnT = 4; const a = w.rnd() * 6.283, r = 520 + w.rnd() * 120;
    w.wolves.push({ x: Math.max(30, Math.min(W - 30, p.x + Math.cos(a) * r)), y: Math.max(30, Math.min(H - 30, p.y + Math.sin(a) * r)), hp: 3, cd: 0.5, kx: 0, ky: 0, ph: w.rnd() * 6, fx: 1, fy: 0 });
  }
  for (let i = w.wolves.length - 1; i >= 0; i--) {
    const wo = w.wolves[i];
    const dx = p.x - wo.x, dy = p.y - wo.y, dist = Math.hypot(dx, dy) || 1;
    let fire = null, fd = 1e9;
    for (const s of w.structs) if (s.type === 'fire') { const q = Math.hypot(s.x - wo.x, s.y - wo.y); if (q < fd) { fd = q; fire = s; } }
    let vx = 0, vy = 0, spd = 92 + d * 4;
    const aggro = light < 0.45 ? 900 : 240;
    if (fire && fd < FIRE_LIGHT * 0.85) { vx = (wo.x - fire.x) / fd; vy = (wo.y - fire.y) / fd; spd = 120; }
    else if (dist < aggro && !inShelterSafe(w, p, dist)) { vx = dx / dist; vy = dy / dist; }
    else { wo.ph += DT; vx = Math.cos(wo.ph * 0.7) * 0.4; vy = Math.sin(wo.ph * 0.5) * 0.4; spd = 40; }
    wo.x += (vx * spd + wo.kx) * DT; wo.y += (vy * spd + wo.ky) * DT; wo.kx *= 0.88; wo.ky *= 0.88;
    if (Math.hypot(vx, vy) > 0.1) { wo.fx = vx; wo.fy = vy; }
    wo.cd -= DT;
    if (dist < 30 && wo.cd <= 0 && !(fire && fd < FIRE_LIGHT * 0.85)) {
      wo.cd = 1.0;
      if (!inShelter) { p.hp -= 11; p.hurt = 0.4; puff(w, p.x, p.y, '#e33', 6); }
    }
    if (w.wolves.length > target && dist > 650) w.wolves.splice(i, 1);
  }
  // particles
  for (let i = w.fx.length - 1; i >= 0; i--) { const f = w.fx[i]; f.life -= DT; f.x += f.vx * DT; f.y += f.vy * DT; if (f.life <= 0) w.fx.splice(i, 1); }
  w.score = Math.max(w.score, 0) + 0; // score also grows with surviving days
  if (p.hp <= 0) { p.hp = 0; w.over = true; w.finalScore = w.score + (d - 1) * 100 + Math.floor((w.t % DAY_LEN) / 2); }
}

function inShelterSafe(w, p, dist) { return false; }
