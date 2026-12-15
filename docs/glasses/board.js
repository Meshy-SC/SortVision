// The play board on a canvas: BoardView.kt's bottle, pour and cork, redrawn for an additive
// display. Black is unlit, so there is no field and no glass fill; liquids are brighter than on
// the other platforms, and each colour carries its own mark, cut out of the liquid.
import {CAPACITY, isHidden} from './rules.js';

// The bottle in its own points (TubeGeometry).
const W = 52, BODY = 150, NECK = 14, NECK_W = 22, CAP = 12, H = BODY + NECK + CAP;
const RIM = (NECK_W + 10) / 2, WALL = 2.5, INSET = WALL + 1.5, BOTTOM_R = 22;
const UNIT = (BODY - WALL * 2) / CAPACITY;
const SELECTION_LIFT = 20, CLEARANCE = 36, TILT = (95 * Math.PI) / 180;
const PER_ROW = 7, GAP = 10, ROW_GAP = 40, MAX_SCALE = 1.45;
/** Points above the top row that a tilted bottle needs (it may pass over the level's name). */
const HEADROOM = 92;
/** Pixels kept free at the sides and below, for the rim and the focus ring. */
const EDGE = 8;

export const LIFT = SELECTION_LIFT;
export const TIMING = {pour: {lift: 220, align: 280, pour: 450, settle: 320}, undo: {lift: 180, align: 220, pour: 350, settle: 250}};
const REDUCED = {lift: 0, align: 0, pour: 160, settle: 0};
const APPEAR = 450, RAISE = 220, CORK = 350;

/** In group order: the name read aloud, and the colour. */
export const COLOURS = [
  ['red', '#FF5347'], ['blue', '#4C9BFF'], ['yellow', '#FFD60A'], ['green', '#34D65C'],
  ['purple', '#C583FF'], ['orange', '#FF9A1F'], ['cyan', '#7FDBFF'], ['pink', '#FF74A8'],
  ['mint', '#3DEBCB'], ['indigo', '#8A86FF'], ['brown', '#CFA06B'], ['teal', '#2FB4C8'],
];

const polygon = (n, r, turn = -Math.PI / 2, inner = 0) => {
  const p = new Path2D();
  const steps = inner ? n * 2 : n;
  for (let i = 0; i < steps; i++) {
    const a = turn + (i * 2 * Math.PI) / steps, k = inner && i % 2 ? inner : r;
    p[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k);
  }
  p.closePath();
  return p;
};
/** One mark per colour, about 14 points across, centred on 0,0. */
const MARKS = [
  new Path2D('M-6.5 0A6.5 6.5 0 1 1 6.5 0A6.5 6.5 0 1 1-6.5 0Z'),            // red: disc
  polygon(3, 8),                                                              // blue: triangle
  polygon(5, 8.5, -Math.PI / 2, 3.6),                                         // yellow: star
  new Path2D('M-5.8-5.8H5.8V5.8H-5.8Z'),                                      // green: square
  polygon(4, 8),                                                              // purple: diamond
  new Path2D('M-2.4-7H2.4V-2.4H7V2.4H2.4V7H-2.4V2.4H-7V-2.4H-2.4Z'),          // orange: plus
  new Path2D('M-7 0A7 7 0 1 1 7 0A7 7 0 1 1-7 0ZM3.6 0A3.6 3.6 0 1 0-3.6 0A3.6 3.6 0 1 0 3.6 0Z'), // cyan: ring
  new Path2D('M0 7C-11-1-6.5-8 0-3.4C6.5-8 11-1 0 7Z'),                       // pink: heart
  polygon(3, 8, Math.PI / 2),                                                 // mint: triangle down
  new Path2D('M-7-4.2L-4.2-7L0-2.8L4.2-7L7-4.2L2.8 0L7 4.2L4.2 7L0 2.8L-4.2 7L-7 4.2L-2.8 0Z'),    // indigo: cross
  new Path2D('M-7-5.5H7V-1.5H-7ZM-7 1.5H7V5.5H-7Z'),                          // brown: two bars
  new Path2D('M3.5-7A7.2 7.2 0 1 0 3.5 7A8.4 8.4 0 0 1 3.5-7Z'),              // teal: crescent
];

