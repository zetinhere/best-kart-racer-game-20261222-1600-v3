// Toybox Isles GP — race logic: wind-up drift physics, spring bounces,
// gift-box items, seven rival AI, laps, places and the finish.
import { TRACK, N, ROAD_HALF, LAPS, START_I, SPRINGS, pointAt, sampleAt,
         nearestIndex, lateralOffset, progressOf, itemPads, starTrails, onBridge } from './track.js';
import { RACERS } from './karts.js';
import { ToyAudio } from './audio.js';
import { setSize, drawWorld, drawHud, drawTitle, drawCountdown, drawPause, drawResults } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new ToyAudio();
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const TOP_SPEED = 545;
const keys = new Set();
let mouse = { down: false, x: 0, y: 0 };

const state = {
  screen: 'title', time: 0, raceTime: 0, countdown: 0, paused: false,
  karts: [], pads: [], stars: [], gums: [], planes: [], particles: [],
  cam: { x: 0, y: 0, zoom: 0.72 },
  place: 8, standings: [], item: null, rouletteT: 0, rouletteItem: null,
  wind: 25, starsCollected: 0, message: '', messageT: 0,
  bestLap: null, lapStart: 0, finalLap: false, results: [], muted: false,
  finishT: 0, shotMode: Boolean(SHOT),
};

function makeKart(racer, slot) {
  // Grid: two columns behind the start line, player last (slot 7).
  const row = Math.floor(slot / 2), col = slot % 2;
  const idx = START_I - 7 - row * 6;
  const lat = col === 0 ? -52 : 52;
  const p = pointAt(idx, lat);
  return {
    racer, isPlayer: slot === 7, slot,
    x: p.x, y: p.y, vx: 0, vy: 0,
    heading: Math.atan2(p.ty, p.tx),
    idx: ((idx % N) + N) % N, lap: 1, progress: progressOf(idx, 0) - col * 0.6,
    place: slot + 1, finished: false, finishTime: null,
    boostT: 0, spinT: 0, shieldT: 0, gumT: 0, z: 0, vz: 0, squash: 0,
    drifting: false, driftCharge: 0, keyAngle: Math.random() * 6, phase: slot * 1.7,
    item: null, itemTimer: 0, aiLane: racer.lane, aiWobble: Math.random() * 9,
    offroad: false, lastBump: 0,
  };
}

function resetRace() {
  // Rivals take slots 0..6 in racer order, the player starts 8th.
  state.karts = RACERS.slice(1).map((r, i) => makeKart(r, i));
  state.karts.unshift(makeKart(RACERS[0], 7));
  state.pads = itemPads();
  state.stars = starTrails();
  state.gums = []; state.planes = []; state.particles = [];
  state.raceTime = 0; state.item = null; state.rouletteT = 0;
  state.wind = 25; state.starsCollected = 0;
  state.bestLap = null; state.lapStart = 0; state.finalLap = false;
  state.results = []; state.finishT = 0; state.message = ''; state.messageT = 0;
  updateStandings();
  snapCamera();
}

function snapCamera() {
  const p = state.karts[0];
  if (p) { state.cam.x = p.x; state.cam.y = p.y; }
}

function say(message, seconds = 1.8) {
  state.message = message;
  state.messageT = seconds;
}

// ---- input -----------------------------------------------------------------

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  audio.ensure();
  if (e.code === 'KeyM') { state.muted = !state.muted; audio.setMuted(state.muted); }
  if (state.shotMode) return;
  if (state.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) startCountdown();
  else if (state.screen === 'results' && e.code === 'Enter') startCountdown();
  else if (state.screen === 'race' || state.screen === 'countdown') {
    if (e.code === 'KeyP' || e.code === 'Escape') state.paused = !state.paused;
    if (e.code === 'KeyR' && state.paused) { state.paused = false; startCountdown(); }
    else if (e.code === 'KeyR') resetToTrack(state.karts[0]);
    if ((e.code === 'Space' || e.code === 'KeyE') && !state.paused) usePlayerItem();
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') tryWindBoost();
  }
  if (state.paused && e.code === 'Enter') state.paused = false;
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && state.screen === 'race') {
    releaseDrift(state.karts[0]);
  }
});
canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  mouse = { down: true, x: e.clientX, y: e.clientY };
  if (state.shotMode) return;
  if (state.screen === 'title' || state.screen === 'results') startCountdown();
});
addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('pointerup', () => { mouse.down = false; });

