// Neon Harbor Karts — the Sunset Harbor circuit: segment-built pseudo-3D track.
// One lap threads the marina straight, Lantern Bend, the lighthouse climb,
// Gullwing S-curves, the crate-yard slalom and the finish gantry straight.
'use strict';

const SEG_LEN = 200;            // world units per road segment
const RUMBLE = 3;               // segments per rumble-strip band
const ROAD_W = 2150;            // half-width of the drivable road
const LANES = 3;
const CAM_H = 1180;             // camera height above the road
const CAM_DEPTH = 0.84;         // camera depth (field of view)
const DRAW_DIST = 150;          // segments rendered ahead
const FOG_DENSITY = 5.2;
const TOTAL_LAPS = 3;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
const overlap = (x1, w1, x2, w2, pct = 1) => {
  const h1 = (w1 * pct) / 2, h2 = (w2 * pct) / 2;
  return !(x1 + h1 < x2 - h2 || x1 - h1 > x2 + h2);
};

function buildTrack() {
  const segments = [];
  const addSegment = (curve, y) => {
    const n = segments.length;
    segments.push({
      index: n,
      curve,
      p1: { world: { x: 0, y: lastY(segments), z: n * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { x: 0, y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
      sprites: [], karts: [], items: [], shells: [], slicks: [],
      fog: 0, clip: 0, looped: false,
      color: Math.floor(n / RUMBLE) % 2 ? 'dark' : 'light',
    });
  };
  const lastY = (segs) => (segs.length === 0 ? 0 : segs[segs.length - 1].p2.world.y);
  const addRoad = (enter, hold, leave, curve, height) => {
    const startY = lastY(segments);
    const endY = startY + height * SEG_LEN;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++) addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++) addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  };
  const addStraight = (n) => addRoad(n, n, n, 0, 0);
  const addCurve = (n, curve, height) => addRoad(n, n, n, curve, height);
  const addHill = (n, height) => addRoad(n, n, n, 0, height);
  const addSCurves = () => {
    addRoad(14, 14, 14, -2.4, 6);
    addRoad(14, 14, 14, 3.2, -4);
    addRoad(14, 14, 14, 2.0, 8);
    addRoad(14, 14, 14, -3.4, -6);
    addRoad(14, 14, 14, -1.6, -4);
  };

  addStraight(14);                 // marina / start-finish straight
  addCurve(16, 2.6, 10);           // Lantern Bend, climbing
  addHill(12, 14);                 // lighthouse climb
  addCurve(16, -3.4, -8);          // dropping left past the lighthouse
  addSCurves();                    // Gullwing S-curves
  addCurve(18, 4.2, 6);            // crate-yard sweeper
  addHill(10, -16);                // harbour dip
  addCurve(14, -2.2, 4);           // final kink
  addStraight(10);                 // gantry straight home

  // close the loop back to the start height
  const dy = -lastY(segments) / SEG_LEN;
  addRoad(10, 10, 10, 1.4, dy);

  const trackLength = segments.length * SEG_LEN;
  const findSegment = (z) => segments[Math.floor(z / SEG_LEN) % segments.length];

  // --- roadside dressing: lanterns, palms, crates, buoys, signs, lighthouse
  const kinds = ['lantern', 'palm', 'crate', 'buoy', 'sign', 'barrel'];
  for (let n = 8; n < segments.length; n += 4) {
    const seg = segments[n];
    const side = (n / 4) % 2 === 0 ? -1 : 1;
    seg.sprites.push({ kind: kinds[(n / 4) % kinds.length], offset: side * (2.1 + ((n * 37) % 10) / 14) });
    if (n % 12 === 0) seg.sprites.push({ kind: 'lantern', offset: -side * 2.05 });
  }
  // the lighthouse crowns the climb (segment ~92) and a regatta arch marks the S-curves
  segments[92].sprites.push({ kind: 'lighthouse', offset: -3.4 });
  segments[170].sprites.push({ kind: 'arch', offset: 0 });
  segments[6].sprites.push({ kind: 'gantry', offset: 0 });       // start/finish gantry
  segments[430].sprites.push({ kind: 'banner', offset: 0 });

  // --- item-box rows: three glowing crates across the road, five rows a lap
  const itemRows = [30, 96, 168, 246, 322, 556];
  for (const at of itemRows) {
    const seg = segments[at % segments.length];
    for (const off of [-0.62, 0, 0.62]) seg.items.push({ offset: off, taken: 0, spin: Math.random() * 6 });
  }
  // --- shell trails on the racing line: collect for boost meter
  const shellArcs = [[52, -0.4], [128, 0.45], [205, -0.5], [282, 0.35], [356, 0]];
  for (const [at, off] of shellArcs) {
    for (let i = 0; i < 5; i++) {
      const seg = segments[(at + i * 2) % segments.length];
      seg.shells.push({ offset: off + Math.sin(i / 4 * Math.PI) * 0.35, taken: 0 });
    }
  }
  // --- oil slick hazards left by the harbour cranes
  for (const [at, off] of [[140, 0.3], [232, -0.35], [308, 0.15]]) {
    segments[at % segments.length].slicks.push({ offset: off });
  }

  // minimap outline: a stylised closed circuit sampled evenly by progress
  const ctrl = [[0.16,0.86],[0.46,0.96],[0.80,0.82],[0.93,0.52],[0.70,0.36],[0.86,0.13],[0.52,0.04],[0.20,0.16],[0.05,0.46]];
  const mapPts = [];
  for (let i = 0; i < segments.length; i++) {
    const t = (i / segments.length) * ctrl.length;
    const i0 = Math.floor(t) % ctrl.length, f = t - Math.floor(t);
    const p0 = ctrl[(i0 + ctrl.length - 1) % ctrl.length], p1 = ctrl[i0];
    const p2 = ctrl[(i0 + 1) % ctrl.length], p3 = ctrl[(i0 + 2) % ctrl.length];
    const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
    mapPts.push({ x: clamp(cr(p0[0], p1[0], p2[0], p3[0]), 0, 1), y: clamp(cr(p0[1], p1[1], p2[1], p3[1]), 0, 1) });
  }

  return { segments, trackLength, findSegment, mapPts };
}

// project a world point into screen space (classic pseudo-3D camera)
function project(p, cameraX, cameraY, cameraZ, width, height) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = (p.world.z || 0) - cameraZ;
  p.screen.scale = CAM_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(width / 2 + (p.screen.scale * p.camera.x * width) / 2);
  p.screen.y = Math.round(height / 2 - (p.screen.scale * p.camera.y * height) / 2);
  p.screen.w = Math.round((p.screen.scale * ROAD_W * width) / 2);
}
