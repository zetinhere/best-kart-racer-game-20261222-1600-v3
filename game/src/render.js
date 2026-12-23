// Isometric toy-diorama renderer: the whole island is projected 2:1,
// karts and scenery depth-sorted by x+y, HUD drawn in screen space.
import { TRACK, N, ROAD_HALF, START_I, SCENERY, SPRINGS, BRIDGE, sampleAt, pointAt } from './track.js';
import { drawKart, roundRect, ITEMS } from './karts.js';

const COS = 0.866, SIN = 0.5;
let W = 1280, H = 720;

export function setSize(w, h) { W = w; H = h; }

// World -> screen under the camera. z lifts things off the ground.
export function project(state, x, y, z = 0) {
  const zoom = state.cam.zoom;
  return {
    x: W / 2 + ((x - state.cam.x) - (y - state.cam.y)) * COS * zoom,
    y: H / 2 + ((x - state.cam.x) + (y - state.cam.y)) * SIN * zoom - z * zoom,
  };
}

// Screen-space angle of a world heading, for drawing the kart nose.
export function screenAngle(heading) {
  const dx = Math.cos(heading), dy = Math.sin(heading);
  return Math.atan2((dx + dy) * SIN, (dx - dy) * COS);
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

export function drawWorld(ctx, state) {
  drawSky(ctx, state);
  drawIsland(ctx, state);
  drawRoad(ctx, state);
  drawBridge(ctx, state);
  drawStartLine(ctx, state);
  drawTargetRings(ctx, state);

  // Everything standing on the island, painter-sorted back to front.
  const drawables = [];
  for (const s of SCENERY) drawables.push({ d: s.x + s.y, fn: () => drawScenery(ctx, state, s) });
  for (const pad of state.pads) if (!pad.taken) drawables.push({ d: pad.x + pad.y, fn: () => drawGiftBox(ctx, state, pad) });
  for (const star of state.stars) if (!star.taken) drawables.push({ d: star.x + star.y, fn: () => drawStar(ctx, state, star) });
  for (const spring of SPRINGS) drawables.push({ d: spring.x + spring.y, fn: () => drawSpring(ctx, state, spring) });
  for (const gum of state.gums) drawables.push({ d: gum.x + gum.y, fn: () => drawGum(ctx, state, gum) });
  for (const kart of state.karts) drawables.push({ d: kart.x + kart.y + 4, fn: () => drawRacer(ctx, state, kart) });
  for (const plane of state.planes) drawables.push({ d: plane.x + plane.y + 60, fn: () => drawPlane(ctx, state, plane) });
  drawables.sort((a, b) => a.d - b.d);
  for (const item of drawables) item.fn();

  drawParticles(ctx, state);
  drawWindStreaks(ctx, state);
}

function drawSky(ctx, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#7ec8f7');
  grad.addColorStop(0.55, '#bfe9ff');
  grad.addColorStop(1, '#e8fbff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // sun with a toy face of rays, top right
  ctx.save();
  ctx.translate(W - 110, 92);
  ctx.strokeStyle = 'rgba(255,190,60,0.8)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + state.time * 0.05;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52);
    ctx.lineTo(Math.cos(a) * 68, Math.sin(a) * 68);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffd93d';
  ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6b93b';
  ctx.beginPath(); ctx.arc(-14, -6, 5, 0, Math.PI * 2); ctx.arc(14, -6, 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#f6b93b'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 6, 16, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.restore();
  // drifting puffball clouds (parallax against the camera)
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (let i = 0; i < 9; i++) {
    const cx = ((i * 317 + state.time * 9 - state.cam.x * 0.12) % (W + 320) + W + 320) % (W + 320) - 160;
    const cy = 46 + (i % 4) * 52 + Math.sin(state.time * 0.4 + i) * 5;
    const s = 0.7 + (i % 3) * 0.35;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 58 * s, 22 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 34 * s, cy + 6 * s, 38 * s, 17 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 36 * s, cy + 5 * s, 42 * s, 18 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // sea sparkle at the bottom corners
  ctx.fillStyle = 'rgba(64,170,220,0.35)';
  ctx.beginPath(); ctx.ellipse(-60, H + 30, 420, 130, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(W + 60, H + 30, 420, 130, 0, 0, Math.PI * 2); ctx.fill();
}

const ISLE = [[-1180, -1080], [1180, -1080], [1180, 880], [-1180, 880]];

function drawIsland(ctx, state) {
  const top = ISLE.map(([x, y]) => project(state, x, y));
  // dirt sides dropping away, then the grass top
  const drop = 64 * state.cam.zoom;
  ctx.fillStyle = '#b07a45';
  poly(ctx, [top[3], top[2], { x: top[2].x, y: top[2].y + drop }, { x: top[3].x, y: top[3].y + drop }]); ctx.fill();
  ctx.fillStyle = '#96633a';
  poly(ctx, [top[1], top[2], { x: top[2].x, y: top[2].y + drop }, { x: top[1].x, y: top[1].y + drop }]); ctx.fill();
  ctx.fillStyle = '#7ed957';
  poly(ctx, top); ctx.fill();
  // mown checker diamonds, clipped to the island
  ctx.save();
  poly(ctx, top); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  const cell = 190;
  for (let gx = -7; gx < 7; gx++) for (let gy = -7; gy < 6; gy++) {
    if ((gx + gy) % 2) continue;
    const corners = [[gx * cell, gy * cell], [(gx + 1) * cell, gy * cell],
      [(gx + 1) * cell, (gy + 1) * cell], [gx * cell, (gy + 1) * cell]]
      .map(([x, y]) => project(state, x, y));
    poly(ctx, corners); ctx.fill();
  }
  ctx.restore();
}

function roadQuad(state, i, latA, latB) {
  const a = pointAt(i, latA), b = pointAt(i + 1, latA);
  const c = pointAt(i + 1, latB), d = pointAt(i, latB);
  return [project(state, a.x, a.y), project(state, b.x, b.y),
          project(state, c.x, c.y), project(state, d.x, d.y)];
}

function drawRoad(ctx, state) {
  // kerbs first, red/white blocks, slightly wider than the tarmac
  for (let i = 0; i < N; i++) {
    ctx.fillStyle = Math.floor(i / 4) % 2 ? '#f1f2f6' : '#eb3b5a';
    poly(ctx, roadQuad(state, i, ROAD_HALF, ROAD_HALF + 20)); ctx.fill();
    poly(ctx, roadQuad(state, i, -ROAD_HALF - 20, -ROAD_HALF)); ctx.fill();
  }
  // tarmac
  ctx.fillStyle = '#596275';
  for (let i = 0; i < N; i++) { poly(ctx, roadQuad(state, i, -ROAD_HALF, ROAD_HALF)); ctx.fill(); }
  // worn centre band + dashed racing line
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  for (let i = 0; i < N; i++) { poly(ctx, roadQuad(state, i, -46, 46)); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,235,150,0.85)';
  for (let i = 0; i < N; i += 6) { poly(ctx, roadQuad(state, i, -4, 4)); ctx.fill(); }
}

function drawBridge(ctx, state) {
  const { ax, ay, bx, by, half } = BRIDGE;
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  const nx = -dy / len, ny = dx / len;
  const steps = 16;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps;
    const corners = [
      [ax + dx * t0 + nx * half, ay + dy * t0 + ny * half],
      [ax + dx * t1 + nx * half, ay + dy * t1 + ny * half],
      [ax + dx * t1 - nx * half, ay + dy * t1 - ny * half],
      [ax + dx * t0 - nx * half, ay + dy * t0 - ny * half],
    ].map(([x, y]) => project(state, x, y, 10));
    ctx.fillStyle = i % 2 ? '#c98d54' : '#b57a42';
    poly(ctx, corners); ctx.fill();
  }
  // rope rails
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3;
  for (const side of [1, -1]) {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = project(state, ax + dx * t + nx * half * side, ay + dy * t + ny * half * side, 34);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  const mid = project(state, (ax + bx) / 2, (ay + by) / 2, 60);
  ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(90,55,20,0.9)';
  ctx.fillText('SHORTCUT BRIDGE', mid.x, mid.y);
}

function drawStartLine(ctx, state) {
  const cols = 8, rows = 2;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const lat0 = -ROAD_HALF + (c / cols) * ROAD_HALF * 2;
    const lat1 = -ROAD_HALF + ((c + 1) / cols) * ROAD_HALF * 2;
    ctx.fillStyle = (r + c) % 2 ? '#2f3542' : '#ffffff';
    const a = pointAt(START_I + r * 2, lat0), b = pointAt(START_I + r * 2 + 2, lat0);
    const cc = pointAt(START_I + r * 2 + 2, lat1), d = pointAt(START_I + r * 2, lat1);
    poly(ctx, [project(state, a.x, a.y), project(state, b.x, b.y),
               project(state, cc.x, cc.y), project(state, d.x, d.y)]);
    ctx.fill();
  }
}

function drawTargetRings(ctx, state) {
  for (const spring of SPRINGS) {
    const p = project(state, spring.ringX, spring.ringY);
    const pulse = 1 + Math.sin(state.time * 5) * 0.06;
    for (const [r, colour] of [[52, '#eb3b5a'], [38, '#ffffff'], [24, '#eb3b5a'], [11, '#ffd93d']]) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * state.cam.zoom * pulse, r * 0.5 * state.cam.zoom * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---- scenery --------------------------------------------------------------

const HOUSE_WALLS = ['#ffe8ec', '#fff3d6', '#e3f6ff', '#eaffea', '#f3e8ff', '#ffe9d6'];
const HOUSE_ROOFS = ['#eb3b5a', '#fa8231', '#3867d6', '#20bf6b', '#8854d0', '#e84393'];

function isoBox(ctx, state, x, y, half, height, top, left, right, baseZ = 0) {
  const c = [[-half, -half], [half, -half], [half, half], [-half, half]];
  const base = c.map(([dx, dy]) => project(state, x + dx, y + dy, baseZ));
  const up = c.map(([dx, dy]) => project(state, x + dx, y + dy, baseZ + height));
  ctx.fillStyle = left; poly(ctx, [base[3], base[2], up[2], up[3]]); ctx.fill();
  ctx.fillStyle = right; poly(ctx, [base[2], base[1], up[1], up[2]]); ctx.fill();
  ctx.fillStyle = top; poly(ctx, up); ctx.fill();
  return up;
}

function drawScenery(ctx, state, s) {
  const p = project(state, s.x, s.y);
  if (p.x < -220 || p.x > W + 220 || p.y < -260 || p.y > H + 160) return;
  const z = state.cam.zoom;
  if (s.kind === 'pond') {
    ctx.fillStyle = '#54c8f0';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 240 * z * s.s, 108 * z * s.s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(p.x - 60 * z, p.y - 22 * z, 90 * z * s.s, 26 * z * s.s, -0.2, 0, Math.PI * 2); ctx.fill();
    // lily pads + a rubber duck
    ctx.fillStyle = '#2ed573';
    for (const [ox, oy] of [[-90, 20], [40, 42], [110, -14]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * z * s.s, p.y + oy * z * s.s, 26 * z, 12 * z, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath(); ctx.ellipse(p.x + 8 * z, p.y + 2 * z, 17 * z, 12 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x + 20 * z, p.y - 10 * z, 9 * z, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fa8231';
    ctx.beginPath(); ctx.ellipse(p.x + 30 * z, p.y - 9 * z, 6 * z, 3.5 * z, 0, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (s.kind === 'house') {
    const half = 52 * s.s, height = 74 * s.s;
    isoBox(ctx, state, s.x, s.y, half, height, HOUSE_WALLS[s.hue], shade(HOUSE_WALLS[s.hue], -18), shade(HOUSE_WALLS[s.hue], -34));
    // pyramid roof
    const apex = project(state, s.x, s.y, height + 52 * s.s);
    const c = [[-half - 10, -half - 10], [half + 10, -half - 10], [half + 10, half + 10], [-half - 10, half + 10]]
      .map(([dx, dy]) => project(state, s.x + dx, s.y + dy, height));
    ctx.fillStyle = HOUSE_ROOFS[s.hue];
    poly(ctx, [c[3], c[2], apex]); ctx.fill();
    ctx.fillStyle = shade(HOUSE_ROOFS[s.hue], -28);
    poly(ctx, [c[2], c[1], apex]); ctx.fill();
    // door + windows on the two visible walls
    ctx.fillStyle = '#7a4a21';
    const door = project(state, s.x + half * 0.3, s.y + half, 0);
    ctx.fillRect(door.x - 8 * z, door.y - 34 * z * s.s, 16 * z, 34 * z * s.s);
    ctx.fillStyle = '#fff7ae';
    const win = project(state, s.x + half, s.y - half * 0.2, height * 0.55);
    ctx.fillRect(win.x - 9 * z, win.y - 9 * z, 18 * z, 18 * z);
    return;
  }
  if (s.kind === 'tree') {
    ctx.fillStyle = '#8a5a2b';
    ctx.fillRect(p.x - 5 * z, p.y - 34 * z * s.s, 10 * z, 36 * z * s.s);
    if (s.pine) {
      for (let i = 0; i < 3; i++) {
        const wHalf = (44 - i * 11) * z * s.s, baseY = p.y - (26 + i * 30) * z * s.s;
        ctx.fillStyle = ['#1e9e52', '#27b863', '#2ed573'][i];
        ctx.beginPath();
        ctx.moveTo(p.x - wHalf, baseY); ctx.lineTo(p.x + wHalf, baseY);
        ctx.lineTo(p.x, baseY - 52 * z * s.s); ctx.closePath(); ctx.fill();
      }
    } else {
      ctx.fillStyle = '#27b863';
      ctx.beginPath(); ctx.arc(p.x, p.y - 62 * z * s.s, 36 * z * s.s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2ed573';
      ctx.beginPath(); ctx.arc(p.x - 22 * z * s.s, p.y - 44 * z * s.s, 24 * z * s.s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(p.x + 24 * z * s.s, p.y - 46 * z * s.s, 25 * z * s.s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#eb3b5a';
      for (const [ox, oy] of [[-14, -70], [16, -58], [2, -84]]) {
        ctx.beginPath(); ctx.arc(p.x + ox * z * s.s, p.y + oy * z * s.s, 5 * z, 0, Math.PI * 2); ctx.fill();
      }
    }
    return;
  }
  if (s.kind === 'flower') {
    const cols = ['#fd79a8', '#fdcb6e', '#a55eea', '#ffffff', '#ff7675'];
    ctx.strokeStyle = '#1e9e52'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 16 * z * s.s); ctx.stroke();
    ctx.fillStyle = cols[s.hue];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * 7 * z * s.s, p.y - 20 * z * s.s + Math.sin(a) * 7 * z * s.s, 6 * z * s.s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath(); ctx.arc(p.x, p.y - 20 * z * s.s, 4.6 * z * s.s, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (s.kind === 'rock') {
    ctx.fillStyle = '#a4b0be';
    ctx.beginPath(); ctx.ellipse(p.x, p.y - 10 * z * s.s, 30 * z * s.s, 18 * z * s.s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c8d2dc';
    ctx.beginPath(); ctx.ellipse(p.x - 8 * z * s.s, p.y - 18 * z * s.s, 17 * z * s.s, 10 * z * s.s, -0.3, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (s.kind === 'lamp') {
    ctx.strokeStyle = '#57606f'; ctx.lineWidth = 4 * z;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 62 * z); ctx.stroke();
    ctx.fillStyle = '#ffeaa7';
    ctx.beginPath(); ctx.arc(p.x, p.y - 70 * z, 11 * z, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#57606f'; ctx.lineWidth = 2.4 * z;
    ctx.beginPath(); ctx.arc(p.x, p.y - 70 * z, 11 * z, 0, Math.PI * 2); ctx.stroke();
    return;
  }
  if (s.kind === 'windmill') {
    isoBox(ctx, state, s.x, s.y, 56, 190, '#fff3d6', '#ecd9ae', '#dcc491');
    const apex = project(state, s.x, s.y, 262);
    const c = [[-68, -68], [68, -68], [68, 68], [-68, 68]]
      .map(([dx, dy]) => project(state, s.x + dx, s.y + dy, 190));
    ctx.fillStyle = '#3867d6'; poly(ctx, [c[3], c[2], apex]); ctx.fill();
    ctx.fillStyle = '#2f55b3'; poly(ctx, [c[2], c[1], apex]); ctx.fill();
    const hub = project(state, s.x + 40, s.y + 40, 208);
    ctx.save();
    ctx.translate(hub.x, hub.y);
    ctx.rotate(state.time * 0.7);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, -9 * z, -104 * z, 18 * z, 96 * z, 8 * z); ctx.fill();
      ctx.fillStyle = '#eb3b5a';
      roundRect(ctx, -9 * z, -104 * z, 18 * z, 26 * z, 8 * z); ctx.fill();
    }
    ctx.fillStyle = '#f6b93b';
    ctx.beginPath(); ctx.arc(0, 0, 13 * z, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  if (s.kind === 'arch') {
    const a = pointAt(START_I, -ROAD_HALF - 34), b = pointAt(START_I, ROAD_HALF + 34);
    const pa = project(state, a.x, a.y), pb = project(state, b.x, b.y);
    const lift = 150 * z;
    ctx.fillStyle = '#eb3b5a';
    ctx.fillRect(pa.x - 9 * z, pa.y - lift, 18 * z, lift);
    ctx.fillRect(pb.x - 9 * z, pb.y - lift, 18 * z, lift);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(pa.x - 9 * z, pa.y - lift + i * 38 * z, 18 * z, 19 * z);
      ctx.fillRect(pb.x - 9 * z, pb.y - lift + i * 38 * z, 18 * z, 19 * z);
    }
    // banner between the posts
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y - lift);
    ctx.quadraticCurveTo((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 - lift + 22 * z, pb.x, pb.y - lift);
    ctx.lineTo(pb.x, pb.y - lift + 44 * z);
    ctx.quadraticCurveTo((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 - lift + 66 * z, pa.x, pa.y - lift + 44 * z);
    ctx.closePath(); ctx.fill();
    ctx.save();
    ctx.translate((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 - lift + 34 * z);
    let bannerAngle = Math.atan2(pb.y - pa.y, pb.x - pa.x);
    if (bannerAngle > Math.PI / 2) bannerAngle -= Math.PI;
    if (bannerAngle < -Math.PI / 2) bannerAngle += Math.PI;
    ctx.rotate(bannerAngle);
    ctx.fillStyle = '#c0392b';
    ctx.font = `900 ${Math.max(15, 25 * z)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('TOYBOX ISLES GP', 0, 8 * z);
    ctx.restore();
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

// ---- pickups & racers ------------------------------------------------------

function drawGiftBox(ctx, state, pad) {
  const bob = Math.sin(state.time * 3.2 + pad.spin) * 7;
  const p = project(state, pad.x, pad.y, 44 + bob);
  const z = state.cam.zoom;
  ctx.fillStyle = 'rgba(46,80,40,0.25)';
  const g = project(state, pad.x, pad.y);
  ctx.beginPath(); ctx.ellipse(g.x, g.y + 4, 22 * z, 9 * z, 0, 0, Math.PI * 2); ctx.fill();
  isoBox(ctx, state, pad.x, pad.y, 23, 34, '#ff6b81', '#e84393', '#c2366b', 16 + bob);
  // ribbon cross + big ?
  ctx.strokeStyle = '#ffd93d'; ctx.lineWidth = 5 * z;
  ctx.beginPath(); ctx.moveTo(p.x - 26 * z, p.y + 8 * z); ctx.lineTo(p.x + 26 * z, p.y - 16 * z); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${30 * z}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('?', p.x, p.y + 2 * z);
}

function drawStar(ctx, state, star) {
  const bob = Math.sin(state.time * 4 + star.bob) * 5;
  const p = project(state, star.x, star.y, 30 + bob);
  const r = 15 * state.cam.zoom;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.sin(state.time * 2.4 + star.bob) * 0.25);
  ctx.fillStyle = '#ffd93d';
  ctx.strokeStyle = '#e1a50c'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? r * 0.48 : r;
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawSpring(ctx, state, spring) {
  const p = project(state, spring.x, spring.y);
  const z = state.cam.zoom;
  const squash = spring.squash > 0 ? 1 - spring.squash * 0.55 : 1;
  // stalk
  ctx.fillStyle = '#fff3d6';
  ctx.fillRect(p.x - 13 * z, p.y - 30 * z * squash, 26 * z, 30 * z * squash);
  // mushroom cap
  ctx.fillStyle = '#eb3b5a';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 32 * z * squash, 44 * z, 24 * z * squash, 0, Math.PI, Math.PI * 2);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(p.x, p.y - 32 * z * squash, 44 * z, 13 * z, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  for (const [ox, oy, r] of [[-20, -46, 7], [8, -54, 9], [24, -40, 6]]) {
    ctx.beginPath(); ctx.ellipse(p.x + ox * z, p.y + oy * z * squash, r * z, r * 0.6 * z, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(192,57,43,0.95)';
  ctx.font = `900 ${14 * z}px system-ui, sans-serif`; ctx.textAlign = 'center';
  ctx.fillText('BOING!', p.x, p.y + 20 * z);
}

function drawGum(ctx, state, gum) {
  const p = project(state, gum.x, gum.y);
  const z = state.cam.zoom;
  const wob = Math.sin(state.time * 6 + gum.x * 0.05) * 0.08;
  ctx.fillStyle = '#fd79a8';
  ctx.beginPath(); ctx.ellipse(p.x, p.y - 8 * z, 26 * z * (1 + wob), 17 * z * (1 - wob), 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff9ec4';
  ctx.beginPath(); ctx.ellipse(p.x - 8 * z, p.y - 15 * z, 13 * z, 8 * z, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${13 * z}px system-ui, sans-serif`; ctx.textAlign = 'center';
  ctx.fillText('GUM', p.x, p.y - 3 * z);
}

function drawPlane(ctx, state, plane) {
  const p = project(state, plane.x, plane.y, 74 + Math.sin(state.time * 9) * 5);
  const z = state.cam.zoom;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(screenAngle(plane.heading));
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(30 * z, 0); ctx.lineTo(-22 * z, -17 * z); ctx.lineTo(-12 * z, 0); ctx.lineTo(-22 * z, 17 * z);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#a4b0be'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#eb3b5a';
  ctx.beginPath(); ctx.moveTo(30 * z, 0); ctx.lineTo(8 * z, -5 * z); ctx.lineTo(8 * z, 5 * z); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawRacer(ctx, state, kart) {
  const p = project(state, kart.x, kart.y);
  const speed = Math.hypot(kart.vx, kart.vy);
  drawKart(ctx, p.x, p.y, screenAngle(kart.heading), kart.z * state.cam.zoom, kart.squash,
    kart.racer, {
      scale: state.cam.zoom * 1.12,
      t: state.time, phase: kart.phase, moving: speed > 30,
      spin: kart.spinT > 0 ? (1.1 - kart.spinT) * 9 : 0,
      keyAngle: kart.keyAngle,
      boosting: kart.boostT > 0,
      shield: kart.shieldT > 0,
      label: kart.isPlayer ? 'YOU ▼' : (state.screen === 'countdown' || state.screen === 'title' ? kart.racer.name : null),
      labelBg: kart.isPlayer ? 'rgba(192,57,43,0.92)' : 'rgba(30,40,60,0.72)',
    });
  if (kart.gumT > 0) {
    ctx.fillStyle = 'rgba(253,121,168,0.75)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y - 4, 40 * state.cam.zoom, 16 * state.cam.zoom, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawParticles(ctx, state) {
  for (const pt of state.particles) {
    const p = project(state, pt.x, pt.y, pt.z);
    const a = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.colour;
    if (pt.shape === 'rect') {
      ctx.translate(p.x, p.y); ctx.rotate(pt.rot || 0);
      ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
    } else {
      ctx.beginPath(); ctx.arc(p.x, p.y, pt.size * a + 1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

function drawWindStreaks(ctx, state) {
  const player = state.karts[0];
  if (!player || player.boostT <= 0) return;
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const off = (i - 3) * 34;
    const back = 70 + ((state.time * 900 + i * 47) % 130);
    const x = player.x - Math.cos(player.heading) * back + Math.cos(player.heading + Math.PI / 2) * off;
    const y = player.y - Math.sin(player.heading) * back + Math.sin(player.heading + Math.PI / 2) * off;
    const a = project(state, x, y, 26);
    const b = project(state, x - Math.cos(player.heading) * 44, y - Math.sin(player.heading) * 44, 26);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
}

// ---- HUD -------------------------------------------------------------------

export function fmtTime(sec) {
  if (!isFinite(sec) || sec == null) return '--:--.-';
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

const PLACE_WORDS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

function panel(ctx, x, y, w, h, fill = 'rgba(24,36,58,0.82)') {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 14); ctx.stroke();
}

export function drawHud(ctx, state) {
  const player = state.karts[0];
  ctx.textBaseline = 'alphabetic';
  // position + lap, top left, huge
  panel(ctx, 16, 14, 238, 96);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd93d';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(PLACE_WORDS[state.place - 1] || `${state.place}`, 30, 68);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText(`/ 8`, 128, 68);
  ctx.font = '900 25px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, 3)}/3`, 30, 100);
  if (state.finalLap && !player.finished) {
    ctx.fillStyle = '#ff6b81'; ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText('FINAL LAP!', 150, 100);
  }
  // standings under it
  panel(ctx, 16, 120, 172, 8 * 24 + 14);
  ctx.font = '800 16px system-ui, sans-serif';
  state.standings.forEach((kart, i) => {
    const y = 146 + i * 24;
    ctx.fillStyle = kart.racer.body;
    roundRect(ctx, 28, y - 13, 16, 16, 4); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#ffd93d' : '#ffffff';
    ctx.fillText(`${i + 1}. ${kart.racer.name}${kart.finished ? ' ✓' : ''}`, 52, y);
  });
  // clock + minimap, top right
  panel(ctx, W - 216, 14, 200, 74);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff'; ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText(fmtTime(state.raceTime), W - 32, 50);
  ctx.font = '700 15px system-ui, sans-serif'; ctx.fillStyle = '#bfe9ff';
  ctx.fillText(`BEST LAP ${fmtTime(state.bestLap)}`, W - 32, 76);
  drawMinimap(ctx, state, W - 216, 98, 200, 150);
  // wind-up spring meter, bottom left
  panel(ctx, 16, H - 104, 300, 88);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff'; ctx.font = '900 16px system-ui, sans-serif';
  ctx.fillText('🗝 WIND-UP SPRING', 30, H - 76);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, 30, H - 66, 272, 20, 10); ctx.fill();
  const windGrad = ctx.createLinearGradient(30, 0, 302, 0);
  windGrad.addColorStop(0, '#f6b93b'); windGrad.addColorStop(1, '#ff4757');
  ctx.fillStyle = windGrad;
  if (state.wind > 1) { roundRect(ctx, 30, H - 66, 272 * state.wind / 100, 20, 10); ctx.fill(); }
  ctx.fillStyle = '#ffeaa7'; ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(state.wind >= 99 ? 'FULLY WOUND — drift release = MEGA!' :
    `★ ${state.starsCollected} stars · drift + stars wind you up`, 30, H - 28);
  // item slot + speed, bottom right
  panel(ctx, W - 236, H - 128, 220, 112);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#bfe9ff'; ctx.font = '900 14px system-ui, sans-serif';
  ctx.fillText('ITEM  [SPACE]', W - 126, H - 104);
  const shown = state.rouletteT > 0 ? state.rouletteItem : state.item;
  if (shown && ITEMS[shown]) {
    drawItemIcon(ctx, shown, W - 126, H - 66, 30);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText(ITEMS[shown].label, W - 126, H - 28);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText('?', W - 126, H - 56);
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText('grab a gift box!', W - 126, H - 30);
  }
  const kmh = Math.round(Math.hypot(player.vx, player.vy) * 0.32);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff'; ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillText(`${kmh} km/h`, W - 252, H - 30);
  // centre message
  if (state.messageT > 0 && state.message) {
    ctx.textAlign = 'center';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(24,36,58,0.85)';
    ctx.strokeText(state.message, W / 2, 128);
    ctx.fillStyle = '#ffd93d';
    ctx.fillText(state.message, W / 2, 128);
  }
  if (state.muted) {
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff'; ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('MUTED [M]', W - 24, H - 142);
  }
}

function drawMinimap(ctx, state, x, y, w, h) {
  panel(ctx, x, y, w, h);
  const pts = TRACK.samples.filter((_, i) => i % 4 === 0)
    .map((s) => ({ x: x + w / 2 + (s.x - s.y) * 0.052, y: y + h / 2 + (s.x + s.y) * 0.03 }));
  ctx.strokeStyle = '#f1f2f6'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#596275'; ctx.lineWidth = 4;
  ctx.beginPath();
  pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.closePath(); ctx.stroke();
  for (const kart of [...state.karts].reverse()) {
    const px = x + w / 2 + (kart.x - kart.y) * 0.052;
    const py = y + h / 2 + (kart.x + kart.y) * 0.03;
    ctx.fillStyle = kart.racer.body;
    ctx.strokeStyle = kart.isPlayer ? '#ffd93d' : '#ffffff';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.6;
    ctx.beginPath(); ctx.arc(px, py, kart.isPlayer ? 6.5 : 5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

export function drawItemIcon(ctx, key, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  if (key === 'juice') {
    ctx.fillStyle = '#ff9f43'; roundRect(ctx, -r * 0.55, -r * 0.8, r * 1.1, r * 1.6, r * 0.25); ctx.fill();
    ctx.fillStyle = '#ffffff'; roundRect(ctx, -r * 0.55, -r * 0.25, r * 1.1, r * 0.55, 3); ctx.fill();
    ctx.strokeStyle = '#eb3b5a'; ctx.lineWidth = r * 0.16; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(r * 0.15, -r * 0.8); ctx.lineTo(r * 0.5, -r * 1.25); ctx.stroke();
    ctx.fillStyle = '#fa8231'; ctx.font = `900 ${r * 0.7}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText('⚡', 0, r * 0.22);
  } else if (key === 'gum') {
    ctx.fillStyle = '#fd79a8';
    ctx.beginPath(); ctx.ellipse(0, r * 0.25, r * 0.95, r * 0.68, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff9ec4';
    ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.05, r * 0.45, r * 0.3, -0.4, 0, Math.PI * 2); ctx.fill();
  } else if (key === 'plane') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(r * 1.15, 0); ctx.lineTo(-r * 0.9, -r * 0.75); ctx.lineTo(-r * 0.45, 0); ctx.lineTo(-r * 0.9, r * 0.75);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#a4b0be'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#eb3b5a';
    ctx.beginPath(); ctx.moveTo(r * 1.15, 0); ctx.lineTo(r * 0.3, -r * 0.22); ctx.lineTo(r * 0.3, r * 0.22); ctx.closePath(); ctx.fill();
  } else if (key === 'brolly') {
    ctx.fillStyle = '#00cec9';
    ctx.beginPath(); ctx.arc(0, r * 0.25, r, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(0, -r * 0.75); ctx.lineTo(-r * 0.45, r * 0.25); ctx.lineTo(r * 0.45, r * 0.25); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#57606f'; ctx.lineWidth = r * 0.14; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, r * 0.25); ctx.lineTo(0, r * 0.95);
    ctx.arc(r * 0.22, r * 0.95, r * 0.22, Math.PI, 0, true); ctx.stroke();
  } else if (key === 'spring') {
    ctx.strokeStyle = '#f6b93b'; ctx.lineWidth = r * 0.2; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const px = Math.sin(t * Math.PI * 6) * r * 0.55;
      const py = r * 0.85 - t * r * 1.7;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.fillStyle = '#eb3b5a';
    ctx.beginPath(); ctx.ellipse(0, -r * 0.95, r * 0.8, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---- screens ---------------------------------------------------------------

export function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(20,34,58,0.42)';
  ctx.fillRect(0, 0, W, H);
  const bw = Math.min(760, W - 60), bx = (W - bw) / 2, by = 54;
  panel(ctx, bx, by, bw, 470, 'rgba(255,251,238,0.96)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eb3b5a';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText('TOYBOX ISLES GP', W / 2, by + 78);
  ctx.fillStyle = '#3867d6'; ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('Wind-up kart racing on a floating toy island · 8 racers · 3 laps', W / 2, by + 114);
  ctx.fillStyle = '#2f3542'; ctx.font = '700 19px system-ui, sans-serif';
  const lines = [
    '↑ / W drive · ↓ / S brake · ← → / A D steer (or hold mouse to aim)',
    'SHIFT drift — drifting winds your spring; release for a boost',
    'SPACE / E use item · P pause · M mute · R back on track',
    '★ Stars wind you up · 🍄 mushrooms BOING you onto target rings',
    'Gift boxes: Turbo Juice · Gumdrop · Paper Plane · Brolly · Mega Spring',
    'Feeling brave? The wooden bridge is a shortcut… if you make the jump.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, by + 162 + i * 34));
  // item legend icons
  const keys = ['juice', 'gum', 'plane', 'brolly', 'spring'];
  keys.forEach((key, i) => {
    const cx = W / 2 + (i - 2) * 128;
    drawItemIcon(ctx, key, cx, by + 396, 26);
    ctx.fillStyle = '#57606f'; ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText(ITEMS[key].label, cx, by + 442);
  });
  const pulse = 1 + Math.sin(state.time * 4.5) * 0.04;
  ctx.save();
  ctx.translate(W / 2, by + 540); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#20bf6b';
  roundRect(ctx, -190, -34, 380, 62, 31); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('▶  PRESS ENTER TO RACE', 0, 11);
  ctx.restore();
}

export function drawCountdown(ctx, state) {
  const stage = Math.ceil(state.countdown); // 3,2,1 then GO handled by message
  ctx.textAlign = 'center';
  // start lights
  const lx = W / 2, ly = 92;
  panel(ctx, lx - 118, ly - 42, 236, 84);
  for (let i = 0; i < 3; i++) {
    const lit = stage <= 3 - i;
    ctx.fillStyle = lit ? '#eb3b5a' : 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.arc(lx + (i - 1) * 66, ly, 27, 0, Math.PI * 2); ctx.fill();
    if (lit) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(lx + (i - 1) * 66 - 8, ly - 9, 9, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(24,36,58,0.85)';
  const word = stage >= 1 ? String(stage) : 'GO!';
  ctx.strokeText(word, W / 2, 268);
  ctx.fillStyle = '#ffd93d';
  ctx.fillText(word, W / 2, 268);
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.strokeText('You start 8th — wind up, drift, and bounce your way to 1st!', W / 2, 312);
  ctx.fillText('You start 8th — wind up, drift, and bounce your way to 1st!', W / 2, 312);
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(20,34,58,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 220, H / 2 - 120, 440, 240, 'rgba(255,251,238,0.97)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eb3b5a'; ctx.font = '900 48px system-ui, sans-serif';
  ctx.fillText('PAUSED', W / 2, H / 2 - 38);
  ctx.fillStyle = '#2f3542'; ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText('P / ESC resume · R restart race', W / 2, H / 2 + 14);
  ctx.fillText('M mute · ENTER also resumes', W / 2, H / 2 + 50);
}

export function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(20,34,58,0.45)';
  ctx.fillRect(0, 0, W, H);
  const bw = 620, bx = (W - bw) / 2, by = 58;
  panel(ctx, bx, by, bw, 520, 'rgba(255,251,238,0.97)');
  ctx.textAlign = 'center';
  const playerPlace = state.results.findIndex((r) => r.kart.isPlayer) + 1;
  ctx.fillStyle = '#eb3b5a'; ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(playerPlace === 1 ? '🏆 YOU WIN!' : `FINISHED ${PLACE_WORDS[playerPlace - 1] || playerPlace}`, W / 2, by + 66);
  ctx.fillStyle = '#3867d6'; ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText(`Toybox Isles GP · best lap ${fmtTime(state.bestLap)} · ★ ${state.starsCollected} stars`, W / 2, by + 100);
  state.results.forEach((row, i) => {
    const y = by + 152 + i * 42;
    if (row.kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,217,61,0.55)';
      roundRect(ctx, bx + 36, y - 29, bw - 72, 38, 10); ctx.fill();
    }
    ctx.fillStyle = row.kart.racer.body;
    roundRect(ctx, bx + 58, y - 24, 26, 26, 6); ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#2f3542'; ctx.font = '900 23px system-ui, sans-serif';
    ctx.fillText(`${i + 1}.  ${row.kart.racer.name}`, bx + 100, y);
    ctx.textAlign = 'right';
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText(row.time != null ? fmtTime(row.time) : 'DNF', bx + bw - 58, y);
    ctx.textAlign = 'center';
  });
  const pulse = 1 + Math.sin(state.time * 4.5) * 0.04;
  ctx.save();
  ctx.translate(W / 2, by + 540); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#20bf6b';
  roundRect(ctx, -200, -32, 400, 58, 29); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillText('ENTER — RACE AGAIN', 0, 10);
  ctx.restore();
}
