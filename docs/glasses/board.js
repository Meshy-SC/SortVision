// The play board: every bottle of a level on one canvas, and everything that moves on it.
// Bottles at rest are drawn once and kept as pictures; frames run only while something moves.
import {MARGIN, COLOURS, drawBottle, isDone, shade} from './bottle.js';
import {HEADROOM, HEIGHT, R, clamp, depthOf, ease, levelFor, pourClock, pourPose, rotate, stream} from './liquid.js';

const W = R * 2, PER_ROW = 7, GAP = 12, ROW_GAP = 30, MAX_SCALE = 1.75;
/** Pixels kept free at the sides and below, for the glass's edge and the focus ring. */
const EDGE = 8;
export const LIFT = 18;
export const TIMING = {pour: {lift: 200, align: 260, pour: 500, settle: 340}, undo: {lift: 160, align: 210, pour: 380, settle: 280}};
const REDUCED = {lift: 0, align: 0, pour: 160, settle: 0};
const APPEAR = 320, STAGGER = 28, CORK = 420, SHAKE = 320, LEAN = 0.15;

/** Where the bottles stand in a w x h area: one row, or two above seven, sitting low so a pour has room. */
export function layout(count, w, h) {
  const rows = count > PER_ROW ? 2 : 1, perRow = Math.ceil(count / rows);
  const wide = perRow * W + (perRow - 1) * GAP, tall = rows * HEIGHT + (rows - 1) * ROW_GAP;
  const scale = Math.min((w - EDGE * 2) / wide, (h - EDGE) / (tall + HEADROOM), MAX_SCALE);
  const spare = (h - EDGE - (tall + HEADROOM) * scale) / 2;
  const slots = Array.from({length: count}, (_, i) => {
    const row = Math.floor(i / perRow), n = row === rows - 1 ? count - perRow * row : perRow;
    const left = (w - (n * W + (n - 1) * GAP) * scale) / 2;
    return {x: left + (i - row * perRow) * (W + GAP) * scale, y: spare + (HEADROOM + row * (HEIGHT + ROW_GAP)) * scale, w: W * scale, h: HEIGHT * scale};
  });
  return {scale, slots};
}

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** A spring: moves `s` toward `goal`; true while it still moves. */
function spring(s, goal, dt, stiff, damp) {
  for (let left = dt; left > 0; left -= 8) {
    const h = Math.min(left, 8) / 1000;
    s.v += ((goal - s.x) * stiff - s.v * damp) * h;
    s.x += s.v * h;
  }
  if (Math.abs(goal - s.x) < s.rest && Math.abs(s.v) < s.rest * 12) { s.x = goal; s.v = 0; return false; }
  return true;
}

