// Neon Harbor Karts — Midnight Regatta.
// A complete original kart racer: 8 karts on the Sunset Harbor circuit,
// 3 laps, item boxes (Turbo Conch / Bubble Shield / Ink Squid / Starfish),
// shell trails, drift boosts, oil slicks, live positions and a finish gantry.
// Keyboard: arrows/WASD drive, SPACE item, SHIFT drift, P pause, M mute.
// Mouse: move to steer, hold to accelerate, click the ITEM button to fire.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const { segments, trackLength, findSegment, mapPts } = buildTrack();
const PLAYER_Z = CAM_H * CAM_DEPTH;
const MAX_SPEED = SEG_LEN * 58;              // ~11,600 world units / s
const CENTRIFUGAL = 0.20;
const WIND_ZONES = [[8, 46, 0.45], [150, 192, -0.5], [298, 346, 0.3], [468, 516, -0.4]]; // [fromSeg, toSeg, laneOffset]
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const TEST = params.get('test');

const keys = {};
let mouseSteer = null, mouseGas = false;
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  Sound.unlock();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space') useItem();
  if (e.code === 'KeyM') banner(Sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON', 1.2);
  if (e.code === 'KeyP' && (state === 'race' || state === 'pause')) state = state === 'race' ? 'pause' : 'race';
  if (e.code === 'Enter' || e.code === 'Space') advanceScreen();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouseSteer = clamp(((e.clientX - r.left) / r.width - 0.5) * 2.4, -1, 1);
});
canvas.addEventListener('pointerdown', () => { Sound.unlock(); mouseGas = true; advanceScreen(); });
addEventListener('pointerup', () => { mouseGas = false; });
const hold = (id, code, tap) => {
  const el = document.getElementById(id);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); Sound.unlock(); if (code) keys[code] = true; if (tap) tap(); });
  el.addEventListener('pointerup', () => { if (code) keys[code] = false; });
  el.addEventListener('pointerleave', () => { if (code) keys[code] = false; });
};
hold('btnLeft', 'ArrowLeft'); hold('btnRight', 'ArrowRight'); hold('btnGas', 'ArrowUp');
hold('btnItem', null, () => useItem());

// ---------------------------------------------------------------- racers
function makeRacer(def, gridSlot) {
  return {
    def, name: def.name, player: !!def.player,
    dist: gridSlot * SEG_LEN * 5,               // staggered grid ahead of the player
    offset: (gridSlot % 2 === 0 ? -0.45 : 0.45),
    speed: 0, steerVis: 0, boostT: 0, shieldT: 0, spinT: 0, inkT: 0,
    item: null, shells: 0, finished: 0, lapShown: 1, sailT: 0,
    wander: Math.random() * 10, driftCharge: 0, drifting: false,
  };
}
let racers = [], player = null;
let state = 'title';            // title | countdown | race | pause | finish
let position = 0;               // camera position along track (world units)
let skyOffset = 0, hillOffset = 0;
let raceTime = 0, countT = 0, lastCount = 4, finishT = 0;
let bannerText = '', bannerT = 0, shake = 0, confetti = [], particles = [];
let playerPlace = 8, bestLap = null, lapStart = 0, hudChasing = null;

function resetRace() {
  racers = RACERS.map((def, i) => makeRacer(def, def.player ? 0 : i));
  player = racers[0];
  player.offset = 0;
  position = 0; raceTime = 0; finishT = 0; confetti = []; particles = []; hudChasing = null;
  for (const seg of segments) {
    for (const it of seg.items) it.taken = 0;
    for (const sh of seg.shells) sh.taken = 0;
  }
  updatePlaces();
}
function banner(text, secs = 2.2) { bannerText = text; bannerT = secs; }
function advanceScreen() {
  if (state === 'title') { resetRace(); state = 'countdown'; countT = 3.6; lastCount = 4; }
  else if (state === 'finish' && finishT > 1.2) { state = 'title'; resetRace(); }
}
function updatePlaces() {
  const sorted = [...racers].sort((a, b) => (b.finished ? 1e12 - b.finished : b.dist) - (a.finished ? 1e12 - a.finished : a.dist));
  sorted.forEach((r, i) => { r.place = i + 1; });
  playerPlace = player.place;
  return sorted;
}
const lapOf = (r) => clamp(Math.floor(r.dist / trackLength) + 1, 1, TOTAL_LAPS);

// ---------------------------------------------------------------- items
function grantItem(r) {
  const roll = Math.random();
  const behind = r.place >= 5;
  r.item = roll < (behind ? 0.34 : 0.42) ? 'turbo'
    : roll < 0.62 ? 'shield'
    : roll < (behind ? 0.90 : 0.86) ? 'ink' : 'star';
  if (r.player) { Sound.pickup(); banner(ITEMS[r.item].label + ' — SPACE!', 1.6); }
}
function useItem() {
  if (state !== 'race' || !player.item) return;
  fireItem(player);
}
function fireItem(r) {
  const item = r.item; r.item = null;
  if (!item) return;
  if (item === 'turbo') { r.boostT = Math.max(r.boostT, 2.6); if (r.player) Sound.boost(); }
  if (item === 'shield') { r.shieldT = 7; if (r.player) Sound.shield(); }
  if (item === 'star') { r.boostT = Math.max(r.boostT, 3.4); r.shieldT = Math.max(r.shieldT, 3.4); if (r.player) Sound.boost(); }
  if (item === 'ink') {
    const ahead = racers.filter(o => o !== r && o.dist > r.dist && !o.finished)
      .sort((a, b) => a.dist - b.dist)[0];
    if (ahead) {
      if (ahead.shieldT > 0) { ahead.shieldT = 0; if (r.player) banner(ahead.name + ' BLOCKED IT!', 1.6); }
      else {
        ahead.inkT = 1.8; ahead.spinT = Math.max(ahead.spinT, 0.75);
        if (r.player) { Sound.ink(); banner('INKED ' + ahead.name + '!', 1.8); }
        if (ahead.player) { Sound.spin(); banner('INKED! CAN\'T SEE!', 1.8); shake = 0.5; }
      }
    } else if (r.player) banner('NO KART AHEAD!', 1.4);
  }
}