function startCountdown() {
  resetRace();
  state.screen = 'countdown';
  state.countdown = 3.4;
  state.paused = false;
}

function resetToTrack(kart) {
  const p = pointAt(kart.idx, 0);
  kart.x = p.x; kart.y = p.y;
  kart.vx = 0; kart.vy = 0; kart.z = 0; kart.vz = 0;
  kart.heading = Math.atan2(p.ty, p.tx);
  if (kart.isPlayer) say('BACK ON TRACK!', 1.1);
}

// ---- items -----------------------------------------------------------------

const ITEM_KEYS = ['juice', 'gum', 'plane', 'brolly', 'spring'];

function rollItem(place) {
  // Comeback weighting: leaders get defence, trailers get the big toys.
  const weights = place <= 2 ? [3, 3, 0.6, 3, 1]
    : place <= 5 ? [3, 2.4, 2.2, 2, 1.6]
    : [3.4, 1.6, 3.2, 1.4, 2.6];
  let total = weights.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < ITEM_KEYS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return ITEM_KEYS[i];
  }
  return 'juice';
}

function usePlayerItem() {
  if (state.screen !== 'race' || state.rouletteT > 0 || !state.item) return;
  const item = state.item;
  state.item = null;
  fireItem(state.karts[0], item);
}

function fireItem(kart, item) {
  if (item === 'juice') {
    kart.boostT = Math.max(kart.boostT, 1.7);
    if (kart.isPlayer) { audio.boost(); say('TURBO JUICE!', 1.2); }
    burst(kart.x, kart.y, 26, ['#ff9f43', '#feca57', '#ffffff'], 190);
  } else if (item === 'gum') {
    const bx = kart.x - Math.cos(kart.heading) * 56;
    const by = kart.y - Math.sin(kart.heading) * 56;
    state.gums.push({ x: bx, y: by, owner: kart, age: 0 });
    if (kart.isPlayer) { audio.gum(); say('GUMDROP DROPPED!', 1.2); }
  } else if (item === 'plane') {
    const ahead = state.standings.filter((k) => k !== kart && k.progress > kart.progress && !k.finished);
    const target = ahead.length ? ahead[ahead.length - 1] : null;
    state.planes.push({
      x: kart.x, y: kart.y, heading: kart.heading, owner: kart, target, age: 0,
    });
    if (kart.isPlayer) { audio.plane(); say(target ? `PAPER PLANE → ${target.racer.name}!` : 'PAPER PLANE!', 1.4); }
  } else if (item === 'brolly') {
    kart.shieldT = 9;
    if (kart.isPlayer) { audio.pickup(); say('BROLLY UP!', 1.2); }
  } else if (item === 'spring') {
    kart.vz = Math.max(kart.vz, 780);
    kart.boostT = Math.max(kart.boostT, 1.1);
    if (kart.isPlayer) { audio.spring(); say('MEGA SPRING!', 1.2); }
    burst(kart.x, kart.y, 20, ['#fdcb6e', '#ffffff'], 150);
  }
}

function tryWindBoost() {
  const player = state.karts[0];
  if (state.screen !== 'race' || state.paused) return;
  const steering = keys.has('ArrowLeft') || keys.has('ArrowRight') || keys.has('KeyA') || keys.has('KeyD');
  if (state.wind >= 50 && !steering && Math.hypot(player.vx, player.vy) > 210 && player.z === 0) {
    state.wind -= 50;
    player.boostT = Math.max(player.boostT, 1.5);
    audio.boost();
    say('WIND-UP BOOST!', 1.2);
    burst(player.x, player.y, 24, ['#ffd93d', '#ffffff', '#ff9f43'], 210);
  }
}

