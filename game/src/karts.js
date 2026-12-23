// The eight toy racers: names, colours, personalities, and the chunky
// isometric kart drawing (extruded blocks, big wheels, a wind-up key).

export const RACERS = [
  { name: 'YOU',    body: '#ff4757', dark: '#c0392b', helmet: '#ffd32a', skill: 1.0,  lane: 0 },
  { name: 'PIP',    body: '#2ed573', dark: '#1e9e52', helmet: '#ffffff', skill: 0.932, lane: -38 },
  { name: 'MOMO',   body: '#ffa502', dark: '#d98a00', helmet: '#3742fa', skill: 0.924, lane: 34 },
  { name: 'BISCUIT',body: '#eccc68', dark: '#c9a94e', helmet: '#ff6b81', skill: 0.916, lane: -14 },
  { name: 'ZIGGY',  body: '#7bed9f', dark: '#4fbb72', helmet: '#2f3542', skill: 0.908, lane: 52 },
  { name: 'TULIP',  body: '#ff6b81', dark: '#d94f68', helmet: '#7bed9f', skill: 0.9,   lane: -54 },
  { name: 'CAPTAIN',body: '#54a0ff', dark: '#3574cc', helmet: '#f1f2f6', skill: 0.892, lane: 12 },
  { name: 'NOODLE', body: '#a55eea', dark: '#7d3fc4', helmet: '#ffd32a', skill: 0.884, lane: -26 },
];

export const ITEMS = {
  juice:  { label: 'TURBO JUICE', icon: 'juice',  colour: '#ff9f43' },
  gum:    { label: 'GUMDROP',     icon: 'gum',    colour: '#fd79a8' },
  plane:  { label: 'PAPER PLANE', icon: 'plane',  colour: '#dfe6e9' },
  brolly: { label: 'BROLLY',      icon: 'brolly', colour: '#00cec9' },
  spring: { label: 'MEGA SPRING', icon: 'spring', colour: '#fdcb6e' },
};

// Draw one kart in screen space. (sx, sy) is the ground point, `lift` the
// bounce height in pixels, `face` the screen-space heading angle, and
// `squash` 0..1 for spring landings. The kart is built from extruded
// boxes so it reads as a wooden toy from the isometric camera.
export function drawKart(ctx, sx, sy, face, lift, squash, racer, opts = {}) {
  const scale = opts.scale || 1;
  const bob = Math.sin((opts.t || 0) * 18 + (opts.phase || 0)) * 1.2 * (opts.moving ? 1 : 0.3);
  const y = sy - lift - bob;
  const squashY = 1 - squash * 0.35, squashX = 1 + squash * 0.3;

  // soft blob shadow stays on the ground
  ctx.save();
  ctx.fillStyle = 'rgba(46,80,40,0.30)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 4, 34 * scale * (1 - lift / 260), 13 * scale * (1 - lift / 320), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(sx, y);
  ctx.scale(scale * squashX, scale * squashY);
  if (opts.spin) ctx.rotate(opts.spin);
  // local axes: +x is the kart's nose in screen space
  ctx.rotate(face);
  // undo the iso foreshorten a touch so the kart keeps its bulk
  ctx.scale(1, 1.18);

  const wheel = (wx, wy, r) => {
    ctx.fillStyle = '#2f3542';
    ctx.beginPath(); ctx.arc(wx, wy, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#dfe4ea';
    ctx.beginPath(); ctx.arc(wx, wy, r * 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = racer.body;
    ctx.beginPath(); ctx.arc(wx, wy, r * 0.2, 0, Math.PI * 2); ctx.fill();
  };
  wheel(-17, -15, 10); wheel(-17, 15, 10);
  wheel(17, -14, 8.5); wheel(17, 14, 8.5);

  // body: side skirt (dark), top deck (bright), nose cone
  ctx.fillStyle = racer.dark;
  roundRect(ctx, -24, -15, 50, 30, 9); ctx.fill();
  ctx.fillStyle = racer.body;
  roundRect(ctx, -24, -17, 50, 30, 9); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  roundRect(ctx, -20, -15, 30, 8, 4); ctx.fill();
  // racing stripe
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, 2, -4, 24, 8, 3); ctx.fill();
  // nose
  ctx.fillStyle = racer.dark;
  ctx.beginPath();
  ctx.moveTo(24, -9); ctx.lineTo(36, 0); ctx.lineTo(24, 9); ctx.closePath(); ctx.fill();
  // seat + driver
  ctx.fillStyle = '#57606f';
  roundRect(ctx, -18, -10, 18, 20, 5); ctx.fill();
  ctx.fillStyle = racer.helmet;
  ctx.beginPath(); ctx.arc(-6, 0, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.arc(-9, -4, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2f3542';
  roundRect(ctx, 1, -6, 6, 12, 3); ctx.fill(); // visor
  // spoiler
  ctx.fillStyle = racer.dark;
  roundRect(ctx, -30, -16, 7, 32, 3); ctx.fill();
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, -29, -13, 5, 26, 2); ctx.fill();

  // wind-up key on the back, turning faster as the spring winds up
  const keyA = (opts.keyAngle || 0);
  ctx.save();
  ctx.translate(-27, 0);
  ctx.strokeStyle = '#e1b12c'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-7, 0); ctx.stroke();
  ctx.translate(-10, 0); ctx.rotate(keyA);
  ctx.fillStyle = '#f6c945';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(0, s * 7, 4.6, 7, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  ctx.restore();

  if (opts.boosting) drawBoostFlames(ctx, sx, y, face, scale, opts.t || 0);
  if (opts.shield) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0,206,201,0.85)'; ctx.lineWidth = 3;
    ctx.fillStyle = 'rgba(0,206,201,0.16)';
    ctx.beginPath(); ctx.ellipse(sx, y - 6, 44 * scale, 30 * scale, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (opts.label) {
    ctx.save();
    ctx.font = `800 ${opts.labelSize || 13}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(opts.label).width + 14;
    ctx.fillStyle = opts.labelBg || 'rgba(30,40,60,0.78)';
    roundRect(ctx, sx - w / 2, y - 62 * scale, w, 19, 9); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(opts.label, sx, y - 62 * scale + 14);
    ctx.restore();
  }
}

function drawBoostFlames(ctx, sx, y, face, scale, t) {
  ctx.save();
  ctx.translate(sx, y);
  ctx.rotate(face);
  for (let i = 0; i < 3; i++) {
    const len = (30 + Math.sin(t * 40 + i * 2.1) * 9 - i * 6) * scale;
    ctx.fillStyle = ['rgba(255,159,67,0.9)', 'rgba(254,202,87,0.9)', 'rgba(255,255,255,0.95)'][i];
    ctx.beginPath();
    ctx.moveTo(-30 * scale, -7 * scale + i * 2);
    ctx.lineTo(-30 * scale - len, 0);
    ctx.lineTo(-30 * scale, 7 * scale - i * 2);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