// ---------------------------------------------------------------- update
function updatePlayer(dt) {
  const seg = findSegment(position + PLAYER_Z);
  const speedRatio = player.speed / MAX_SPEED;
  const dx = dt * 2.45 * Math.min(1, speedRatio * 1.6 + 0.12);
  let steer = 0;
  if (keys.ArrowLeft || keys.KeyA) steer -= 1;
  if (keys.ArrowRight || keys.KeyD) steer += 1;
  if (steer === 0 && mouseSteer !== null && player.speed > 400) steer = Math.abs(mouseSteer) > 0.14 ? mouseSteer : 0;
  if (TEST) { // autopilot: hold the racing line, dodge oil slicks ahead
    let target = 0;
    for (let n = 0; n < 16; n++) {
      const ahead = segments[(seg.index + n) % segments.length];
      if (ahead.slicks.length) { target = ahead.slicks[0].offset > 0 ? -0.74 : 0.74; break; }
    }
    const rivalAhead = racers.filter(r => !r.player && r.dist > player.dist && r.dist - player.dist < SEG_LEN * 16)
      .sort((a, b) => a.dist - b.dist)[0];
    if (rivalAhead && target === 0) target = rivalAhead.offset > 0 ? -0.72 : 0.72;
    steer = clamp((target - player.offset) * 1.9 + seg.curve * 0.16, -1, 1);
  }
  player.steerVis = lerp(player.steerVis, steer, Math.min(1, dt * 9));

  const drifting = (keys.ShiftLeft || keys.ShiftRight) && Math.abs(steer) > 0.4 && speedRatio > 0.45 && player.spinT <= 0;
  player.drifting = drifting;
  if (drifting) {
    player.driftCharge = Math.min(1.6, player.driftCharge + dt);
    if (Math.random() < 0.5) Sound.drift();
    spawnSmoke(player);
  } else if (player.driftCharge > 0.55) {
    player.boostT = Math.max(player.boostT, 0.7 + player.driftCharge * 0.8);
    Sound.boost(); banner('DRIFT BOOST!', 1.1);
    player.driftCharge = 0;
  } else player.driftCharge = Math.max(0, player.driftCharge - dt * 2);

  player.offset += dx * steer * (drifting ? 1.35 : 1);
  player.offset -= dx * speedRatio * seg.curve * CENTRIFUGAL;

  const gas = keys.ArrowUp || keys.KeyW || mouseGas || TEST;
  const brake = keys.ArrowDown || keys.KeyS;
  const offroad = Math.abs(player.offset) > 1.02; if (TEST && offroad) window.__off = (window.__off||0)+dt; if (TEST && player.spinT>0) window.__spin=(window.__spin||0)+dt;
  const topSpeed = MAX_SPEED * (player.boostT > 0 ? 1.32 : 1) * (offroad && player.boostT <= 0 ? 0.55 : 1);
  if (player.spinT > 0) player.speed = Math.max(0, player.speed - MAX_SPEED * dt * 1.4);
  else if (gas) player.speed += MAX_SPEED * dt * (player.boostT > 0 ? 0.85 : 0.42);
  else player.speed -= MAX_SPEED * dt * 0.22;
  if (brake) player.speed -= MAX_SPEED * dt * 0.95;
  if (offroad && player.speed > topSpeed) player.speed -= MAX_SPEED * dt * 0.8;
  player.speed = clamp(player.speed, 0, MAX_SPEED * 1.35);
  if (player.speed > topSpeed && player.boostT <= 0) player.speed = Math.max(topSpeed, player.speed - MAX_SPEED * dt * 0.5);
  player.offset = clamp(player.offset, -2.6, 2.6);

  // tailwind lanes: catch the harbour breeze in the flagged lane, sail up, surge
  const wind = WIND_ZONES.find(([a, b]) => seg.index >= a && seg.index <= b);
  if (wind && Math.abs(player.offset - wind[2]) < 0.58 && player.speed > MAX_SPEED * 0.35 && player.spinT <= 0) {
    if (player.sailT <= 0) banner('TAILWIND SAIL!', 1.3);
    player.sailT = 0.35;
    player.boostT = Math.max(player.boostT, 0.55);
  }
  // pickups on the player's segment
  for (const it of seg.items) {
    if (!it.taken && !player.item && overlap(player.offset, 0.55, it.offset, 0.55, 0.9)) {
      it.taken = 6; grantItem(player);
      if (TEST) fireItem(player);
    }
  }
  for (const sh of seg.shells) {
    if (!sh.taken && overlap(player.offset, 0.5, sh.offset, 0.45, 0.9)) {
      sh.taken = 8; player.shells++; Sound.shell();
      if (player.shells % 5 === 0) { player.boostT = Math.max(player.boostT, 1.1); banner('SHELL BOOST!', 1.1); }
    }
  }
  for (const sl of seg.slicks) {
    if (player.spinT <= 0 && player.shieldT <= 0 && player.speed > MAX_SPEED * 0.3 &&
        overlap(player.offset, 0.5, sl.offset, 0.6, 0.8)) {
      player.spinT = 0.85; Sound.spin(); banner('OIL SLICK!', 1.5); shake = 0.6;
    }
  }
  // bump rivals
  for (const r of racers) {
    if (r === player || r.finished) continue;
    if (Math.abs(r.dist - player.dist) < SEG_LEN * 0.9 && overlap(player.offset, 0.62, r.offset, 0.62, 0.85)) {
      if (player.speed > r.speed) { player.speed = r.speed * 0.92; shake = Math.max(shake, 0.35); Sound.bump(); window.__bumps=(window.__bumps||0)+1; }
      player.offset += (player.offset < r.offset ? -1 : 1) * dt * 1.4;
    }
  }
  Sound.engine(clamp(player.speed / MAX_SPEED, 0, 1.3), player.boostT > 0);
}

function updateAI(r, dt) {
  const seg = findSegment(r.dist % trackLength + PLAYER_Z);
  r.wander += dt;
  const targetOffset = Math.sin(r.wander * 0.55 + r.def.skill * 20) * 0.62;
  r.offset = lerp(r.offset, targetOffset, Math.min(1, dt * 0.7));
  r.steerVis = clamp((targetOffset - r.offset) * 2, -1, 1);
  // mild rubber-banding keeps the pack honest but beatable
  const gap = r.dist - player.dist;
  const rubber = clamp(1 - gap / (trackLength * 2.2), 0.94, 1.05);
  const curveSlow = 1 - Math.min(0.30, Math.abs(seg.curve) * 0.042);
  let top = MAX_SPEED * r.def.skill * rubber * curveSlow * (TEST ? 0.86 : 1);
  if (r.boostT > 0) top *= 1.28;
  if (r.spinT > 0) top *= 0.25;
  r.speed = lerp(r.speed, top, Math.min(1, dt * (r.speed < top ? 0.55 : 2.2)));
  const wind = WIND_ZONES.find(([a, b]) => seg.index >= a && seg.index <= b);
  if (wind && Math.abs(r.offset - wind[2]) < 0.58 && r.speed > MAX_SPEED * 0.4) r.sailT = 0.35;
  // AI grabs item boxes it passes and fires them a beat later
  for (const it of seg.items) {
    if (!it.taken && !r.item && overlap(r.offset, 0.55, it.offset, 0.55, 0.9)) {
      it.taken = 6; grantItem(r);
      setTimeout(() => { if (state === 'race') fireItem(r); }, 900 + Math.random() * 2200);
    }
  }
}