function releaseDrift(kart) {
  if (kart.drifting && kart.driftCharge > 0.45) {
    const mega = state.wind >= 99;
    kart.boostT = Math.max(kart.boostT, mega ? 1.9 : 0.55 + kart.driftCharge * 0.45);
    if (mega && kart.isPlayer) { state.wind = 35; say('FULLY-WOUND BOOST!!', 1.5); }
    else if (kart.isPlayer) say('DRIFT BOOST!', 0.9);
    if (kart.isPlayer) audio.boost();
    burst(kart.x, kart.y, 18, ['#54c8f0', '#ffffff'], 160);
  }
  kart.drifting = false;
  kart.driftCharge = 0;
}

// ---- particles ---------------------------------------------------------------

function burst(x, y, count, colours, power, z = 24) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = power * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x, y, z: z + Math.random() * 18,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 90 + Math.random() * 190,
      life: 0.55 + Math.random() * 0.6, maxLife: 1.1,
      colour: colours[i % colours.length],
      size: 4 + Math.random() * 6, shape: Math.random() < 0.6 ? 'rect' : 'dot',
      rot: Math.random() * 6,
    });
  }
  if (state.particles.length > 420) state.particles.splice(0, state.particles.length - 420);
}

function confettiRain(x, y) {
  burst(x, y, 90, ['#eb3b5a', '#ffd93d', '#2ed573', '#54a0ff', '#a55eea', '#ffffff'], 330, 90);
}

// ---- driving -----------------------------------------------------------------

function driveKart(kart, input, dt, topFactor = 1) {
  const speed = Math.hypot(kart.vx, kart.vy);
  const fx = Math.cos(kart.heading), fy = Math.sin(kart.heading);
  const forwardSpeed = kart.vx * fx + kart.vy * fy;

  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.vx *= Math.pow(0.12, dt); kart.vy *= Math.pow(0.12, dt);
  } else if (kart.z > 0) {
    // airborne: keep momentum, gentle air steering
    kart.heading += input.steer * 0.85 * dt;
    const airFx = Math.cos(kart.heading), airFy = Math.sin(kart.heading);
    kart.vx += airFx * 130 * dt; kart.vy += airFy * 130 * dt;
  } else {
    const steerAuthority = 2.75 * Math.min(1, Math.abs(forwardSpeed) / 190 + 0.22);
    kart.heading += input.steer * steerAuthority * (input.drift ? 1.38 : 1) * dt *
      (forwardSpeed < -8 ? -1 : 1);
    const nfx = Math.cos(kart.heading), nfy = Math.sin(kart.heading);
    let top = TOP_SPEED * (kart.isPlayer ? 1 : kart.racer.skill) * topFactor;
    if (kart.boostT > 0) top *= 1.42;
    if (kart.offroad) top *= 0.52;
    if (kart.gumT > 0) top = Math.min(top, 175);
    if (input.throttle > 0 && forwardSpeed < top) {
      const accel = (kart.boostT > 0 ? 620 : 405) * (1 - Math.max(0, forwardSpeed) / (top * 1.55));
      kart.vx += nfx * accel * dt; kart.vy += nfy * accel * dt;
    }
    if (input.throttle < 0) {
      const brake = forwardSpeed > 30 ? 640 : 260;
      kart.vx -= nfx * brake * dt; kart.vy -= nfy * brake * dt;
    }
    // grip: kill sideways velocity, less while drifting (that is the slide)
    const sideX = -nfy, sideY = nfx;
    const sideSpeed = kart.vx * sideX + kart.vy * sideY;
    const grip = input.drift && speed > 230 ? 2.1 : 9.5;
    kart.vx -= sideX * sideSpeed * Math.min(1, grip * dt);
    kart.vy -= sideY * sideSpeed * Math.min(1, grip * dt);
    // rolling drag + offroad bog
    const drag = kart.offroad ? 1.15 : 0.32;
    kart.vx *= Math.pow(1 - drag * 0.32, dt * 3.2);
    kart.vy *= Math.pow(1 - drag * 0.32, dt * 3.2);
    if (kart.offroad && speed > 120 && Math.random() < 0.5) {
      state.particles.push({
        x: kart.x, y: kart.y, z: 6, vx: -kart.vx * 0.25, vy: -kart.vy * 0.25, vz: 70,
        life: 0.5, maxLife: 0.5, colour: '#5da843', size: 5, shape: 'dot', rot: 0,
      });
    }
  }

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.keyAngle += dt * (2 + speed * 0.028 + (kart.isPlayer ? state.wind * 0.05 : 4));

  // bounce physics
  if (kart.z > 0 || kart.vz > 0) {
    kart.z += kart.vz * dt;
    kart.vz -= 1650 * dt;
    if (kart.z <= 0) {
      kart.z = 0; kart.vz = 0; kart.squash = 1;
      landKart(kart);
    }
  }
  kart.squash = Math.max(0, kart.squash - dt * 4.2);
  kart.boostT = Math.max(0, kart.boostT - dt);
  kart.shieldT = Math.max(0, kart.shieldT - dt);
  kart.gumT = Math.max(0, kart.gumT - dt);
}

