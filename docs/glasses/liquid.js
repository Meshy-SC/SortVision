// The bottle's shape and how liquid lies, spills and falls in it: BottleProfile, LiquidShape,
// PourPose, PourClock and LiquidStream of the Apple app, in the plane of the pour.
// Points, 1 pt = 1 mm at life size; x from the bottle's axis, y up from its foot; tilt in
// radians, positive to the right.
import {CAPACITY} from './rules.js';

export const R = 26, HEIGHT = 176, NECK_TOP = 164, LIP_R = 16, MOUTH_R = 8;
const NECK_R = 11, FOOT_R = 22, BODY = 150, INNER_R = 22.5, FLOOR = 7, INNER_TOP = 175, FULL = 137;

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
export const rotate = ([x, y], tilt) => { const c = Math.cos(tilt), s = Math.sin(tilt); return [x * c + y * s, y * c - x * s]; };

const arc = (cx, cy, r, from, to, n) => Array.from({length: n + 1}, (_, i) => { const a = from + ((to - from) * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
const bezier = (a, b, c, d, n) => Array.from({length: n + 1}, (_, i) => {
  const t = i / n, s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return [0, 1].map((k) => w[0] * a[k] + w[1] * b[k] + w[2] * c[k] + w[3] * d[k]);
});
/** Right-hand outlines, from the foot up. */
export const OUTER = [[0, 0], ...arc(R - FOOT_R, FOOT_R, FOOT_R, -Math.PI / 2, 0, 10),
  ...bezier([R, BODY - 18], [R, BODY - 4], [NECK_R + 4, BODY + 2], [NECK_R, NECK_TOP], 12)];
const CORNER = 14;
export const INNER = [[0, FLOOR], ...arc(INNER_R - CORNER, FLOOR + CORNER, CORNER, -Math.PI / 2, 0, 8),
  ...bezier([INNER_R, BODY - 19], [INNER_R, BODY - 6], [MOUTH_R + 4, BODY + 1], [MOUTH_R, NECK_TOP - 1], 10), [MOUTH_R, INNER_TOP]];
/** The whole inside as a closed outline. */
export const INSIDE = [...INNER, ...INNER.toReversed().map(([x, y]) => [-x, y])];

export function innerRadius(y) {
  if (y <= FLOOR || y >= INNER_TOP) return 0;
  for (let i = 1; i < INNER.length; i++) {
    const [ar, ay] = INNER[i - 1], [br, by] = INNER[i];
    if (by >= y && by > ay) return ar + ((br - ar) * (y - ay)) / (by - ay);
  }
  return 0;
}

// --- How high the liquid stands ---
const STEP = 4;
const SLICES = [];
for (let y = FLOOR + STEP / 2; y < INNER_TOP; y += STEP) SLICES.push([y, innerRadius(y)]);
/** Volume of the inside under the level `height`. */
export function volumeBelow(height, tilt) {
  const s = Math.abs(Math.sin(tilt)), c = Math.cos(tilt);
  let sum = 0;
  for (const [y, r] of SLICES) {
    if (s < 0.02) { sum += Math.PI * r * r * clamp((height - y * c) / STEP + 0.5, 0, 1); continue; }
    const edge = (y * c - height) / s;
    if (edge <= -r) sum += Math.PI * r * r;
    else if (edge < r) sum += r * r * Math.acos(edge / r) - edge * Math.sqrt(r * r - edge * edge);
  }
  return sum * STEP;
}
const UNIT = volumeBelow(FULL, 0) / CAPACITY;
/** The level that leaves `units` under it. */
export function levelFor(units, tilt) {
  const s = Math.abs(Math.sin(tilt)), c = Math.cos(tilt), a = FLOOR * c, b = INNER_TOP * c;
  let lo = Math.min(a, b) - INNER_R * s, hi = Math.max(a, b) + INNER_R * s;
  if (units <= 0) return lo;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (volumeBelow(mid, tilt) < units * UNIT) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
export const lipLevel = (tilt) => INNER_TOP * Math.cos(tilt) - MOUTH_R * Math.abs(Math.sin(tilt));
/** The tilt at which `units` reach the lip, or stand `head` over it. */
function spillTilt(units, head = 0) {
  let lo = 0, hi = 2.97;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (volumeBelow(lipLevel(mid) + head, mid) > units * UNIT) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
/** Left and right end of the level `height`, and how deep the surface is there, toward the player. */
export function surface(height, tilt) {
  let left = Infinity, right = -Infinity;
  for (let i = 0; i < INSIDE.length; i++) {
    const a = rotate(INSIDE[i], tilt), b = rotate(INSIDE[(i + 1) % INSIDE.length], tilt);
    if (a[1] >= height === b[1] >= height) continue;
    const x = a[0] + ((b[0] - a[0]) * (height - a[1])) / (b[1] - a[1]);
    left = Math.min(left, x); right = Math.max(right, x);
  }
  if (left > right) return null;
  const [x, y] = rotate([(left + right) / 2, height], -tilt), r = innerRadius(y);
  return {left, right, deep: Math.sqrt(Math.max(0, r * r - x * x))};
}

// --- The pouring bottle ---
/** Room a pour needs over the mouths of the top row. */
export const HEADROOM = 68;
const CLEARANCE = 20, THROW = 10, LEAST = (70 * Math.PI) / 180, MOST = (101 * Math.PI) / 180;
function pourTilt(units, below, head) {
  let tilt = spillTilt(units, head);
  if (head > 0 && below > 0) tilt = Math.min(tilt, spillTilt(below));
  return clamp(tilt, LEAST, MOST);
}
/**
 * Where the pouring bottle is: one movement, as a hand makes it. It is already travelling before
 * it has finished rising and already leaning before it has arrived. `way` is 0 at rest, 1 pouring.
 */
export function pourPose(way, rest, target, {units, below, head, side, lift = 0, lean = 0}) {
  const p = clamp(way, 0, 1), full = side * pourTilt(units, below, head), turn = ease((p - 0.2) / 0.8);
  const tilt = full * turn + lean * (1 - turn), lip = rotate([side * 13, HEIGHT], full), middle = [0, HEIGHT / 2];
  const end = [target[0] - side * THROW - lip[0], target[1] + HEIGHT + CLEARANCE - lip[1]];
  const to = rotate(middle, full), now = rotate(middle, tilt);
  const x = mix(rest[0], end[0] + to[0], ease((p - 0.08) / 0.92)) - now[0];
  const y = mix(rest[1] + lift + middle[1], end[1] + to[1], ease(p / 0.85)) - now[1];
  return {foot: [x, y], tilt};
}
/** How far a pour has come after `t` ms: the parts overlap, as in a real one. */
export function pourClock(t, {lift, align, pour, settle}) {
  const start = lift + align, total = start + pour + settle, spillTime = pour * 0.85, fallTime = pour * 0.24, since = t - start, back = start + pour * 0.9;
  return {
    start, total, since, spillTime, fallTime,
    left: ease(since / spillTime), landed: ease((since - fallTime) / spillTime),
    way: t < back ? clamp(t / (start * 1.1), 0, 1) : clamp((total - t) / (total - back), 0, 1),
    flow(ago = 0) { const u = clamp((since - ago) / spillTime, 0, 1); return 4 * u * (1 - u); },
    streaming: since > 0 && since < spillTime + fallTime,
  };
}

// --- The stream between two bottles ---
export const depthOf = (flow) => 4.6 * flow * (2 - flow);
const chord = (d) => { const up = Math.max(MOUTH_R - d, 0); return Math.sqrt(MOUTH_R * MOUTH_R - up * up); };
const cap = (d) => { const x = 1 - clamp(d, 0, 1); return Math.sqrt(Math.max(1 - x * x, 0)); };
/** The stream's two edges, from the lip to where it lands: it leaves level, falls in a curve and thins. */
export function stream(pose, clock, side, targetFoot, level) {
  const front = Math.min(clock.since / clock.fallTime, 1), back = Math.max((clock.since - clock.spillTime) / clock.fallTime, 0);
  if (front <= back) return null;
  const depth = depthOf(clock.flow()), turned = rotate([side * MOUTH_R, INNER_TOP], pose.tilt);
  const start = [pose.foot[0] + turned[0], pose.foot[1] + turned[1] + depth / 2], height = Math.max(start[1] - level, 1);
  const push = clamp(-Math.cos(pose.tilt), 0, 1) * 0.6, down = clamp((start[1] - targetFoot[1] - HEIGHT) / height, 0.05, 1);
  const time = (Math.sqrt(push * push + 4 * (1 - push) * down) - push) / (2 * (1 - push)), reach = side * Math.min(Math.max(side * (targetFoot[0] - start[0]), 3) / time, 21);
  const left = [], right = [], landed = clock.since >= clock.fallTime;
  for (let i = 0; i <= 22; i++) {
    const t = mix(back, front, i / 22), v = [reach, -height * (push + 2 * (1 - push) * t)], speed = Math.hypot(...v);
    const x = start[0] + reach * t, y = start[1] - height * (push * t + (1 - push) * t * t), gone = Math.hypot(x - start[0], y - start[1]);
    const flow = Math.max(clock.flow(t * clock.fallTime), landed ? 0.12 : 0.25);
    let thick = mix(back > 0 ? 0 : chord(depth) * 0.42, 3.6 * Math.sqrt(flow) * (1 + 6 * t * t) ** -0.25, ease(gone / 14));
    if (landed) thick *= 1 + 0.9 * Math.max(1 - ((front - t) * speed) / 5, 0) ** 3; else thick *= cap(((front - t) * speed) / 4.5);
    if (back > 0) thick *= cap(((t - back) * speed) / 3);
    const n = [-v[1] / speed, v[0] / speed];
    left.push([x + n[0] * thick, y + n[1] * thick]);
    right.unshift([x - n[0] * thick, y - n[1] * thick]);
  }
  return {edge: [...left, ...right], landsAt: landed ? start[0] + reach : null};
}
/** Height of the upright level that `units` reach. */
const UPRIGHT = Array.from({length: CAPACITY * 8 + 1}, (_, i) => levelFor(i / 8, 0));
export const uprightLevel = (units) => { const u = clamp(units, 0, CAPACITY) * 8, i = Math.min(Math.floor(u), CAPACITY * 8 - 1); return mix(i ? UPRIGHT[i] : FLOOR, UPRIGHT[i + 1], u - i); };