function stepRace(dt) {
  raceTime += dt;
  updatePlayer(dt);
  for (const r of racers) if (!r.player) updateAI(r, dt);
  for (const r of racers) {
    if (r.finished) { r.speed = Math.max(0, r.speed - MAX_SPEED * dt * 0.4); }
    r.dist += r.speed * dt;
    r.boostT = Math.max(0, r.boostT - dt);
    r.shieldT = Math.max(0, r.shieldT - dt);
    r.spinT = Math.max(0, r.spinT - dt);
    r.inkT = Math.max(0, r.inkT - dt);
    r.sailT = Math.max(0, (r.sailT || 0) - dt);
    if (!r.finished && r.dist >= TOTAL_LAPS * trackLength) {
      r.finished = raceTime;
      if (r.player) finishRace();
    }
  }
  const lap = lapOf(player);
  if (lap !== player.lapShown && !player.finished) {
    const lapTime = raceTime - lapStart; lapStart = raceTime;
    if (bestLap === null || lapTime < bestLap) bestLap = lapTime;
    player.lapShown = lap;
    Sound.lap(lap === TOTAL_LAPS);
    banner(lap === TOTAL_LAPS ? 'FINAL LAP!' : 'LAP ' + lap + ' / ' + TOTAL_LAPS, 2.4);
  }
  for (const seg of segments) {
    for (const it of seg.items) if (it.taken) it.taken = Math.max(0, it.taken - dt);
    for (const sh of seg.shells) if (sh.taken) sh.taken = Math.max(0, sh.taken - dt);
  }
  updatePlaces();
  position = player.dist % trackLength;
  const seg = findSegment(position + PLAYER_Z);
  skyOffset += seg.curve * (player.speed / MAX_SPEED) * dt * 0.35;
  hillOffset += seg.curve * (player.speed / MAX_SPEED) * dt * 0.9;
}
function finishRace() {
  state = 'finish'; finishT = 0;
  updatePlaces();
  Sound.fanfare(playerPlace === 1);
  Sound.engine(0, false);
  for (let i = 0; i < 160; i++) confetti.push({
    x: Math.random() * W, y: -20 - Math.random() * H * 0.5,
    vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 160,
    s: 5 + Math.random() * 7, rot: Math.random() * 6.3, vr: (Math.random() - 0.5) * 9,
    color: ['#ffcf3f', '#ff5d8f', '#2ec4b6', '#4cc9f0', '#f4842c'][i % 5],
  });
}
function spawnSmoke(r) {
  particles.push({ x: W / 2 + (Math.random() - 0.5) * 190, y: H - 88, vx: (Math.random() - 0.5) * 70, vy: -30 - Math.random() * 50, life: 0.7, s: 12 + Math.random() * 20 });
}

// ---------------------------------------------------------------- render
const PALETTE = {
  light: { road: '#5d567e', grass: '#166b74', rumble: '#f4f1de', lane: '#ffe9a8' },
  dark:  { road: '#554e74', grass: '#14636e', rumble: '#e63b2e', lane: null },
  start: { road: '#55506e', grass: '#1d7a6f', rumble: '#ffffff', lane: '#ffffff' },
};
function poly(x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, '#2b1055'); g.addColorStop(0.42, '#7597de');
  g.addColorStop(0.72, '#ff8c69'); g.addColorStop(1, '#ffd29d');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // low sun with halo, drifting slowly against steering
  const sunX = W * 0.72 - (skyOffset % 1) * 60, sunY = H * 0.40;
  const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 260);
  halo.addColorStop(0, 'rgba(255,236,170,0.95)'); halo.addColorStop(0.25, 'rgba(255,180,100,0.55)');
  halo.addColorStop(1, 'rgba(255,140,90,0)');
  ctx.fillStyle = halo; ctx.fillRect(sunX - 280, sunY - 280, 560, 560);
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(sunX, sunY, 52, 0, Math.PI * 2); ctx.fill();
  // clouds
  ctx.fillStyle = 'rgba(255,214,196,0.75)';
  for (let i = 0; i < 9; i++) {
    const cx = ((i * 263 - skyOffset * 320) % (W + 320) + W + 320) % (W + 320) - 160;
    const cy = 46 + (i * 53) % 190, s = 0.7 + (i % 3) * 0.35;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 86 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 52 * s, cy + 8 * s, 58 * s, 15 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 56 * s, cy + 9 * s, 50 * s, 13 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // distant harbour hills + skyline silhouette
  ctx.fillStyle = '#4a2a72';
  ctx.beginPath(); ctx.moveTo(0, H * 0.52);
  for (let x = 0; x <= W; x += 40) {
    const y = H * 0.52 - 46 - Math.abs(Math.sin((x + hillOffset * 260) * 0.006)) * 92;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H * 0.52); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#38205e';
  for (let i = 0; i < 26; i++) {
    const bx = ((i * 97 - hillOffset * 520) % (W + 140) + W + 140) % (W + 140) - 70;
    const bh = 34 + ((i * 61) % 78);
    ctx.fillRect(bx, H * 0.535 - bh, 42, bh);
    ctx.fillStyle = 'rgba(255,214,120,0.9)';
    for (let wy = 0; wy < 3; wy++) if ((i + wy) % 2) ctx.fillRect(bx + 8 + wy * 12, H * 0.535 - bh + 10 + wy * 16, 5, 7);
    ctx.fillStyle = '#38205e';
  }
  // sea band under the skyline
  const sea = ctx.createLinearGradient(0, H * 0.52, 0, H * 0.60);
  sea.addColorStop(0, '#f7a072'); sea.addColorStop(1, '#2a9d8f');
  ctx.fillStyle = sea; ctx.fillRect(0, H * 0.52, W, H * 0.09);
  // regatta sailboats riding the harbour horizon
  for (let i = 0; i < 4; i++) {
    const bx = ((i * 347 - hillOffset * 700) % (W + 260) + W + 260) % (W + 260) - 130;
    const by = H * 0.535, bs = 0.8 + (i % 3) * 0.28;
    ctx.fillStyle = 'rgba(255,253,245,0.92)';
    ctx.beginPath(); ctx.moveTo(bx, by - 74 * bs); ctx.lineTo(bx, by - 8 * bs); ctx.lineTo(bx + 34 * bs, by - 8 * bs); ctx.closePath(); ctx.fill();
    ctx.fillStyle = ['#ff5d8f', '#ffcf3f', '#4cc9f0', '#7bd747'][i];
    ctx.beginPath(); ctx.moveTo(bx - 4 * bs, by - 62 * bs); ctx.lineTo(bx - 4 * bs, by - 8 * bs); ctx.lineTo(bx - 30 * bs, by - 8 * bs); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#38205e';
    ctx.beginPath(); ctx.moveTo(bx - 36 * bs, by); ctx.lineTo(bx + 40 * bs, by); ctx.lineTo(bx + 28 * bs, by + 10 * bs); ctx.lineTo(bx - 26 * bs, by + 10 * bs); ctx.closePath(); ctx.fill();
  }
}

