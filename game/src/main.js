// Emberwatch entry point: input, game loop, screens, and the ?shot=cover|dusk|night|over scenes
// (the real rules played forward from a fresh world by a small autopilot, then drawn).
import { DT, createWorld, step, build, eat, day, daylight, canAfford } from './sim.js';
import { draw } from './render.js';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const q = new URLSearchParams(location.search);
const seed = parseInt(q.get('seed') || '1', 10) || 1;
const ui = { screen: 'title', sel: 0, aimX: 0, aimY: 0, cam: { x: 0, y: 0 }, best: 0 };
let w = createWorld(seed);
try { ui.best = parseInt(localStorage.getItem('emberwatch-best') || '0', 10) || 0; } catch { /* storage off */ }

function resize() { cv.width = Math.max(480, window.innerWidth); cv.height = Math.max(360, window.innerHeight); }
window.addEventListener('resize', resize); resize();

const keys = new Set(); let mouseDown = false, mouseX = 0, mouseY = 0, acc = 0, last = performance.now();
function aimWorld() { ui.aimX = mouseX + ui.cam.x; ui.aimY = mouseY + ui.cam.y; }
function start() { w = createWorld(seed + (Math.random() * 1e6 | 0)); ui.screen = 'play'; ui.sel = 0; acc = 0; }

window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (ui.screen !== 'play') { if (e.code === 'Enter' || e.code === 'Space' || (e.code === 'KeyR' && ui.screen === 'over')) start(); return; }
  if (e.code === 'Digit1') ui.sel = 0; else if (e.code === 'Digit2') ui.sel = ui.sel === 1 ? 0 : 1; else if (e.code === 'Digit3') ui.sel = ui.sel === 2 ? 0 : 2;
  else if (e.code === 'KeyE') eat(w);
  else if (e.code === 'KeyQ' || e.code === 'KeyF') { if (ui.sel > 0) placeAtAim(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); mouseDown = false; });
cv.addEventListener('mousemove', (e) => { const r = cv.getBoundingClientRect(); mouseX = (e.clientX - r.left) * cv.width / r.width; mouseY = (e.clientY - r.top) * cv.height / r.height; });
cv.addEventListener('mousedown', (e) => {
  if (ui.screen !== 'play') { start(); return; }
  aimWorld();
  if (e.button === 2) { ui.sel = 0; return; }
  if (ui.sel > 0) placeAtAim(); else mouseDown = true;
});
window.addEventListener('mouseup', () => { mouseDown = false; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());
function placeAtAim() { aimWorld(); if (build(w, ui.sel === 1 ? 'fire' : 'shelter', ui.aimX, ui.aimY)) ui.sel = 0; }

function input() {
  const mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const my = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  aimWorld();
  const spaceAtk = keys.has('Space');
  const p = w.player;
  return { mx, my, aimX: spaceAtk && !mouseDown ? nearestTargetX() : ui.aimX, aimY: spaceAtk && !mouseDown ? nearestTargetY() : ui.aimY, attack: mouseDown || spaceAtk };
  function nearestTargetX() { return nearest().x; }
  function nearestTargetY() { return nearest().y; }
  function nearest() {
    let b = { x: p.x + p.fx * 30, y: p.y + p.fy * 30 }, bd = 1e9;
    for (const o of w.wolves) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < 80 && d < bd) { bd = d; b = o; } }
    if (bd < 1e9) return b;
    for (const o of w.res) { if (o.hp <= 0) continue; const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < o.r + 50 && d < bd) { bd = d; b = o; } }
    return b;
  }
}

