// Toybox Isles circuit: a chunky daytime diorama loop, plus its furniture.
// World space is plain 2D (x east, y south); render.js projects it isometric.

export const ROAD_HALF = 118;          // half the tarmac width, world units
export const LAPS = 3;

// Control points of the closed loop, clockwise from the start straight.
// The shape: long bottom straight, a pond hairpin east, a climb north,
// a wiggle through the toy village, then a sweeping west descent.
const CONTROL = [
  [-620, 520], [-180, 560], [280, 540], [640, 430], [820, 180],
  [760, -140], [520, -300], [560, -560], [300, -720], [-40, -640],
  [-300, -740], [-560, -560], [-520, -300], [-780, -120], [-820, 180],
  [-760, 420],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Dense centreline samples with tangent, normal and cumulative length.
export function buildCentreline() {
  const pts = [];
  const n = CONTROL.length;
  const per = 26;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < per; j++) pts.push(catmullRom(p0, p1, p2, p3, j / per));
  }
  const samples = [];
  let length = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[(i + 1) % pts.length];
    const dx = nx - x, dy = ny - y;
    const seg = Math.hypot(dx, dy) || 1;
    samples.push({ x, y, tx: dx / seg, ty: dy / seg, nx: -dy / seg, ny: dx / seg, s: length, seg });
    length += seg;
  }
  return { samples, length };
}

export const TRACK = buildCentreline();
export const N = TRACK.samples.length;

// The start/finish line sits on the bottom straight, sample index below.
export const START_I = 30;

export function sampleAt(i) {
  const idx = Math.floor(i);
  return TRACK.samples[((idx % N) + N) % N];
}

// World position at centreline index i, pushed `lat` units sideways.
export function pointAt(i, lat = 0) {
  const s = sampleAt(i);
  return { x: s.x + s.nx * lat, y: s.y + s.ny * lat, tx: s.tx, ty: s.ty, nx: s.nx, ny: s.ny };
}

// Nearest centreline index to (x,y), searched in a window around `hint`
// so progress never teleports across the infield where the loop folds.
export function nearestIndex(x, y, hint) {
  let best = hint, bestD = Infinity;
  for (let k = -70; k <= 90; k++) {
    const i = (((hint + k) % N) + N) % N;
    const s = TRACK.samples[i];
    const d = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

export function lateralOffset(x, y, i) {
  const s = sampleAt(i);
  return (x - s.x) * s.nx + (y - s.y) * s.ny;
}

// Signed progress in samples, relative to the start line, for a given lap.
// Callers tracking a moving kart unwrap by continuity (see main.js), since
// the raw index wraps at the sample count, not at the start line.
export function progressOf(index, lap) {
  return lap * N + (index - START_I);
}

// ---- furniture -----------------------------------------------------------

// Gift-box item pads: rows of three across the road at these indices.
export const ITEM_ROWS = [86, 168, 252, 330];
export function itemPads() {
  const pads = [];
  for (const i of ITEM_ROWS) for (const lat of [-62, 0, 62]) {
    const p = pointAt(i, lat);
    pads.push({ x: p.x, y: p.y, i, lat, taken: 0, spin: Math.random() * 6 });
  }
  return pads;
}

// Golden stars in arcs; each one winds your spring a little (see main.js).
export function starTrails() {
  const stars = [];
  const arcs = [
    { from: 44, to: 66, lat: -40 }, { from: 112, to: 134, lat: 46 },
    { from: 196, to: 218, lat: -52 }, { from: 282, to: 304, lat: 40 },
    { from: 356, to: 378, lat: -34 },
  ];
  for (const a of arcs) {
    for (let i = a.from; i <= a.to; i += 4) {
      const p = pointAt(i, a.lat + Math.sin(i * 0.35) * 22);
      stars.push({ x: p.x, y: p.y, taken: 0, bob: (i % 7) * 0.4 });
    }
  }
  return stars;
}

// Spring mushrooms: bounce pads on the racing line. Land on a painted
// target ring after the bounce for a landing boost.
export const SPRINGS = [128, 238, 348].map((i) => {
  const p = pointAt(i, i === 238 ? -30 : 26);
  const ring = pointAt(i + 17, i === 238 ? -30 : 26);
  return { x: p.x, y: p.y, i, ringX: ring.x, ringY: ring.y, squash: 0 };
});

// A wooden shortcut bridge chords the north wiggle: slower boards, but a
// much shorter line if you dare the grass entry. Defined as a segment.
export const BRIDGE = (() => {
  const a = pointAt(222, 40), b = pointAt(262, -30);
  return { ax: a.x, ay: a.y, bx: b.x, by: b.y, half: 52 };
})();

export function onBridge(x, y) {
  const { ax, ay, bx, by, half } = BRIDGE;
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  const px = ax + dx * t, py = ay + dy * t;
  return Math.hypot(x - px, y - py) < half;
}

// Toy scenery placed once, kept off the tarmac: houses, trees, lamps,
// beach umbrellas by the pond, and the big windmill on the infield.
function seededRand(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function buildScenery() {
  const rnd = seededRand(20261223);
  const items = [];
  const clearOfRoad = (x, y, pad) => {
    for (let i = 0; i < N; i += 3) {
      const s = TRACK.samples[i];
      if ((s.x - x) ** 2 + (s.y - y) ** 2 < (ROAD_HALF + pad) ** 2) return false;
    }
    return true;
  };
  let guard = 0;
  while (items.length < 150 && guard++ < 4000) {
    const x = -1050 + rnd() * 2100, y = -950 + rnd() * 1750;
    const kind = rnd();
    const pad = kind < 0.16 ? 95 : 46;
    if (!clearOfRoad(x, y, pad)) continue;
    if (kind < 0.16) items.push({ kind: 'house', x, y, hue: Math.floor(rnd() * 6), s: 0.85 + rnd() * 0.5 });
    else if (kind < 0.62) items.push({ kind: 'tree', x, y, s: 0.8 + rnd() * 0.7, pine: rnd() < 0.4 });
    else if (kind < 0.78) items.push({ kind: 'flower', x, y, hue: Math.floor(rnd() * 5), s: 0.7 + rnd() * 0.6 });
    else if (kind < 0.9) items.push({ kind: 'rock', x, y, s: 0.6 + rnd() * 0.8 });
    else items.push({ kind: 'lamp', x, y, s: 1 });
  }
  items.push({ kind: 'windmill', x: -60, y: -60, s: 1 });
  items.push({ kind: 'pond', x: 330, y: 60, s: 1 });
  items.push({ kind: 'pond', x: -420, y: -240, s: 0.7 });
  items.push({ kind: 'arch', x: pointAt(START_I, 0).x, y: pointAt(START_I, 0).y, s: 1 });
  return items;
}

export const SCENERY = buildScenery();