function renderSegment(seg) {
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const c = seg.index < 3 ? PALETTE.start : PALETTE[seg.color];
  const r1 = p1.w / 7, r2 = p2.w / 7, l1 = p1.w / 34, l2 = p2.w / 34;
  ctx.fillStyle = c.grass; ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  // harbour water sparkle on both verges (deterministic per segment)
  if (p1.y - p2.y > 3) {
    ctx.fillStyle = 'rgba(190,242,255,0.16)';
    for (let i = 0; i < 4; i++) {
      const hx = ((seg.index * 2654435761 + i * 40503) >>> 8) % 1000 / 1000;
      const sx = hx * W, sw = 14 + hx * 46;
      if (sx > p1.x - p1.w - r1 - sw && sx < p1.x + p1.w + r1) continue;
      ctx.fillRect(sx, (p1.y + p2.y) / 2, sw, Math.max(1, (p1.y - p2.y) * 0.16));
    }
  }
  // checkered start/finish strip
  poly(p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y, c.rumble);
  poly(p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y, c.rumble);
  poly(p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, c.road);
  if (seg.index < 2) {  // checkerboard across the line
    const cols = 10;
    for (let i = 0; i < cols; i++) {
      if ((i + seg.index) % 2) continue;
      const ax1 = p1.x - p1.w + (2 * p1.w * i) / cols, ax2 = p1.x - p1.w + (2 * p1.w * (i + 1)) / cols;
      const bx1 = p2.x - p2.w + (2 * p2.w * i) / cols, bx2 = p2.x - p2.w + (2 * p2.w * (i + 1)) / cols;
      poly(ax1, p1.y, ax2, p1.y, bx2, p2.y, bx1, p2.y, '#f8f8f8');
    }
  }
  if (c.lane) {
    const laneW1 = (p1.w * 2) / LANES, laneW2 = (p2.w * 2) / LANES;
    let lx1 = p1.x - p1.w + laneW1, lx2 = p2.x - p2.w + laneW2;
    for (let lane = 1; lane < LANES; lane++) {
      poly(lx1 - l1 / 2, p1.y, lx1 + l1 / 2, p1.y, lx2 + l2 / 2, p2.y, lx2 - l2 / 2, p2.y, c.lane);
      lx1 += laneW1; lx2 += laneW2;
    }
  }
  if (seg.fog > 0) {
    ctx.globalAlpha = seg.fog;
    ctx.fillStyle = '#f2a65a';
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    ctx.globalAlpha = 1;
  }
}

function spriteScreen(seg, offset) {
  const scale = seg.p1.screen.scale;
  return {
    x: seg.p1.screen.x + scale * offset * ROAD_W * W / 2,
    y: seg.p1.screen.y,
    scale,
  };
}
function drawSprite(kind, x, y, scale, seg) {
  if ((kind === 'gantry' || kind === 'arch' || kind === 'banner') && seg.p1.camera.z < SEG_LEN * 5) return;
  if (seg.p1.camera.z < SEG_LEN * 2.2) return;
  const u = scale * W / 2;               // px per world unit-ish
  const s = u * 420;                      // sprite size unit
  if (s < 2) return;
  ctx.save(); ctx.translate(x, y);
  if (kind === 'lantern') {
    ctx.strokeStyle = '#2b2140'; ctx.lineWidth = Math.max(1, s * 0.045);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 1.55); ctx.stroke();
    const glow = ctx.createRadialGradient(0, -s * 1.62, 1, 0, -s * 1.62, s * 0.55);
    glow.addColorStop(0, 'rgba(255,220,130,0.95)'); glow.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -s * 1.62, s * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffdf8e'; roundRect(ctx, -s * 0.13, -s * 1.80, s * 0.26, s * 0.36, s * 0.08); ctx.fill();
    ctx.fillStyle = '#c73e2e'; ctx.fillRect(-s * 0.16, -s * 1.86, s * 0.32, s * 0.08);
  } else if (kind === 'palm') {
    ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = Math.max(1.5, s * 0.09); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.16, -s * 0.9, s * 0.34, -s * 1.5); ctx.stroke();
    ctx.strokeStyle = '#1f9d63'; ctx.lineWidth = Math.max(1.5, s * 0.07);
    for (let i = 0; i < 6; i++) {
      const a = -0.25 - i * 0.52;
      ctx.beginPath(); ctx.moveTo(s * 0.34, -s * 1.5);
      ctx.quadraticCurveTo(s * 0.34 + Math.cos(a) * s * 0.55, -s * 1.5 + Math.sin(a) * s * 0.42 - s * 0.18,
        s * 0.34 + Math.cos(a) * s * 0.92, -s * 1.5 + Math.sin(a) * s * 0.55 + s * 0.28);
      ctx.stroke();
    }
  } else if (kind === 'crate') {
    const cols = ['#b5651d', '#2a9d8f', '#e76f51'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = cols[(seg.index + i) % 3];
      const cw = s * (0.95 - i * 0.16), ch = s * 0.42;
      ctx.fillRect(-cw / 2 + (i % 2) * s * 0.08, -ch * (i + 1), cw, ch - 2);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = Math.max(1, s * 0.02);
      ctx.strokeRect(-cw / 2 + (i % 2) * s * 0.08, -ch * (i + 1), cw, ch - 2);
    }
  } else if (kind === 'buoy') {
    ctx.fillStyle = '#e63b2e';
    ctx.beginPath(); ctx.moveTo(-s * 0.3, 0); ctx.lineTo(0, -s * 1.0); ctx.lineTo(s * 0.3, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(-s * 0.17, -s * 0.55, s * 0.34, s * 0.18);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, -s * 1.06, s * 0.11, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'barrel') {
    for (const bx of [-0.3, 0.28]) {
      ctx.fillStyle = bx < 0 ? '#4361ee' : '#e76f51';
      roundRect(ctx, bx * s - s * 0.24, -s * 0.72, s * 0.48, s * 0.72, s * 0.08); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(bx * s - s * 0.24, -s * 0.52, s * 0.48, s * 0.09);
      ctx.fillRect(bx * s - s * 0.24, -s * 0.24, s * 0.48, s * 0.09);
    }
  } else if (kind === 'sign') {
    ctx.strokeStyle = '#2b2140'; ctx.lineWidth = Math.max(1.5, s * 0.05);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 1.25); ctx.stroke();
    ctx.fillStyle = '#ffcf3f'; roundRect(ctx, -s * 0.62, -s * 1.72, s * 1.24, s * 0.52, s * 0.08); ctx.fill();
    ctx.fillStyle = '#1b1b2a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(s * 0.30)}px "Trebuchet MS",sans-serif`;
    if (s > 26) ctx.fillText(seg.index % 24 < 12 ? 'KARTS' : 'HARBOR', 0, -s * 1.45);
  } else if (kind === 'lighthouse') {
    const lh = s * 4.6, lw = s * 0.95;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#e63b2e' : '#f8f4e8';
      const wBot = lw * (1 - i * 0.09), wTop = lw * (1 - (i + 1) * 0.09);
      ctx.beginPath();
      ctx.moveTo(-wBot / 2, -lh * i / 5); ctx.lineTo(wBot / 2, -lh * i / 5);
      ctx.lineTo(wTop / 2, -lh * (i + 1) / 5); ctx.lineTo(-wTop / 2, -lh * (i + 1) / 5);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#23232f'; ctx.fillRect(-lw * 0.34, -lh - s * 0.34, lw * 0.68, s * 0.36);
    const beam = ctx.createRadialGradient(0, -lh - s * 0.16, 2, 0, -lh - s * 0.16, s * 1.7);
    beam.addColorStop(0, 'rgba(255,240,170,0.95)'); beam.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = beam; ctx.beginPath(); ctx.arc(0, -lh - s * 0.16, s * 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(0, -lh - s * 0.16, s * 0.20, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'gantry' || kind === 'arch' || kind === 'banner') {
    const roadHalf = seg.p1.screen.w;
    const topY = -s * 2.5, postW = Math.max(3, s * 0.16);
    ctx.fillStyle = '#23232f';
    ctx.fillRect(-roadHalf - postW, topY, postW, -topY);
    ctx.fillRect(roadHalf, topY, postW, -topY);
    const bh = s * 0.72;
    if (kind === 'gantry') {
      const cols = 16;
      for (let i = 0; i < cols; i++) {
        ctx.fillStyle = i % 2 ? '#16161f' : '#f8f8f8';
        ctx.fillRect(-roadHalf + (2 * roadHalf * i) / cols, topY, (2 * roadHalf) / cols + 1, bh * 0.42);
      }
      ctx.fillStyle = '#e63b2e'; ctx.fillRect(-roadHalf, topY + bh * 0.42, roadHalf * 2, bh * 0.58);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(bh * 0.42)}px "Trebuchet MS",sans-serif`;
      if (bh > 20) ctx.fillText('★ FINISH ★', 0, topY + bh * 0.72);
      // start lights
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = state === 'countdown' && lastCount > i ? '#e63b2e' : '#39d353';
        ctx.beginPath(); ctx.arc((i - 1) * s * 0.42, topY - s * 0.28, s * 0.16, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = kind === 'arch' ? '#2ec4b6' : '#7b2ff7';
      roundRect(ctx, -roadHalf, topY, roadHalf * 2, bh, bh * 0.3); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(bh * 0.46)}px "Trebuchet MS",sans-serif`;
      if (bh > 20) ctx.fillText(kind === 'arch' ? 'GULLWING S-CURVES' : 'NEON HARBOR', 0, topY + bh * 0.52);
      // pennant flags
      for (let i = 0; i < 12; i++) {
        const fx = -roadHalf + (2 * roadHalf * i) / 12;
        ctx.fillStyle = ['#ffcf3f', '#ff5d8f', '#4cc9f0', '#7bd747'][i % 4];
        ctx.beginPath(); ctx.moveTo(fx, topY + bh); ctx.lineTo(fx + roadHalf / 8, topY + bh);
        ctx.lineTo(fx + roadHalf / 16, topY + bh + s * 0.34); ctx.closePath(); ctx.fill();
      }
    }
  }
  ctx.restore();
}