function endCheck() {
  if (w.over && ui.screen === 'play') {
    ui.screen = 'over'; mouseDown = false;
    if (w.finalScore > ui.best) { ui.best = w.finalScore; try { localStorage.setItem('emberwatch-best', String(ui.best)); } catch { /* ignore */ } }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  acc += Math.min(0.1, (now - last) / 1000); last = now;
  if (ui.screen === 'title') { w.t = 8 + (now / 1000) % 40; }
  if (ui.screen === 'play') while (acc >= DT) { step(w, input()); acc -= DT; endCheck(); if (ui.screen !== 'play') break; }
  else acc = 0;
  draw(ctx, cv, w, ui);
}

// ---------- screenshot scenes ----------
function bot(w, o) {
  const p = w.player; const inp = { mx: 0, my: 0, aimX: p.x, aimY: p.y, attack: false };
  const light = daylight(w.t);
  const fire = w.structs.find((s) => s.type === 'fire');
  const wolf = w.wolves.map((x) => ({ x, d: Math.hypot(x.x - p.x, x.y - p.y) })).sort((a, b) => a.d - b.d)[0];
  const go = (t, stop) => { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d > stop) { inp.mx = (t.x - p.x) / d; inp.my = (t.y - p.y) / d; } return d; };
  if (o.fight && wolf && wolf.d < 110) { go(wolf.x, 28); inp.aimX = wolf.x.x; inp.aimY = wolf.x.y; inp.attack = true; return inp; }
  if (w.inv.berry > 0 && p.hunger < 50) eat(w);
  const spots = [[40, 30], [-40, 30], [40, -40], [-40, -40], [0, 70], [70, 0], [-70, 0], [0, -70]];
  if (canAfford(w, 'fire') && (!fire || fire.life < 12) && (light < 0.8 || w.t > 40)) {
    for (const [ox, oy] of spots) if (build(w, 'fire', p.x + ox, p.y + oy)) break;
    return inp;
  }
  if (fire && light < 0.45 && o.camp) { go({ x: fire.x - 38, y: fire.y + 8 }, 8); return inp; }
  const need = w.inv.wood < 4 ? 'tree' : w.inv.stone < 2 ? 'rock' : (w.inv.berry < 2 || p.hunger < 60) ? 'bush' : w.inv.wood < 9 ? 'tree' : 'rock';
  let tgt = null, td = 1e9;
  for (const r of w.res) { if (r.hp <= 0 || r.type !== need || (fire && Math.hypot(r.x - fire.x, r.y - fire.y) > 330)) continue; const d = Math.hypot(r.x - p.x, r.y - p.y); if (d < td) { td = d; tgt = r; } }
  if (tgt) { const d = go(tgt, tgt.r + 28); inp.aimX = tgt.x; inp.aimY = tgt.y; inp.attack = d < tgt.r + 44; }
  return inp;
}

function runShot(name) {
  const plans = { cover: { sec: 44, camp: false, fight: true }, dusk: { sec: 46, camp: false }, night: { sec: 62, camp: true, fight: true }, over: { sec: 900, camp: false, fight: false, idle: true } };
  const pl = plans[name] || plans.cover; w = createWorld(seed); ui.screen = 'play'; ui.sel = 0;
  if (name === 'dusk') { ui.sel = 0; }
  for (let i = 0; i < pl.sec * 60 && !w.over; i++) {
    if (pl.idle && w.t > 125) step(w, { mx: 0, my: 0, aimX: 0, aimY: 0, attack: false });
    else step(w, bot(w, pl));
  }
  if (w.over) { ui.screen = 'over'; ui.best = Math.max(ui.best, w.finalScore); }
  if (name === 'dusk' && !w.over) { ui.sel = 2; const p = w.player; ui.aimX = p.x + 70; ui.aimY = p.y - 60; w.inv.wood = Math.max(w.inv.wood, 7); }
  ui.shotName = name;
  let n = 0;
  draw(ctx, cv, w, ui);
  window.__shotReady = true;
  (function paint() { draw(ctx, cv, w, ui); if (name === 'dusk') { ui.aimX = w.player.x + 70; ui.aimY = w.player.y - 60; } if (++n < 3) requestAnimationFrame(paint); else window.__shotReady = true; })();
}

if (q.get('shot')) { try { runShot(q.get('shot')); } catch (err) { document.title = 'ERR ' + err.message + ' ' + (err.stack || '').split('\n')[1]; } }
else requestAnimationFrame(frame);
