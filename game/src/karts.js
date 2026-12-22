// Neon Harbor Karts — the eight racers and their procedurally drawn karts.
// Every kart is painted in code (rear three-quarter view): fat rear tyres,
// spoiler, exhausts, driver helmet with a racing stripe, number plate.
'use strict';

const RACERS = [
  { name: 'YOU',    driver: 'Skipper',  body: '#ffcf3f', trim: '#e63b2e', helmet: '#ffcf3f', stripe: '#e63b2e', skill: 1.00, player: true },
  { name: 'MARINA', driver: 'Marina',   body: '#ff5d8f', trim: '#7b2ff7', helmet: '#ffffff', stripe: '#ff5d8f', skill: 0.985 },
  { name: 'CAPTAIN',driver: 'Captain',  body: '#2ec4b6', trim: '#0b3d5c', helmet: '#0b3d5c', stripe: '#2ec4b6', skill: 0.975 },
  { name: 'PIP',    driver: 'Pip',      body: '#7bd747', trim: '#1d6f42', helmet: '#7bd747', stripe: '#ffffff', skill: 0.962 },
  { name: 'VELVET', driver: 'Velvet',   body: '#9b5de5', trim: '#f15bb5', helmet: '#f15bb5', stripe: '#ffffff', skill: 0.955 },
  { name: 'BRUNO',  driver: 'Bruno',    body: '#f4842c', trim: '#5c2e0b', helmet: '#f4842c', stripe: '#222222', skill: 0.945 },
  { name: 'WREN',   driver: 'Wren',     body: '#4cc9f0', trim: '#4361ee', helmet: '#ffffff', stripe: '#4361ee', skill: 0.935 },
  { name: 'OLD SALT',driver:'Old Salt', body: '#e8e3d8', trim: '#8a3324', helmet: '#8a3324', stripe: '#e8e3d8', skill: 0.925 },
];

const ITEMS = {
  turbo:  { label: 'TURBO CONCH',  icon: 'conch',  color: '#ffb703' },
  shield: { label: 'BUBBLE SHIELD',icon: 'bubble', color: '#4cc9f0' },
  ink:    { label: 'INK SQUID',    icon: 'squid',  color: '#9b5de5' },
  star:   { label: 'STARFISH',     icon: 'star',   color: '#ffe45e' },
};