function drawItemBox(x, y, size, t) {
  const bobY = Math.sin(t * 3.2 + x * 0.01) * size * 0.10;
  ctx.save(); ctx.translate(x, y - size * 0.85 + bobY); ctx.rotate(Math.sin(t * 2.4 + x) * 0.16);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 1.15);
  glow.addColorStop(0, 'rgba(255,230,140,0.85)'); glow.addColorStop(1, 'rgba(255,200,80,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, size * 1.15, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  g.addColorStop(0, '#ffe45e'); g.addColorStop(0.5, '#ffb703'); g.addColorStop(1, '#fb8500');
  ctx.fillStyle = g;
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.18); ctx.fill();
  ctx.strokeStyle = '#fff7d6'; ctx.lineWidth = Math.max(1.5, size * 0.06); ctx.stroke();
  ctx.fillStyle = '#7c2d12'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(size * 0.78)}px "Trebuchet MS",sans-serif`;
  ctx.fillText('?', 0, size * 0.04);
  ctx.restore();
}
function drawShell(x, y, size, t) {
  ctx.save(); ctx.translate(x, y - size * 0.4 + Math.sin(t * 4 + x) * size * 0.08);
  ctx.fillStyle = '#ffd6e0';
  ctx.beginPath(); ctx.arc(0, 0, size * 0.5, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ff8fab'; ctx.lineWidth = Math.max(1, size * 0.07);
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(i * 0.55) * size * 0.5, -Math.cos(i * 0.55) * size * 0.5); ctx.stroke();
  }
  ctx.fillStyle = '#ff8fab'; ctx.beginPath(); ctx.arc(0, 0, size * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawSlick(x, y, w) {
  ctx.fillStyle = 'rgba(18,12,34,0.82)';
  ctx.beginPath(); ctx.ellipse(x, y, w * 0.5, w * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(120,200,255,0.35)';
  ctx.beginPath(); ctx.ellipse(x - w * 0.16, y - w * 0.03, w * 0.20, w * 0.045, -0.2, 0, Math.PI * 2); ctx.fill();
}

function renderWorld(now) {
  drawSky();
  const baseSeg = findSegment(position);
  const basePct = (position % SEG_LEN) / SEG_LEN;
  const playerSeg = findSegment(position + PLAYER_Z);
  const playerPct = ((position + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = lerp(playerSeg.p1.world.y, playerSeg.p2.world.y, playerPct);
  let maxY = H;
  let x = 0, dx = -(baseSeg.curve * basePct);
  const shakeX = shake > 0 ? (Math.random() - 0.5) * shake * 22 : 0;
  const shakeY = shake > 0 ? (Math.random() - 0.5) * shake * 14 : 0;
  ctx.save(); ctx.translate(shakeX, shakeY);

  // assign rival karts to segments for this frame
  for (const seg of segments) seg.karts.length = 0;
  for (const r of racers) {
    if (r.player) continue;
    const seg = findSegment(r.dist % trackLength);
    seg.karts.push(r);
  }

  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = segments[(baseSeg.index + n) % segments.length];
    seg.looped = seg.index < baseSeg.index;
    seg.fog = Math.pow(n / DRAW_DIST, 2.2) * 0.34;
    seg.clip = maxY;
    const camZ = position - (seg.looped ? trackLength : 0);
    project(seg.p1, player.offset * ROAD_W - x, playerY + CAM_H, camZ, W, H);
    project(seg.p2, player.offset * ROAD_W - x - dx, playerY + CAM_H, camZ, W, H);
    x += dx; dx += seg.curve;
    seg.p1.screen.x += 0; // (camera x already carries the curve offset)
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;
    renderSegment(seg);
    seg.rendered = true;
    maxY = seg.p1.screen.y;
  }
  // paint sprites/karts far -> near with clipping
  for (let n = DRAW_DIST - 1; n >= 0; n--) {
    const seg = segments[(baseSeg.index + n) % segments.length];
    if (!seg.rendered) continue;
    seg.rendered = false;
    for (const spr of seg.sprites) {
      const sp = spriteScreen(seg, spr.offset);
      drawSprite(spr.kind, sp.x, sp.y, sp.scale, seg);
    }
    for (const sl of seg.slicks) {
      const sp = spriteScreen(seg, sl.offset);
      drawSlick(sp.x, sp.y, sp.scale * ROAD_W * W / 2 * 0.55);
    }
    for (const sh of state === 'title' ? [] : seg.shells) {
      if (sh.taken) continue;
      const sp = spriteScreen(seg, sh.offset);
      drawShell(sp.x, sp.y, clamp(sp.scale * W * 340, 3, 52), now);
    }
    for (const it of state === 'title' ? [] : seg.items) {
      if (it.taken) continue;
      const sp = spriteScreen(seg, it.offset);
      drawItemBox(sp.x, sp.y, clamp(sp.scale * W * 520, 4, 84), now + it.spin);
    }
    for (const r of seg.karts) {
      const pct = ((r.dist % trackLength) % SEG_LEN) / SEG_LEN;
      const scale = lerp(seg.p1.screen.scale, seg.p2.screen.scale, pct);
      const sx = lerp(seg.p1.screen.x, seg.p2.screen.x, pct) + scale * r.offset * ROAD_W * W / 2;
      const sy = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
      const kw = clamp(scale * ROAD_W * W / 2 * 0.27, 4, 320);
      if (sy < -60 || sy > H + 80) continue;
      drawKart(ctx, sx, sy, kw, r.def, {
        steer: r.steerVis, boost: r.boostT > 0, shield: r.shieldT > 0,
        inked: r.inkT > 0, sail: r.sailT > 0, spin: r.spinT > 0 ? now * 9 : 0,
        number: RACERS.indexOf(r.def) + 1,
        bob: Math.abs(Math.sin(now * 22 + r.wander)) * kw * 0.012 * (r.speed / MAX_SPEED),
      });
      if (kw > 64) {  // name tag over close rivals
        ctx.font = `800 ${Math.round(clamp(kw * 0.11, 11, 19))}px "Trebuchet MS",sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(15,8,40,0.75)';
        const label = `${r.place}. ${r.name}`;
        ctx.strokeText(label, sx, sy - kw * 0.92);
        ctx.fillStyle = '#fff'; ctx.fillText(label, sx, sy - kw * 0.92);
      }
    }
  }
  // drift smoke particles
  for (const p of particles) {
    ctx.fillStyle = `rgba(240,240,250,${0.35 * (p.life / 0.7)})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (1.6 - p.life), 0, Math.PI * 2); ctx.fill();
  }
  // the player's kart, big in the foreground
  const speedRatio = player.speed / MAX_SPEED;
  const bounce = Math.abs(Math.sin(now * 26)) * 3.2 * speedRatio;
  const kartW = state === 'title' ? 252 : 300;
  const kartX = W / 2 + player.steerVis * 26;
  const kartY = (state === 'title' ? H - 86 : H - 26) - bounce;
  if (player.boostT > 0) {  // speed lines
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const lx = Math.random() * W, ly = Math.random() * H;
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + (lx - W / 2) * 0.14, ly + (ly - H / 2) * 0.14); ctx.stroke();
    }
  }
  drawKart(ctx, kartX, kartY, kartW, player.def, {
    steer: player.steerVis, boost: player.boostT > 0, shield: player.shieldT > 0,
    inked: player.inkT > 0, sail: player.sailT > 0, spin: player.spinT > 0 ? now * 9 : 0, number: 1,
  });
  if (player.inkT > 0) {  // ink over the camera
    ctx.fillStyle = 'rgba(30,14,58,0.55)';
    for (const [ix, iy, ir] of [[0.2, 0.25, 190], [0.82, 0.3, 230], [0.55, 0.75, 170], [0.1, 0.8, 150]]) {
      ctx.beginPath(); ctx.arc(ix * W, iy * H, ir, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- HUD
function panel(x, y, w, h, fill = 'rgba(18,10,46,0.72)') {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
}
function bigText(text, x, y, size, color = '#fff', align = 'center') {
  ctx.font = `900 ${size}px "Trebuchet MS",sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 9); ctx.strokeStyle = 'rgba(18,8,44,0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}