const BOTTLE = (() => {
  const p = new Path2D(), c = W / 2, body = NECK + CAP, r = BOTTOM_R, cr = 5, n = NECK_W / 2;
  p.moveTo(c - RIM, CAP);
  p.lineTo(c - RIM, cr);
  p.arcTo(c - RIM, 0, c - RIM + cr, 0, cr);
  p.lineTo(c + RIM - cr, 0);
  p.arcTo(c + RIM, 0, c + RIM, cr, cr);
  p.lineTo(c + RIM, CAP);
  p.moveTo(c + n, CAP);
  p.bezierCurveTo(c + n + 4, body - 2, W, body + 4, W, body + 18);
  p.lineTo(W, H - r);
  p.arcTo(W, H, W - r, H, r);
  p.lineTo(r, H);
  p.arcTo(0, H, 0, H - r, r);
  p.lineTo(0, body + 18);
  p.bezierCurveTo(0, body + 4, c - n - 4, body - 2, c - n, CAP);
  return p;
})();
const LIQUID = {x: INSET, y: H - BODY + INSET, w: W - INSET * 2, h: BODY - INSET * 2};
const CLIP = new Path2D();
CLIP.roundRect(LIQUID.x, LIQUID.y, LIQUID.w, LIQUID.h, [2, 2, BOTTOM_R - INSET, BOTTOM_R - INSET]);

const ease = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const pop = (t) => { const c = Math.min(1, Math.max(0, t)) - 1; return 1 + 2.4 * c ** 3 + 1.4 * c * c; };

// Level surfaces in a tilted bottle (BoardView.levelBands).
const depth = (p, d) => p[0] * d[0] + p[1] * d[1];
function clip(points, down, at, below) {
  const side = (p) => (below ? depth(p, down) - at : at - depth(p, down));
  return points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length], sa = side(a), sb = side(b), out = sa >= 0 ? [a] : [];
    if (sa >= 0 !== sb >= 0) { const t = sa / (sa - sb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    return out;
  });
}
const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
export function levelBands(volumes, tilt, rect = LIQUID) {
  const down = [Math.sin(tilt), Math.cos(tilt)];
  const corners = [[rect.x, rect.y], [rect.x + rect.w, rect.y], [rect.x + rect.w, rect.y + rect.h], [rect.x, rect.y + rect.h]];
  const depths = corners.map((c) => depth(c, down));
  let lower = Math.max(...depths) + 1, filled = 0;
  return volumes.map((v) => {
    filled = Math.min(filled + Math.max(v, 0) * rect.w * UNIT, rect.w * rect.h);
    let lo = Math.min(...depths), hi = Math.max(...depths);
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (area(clip(corners, down, mid, true)) > filled) lo = mid; else hi = mid; }
    const at = (lo + hi) / 2, band = clip(clip(corners, down, at, true), down, lower, false);
    lower = at;
    return band;
  });
}
const trace = (points) => { const p = new Path2D(); points.forEach(([x, y], i) => p[i ? 'lineTo' : 'moveTo'](x, y)); p.closePath(); return p; };

/** Where the tubes stand in a w x h area: one row, or two above seven, sitting low so a pour has room. */
export function layout(count, w, h) {
  const rows = count > PER_ROW ? 2 : 1, perRow = Math.ceil(count / rows);
  const wide = perRow * W + (perRow - 1) * GAP, tall = rows * H + (rows - 1) * ROW_GAP;
  const scale = Math.min((w - EDGE * 2) / wide, (h - EDGE) / (tall + HEADROOM), MAX_SCALE);
  const spare = h - EDGE - (tall + HEADROOM) * scale;
  const slots = Array.from({length: count}, (_, i) => {
    const row = Math.floor(i / perRow), n = row === rows - 1 ? count - perRow * row : perRow;
    const left = (w - (n * W + (n - 1) * GAP) * scale) / 2;
    return {x: left + (i - row * perRow) * (W + GAP) * scale, y: spare / 2 + (HEADROOM + row * (H + ROW_GAP)) * scale, w: W * scale, h: H * scale};
  });
  return {scale, slots};
}