function landKart(kart) {
  burst(kart.x, kart.y, 12, ['#ffffff', '#dfe6e9'], 120, 8);
  if (!kart.isPlayer) return;
  audio.land();
  for (const spring of SPRINGS) {
    if (Math.hypot(kart.x - spring.ringX, kart.y - spring.ringY) < 66) {
      kart.boostT = Math.max(kart.boostT, 1.35);
      state.wind = Math.min(100, state.wind + 18);
      say('🎯 BULLSEYE LANDING!', 1.5);
      audio.fanfare();
      confettiRain(kart.x, kart.y);
      return;
    }
  }
}

function playerInput() {
  let steer = 0, throttle = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) steer -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) steer += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) throttle = 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) throttle = -1;
  const player = state.karts[0];
  if (mouse.down && steer === 0) {
    // invert the iso projection to aim at the pointer
    const sx = mouse.x - innerWidth / 2, sy = mouse.y - innerHeight / 2;
    const wx = sx / (2 * 0.866) + sy, wy = sy - sx / (2 * 0.866);
    if (Math.hypot(wx, wy) > 26) {
      let diff = Math.atan2(wy, wx) - player.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      steer = Math.max(-1, Math.min(1, diff * 2.2));
      if (throttle === 0) throttle = 1;
    }
  }
  const drift = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && steer !== 0;
  return { steer, throttle, drift };
}

function aiInput(kart, dt) {
  const player = state.karts[0];
  // gentle rubber-banding keeps the pack honest but beatable
  const gap = kart.progress - player.progress;
  const rubber = Math.max(0.9, Math.min(1.045, 1 - gap * 0.00065));
  kart.aiLane += Math.sin(state.time * 0.35 + kart.aiWobble) * 9 * dt;
  kart.aiLane = Math.max(-72, Math.min(72, kart.aiLane));
  // dodge gumdrops and aim for gift boxes now and then
  let lane = kart.aiLane;
  for (const gum of state.gums) {
    const ahead = (gum.x - kart.x) * Math.cos(kart.heading) + (gum.y - kart.y) * Math.sin(kart.heading);
    if (ahead > 0 && ahead < 150 && Math.hypot(gum.x - kart.x, gum.y - kart.y) < 170) {
      lane += gum.x > kart.x ? -58 : 58;
    }
  }
  const look = 15 + Math.hypot(kart.vx, kart.vy) * 0.022;
  const target = pointAt(kart.idx + look, lane);
  let diff = Math.atan2(target.y - kart.y, target.x - kart.x) - kart.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  // brake for the corner after next, based on tangent swing ahead
  const now = sampleAt(kart.idx), later = sampleAt(kart.idx + 30);
  const swing = Math.abs(Math.atan2(later.ty, later.tx) - Math.atan2(now.ty, now.tx));
  const corner = Math.min(1, swing * 1.9);
  const speed = Math.hypot(kart.vx, kart.vy);
  let throttle = 1;
  if (speed > TOP_SPEED * kart.racer.skill * rubber * (1 - corner * 0.42)) throttle = 0.25;
  if (Math.abs(diff) > 0.95 && speed > 330) throttle = -0.6;
  if (kart.spinT > 0 || kart.gumT > 0) throttle = 1;
  const drift = Math.abs(diff) > 0.5 && speed > 330;
  kart.drifting = drift;
  if (drift) kart.driftCharge = Math.min(1.4, kart.driftCharge + dt);
  else if (kart.driftCharge > 0.5) { kart.boostT = Math.max(kart.boostT, 0.8); kart.driftCharge = 0; }
  // use held items after a think
  if (kart.item) {
    kart.itemTimer -= dt;
    if (kart.itemTimer <= 0) { fireItem(kart, kart.item); kart.item = null; }
  }
  return { steer: Math.max(-1, Math.min(1, diff * 2.5)), throttle, drift, rubber };
}