const fmtTime = (t) => {
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
};
function drawItemIcon(kind, x, y, s, color) {
  ctx.save(); ctx.translate(x, y);
  if (kind === 'conch') {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = s * 0.09;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.26, 0.4, 5.2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, s * 0.12, 0.4, 5.2); ctx.stroke();
    ctx.fillStyle = '#fb8500';
    ctx.beginPath(); ctx.moveTo(s * 0.3, s * 0.18); ctx.lineTo(s * 0.62, s * 0.42); ctx.lineTo(s * 0.12, s * 0.44); ctx.closePath(); ctx.fill();
  } else if (kind === 'bubble') {
    ctx.strokeStyle = color; ctx.lineWidth = s * 0.09;
    ctx.fillStyle = 'rgba(120,225,255,0.25)';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(-s * 0.18, -s * 0.2, s * 0.16, s * 0.08, -0.7, 0, Math.PI * 2); ctx.stroke();
  } else if (kind === 'squid') {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(0, -s * 0.12, s * 0.34, s * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = s * 0.11; ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(i * s * 0.14, s * 0.22);
      ctx.quadraticCurveTo(i * s * 0.2, s * 0.42, i * s * 0.26, s * 0.52); ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-s * 0.13, -s * 0.16, s * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.13, -s * 0.16, s * 0.09, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'star') {
    ctx.fillStyle = color; ctx.strokeStyle = '#e07b00'; ctx.lineWidth = s * 0.05;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.22 : s * 0.5;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function drawHUD(now) {
  // LAP panel (top-left) — huge, thumbnail-readable
  panel(18, 16, 252, 104);
  bigText('LAP ' + lapOf(player) + '/' + TOTAL_LAPS, 144, 56, 52, '#ffe45e');
  ctx.font = '700 21px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#d9e6ff';
  ctx.fillText(fmtTime(raceTime) + (bestLap ? '  ·  BEST ' + fmtTime(bestLap) : ''), 144, 98);
  // POS panel (top-right)
  panel(W - 270, 16, 252, 104);
  const ord = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][playerPlace - 1];
  bigText(ord + ' / 8', W - 144, 56, 56, playerPlace === 1 ? '#7bf1a8' : '#fff');
  ctx.font = '700 21px "Trebuchet MS",sans-serif'; ctx.fillStyle = '#d9e6ff'; ctx.textAlign = 'center';
  const sorted = [...racers].sort((a,b)=>b.dist-a.dist);
  const rival = sorted[playerPlace - 2] || sorted[playerPlace];
  ctx.fillText(hudChasing ? 'CHASING ' + hudChasing : rival ? (playerPlace === 1 ? 'LEADING ' + rival.name : 'CHASING ' + rival.name) : '', W - 144, 98);
  // live standings tower (left, under LAP) — full field at a glance
  if (state === 'race' || state === 'pause') {
    panel(18, 132, 158, 8 * 23 + 14, 'rgba(18,10,46,0.58)');
    [...racers].sort((x, y) => x.place - y.place).forEach((r, i) => {
      const y = 132 + 20 + i * 23;
      ctx.fillStyle = r.def.body;
      ctx.beginPath(); ctx.arc(38, y - 6, 6, 0, Math.PI * 2); ctx.fill();
      ctx.font = (r.player ? '900' : '700') + ' 16px "Trebuchet MS",sans-serif';
      ctx.textAlign = 'left'; ctx.fillStyle = r.player ? '#ffe45e' : '#e6ecff';
      ctx.fillText((i + 1) + ' ' + r.name, 52, y);
    });
  }
  // item slot (bottom-left above pad)
  panel(18, H - 196, 168, 168, player.item ? 'rgba(90,50,0,0.82)' : 'rgba(18,10,46,0.66)');
  if (player.item) {
    const it = ITEMS[player.item];
    drawItemIcon(it.icon, 102, H - 128, 92 + Math.sin(now * 6) * 5, it.color);
    ctx.font = '900 19px "Trebuchet MS",sans-serif'; ctx.fillStyle = '#ffe45e'; ctx.textAlign = 'center';
    ctx.fillText(it.label, 102, H - 52);
    ctx.font = '700 16px "Trebuchet MS",sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText('[SPACE]', 102, H - 180);
  } else {
    bigText('?', 102, H - 124, 84, 'rgba(255,255,255,0.4)');
    ctx.font = '800 17px "Trebuchet MS",sans-serif'; ctx.fillStyle = '#cdd8ff'; ctx.textAlign = 'center';
    ctx.fillText('ITEM BOX →', 102, H - 52);
  }
  // speed + shells + drift (bottom-right)
  panel(W - 262, H - 150, 244, 122);
  const kmh = Math.round(player.speed / MAX_SPEED * 168);
  bigText(kmh + '', W - 176, H - 104, 58, player.boostT > 0 ? '#ffb703' : '#fff');
  ctx.font = '800 20px "Trebuchet MS",sans-serif'; ctx.fillStyle = '#d9e6ff'; ctx.textAlign = 'left';
  ctx.fillText('km/h', W - 108, H - 92);
  drawShell(W - 228, H - 44, 30, now);
  ctx.font = '800 21px "Trebuchet MS",sans-serif'; ctx.fillStyle = '#ffd6e0';
  ctx.fillText('× ' + player.shells, W - 204, H - 52);
  if (player.driftCharge > 0.1) {
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; roundRect(ctx, W - 150, H - 62, 112, 14, 7); ctx.fill();
    ctx.fillStyle = player.driftCharge > 0.55 ? '#ffb703' : '#4cc9f0';
    roundRect(ctx, W - 150, H - 62, 112 * clamp(player.driftCharge / 1.6, 0, 1), 14, 7); ctx.fill();
  }
  // minimap (top centre)
  const mx = W / 2 - 105, my = 14, mw = 210, mh = 128;
  panel(mx, my, mw, mh, 'rgba(18,10,46,0.55)');
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  mapPts.forEach((p, i) => {
    const px = mx + 16 + p.x * (mw - 32), py = my + 14 + p.y * (mh - 28);
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  });
  ctx.closePath(); ctx.stroke();
  for (const r of racers) {
    const idx = Math.floor(((r.dist % trackLength) / trackLength) * mapPts.length) % mapPts.length;
    const p = mapPts[idx];
    ctx.fillStyle = r.player ? '#ffe45e' : r.def.body;
    ctx.strokeStyle = '#16102e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mx + 16 + p.x * (mw - 32), my + 14 + p.y * (mh - 28), r.player ? 7 : 5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  if (bannerT > 0) {
    const scale = 1 + clamp(bannerT - 1.9, 0, 0.35) * 0.6;
    bigText(bannerText, W / 2, 196, Math.round(58 * scale), '#ffe45e');
  }
}

function drawTitle(now) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.55);
  g.addColorStop(0, 'rgba(24,8,54,0.72)'); g.addColorStop(1, 'rgba(24,8,54,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.55);
  bigText('NEON HARBOR KARTS', W / 2, 92, 84, '#ffe45e');
  bigText('— MIDNIGHT REGATTA —', W / 2, 158, 40, '#7bf1f8');
  ctx.font = '700 25px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.fillText('8 karts · 3 laps · item boxes · drift boosts · first across the gantry wins', W / 2, 208);
  const pulse = 0.8 + Math.sin(now * 4) * 0.2;
  ctx.globalAlpha = pulse;
  panel(W / 2 - 320, 228, 640, 54, 'rgba(18,10,46,0.72)');
  bigText('PRESS ENTER OR CLICK TO RACE', W / 2, 256, 36, '#ffe45e');
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(14,6,36,0.88)'; ctx.fillRect(0, H - 58, W, 58);
  ctx.font = '700 23px "Trebuchet MS",sans-serif'; ctx.fillStyle = '#e6ecff'; ctx.textAlign = 'center';
  ctx.fillText('↑ drive    ← → steer    SPACE item    SHIFT drift    P pause    M mute    ·    mouse steers too', W / 2, H - 28);
}
function drawCountdown() {
  const n = Math.ceil(countT - 0.6);
  if (n >= 1 && n <= 3) bigText(String(n), W / 2, H * 0.36, 190, '#ffe45e');
  else if (countT <= 0.6) bigText('GO!', W / 2, H * 0.36, 170, '#7bf1a8');
  bigText('LAP 1/' + TOTAL_LAPS + ' · 8 KARTS ON THE GRID', W / 2, 120, 42, '#fff');
}
function drawFinish(now) {
  for (const c of confetti) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    ctx.fillStyle = c.color; ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2);
    ctx.restore();
  }
  panel(W / 2 - 330, 120, 660, 430, 'rgba(18,10,46,0.86)');
  const ord = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][playerPlace - 1];
  bigText(playerPlace === 1 ? '🏆 YOU WIN!' : 'FINISHED ' + ord, W / 2, 196, 72, playerPlace === 1 ? '#ffe45e' : '#fff');
  ctx.font = '700 27px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#d9e6ff';
  ctx.fillText('Sunset Harbor · ' + TOTAL_LAPS + ' laps · ' + fmtTime(player.finished || raceTime) +
    (bestLap ? ' · best lap ' + fmtTime(bestLap) : ''), W / 2, 252);
  const sorted = updatePlaces();
  sorted.forEach((r, i) => {
    const y = 302 + i * 30;
    ctx.font = (r.player ? '900' : '700') + ' 24px "Trebuchet MS",sans-serif';
    ctx.fillStyle = r.player ? '#ffe45e' : '#e6ecff';
    ctx.textAlign = 'left';
    ctx.fillText((i + 1) + '.  ' + r.name, W / 2 - 210, y);
    ctx.textAlign = 'right';
    const gap = Math.max(0, (TOTAL_LAPS * trackLength - r.dist) / Math.max(r.speed, MAX_SPEED * 0.55));
    ctx.fillText(r.finished ? fmtTime(r.finished) : '+' + gap.toFixed(1) + 's', W / 2 + 210, y);
    drawKart(ctx, W / 2 - 262, y + 12, 44, r.def, { number: RACERS.indexOf(r.def) + 1 });
  });
  if (finishT > 1.2) bigText('ENTER — RACE AGAIN', W / 2, H - 92, 34, '#7bf1f8');
}