export class Board {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = null;
    this.animation = null;
    this.bodies = [];
    this.frame = 0;
    this.focus = -1;
    document.fonts?.ready.then(() => { this.forget(); this.wake(); });
  }

  show(game, appear = true) {
    this.cancel();
    this.game = game;
    this.focus = -1;
    this.bodies = game.tubes.map((tube) => ({
      lift: {x: 0, v: 0, rest: 0.05}, lean: {x: 0, v: 0, rest: 0.002}, slosh: {x: 0, v: 0, rest: 0.003},
      shakeAt: -1e9, hopAt: Infinity, corkAt: isDone(tube) ? -1e9 : null, picture: null, key: '',
    }));
    this.shownAt = appear && !still.matches ? performance.now() : -1e9;
    this.measure();
  }

  /** Takes the canvas's size from the page. Returns the slots, for the buttons over the bottles. */
  measure() {
    const {clientWidth: w, clientHeight: h} = this.canvas, dpr = devicePixelRatio || 1;
    if (!this.game || !w || !h) return [];
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.dpr = dpr;
    this.wide = w;
    Object.assign(this, layout(this.game.tubes.length, w, h));
    this.forget();
    this.wake();
    return this.slots;
  }
  forget() { for (const b of this.bodies) b.key = ''; }

  /** The picked-up bottle leans toward the one in focus. */
  look(i) { this.focus = i; this.wake(); }
  /** A bottle that can't take the pour shakes its head. */
  refuse(i) { if (!still.matches) this.bodies[i].shakeAt = performance.now(); this.wake(); }
  /** A solved level: the bottles hop, one after the other. */
  cheer() { if (!still.matches) this.bodies.forEach((b, i) => { b.hopAt = performance.now() + 160 + i * 55; }); this.wake(); }

  /** Plays a pour. `onFlow` fires as the liquid starts, `onDone` once the bottle is back. */
  pour(pour, kind, onFlow, onDone) {
    const {from, to, before, amount} = pour, body = this.bodies[from], room = (HEIGHT + 14) * this.scale;
    const x = (i) => this.slots[i].x + this.slots[i].w / 2, natural = x(to) >= x(from) ? 1 : -1;
    // It leans on the side it comes from, unless the display ends there.
    const fits = (side) => (side > 0 ? x(to) >= room : this.wide - x(to) >= room);
    const side = fits(natural) ? natural : -natural;
    const units = before[from].segments.reduce((n, s) => n + s.volume, 0);
    this.animation = {pour, side, units, below: units - amount, timing: still.matches ? REDUCED : TIMING[kind], start: performance.now(), lift: body.lift.x, lean: body.lean.x, onFlow, onDone};
    this.wake();
  }
  cancel() { this.animation = null; }

  wake() { this.frame ||= requestAnimationFrame(this.tick); }

  tick = (now) => {
    this.frame = 0;
    if (!this.game || !this.slots) return;
    const dt = Math.min(this.last ? now - this.last : 16, 50), a = this.animation;
    if (a) {
      const t = now - a.start, clock = pourClock(t, a.timing);
      if (t >= clock.start && a.onFlow) { a.onFlow(); a.onFlow = null; }
      if (t >= clock.total) this.land();
    }
    const moving = this.move(now, dt);
    this.draw(now);
    this.last = moving || this.animation ? now : 0;
    if (moving || this.animation) this.wake();
  };
  land() {
    const {pour, side, onDone} = this.animation, body = this.bodies[pour.from];
    this.animation = null;
    body.lift.x = body.lift.v = body.lean.x = body.lean.v = 0;
    if (!still.matches) { body.slosh.v = -side * 1.5; this.bodies[pour.to].slosh.v = side * 0.7; }
    onDone();
  }

  /** Moves every bottle's springs on; true while anything still moves. */
  move(now, dt) {
    const held = this.game.selected, x = (i) => this.slots[i].x;
    let moving = now - this.shownAt < APPEAR + STAGGER * this.bodies.length;
    this.bodies.forEach((b, i) => {
      const goal = held === i ? LIFT : 0;
      const lean = held === i && this.focus >= 0 && this.focus !== i ? LEAN * Math.sign(x(this.focus) - x(i)) : 0;
      if (still.matches) { b.lift.x = goal; b.lean.x = b.slosh.x = 0; } else if (this.animation?.pour.from !== i) {
        if (now >= b.hopAt) { b.hopAt = Infinity; b.lift.v = 230; }
        const before = b.lean.v, up = spring(b.lift, goal, dt, 420, 27), turn = spring(b.lean, lean, dt, 190, 19);
        // The liquid is left behind by every push.
        b.slosh.v -= (b.lean.v - before) * 0.22;
        moving = spring(b.slosh, 0, dt, 260, 5.5) || up || turn || moving;
        if (b.lift.x < 0) { b.lift.x = 0; b.lift.v = 0; }
      }
      const done = isDone(this.game.tubes[i]) && this.animation?.pour.to !== i && this.animation?.pour.from !== i;
      if (!done) b.corkAt = null; else b.corkAt ??= still.matches ? -1e9 : now;
      if (now - b.shakeAt < SHAKE || (done && now - b.corkAt < CORK) || b.hopAt < Infinity) moving = true;
    });
    return moving;
  }

  draw(now) {
    const {ctx, dpr, animation: a} = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const tubes = a ? a.pour.before : this.game.tubes;
    // The one in the hand comes last, in front.
    const held = this.game.selected, rest = this.slots.map((_, i) => i).filter((i) => i !== held && a?.pour.from !== i && a?.pour.to !== i);
    for (const i of rest) this.resting(i, tubes[i], now);
    if (held >= 0 && !a) this.resting(held, tubes[held], now);
    if (a) this.pouring(now);
  }

  resting(i, tube, now) {
    const {ctx, scale: k} = this, slot = this.slots[i], b = this.bodies[i], shown = ease((now - this.shownAt - i * STAGGER) / APPEAR);
    if (shown <= 0) return;
    const shake = now - b.shakeAt, dx = shake < SHAKE ? Math.sin(shake / 24) * 5 * (1 - shake / SHAKE) : 0;
    const cork = b.corkAt === null ? null : clamp((now - b.corkAt) / CORK, 0, 1), look = {lit: this.game.selected === i, cork};
    ctx.save();
    ctx.globalAlpha = shown;
    ctx.translate(slot.x + slot.w / 2 + dx * k, slot.y + slot.h - (b.lift.x - (1 - shown) * 16) * k);
    if (b.lean.x || b.slosh.x || (cork !== null && cork < 1)) {
      ctx.scale(k, k);
      // Held at its middle, as in a hand.
      const [mx, my] = rotate([0, HEIGHT / 2], b.lean.x);
      ctx.translate(-mx, my - HEIGHT / 2);
      drawBottle(ctx, tube, {...look, tilt: b.lean.x, slosh: b.slosh.x, solid: b.lean.x !== 0});
    } else ctx.drawImage(this.picture(b, tube, look), -(R + MARGIN.side) * k, -(HEIGHT + MARGIN.top) * k, (W + MARGIN.side * 2) * k, (HEIGHT + MARGIN.top + MARGIN.foot) * k);
    ctx.restore();
  }
  /** A bottle at rest, drawn once for as long as it stays the same. */
  picture(b, tube, look) {
    const key = JSON.stringify([tube, look]);
    if (b.key !== key) {
      const k = this.scale * this.dpr;
      b.picture ??= document.createElement('canvas');
      b.picture.width = Math.ceil((W + MARGIN.side * 2) * k);
      b.picture.height = Math.ceil((HEIGHT + MARGIN.top + MARGIN.foot) * k);
      const ctx = b.picture.getContext('2d');
      ctx.scale(k, k);
      ctx.translate(R + MARGIN.side, HEIGHT + MARGIN.top);
      drawBottle(ctx, tube, look);
      b.key = key;
    }
    return b.picture;
  }

  pouring(now) {
    const {ctx, scale: k} = this, {pour, side, units, below, timing, start, lift, lean} = this.animation;
    const clock = pourClock(now - start, timing), foot = (i) => [(this.slots[i].x + this.slots[i].w / 2) / k, -(this.slots[i].y + this.slots[i].h) / k];
    const source = foot(pour.from), target = foot(pour.to), head = depthOf(clock.flow()) * 0.8, left = still.matches ? ease((now - start) / timing.pour) : clock.left;
    const pose = still.matches ? {foot: [source[0], source[1] + LIFT], tilt: 0} : pourPose(clock.way, source, target, {units: units - pour.amount * left, below, head, side, lift, lean});
    const landed = still.matches ? left : clock.landed;

    const giving = {...pour.before[pour.from], segments: pour.before[pour.from].segments.map((s) => ({...s}))};
    giving.segments.at(-1).volume -= pour.amount * left;
    if (giving.segments.at(-1).volume < 0.02) giving.segments.pop();
    const taking = {...pour.before[pour.to], segments: pour.before[pour.to].segments.map((s) => ({...s}))}, top = taking.segments.at(-1);
    if (top?.group === pour.group) top.volume += pour.amount * landed; else taking.segments.push({group: pour.group, volume: pour.amount * landed});

    const filled = taking.segments.reduce((n, s) => n + s.volume, 0), level = target[1] + Math.max(levelFor(filled, 0), 7);
    const flow = !still.matches && clock.streaming ? stream(pose, clock, side, target, level) : null;
    ctx.save();
    ctx.scale(k, k);
    ctx.save();
    ctx.translate(target[0], -target[1]);
    drawBottle(ctx, taking, {
      ripple: flow?.landsAt != null ? {x: flow.landsAt - target[0], t: (now / 420) % 1} : null,
      between: flow && (() => { ctx.translate(-target[0], target[1]); this.stream(flow, pour.group); ctx.translate(target[0], -target[1]); }),
    });
    ctx.restore();
    ctx.translate(pose.foot[0], -pose.foot[1]);
    drawBottle(ctx, giving, {tilt: pose.tilt, lit: true, solid: true});
    ctx.restore();
  }
  stream({edge}, group) {
    const {ctx} = this, colour = COLOURS[group][1], trace = (points) => { ctx.beginPath(); points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, -y)); };
    trace(edge);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    // A thread of light down its middle.
    const half = edge.length / 2;
    trace(edge.slice(0, half).map((p, i) => { const q = edge[edge.length - 1 - i]; return [p[0] * 0.62 + q[0] * 0.38, p[1] * 0.62 + q[1] * 0.38]; }));
    ctx.strokeStyle = shade(colour, 0.6);
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
}