const still = matchMedia('(prefers-reduced-motion: reduce)');

export class Board {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = null;
    this.animation = null;
    this.raised = new Map();
    this.corked = new Map();
    this.frame = 0;
    document.fonts?.ready.then(() => this.wake());
  }

  show(game) {
    this.cancel();
    this.game = game;
    this.raised.clear();
    this.corked.clear();
    this.shownAt = performance.now();
    this.measure();
  }

  /** Takes the canvas's size from the page. Returns the slots, for the buttons over the tubes. */
  measure() {
    const {clientWidth: w, clientHeight: h} = this.canvas, dpr = devicePixelRatio || 1;
    if (!this.game || !w || !h) return [];
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.dpr = dpr;
    Object.assign(this, layout(this.game.tubes.length, w, h));
    this.wake();
    return this.slots;
  }

  /** Plays a pour. `onFlow` fires as the liquid starts, `onDone` once the bottle is back. */
  pour(pour, kind, onFlow, onDone) {
    const timing = still.matches ? REDUCED : TIMING[kind];
    this.animation = {pour, timing, start: performance.now(), onFlow, onDone};
    this.raised.delete(pour.from);
    this.wake();
  }

  cancel() {
    this.animation = null;
  }

  /** Draws until nothing moves, then stops: an idle board costs no battery. */
  wake() {
    this.until = performance.now() + 500;
    this.frame ||= requestAnimationFrame(this.tick);
  }

  tick = () => {
    this.frame = 0;
    if (!this.game || !this.slots) return;
    const now = performance.now(), a = this.animation;
    if (a) {
      const t = now - a.start, flowAt = a.timing.lift + a.timing.align;
      if (t >= flowAt && a.onFlow) { a.onFlow(); a.onFlow = null; }
      if (t >= flowAt + a.timing.pour + a.timing.settle) { this.animation = null; this.wake(); a.onDone(); }
    }
    this.draw(now);
    if (this.animation || now < this.until) this.frame ||= requestAnimationFrame(this.tick);
  };

  /** The moving bottle: tilt, offset, and how much has flowed. */
  pose(now) {
    const {pour, timing: t, start} = this.animation, k = this.scale;
    const s = this.slots[pour.from], d = this.slots[pour.to], e = now - start;
    const sign = d.x >= s.x ? 1 : -1, tilt = sign * TILT, lip = -(H / 2 - CAP / 2) * k, ox = sign * RIM * k;
    const x = d.x - s.x - (ox * Math.cos(tilt) - lip * Math.sin(tilt));
    const y = d.y + lip - CLEARANCE * k - s.y - (ox * Math.sin(tilt) + lip * Math.cos(tilt));
    const lift = -SELECTION_LIFT * k, flowAt = t.lift + t.align;
    if (still.matches) return {tilt: 0, x: 0, y: lift, flow: ease(e / t.pour), streaming: false};
    if (e < t.lift) return {tilt: 0, x: 0, y: lift, flow: 0};
    if (e < flowAt) { const p = ease((e - t.lift) / t.align); return {tilt: tilt * p, x: x * p, y: lift + (y - lift) * p, flow: 0}; }
    if (e < flowAt + t.pour) return {tilt, x, y, flow: ease((e - flowAt) / t.pour), streaming: true};
    const back = 1 - ease((e - flowAt - t.pour) / t.settle);
    return {tilt: tilt * back, x: x * back, y: y * back, flow: 1};
  }

  raise(i, now) {
    const want = this.game.selected === i ? 1 : 0, r = this.raised.get(i) ?? {from: 0, to: 0, at: -1e9};
    const value = r.from + (r.to - r.from) * ease((now - r.at) / (still.matches ? 1 : RAISE));
    if (r.to !== want) { this.raised.set(i, {from: value, to: want, at: now}); this.wake(); }
    return value;
  }

  draw(now) {
    const {ctx, scale: k, animation: a} = this, pose = a && this.pose(now);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const appear = still.matches ? 1 : ease((now - this.shownAt) / APPEAR);
    ctx.globalAlpha = appear;
    const tubes = a ? a.pour.before : this.game.tubes;
    const one = (i) => {
      const slot = this.slots[i], moving = a?.pour.from === i, tube = tubes[i];
      const segments = tube.segments.map((s) => ({...s}));
      let stream = null;
      if (moving) segments.at(-1).volume -= a.pour.amount * pose.flow;
      if (a?.pour.to === i) {
        const landing = segments.at(-1);
        if (landing?.group === a.pour.group) landing.volume += a.pour.amount * pose.flow;
        else segments.push({group: a.pour.group, volume: a.pour.amount * pose.flow});
        if (pose.streaming) stream = {group: a.pour.group, progress: pose.flow};
      }
      ctx.save();
      const lift = a ? 0 : this.raise(i, now) * SELECTION_LIFT * k;
      ctx.translate(slot.x + slot.w / 2 + (moving ? pose.x : 0), slot.y + slot.h / 2 - lift + (moving ? pose.y : 0) + (1 - appear) * 14);
      if (moving) ctx.rotate(pose.tilt);
      ctx.scale(k, k);
      ctx.translate(-W / 2, -H / 2);
      this.tube({segments, hidden: tube.hidden}, {
        now, index: i, tilt: moving ? pose.tilt : 0, stream, lit: moving || this.game.selected === i, settled: !(a && (moving || a.pour.to === i)),
      });
      ctx.restore();
    };
    this.slots.forEach((_, i) => { if (a?.pour.from !== i) one(i); });
    if (a) one(a.pour.from);
    ctx.globalAlpha = 1;
  }

  tube(tube, {now, index, tilt, stream, lit, settled}) {
    const {ctx} = this;
    let surface = H - INSET;
    // A moving bottle passes in front of others: unlit inside, so they don't show through.
    if (tilt) { ctx.fillStyle = '#000'; ctx.fill(BOTTLE); ctx.fillRect(0, NECK + CAP + 18, W, BODY - 40); }
    ctx.save();
    ctx.clip(CLIP);
    if (Math.abs(tilt) > 0.001) this.tilted(tube, tilt);
    else {
      tube.segments.forEach((s, i) => {
        const h = UNIT * Math.max(0, s.volume);
        this.layer(tube, i, surface - h, h);
        surface -= h;
      });
    }
    ctx.restore();
    if (stream) this.stream(stream, surface);

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const rim = ctx.createLinearGradient(0, 0, 0, H);
    rim.addColorStop(0, lit ? '#FFFFFF' : '#A9D4FA');
    rim.addColorStop(1, lit ? '#FFE9B8' : '#5E9FDC');
    ctx.strokeStyle = rim;
    ctx.lineWidth = lit ? WALL * 1.5 : WALL;
    ctx.stroke(BOTTLE);
    ctx.strokeStyle = 'rgb(255 255 255 / .5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(8.5, NECK + CAP + 24);
    ctx.lineTo(8.5, H - 34);
    ctx.globalAlpha *= 0.5;
    ctx.stroke();
    ctx.globalAlpha *= 2;

    const done = settled && tube.segments.length === 1 && tube.segments[0].volume >= CAPACITY;
    if (!done) { if (settled) this.corked.delete(index); return; }
    if (!this.corked.has(index)) { this.corked.set(index, now - this.shownAt < 60 ? -1e9 : now); this.wake(); }
    this.cork(still.matches ? 1 : pop((now - this.corked.get(index)) / CORK));
  }

  /** One upright run of a colour, `h` points high from `y`. */
  layer(tube, i, y, h) {
    const {ctx} = this, s = tube.segments[i], secret = isHidden(tube, i), units = Math.max(1, Math.round(s.volume));
    if (h <= 0) return;
    if (!secret) {
      ctx.fillStyle = COLOURS[s.group][1];
      ctx.fillRect(LIQUID.x, y, LIQUID.w, h);
      ctx.fillStyle = 'rgb(255 255 255 / .35)';
      ctx.fillRect(LIQUID.x, y, LIQUID.w, 2.5);
    }
    // Unlit seam between two runs.
    ctx.fillStyle = '#000';
    if (i > 0) ctx.fillRect(LIQUID.x, y + h - 1, LIQUID.w, 1.5);
    if (h < UNIT * 0.6) return;
    for (let u = 0; u < units; u++) this.mark(s.group, secret, W / 2, y + h - UNIT * (u + 0.5));
  }

  mark(group, secret, x, y, turn = 0) {
    const {ctx} = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    if (secret) {
      ctx.fillStyle = '#B9B2DD';
      ctx.font = "24px 'Lilita One', sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 1);
    } else {
      ctx.fillStyle = '#000';
      ctx.fill(MARKS[group], 'evenodd');
    }
    ctx.restore();
  }

  tilted(tube, tilt) {
    const {ctx} = this;
    levelBands(tube.segments.map((s) => s.volume), tilt).forEach((band, i) => {
      if (band.length < 3) return;
      const secret = isHidden(tube, i), path = trace(band);
      if (!secret) { ctx.fillStyle = COLOURS[tube.segments[i].group][1]; ctx.fill(path); }
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      ctx.stroke(path);
      // Lying down, the runs are thin sheets: the marks come back with the bottle.
      if (Math.abs(tilt) > 0.6 || tube.segments[i].volume < 0.6) return;
      const mid = band.reduce((m, p) => [m[0] + p[0] / band.length, m[1] + p[1] / band.length], [0, 0]);
      this.mark(tube.segments[i].group, secret, mid[0], mid[1], -tilt);
    });
  }

  stream({group, progress}, surface) {
    const {ctx} = this, x = W / 2, y = CAP / 2 + 3 - CLEARANCE, w = 6, reach = Math.min(1, Math.max(0.2, progress / 0.15));
    ctx.fillStyle = COLOURS[group][1];
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y, w, (surface - y) * reach, w / 2);
    ctx.fill();
    if (reach < 1) return;
    ctx.beginPath();
    ctx.ellipse(x, surface, w * 1.6, w * 0.6, 0, 0, 2 * Math.PI);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const t = (progress * 9 + i / 5) % 1, side = i % 2 ? -1 : 1;
      ctx.beginPath();
      ctx.arc(x + side * t * w * (1.4 + i * 0.3), surface - Math.sin(t * Math.PI) * w * 2.2, w * 0.25 * (1 - t * 0.6), 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  cork(size) {
    const {ctx} = this;
    ctx.save();
    ctx.translate(W / 2, CAP + NECK);
    ctx.scale(size, size);
    ctx.translate(-W / 2, -CAP - NECK);
    ctx.fillStyle = '#C98A4B';
    ctx.beginPath();
    ctx.roundRect(W / 2 - 9, 4, 18, CAP + NECK - 4, 3);
    ctx.fill();
    ctx.fillStyle = '#FFD86B';
    ctx.beginPath();
    ctx.roundRect(W / 2 - RIM - 2, -7, RIM * 2 + 4, 12, 4);
    ctx.fill();
    ctx.restore();
  }
}

/** "Tube 2: 1 blue, 2 red, mystery" from the top down, as a player pours. */
export function describeTube(tube, i, selected) {
  const layers = tube.segments.map((s, k) => `${s.volume} ${isHidden(tube, k) ? 'mystery' : COLOURS[s.group][0]}`).reverse();
  return `Tube ${i + 1}: ${layers.join(', ') || 'empty'}${selected ? ', picked up' : ''}`;
}