// ---------------------------------------------------------------- poses & test
function pose(name) {
  resetRace();
  state = 'race';
  if (name === 'grid' || name === 'title') {
    state = 'title';
    // staggered two-column grid, gantry ahead, every kart readable
    racers.forEach((r, i) => {
      r.dist = trackLength - SEG_LEN * 16 + i * SEG_LEN * 3;
      r.offset = i % 2 === 0 ? -0.58 : 0.58;
      r.speed = 0;
    });
    player.offset = 0;   // camera centred behind the grid
    position = trackLength - SEG_LEN * 23;
  } else if (name === 'cover') {
    // mid-race on lap 2, approaching the finish gantry with the pack + item row
    const base = trackLength + SEG_LEN * 13;
    player.dist = base; player.speed = MAX_SPEED * 0.94; player.offset = -0.18;
    player.item = 'turbo'; player.shells = 7; player.lapShown = 2;
    const gaps = [6, 11, 17, 24, 33, 44, 58];
    racers.slice(1).forEach((r, i) => {
      r.dist = base + gaps[i] * SEG_LEN;
      r.offset = [-0.55, 0.42, -0.1, 0.62, -0.68, 0.15, -0.35][i];
      r.speed = MAX_SPEED * 0.92;
    });
    racers[2].boostT = 2; racers[4].shieldT = 5; player.sailT = 2; racers[1].sailT = 2; racers[3].sailT = 2;
    raceTime = 41.6; bestLap = 38.2; lapStart = 38.2;
    position = player.dist % trackLength;
    banner('TAILWIND SAIL!', 2.1);
  } else if (name === 'item') {
    const base = trackLength + trackLength * 0.42;
    player.dist = base; player.speed = MAX_SPEED * 1.18; player.boostT = 2.4;
    player.shieldT = 5; player.shells = 10; player.lapShown = 2; player.offset = 0.22;
    racers.slice(1).forEach((r, i) => {
      r.dist = base + (17 + i * 9) * SEG_LEN;
      r.offset = [-0.48, 0.55, -0.15, 0.68, -0.68, 0.1, -0.35][i];
      r.speed = MAX_SPEED * 0.9;
    });
    racers[1].inkT = 2; racers[1].spinT = 1;
    raceTime = 63.4; bestLap = 37.9;
    position = player.dist % trackLength;
    banner('INKED MARINA! TURBO!', 2.1);
  } else if (name === 'victory') {
    const base = TOTAL_LAPS * trackLength - SEG_LEN * 4;
    player.dist = base; player.speed = MAX_SPEED * 0.8; player.boostT = 2;
    racers.slice(1).forEach((r, i) => {
      r.dist = base - (10 + i * 9) * SEG_LEN;
      r.offset = [-0.5, 0.45, -0.15, 0.65, -0.7, 0.2, -0.35][i];
      r.speed = MAX_SPEED * 0.88;
    });
    raceTime = 112.4; bestLap = 36.8; player.shells = 13; player.item = 'star';
    player.speed = MAX_SPEED * 0.42;
    racers.slice(1).forEach((r, i) => { r.finished = raceTime + [1.8, 3.4, 5.1, 6.9, 8.6, 10.8, 13.2][i]; });
    position = player.dist % trackLength;
    player.finished = raceTime;
    finishRace();
    finishT = 2;
    // keep the gantry in frame behind the results panel
    state = 'finish';
  }
  updatePlaces();
  if (name === 'grid' || name === 'title') racers.forEach((r, i) => { r.place = 8 - i; });
  if (name === 'cover') {
    playerPlace = 3; player.place = 3; hudChasing = 'MARINA';
    const places = [2, 4, 5, 6, 7, 8, 1];
    racers.slice(1).forEach((r, i) => { r.place = places[i]; });
  }
  if (name === 'item') {
    playerPlace = 4; player.place = 4; hudChasing = 'PIP';
    const places = [5, 6, 3, 2, 7, 8, 1];
    racers.slice(1).forEach((r, i) => { r.place = places[i]; });
  }
  if (name === 'victory') { playerPlace = 1; player.place = 1; racers.slice(1).forEach((r,i)=>{r.place=i+2;}); for (const c of confetti) c.y = Math.random() * H * 0.85; }
}
function runTest() {
  resetRace();
  state = 'race';
  let steps = 0;
  while (state === 'race' && steps < 60 * 240) { stepRace(1 / 60); steps++; }
  const ok = player.finished > 0;
  document.title = `TEST ${ok ? 'WIN' : 'FAIL'} place=${playerPlace} time=${fmtTime(player.finished || raceTime)} shells=${player.shells} steps=${steps} offroad=${(window.__off||0).toFixed(1)} spin=${(window.__spin||0).toFixed(1)} bumps=${window.__bumps||0} avg=${Math.round(player.dist/raceTime)} leader=${fmtTime(Math.min(...racers.filter(r=>r.finished).map(r=>r.finished)))}`;
  const el = document.createElement('div');
  el.id = 'test-result'; el.textContent = document.title;
  document.body.appendChild(el);
}