// ---- race bookkeeping --------------------------------------------------------

function updateStandings() {
  state.standings = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  state.standings.forEach((kart, i) => { kart.place = i + 1; });
  state.place = state.karts[0].place;
}

function updateProgress(kart) {
  const prevLap = kart.lap;
  kart.idx = nearestIndex(kart.x, kart.y, kart.idx);
  const lat = lateralOffset(kart.x, kart.y, kart.idx);
  kart.offroad = Math.abs(lat) > ROAD_HALF && !onBridge(kart.x, kart.y) && kart.z === 0;
  // soft toy-block barrier keeps everyone on the island
  if (Math.abs(lat) > 330) {
    const s = sampleAt(kart.idx);
    const push = (Math.abs(lat) - 330) * Math.sign(lat);
    kart.x -= s.nx * push; kart.y -= s.ny * push;
    kart.vx *= 0.72; kart.vy *= 0.72;
  }
  // unwrap by continuity: pick the lap whose progress is nearest the last
  const raw = kart.idx - START_I;
  const lapGuess = Math.round((kart.progress - raw) / N);
  kart.progress = lapGuess * N + raw;
  kart.lap = Math.max(1, Math.min(LAPS + 1, Math.floor(kart.progress / N) + 1));
  if (kart.isPlayer && kart.lap > prevLap && state.screen === 'race') {
    const lapTime = state.raceTime - state.lapStart;
    state.lapStart = state.raceTime;
    if (prevLap >= 1 && lapTime > 5) {
      if (state.bestLap == null || lapTime < state.bestLap) state.bestLap = lapTime;
    }
    if (kart.lap === LAPS) { state.finalLap = true; say('🔔 FINAL LAP!', 2); audio.lap(); }
    else if (kart.lap <= LAPS) { say(`LAP ${kart.lap}!`, 1.6); audio.lap(); }
  }
  if (!kart.finished && kart.progress >= LAPS * N && state.screen === 'race') {
    kart.finished = true;
    kart.finishTime = state.raceTime;
    confettiRain(kart.x, kart.y);
    if (kart.isPlayer) {
      state.finishT = 1.5;
      audio.fanfare();
      say('🏁 FINISH!', 2.4);
    }
  }
}

function finishRace() {
  updateStandings();
  state.results = state.standings.map((kart) => ({
    kart,
    time: kart.finished ? kart.finishTime
      : state.raceTime + Math.max(0, (LAPS * N - kart.progress)) * 0.055,
  }));
  state.screen = 'results';
}

function collectPickups(kart) {
  if (kart.z > 60) return;
  for (const pad of state.pads) {
    if (pad.taken > 0) continue;
    if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 52) {
      pad.taken = 9;
      burst(pad.x, pad.y, 16, ['#ff6b81', '#ffd93d', '#ffffff'], 150, 40);
      if (kart.isPlayer) {
        if (!state.item && state.rouletteT <= 0) {
          state.rouletteT = 0.9;
          state.rouletteItem = ITEM_KEYS[Math.floor(Math.random() * ITEM_KEYS.length)];
          audio.pickup();
        }
      } else if (!kart.item) {
        kart.item = rollItem(kart.place);
        kart.itemTimer = 2 + Math.random() * 4;
      }
    }
  }
  if (kart.isPlayer) {
    for (const star of state.stars) {
      if (star.taken > 0) continue;
      if (Math.hypot(kart.x - star.x, kart.y - star.y) < 50) {
        star.taken = 16;
        state.starsCollected++;
        state.wind = Math.min(100, state.wind + 4);
        audio.star();
        burst(star.x, star.y, 8, ['#ffd93d', '#ffffff'], 110, 34);
        if (state.wind >= 100) say('🗝 FULLY WOUND!', 1.3);
      }
    }
  }
  for (const spring of SPRINGS) {
    if (kart.z === 0 && Math.hypot(kart.x - spring.x, kart.y - spring.y) < 48 &&
        Math.hypot(kart.vx, kart.vy) > 150) {
      kart.vz = 565;
      spring.squash = 1;
      if (kart.isPlayer) { audio.spring(); say('BOING!', 0.9); }
      burst(spring.x, spring.y, 14, ['#eb3b5a', '#ffffff'], 130, 20);
    }
  }
}