// draw one kart centred at (x, yGround), w = kart width in px.
// opts: steer (-1..1 lean), boost (flames), shield (bubble), spin (radians), bob
function drawKart(ctx, x, yGround, w, racer, opts = {}) {
  const h = w * 0.78;
  const steer = opts.steer || 0;
  const spin = opts.spin || 0;
  ctx.save();
  ctx.translate(x, yGround - (opts.bob || 0));
  if (spin) ctx.rotate(Math.sin(spin) * 0.35);
  ctx.transform(1, 0, steer * -0.10, 1, 0, 0); // lean into the turn

  // shadow
  ctx.fillStyle = 'rgba(10,4,30,0.38)';
  ctx.beginPath(); ctx.ellipse(0, -h * 0.015, w * 0.54, h * 0.075, 0, 0, Math.PI * 2); ctx.fill();

  const tyre = (tx, tw, th) => {
    ctx.fillStyle = '#191922';
    roundRect(ctx, tx - tw / 2, -th, tw, th, tw * 0.32); ctx.fill();
    ctx.fillStyle = '#2c2c38';
    roundRect(ctx, tx - tw * 0.30, -th * 0.92, tw * 0.6, th * 0.84, tw * 0.22); ctx.fill();
    ctx.fillStyle = racer.trim;
    ctx.beginPath(); ctx.arc(tx, -th * 0.42, tw * 0.20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4f1de';
    ctx.beginPath(); ctx.arc(tx, -th * 0.42, tw * 0.09, 0, Math.PI * 2); ctx.fill();
  };
  // front tyres peek out, rear tyres dominate
  tyre(-w * 0.40, w * 0.17, h * 0.34);
  tyre(w * 0.40, w * 0.17, h * 0.34);
  tyre(-w * 0.42, w * 0.24, h * 0.46);
  tyre(w * 0.42, w * 0.24, h * 0.46);

  // chassis / body shell
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.72, 0, -h * 0.08);
  bodyGrad.addColorStop(0, lighten(racer.body, 0.35));
  bodyGrad.addColorStop(0.55, racer.body);
  bodyGrad.addColorStop(1, darken(racer.body, 0.35));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.46, -h * 0.10);
  ctx.quadraticCurveTo(-w * 0.50, -h * 0.42, -w * 0.34, -h * 0.52);
  ctx.quadraticCurveTo(-w * 0.20, -h * 0.60, 0, -h * 0.60);
  ctx.quadraticCurveTo(w * 0.20, -h * 0.60, w * 0.34, -h * 0.52);
  ctx.quadraticCurveTo(w * 0.50, -h * 0.42, w * 0.46, -h * 0.10);
  ctx.quadraticCurveTo(0, h * 0.02, -w * 0.46, -h * 0.10);
  ctx.closePath(); ctx.fill();
  // side pods in trim colour
  ctx.fillStyle = racer.trim;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * w * 0.46, -h * 0.12);
    ctx.quadraticCurveTo(s * w * 0.52, -h * 0.38, s * w * 0.36, -h * 0.50);
    ctx.quadraticCurveTo(s * w * 0.30, -h * 0.30, s * w * 0.30, -h * 0.12);
    ctx.closePath(); ctx.fill();
  }
  // rear bumper stripe + number plate
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundRect(ctx, -w * 0.34, -h * 0.20, w * 0.68, h * 0.07, h * 0.03); ctx.fill();
  ctx.fillStyle = '#fffdf5';
  roundRect(ctx, -w * 0.13, -h * 0.44, w * 0.26, h * 0.24, w * 0.04); ctx.fill();
  ctx.strokeStyle = racer.trim; ctx.lineWidth = Math.max(1.5, w * 0.018); ctx.stroke();
  ctx.fillStyle = '#1b1b2a';
  ctx.font = `900 ${Math.round(h * 0.19)}px "Trebuchet MS",sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(opts.number || 1), 0, -h * 0.315);

  // exhaust pipes + boost flames
  for (const s of [-1, 1]) {
    const ex = s * w * 0.24, ey = -h * 0.13;
    if (opts.boost) {
      const fl = h * (0.34 + Math.random() * 0.22);
      const fg = ctx.createLinearGradient(0, ey, 0, ey + fl);
      fg.addColorStop(0, '#fff6c9'); fg.addColorStop(0.35, '#ffb703'); fg.addColorStop(0.75, '#fb5607'); fg.addColorStop(1, 'rgba(251,86,7,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(ex - w * 0.055, ey);
      ctx.quadraticCurveTo(ex, ey + fl, ex + w * 0.055, ey);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#3a3a48';
    ctx.beginPath(); ctx.ellipse(ex, ey, w * 0.062, h * 0.045, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#101018';
    ctx.beginPath(); ctx.ellipse(ex, ey, w * 0.040, h * 0.028, 0, 0, Math.PI * 2); ctx.fill();
  }

  // seat + driver torso
  ctx.fillStyle = darken(racer.trim, 0.15);
  roundRect(ctx, -w * 0.20, -h * 0.78, w * 0.40, h * 0.30, w * 0.09); ctx.fill();
  ctx.fillStyle = racer.trim;
  ctx.beginPath();
  ctx.moveTo(-w * 0.17, -h * 0.52);
  ctx.quadraticCurveTo(-w * 0.19, -h * 0.80, 0, -h * 0.82);
  ctx.quadraticCurveTo(w * 0.19, -h * 0.80, w * 0.17, -h * 0.52);
  ctx.closePath(); ctx.fill();
  // arms to the wheel
  ctx.strokeStyle = racer.trim; ctx.lineCap = 'round'; ctx.lineWidth = w * 0.085;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * w * 0.15, -h * 0.74);
    ctx.quadraticCurveTo(s * w * 0.30, -h * 0.70, s * w * 0.27, -h * 0.58);
    ctx.stroke();
  }
  // helmet with racing stripe + visor glint
  const hx = steer * w * 0.03, hy = -h * 0.94, hr = w * 0.185;
  const hg = ctx.createRadialGradient(hx - hr * 0.4, hy - hr * 0.5, hr * 0.2, hx, hy, hr * 1.25);
  hg.addColorStop(0, lighten(racer.helmet, 0.45));
  hg.addColorStop(1, darken(racer.helmet, 0.30));
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = racer.stripe;
  ctx.fillRect(hx - hr * 0.30, hy - hr, hr * 0.60, hr * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(hx - hr * 0.45, hy - hr * 0.45, hr * 0.34, hr * 0.18, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // spoiler on struts
  ctx.fillStyle = '#23232f';
  for (const s of [-1, 1]) ctx.fillRect(s * w * 0.30 - w * 0.018, -h * 0.72, w * 0.036, h * 0.20);
  const sg = ctx.createLinearGradient(0, -h * 0.80, 0, -h * 0.68);
  sg.addColorStop(0, lighten(racer.trim, 0.3)); sg.addColorStop(1, darken(racer.trim, 0.3));
  ctx.fillStyle = sg;
  roundRect(ctx, -w * 0.50, -h * 0.80, w * 1.0, h * 0.115, h * 0.05); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `900 ${Math.round(h * 0.082)}px "Trebuchet MS",sans-serif`;
  if (w > 90) ctx.fillText(racer.name, 0, -h * 0.74);

  // regatta sail: pops up in a tailwind lane, the harbour signature move
  if (opts.sail) {
    ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = Math.max(2, w * 0.022); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(w * 0.16, -h * 0.55); ctx.lineTo(w * 0.16, -h * 1.62); ctx.stroke();
    const sailGrad = ctx.createLinearGradient(0, -h * 1.62, 0, -h * 0.62);
    sailGrad.addColorStop(0, '#fffdf5'); sailGrad.addColorStop(1, racer.body);
    ctx.fillStyle = sailGrad;
    ctx.beginPath();
    ctx.moveTo(w * 0.16, -h * 1.62);
    ctx.quadraticCurveTo(w * 0.72, -h * 1.28, w * 0.62, -h * 0.66);
    ctx.quadraticCurveTo(w * 0.38, -h * 0.80, w * 0.16, -h * 0.66);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = racer.trim; ctx.lineWidth = Math.max(1.5, w * 0.016); ctx.stroke();
    ctx.fillStyle = racer.trim;
    ctx.beginPath();
    ctx.moveTo(w * 0.16, -h * 1.62); ctx.lineTo(w * 0.46, -h * 1.52); ctx.lineTo(w * 0.16, -h * 1.40);
    ctx.closePath(); ctx.fill();
  }
  // bubble shield
  if (opts.shield) {
    ctx.strokeStyle = 'rgba(120,225,255,0.9)'; ctx.lineWidth = Math.max(2, w * 0.02);
    ctx.fillStyle = 'rgba(120,225,255,0.14)';
    ctx.beginPath(); ctx.ellipse(0, -h * 0.46, w * 0.62, h * 0.62, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.ellipse(-w * 0.28, -h * 0.78, w * 0.16, h * 0.09, -0.7, 0, Math.PI * 2); ctx.stroke();
  }
  // ink splat
  if (opts.inked) {
    ctx.fillStyle = 'rgba(38,16,64,0.88)';
    for (const [ix, iy, ir] of [[-0.2, -0.8, 0.20], [0.16, -0.62, 0.24], [0, -0.4, 0.18], [-0.3, -0.45, 0.13]]) {
      ctx.beginPath(); ctx.arc(ix * w, iy * h, ir * w, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}
const lighten = (hex, amt) => shade(hex, amt);
const darken = (hex, amt) => shade(hex, -amt);