// ---------------------------------------------------------------- loop
resetRace();
if (SHOT) pose(SHOT);
if (TEST) runTest();
let lastT = performance.now();
function frame(nowMs) {
  const now = nowMs / 1000;
  let dt = Math.min(0.05, (nowMs - lastT) / 1000);
  lastT = nowMs;
  if (!SHOT && !TEST) {
    if (state === 'countdown') {
      countT -= dt;
      const n = Math.ceil(countT - 0.6);
      if (n !== lastCount && n >= 0 && n <= 3) { lastCount = n; Sound.count(n === 0); }
      if (countT <= 0) { state = 'race'; lapStart = 0; banner('GO!', 1.2); }
      position = player.dist % trackLength;
    } else if (state === 'race') {
      stepRace(dt);
    } else if (state === 'finish') {
      finishT += dt; raceTime += dt;
      // rivals keep racing to the line so the standings fill in live
      for (const r of racers) {
        if (!r.player && !r.finished) updateAI(r, dt);
        r.dist += r.speed * dt;
        if (r.finished || r.player) r.speed = Math.max(0, r.speed - MAX_SPEED * dt * 0.3);
        if (!r.finished && r.dist >= TOTAL_LAPS * trackLength) r.finished = raceTime;
      }
      updatePlaces();
      position = player.dist % trackLength;
      for (const c of confetti) {
        c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
        if (c.y > H + 30) { c.y = -20; c.x = Math.random() * W; }
      }
    } else if (state === 'title') {
      // slow attract drift behind the grid
      position = (trackLength - SEG_LEN * 23 + Math.sin(now * 0.24) * SEG_LEN * 0.5 + trackLength) % trackLength;
      racers.forEach((r, i) => { r.dist = trackLength - SEG_LEN * 16 + i * SEG_LEN * 3; r.offset = i % 2 === 0 ? -0.58 : 0.58; });
      player.offset = Math.sin(now * 0.4) * 0.04;
    }
    bannerT = Math.max(0, bannerT - dt);
    shake = Math.max(0, shake - dt * 1.8);
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
  }
  renderWorld(now);
  if (state === 'title') drawTitle(now);
  else if (state === 'countdown') { drawHUD(now); drawCountdown(); }
  else if (state === 'race' || state === 'pause') {
    drawHUD(now);
    if (state === 'pause') { ctx.fillStyle = 'rgba(14,6,36,0.55)'; ctx.fillRect(0, 0, W, H); bigText('PAUSED — P TO RESUME', W / 2, H / 2, 54, '#ffe45e'); }
  } else if (state === 'finish') { drawHUD(now); drawFinish(now); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