function updateHazards(dt) {
  for (const pad of state.pads) pad.taken = Math.max(0, pad.taken - dt);
  for (const star of state.stars) star.taken = Math.max(0, star.taken - dt);
  for (const spring of SPRINGS) spring.squash = Math.max(0, spring.squash - dt * 3);
  state.gums = state.gums.filter((gum) => {
    gum.age += dt;
    if (gum.age > 26) return false;
    if (gum.age < 0.8) return true;
    for (const kart of state.karts) {
      if (kart.z > 30 || kart.gumT > 0) continue;
      if (Math.hypot(kart.x - gum.x, kart.y - gum.y) < 46) {
        if (kart.shieldT > 0) {
          kart.shieldT = 0;
          burst(gum.x, gum.y, 16, ['#00cec9', '#ffffff'], 150);
          if (kart.isPlayer) say('BROLLY SAVED YOU!', 1.3);
        } else {
          kart.gumT = 1.7;
          kart.vx *= 0.4; kart.vy *= 0.4;
          burst(gum.x, gum.y, 18, ['#fd79a8', '#ff9ec4'], 140);
          if (kart.isPlayer) { audio.gum(); say('STUCK IN GUM!', 1.4); }
        }
        return false;
      }
    }
    return true;
  });
  state.planes = state.planes.filter((plane) => {
    plane.age += dt;
    if (plane.age > 6) return false;
    if (plane.target && !plane.target.finished) {
      const want = Math.atan2(plane.target.y - plane.y, plane.target.x - plane.x);
      let diff = want - plane.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      plane.heading += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
    }
    plane.x += Math.cos(plane.heading) * 720 * dt;
    plane.y += Math.sin(plane.heading) * 720 * dt;
    if (Math.random() < 0.7) {
      state.particles.push({
        x: plane.x, y: plane.y, z: 72, vx: 0, vy: 0, vz: -24,
        life: 0.45, maxLife: 0.45, colour: '#ffffff', size: 4, shape: 'dot', rot: 0,
      });
    }
    for (const kart of state.karts) {
      if (kart === plane.owner || kart.z > 90) continue;
      if (Math.hypot(kart.x - plane.x, kart.y - plane.y) < 50) {
        if (kart.shieldT > 0) {
          kart.shieldT = 0;
          if (kart.isPlayer) say('BROLLY BLOCKED THE PLANE!', 1.4);
        } else {
          kart.spinT = 1.15;
          burst(kart.x, kart.y, 26, ['#ffffff', '#ffd93d', '#eb3b5a'], 220, 50);
          if (kart.isPlayer) { audio.spin(); say('PAPER PLANE HIT!', 1.4); }
          else if (plane.owner.isPlayer) say(`PLANE GOT ${kart.racer.name}!`, 1.4);
        }
        return false;
      }
    }
    return true;
  });
}

function collideKarts(dt) {
  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i], b = state.karts[j];
      if (Math.abs(a.z - b.z) > 46) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0 && dist < 58) {
        const push = (58 - dist) / 2;
        const nx = dx / dist, ny = dy / dist;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          a.vx += nx * rel * 0.55; a.vy += ny * rel * 0.55;
          b.vx -= nx * rel * 0.55; b.vy -= ny * rel * 0.55;
          // a boosting kart punts the other into a wobble-spin
          if (a.boostT > 0 && b.spinT <= 0 && b.shieldT <= 0) b.spinT = Math.max(b.spinT, 0.55);
          if (b.boostT > 0 && a.spinT <= 0 && a.shieldT <= 0) a.spinT = Math.max(a.spinT, 0.55);
          if ((a.isPlayer || b.isPlayer) && state.time - a.lastBump > 0.4) {
            a.lastBump = state.time; audio.bump();
          }
        }
      }
    }
  }
}

// ---- main loop -----------------------------------------------------------------

function update(dt) {
  state.time += dt;
  state.messageT = Math.max(0, state.messageT - dt);
  for (const pt of state.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vz -= 520 * dt;
    if (pt.z < 2) { pt.z = 2; pt.vz = 0; }
    pt.rot = (pt.rot || 0) + dt * 7;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);

  if (state.shotMode) return; // staged screenshot scenes stay frozen
  if (state.paused) return;

  if (state.screen === 'title') {
    // slow orbit over the island behind the title panel
    const t = state.time * 0.07;
    state.cam.x = Math.cos(t) * 260;
    state.cam.y = Math.sin(t) * 200 - 40;
    return;
  }
  if (state.screen === 'countdown') {
    const before = Math.ceil(state.countdown);
    state.countdown -= dt;
    const after = Math.ceil(state.countdown);
    if (after !== before && after >= 1) audio.count(false);
    if (state.countdown <= 0) {
      state.screen = 'race';
      state.raceTime = 0; state.lapStart = 0;
      say('GO! GO! GO!', 1.4);
      audio.count(true);
    }
    followCamera(dt);
    return;
  }
  if (state.screen !== 'race') { followCamera(dt); return; }

  state.raceTime += dt;
  const player = state.karts[0];
  const input = playerInput();
  player.drifting = input.drift && Math.hypot(player.vx, player.vy) > 230 && player.z === 0;
  if (player.drifting) {
    player.driftCharge = Math.min(1.4, player.driftCharge + dt);
    state.wind = Math.min(100, state.wind + dt * 10);
    if (Math.random() < 0.75) {
      state.particles.push({
        x: player.x - Math.cos(player.heading) * 30, y: player.y - Math.sin(player.heading) * 30,
        z: 8, vx: -player.vx * 0.2, vy: -player.vy * 0.2, vz: 60,
        life: 0.45, maxLife: 0.45, colour: '#ffffff', size: 6, shape: 'dot', rot: 0,
      });
    }
  }
  driveKart(player, input, dt);
  for (const kart of state.karts.slice(1)) {
    const ai = aiInput(kart, dt);
    driveKart(kart, ai, dt, ai.rubber);
  }
  for (const kart of state.karts) {
    updateProgress(kart);
    collectPickups(kart);
  }
  updateHazards(dt);
  collideKarts(dt);
  updateStandings();

  if (state.rouletteT > 0) {
    state.rouletteT -= dt;
    if (Math.random() < 0.55) {
      state.rouletteItem = ITEM_KEYS[Math.floor(Math.random() * ITEM_KEYS.length)];
    }
    if (state.rouletteT <= 0) {
      state.item = rollItem(state.place);
      audio.pickup();
    }
  }
  if (player.finished) {
    state.finishT -= dt;
    if (state.finishT <= 0) finishRace();
  }
  followCamera(dt);
  audio.engine(Math.hypot(player.vx, player.vy) / (TOP_SPEED * 1.42), player.boostT > 0, true);
  audio.music(dt, true);
}

function followCamera(dt) {
  const player = state.karts[0];
  if (!player) return;
  const lookX = player.x + player.vx * 0.34;
  const lookY = player.y + player.vy * 0.34;
  const k = Math.min(1, dt * 4.2);
  state.cam.x += (lookX - state.cam.x) * k;
  state.cam.y += (lookY - state.cam.y) * k;
}

function resize() {
  const dpr = Math.min(1.6, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  setSize(innerWidth, innerHeight);
  state.cam.zoom = Math.max(0.52, Math.min(0.86, Math.min(innerWidth / 1520, innerHeight / 900)));
}
addEventListener('resize', resize);

// ---- staged screenshot scenes (real renders, frozen action) -------------------

function stageShot(kind) {
  resetRace();
  state.screen = 'race';
  const place = (kart, idx, lat, speed = 430) => {
    const p = pointAt(idx, lat);
    kart.x = p.x; kart.y = p.y;
    kart.heading = Math.atan2(p.ty, p.tx);
    kart.vx = p.tx * speed; kart.vy = p.ty * speed;
    kart.idx = ((idx % N) + N) % N;
    kart.progress = progressOf(kart.idx, 1);
    kart.lap = 2;
  };
  if (kind === 'grid') {
    state.screen = 'countdown';
    state.countdown = 2.4;
    for (const kart of state.karts) {
      kart.lap = 1;
      kart.progress = progressOf(kart.idx, 0) - (kart.slot % 2) * 0.6;
    }
  } else if (kind === 'race') {
    // pack fighting through the village wiggle, player 3rd with a plane
    const base = 196;
    const order = [1, 2, 0, 3, 4, 5, 6, 7];
    order.forEach((kartIdx, pos) => {
      place(state.karts[kartIdx], base + (7 - pos) * 7, [-46, 38, -8, 54, -58, 16, -30, 62][pos]);
    });
    state.karts[0].boostT = 1;
    state.item = 'plane';
    state.wind = 78; state.starsCollected = 11;
    state.raceTime = 19.4; state.bestLap = 12.4;
    say('PAPER PLANE READY!', 9);
    burst(state.karts[0].x, state.karts[0].y, 22, ['#ffd93d', '#ffffff'], 170, 36);
  } else if (kind === 'action') {
    // player mid-BOING over the mushroom, heading for the target ring
    const spring = SPRINGS[0];
    state.karts.forEach((kart, i) => {
      place(kart, spring.i - 6 + i * 5, [-52, 44, 0, -24, 62, -64, 22, -38][i]);
    });
    const player = state.karts[0];
    place(player, spring.i + 11, 26, 500);
    player.z = 142; player.boostT = 0.8;
    state.item = 'juice'; state.wind = 100; state.starsCollected = 17;
    state.raceTime = 27.7; state.bestLap = 12.1;
    state.gums.push({ x: pointAt(spring.i + 13, -30).x, y: pointAt(spring.i + 13, -30).y, owner: state.karts[1], age: 3 });
    state.planes.push({ x: pointAt(spring.i + 16, 40).x, y: pointAt(spring.i + 16, 40).y, heading: player.heading, owner: player, target: state.karts[1], age: 1 });
    spring.squash = 0.8;
    say('BOING! 🎯 AIM FOR THE RING!', 9);
    confettiRain(player.x, player.y);
  } else if (kind === 'finish') {
    state.karts.forEach((kart, i) => {
      place(kart, START_I + 4 - i * 3, [-40, 42, -6, 58, -60, 18, -28, 64][i], 380);
      kart.lap = 3;
      kart.finished = true;
      kart.finishTime = 38.6 + i * 1.15;
      kart.progress = LAPS * N - i * 9;
    });
    state.karts[0].progress = LAPS * N + 4;
    state.karts[0].finished = true;
    state.karts[0].finishTime = 38.6;
    state.raceTime = 38.6; state.bestLap = 12.2; state.starsCollected = 21; state.wind = 64;
    state.item = 'brolly';
    updateStandings();
    finishRace();
    confettiRain(state.karts[0].x, state.karts[0].y);
  }
  updateStandings();
  snapCamera();
  // nudge the camera so the pack sits nicely in frame
  state.cam.x += 40; state.cam.y += 26;
}

resetRace();
resize();
if (SHOT) stageShot(SHOT);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);
  drawWorld(ctx, state);
  if (state.screen === 'title') drawTitle(ctx, state);
  else if (state.screen === 'countdown') { drawHud(ctx, state); drawCountdown(ctx, state); }
  else if (state.screen === 'results') { drawHud(ctx, state); drawResults(ctx, state); }
  else drawHud(ctx, state);
  if (state.paused) drawPause(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// hooks for the headless playtest bot
window.__kart3 = {
  state,
  playerTarget() {
    const player = state.karts[0];
    return pointAt(player.idx + 17, 0);
  },
  trackLength: TRACK.length,
};
