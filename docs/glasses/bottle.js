// One glass bottle, drawn round: seen a little from above, with level liquid whatever its tilt.
// The display adds light, so black is unlit: glass is only its edges and reflections, and
// each colour has its own mark, cut out of the liquid.
import {CAPACITY, isHidden} from './rules.js';
import {uprightLevel, HEIGHT, INSIDE, LIP_R, MOUTH_R, NECK_TOP, OUTER, R, ease, levelFor, surface} from './liquid.js';

/** In group order: the name read aloud, and the colour. */
export const COLOURS = [
  ['red', '#FF5347'], ['blue', '#4C9BFF'], ['yellow', '#FFD60A'], ['green', '#34D65C'],
  ['purple', '#C583FF'], ['orange', '#FF9A1F'], ['cyan', '#7FDBFF'], ['pink', '#FF74A8'],
  ['mint', '#3DEBCB'], ['indigo', '#8A86FF'], ['brown', '#CFA06B'], ['teal', '#2FB4C8'],
];
const MYSTERY = '#2C2463', GLASS = '#A9D4FA';
/** How round it looks: height of an ellipse over its width. */
const VIEW = 0.17;

const polygon = (n, r, turn = -Math.PI / 2, inner = 0) => {
  const p = new Path2D(), steps = inner ? n * 2 : n;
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

/** Canvas y runs down, the bottle's up: every y is turned here. */
const outline = (points, close) => { const p = new Path2D(); points.forEach(([x, y], i) => p[i ? 'lineTo' : 'moveTo'](x, -y)); if (close) p.closePath(); return p; };
const CLIP = outline(INSIDE, true);
const SIDES = outline([...OUTER.toReversed(), ...OUTER.slice(1).map(([x, y]) => [-x, y])]);
const BODY = outline([...OUTER.toReversed(), ...OUTER.slice(1).map(([x, y]) => [-x, y]), [-LIP_R, NECK_TOP], [-LIP_R, HEIGHT], [LIP_R, HEIGHT], [LIP_R, NECK_TOP]], true);
const LIP = (() => { const p = new Path2D(); p.roundRect(-LIP_R, -HEIGHT + 1, LIP_R * 2, HEIGHT - NECK_TOP - 1, 4.5); return p; })();

export const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)));
  return `rgb(${c})`;
};
const across = (ctx, r, stops) => { const g = ctx.createLinearGradient(-r, 0, r, 0); stops.forEach(([at, colour]) => g.addColorStop(at, colour)); return g; };

/**
 * Draws a bottle whose foot is at 0,0, in points.
 *   tube     {segments: [{group, volume}], hidden}; `colour` overrides the group's
 *   tilt     the bottle's lean; `slosh` tips the liquid's surface against it
 *   ripple   0…1 while a stream lands, `at` its x
 *   cork     null, or 0…1 on its way in
 */
export function drawBottle(ctx, tube, {tilt = 0, slosh = 0, lit = false, solid = false, marks = true, cork = null, tint = GLASS, colour = null, ripple = null, between = null} = {}) {
  const {segments} = tube, lean = tilt + slosh, of = (s) => colour ?? COLOURS[s.group][1];
  const units = segments.reduce((n, s) => n + s.volume, 0);
  ctx.save();
  ctx.rotate(tilt);
  // In front of other bottles: unlit inside, so they don't shine through.
  if (solid) { ctx.fillStyle = 'rgb(0 0 0 / .88)'; ctx.fill(BODY); }

  if (units > 0.004) {
    ctx.save();
    ctx.clip(CLIP);
    ctx.rotate(-lean);
    // From the top colour down: each fills all below its own level, the next covers it.
    let sum = units, topLevel = 0, top = null;
    for (let i = segments.length - 1; i >= 0; i--) {
      const s = segments[i], level = levelFor(sum, lean), face = surface(level, lean), secret = isHidden(tube, i);
      if (i === segments.length - 1) {
        topLevel = level; top = face;
        const area = new Path2D();
        if (face) area.ellipse((face.left + face.right) / 2, -level, (face.right - face.left) / 2 + 1, Math.max(face.deep * VIEW, 0.3), 0, 0, 2 * Math.PI);
        area.rect(-HEIGHT, -level, HEIGHT * 2, HEIGHT * 2);
        ctx.clip(area);
      }
      ctx.fillStyle = secret ? MYSTERY : of(s);
      if (i === segments.length - 1) ctx.fillRect(-HEIGHT, -level - R, HEIGHT * 2, HEIGHT * 3);
      else if (face) {
        // The front half of the surface between two colours, with an unlit seam.
        const path = new Path2D(), x = (face.left + face.right) / 2, w = (face.right - face.left) / 2 + 1, d = face.deep * VIEW;
        path.moveTo(-HEIGHT, -level);
        path.lineTo(x - w, -level);
        path.ellipse(x, -level, w, Math.max(d, 0.3), 0, Math.PI, 0, true);
        path.lineTo(HEIGHT, -level);
        path.lineTo(HEIGHT, HEIGHT);
        path.lineTo(-HEIGHT, HEIGHT);
        path.closePath();
        // Between two "?" there is none: it would tell that they differ.
        if (!isHidden(tube, i + 1)) { ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.stroke(path); }
        ctx.fill(path);
      }
      sum -= s.volume;
    }
    // Round: dim at the edges, a soft light on the left.
    ctx.rotate(lean);
    ctx.fillStyle = across(ctx, 22.5, [[0, 'rgb(0 0 0 / .62)'], [0.16, 'rgb(0 0 0 / .16)'], [0.27, 'rgb(255 255 255 / .3)'], [0.42, 'rgb(255 255 255 / 0)'], [0.7, 'rgb(0 0 0 / .05)'], [1, 'rgb(0 0 0 / .6)']]);
    ctx.fillRect(-R, -HEIGHT, R * 2, HEIGHT);
    if (marks) drawMarks(ctx, tube, tilt);
    ctx.rotate(-lean);
    // The surface itself, lit from above.
    const last = segments.at(-1);
    if (top && last) {
      const x = (top.left + top.right) / 2, w = (top.right - top.left) / 2, d = Math.max(top.deep * VIEW, 0.3);
      ctx.fillStyle = shade(of(last), 0.5);
      ctx.beginPath();
      ctx.ellipse(x, -topLevel, w, d, 0, 0, 2 * Math.PI);
      ctx.fill();
      if (ripple) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 0.9;
        for (const k of [0, 0.5]) {
          const t = (ripple.t + k) % 1;
          ctx.globalAlpha *= 1 - t;
          ctx.beginPath();
          ctx.ellipse(ripple.x, -topLevel, 3 + t * 15, (3 + t * 15) * VIEW, 0, 0, 2 * Math.PI);
          ctx.stroke();
          ctx.globalAlpha /= 1 - t || 1;
        }
      }
    }
    ctx.restore();
  }
  // The stream falls inside, behind the front of the glass.
  if (between) { ctx.rotate(-tilt); between(); ctx.rotate(tilt); }
  if (cork !== null) plug(ctx, of(segments[0]), cork);
  glass(ctx, tint, lit);
  if (cork !== null) drawCap(ctx, of(segments[0]), cork);
  ctx.restore();
}

function drawMarks(ctx, tube, tilt) {
  const seen = 1 - Math.abs(tilt) / 0.6;
  if (seen <= 0) return;
  let base = 0;
  tube.segments.forEach((s, i) => {
    const secret = isHidden(tube, i);
    for (let u = 0; u < Math.ceil(s.volume); u++) {
      const there = ease((s.volume - u - 0.55) / 0.4);
      if (there <= 0) continue;
      ctx.save();
      ctx.globalAlpha *= seen * there;
      ctx.translate(0, -uprightLevel(base + u + 0.5) + 2);
      if (secret) {
        ctx.fillStyle = '#D9D2FF';
        ctx.font = "25px 'Lilita One', sans-serif";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', 0, 1);
      } else { ctx.fillStyle = '#000'; ctx.fill(MARKS[s.group], 'evenodd'); }
      ctx.restore();
    }
    base += s.volume;
  });
}

function glass(ctx, tint, lit) {
  const edge = lit ? '#FFFFFF' : tint;
  ctx.lineJoin = ctx.lineCap = 'round';
  // The thickness of the wall: a faint second edge inside the bright one.
  ctx.save();
  ctx.clip(BODY);
  ctx.strokeStyle = edge;
  ctx.globalAlpha *= lit ? 0.4 : 0.24;
  ctx.lineWidth = 9;
  ctx.stroke(SIDES);
  ctx.restore();
  ctx.strokeStyle = edge;
  ctx.lineWidth = lit ? 3 : 2.2;
  ctx.stroke(SIDES);
  // The lip: a thick ring, open at the top.
  ctx.fillStyle = across(ctx, LIP_R, [[0, edge], [0.22, 'rgb(255 255 255 / .2)'], [0.7, 'rgb(255 255 255 / .06)'], [1, edge]]);
  ctx.fill(LIP);
  ctx.lineWidth = lit ? 2.4 : 1.8;
  ctx.stroke(LIP);
  ctx.beginPath();
  ctx.ellipse(0, -HEIGHT + 3.4, MOUTH_R + 2, (MOUTH_R + 2) * VIEW, 0, 0, 2 * Math.PI);
  ctx.lineWidth = 1.1;
  ctx.stroke();
  // Reflections: a long one on the left, a short one on the shoulder, the thick foot.
  ctx.save();
  ctx.strokeStyle = '#fff';
  ctx.globalAlpha *= 0.6;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-17, -120);
  ctx.lineTo(-17, -46);
  ctx.moveTo(-15.5, -132);
  ctx.quadraticCurveTo(-14, -143, -8.5, -151);
  ctx.stroke();
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(18.5, -126);
  ctx.lineTo(18.5, -34);
  ctx.moveTo(-12, -4.2);
  ctx.quadraticCurveTo(0, -1.6, 12, -4.2);
  ctx.stroke();
  ctx.restore();
}

/** The cork comes down from above and settles in the neck. */
const drop = (t) => (t >= 1 ? 0 : t < 0.6 ? 34 * (1 - (t / 0.6) ** 2) : 3.5 * Math.sin(((t - 0.6) / 0.4) * Math.PI));
function plug(ctx, colour, t) {
  ctx.save();
  ctx.globalAlpha *= Math.min(1, t * 4);
  ctx.translate(0, -drop(t));
  ctx.fillStyle = across(ctx, MOUTH_R, [[0, shade(colour, -0.7)], [0.35, shade(colour, -0.3)], [1, shade(colour, -0.75)]]);
  ctx.beginPath();
  ctx.roundRect(-MOUTH_R, -HEIGHT, MOUTH_R * 2, 22, 3);
  ctx.fill();
  ctx.restore();
}
function drawCap(ctx, colour, t) {
  const r = LIP_R + 1.5, high = 11, y = -HEIGHT - drop(t);
  ctx.save();
  ctx.globalAlpha *= Math.min(1, t * 4);
  const side = new Path2D();
  side.moveTo(-r, y - high);
  side.lineTo(-r, y);
  side.ellipse(0, y, r, r * VIEW, 0, Math.PI, 0, true);
  side.lineTo(r, y - high);
  side.closePath();
  ctx.fillStyle = '#000';
  ctx.fill(side);
  ctx.fillStyle = across(ctx, r, [[0, shade(colour, -0.55)], [0.28, shade(colour, 0.35)], [0.5, colour], [1, shade(colour, -0.55)]]);
  ctx.fill(side);
  ctx.fillStyle = shade(colour, 0.45);
  ctx.beginPath();
  ctx.ellipse(0, y - high, r, r * VIEW, 0, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
}

/** How far a drawing reaches past the bottle: the cap above, the edge's width beside it. */
export const MARGIN = {side: 5, top: 20, foot: 5};
export const isDone = (tube) => tube.segments.length === 1 && tube.segments[0].volume >= CAPACITY;

/** "Bottle 2: 1 blue, 2 red, mystery" from the top down, as a player pours. */
export function describeTube(tube, i, selected) {
  const layers = tube.segments.map((s, k) => `${s.volume} ${isHidden(tube, k) ? 'mystery' : COLOURS[s.group][0]}`).reverse();
  return `Bottle ${i + 1}: ${layers.join(', ') || 'empty'}${isDone(tube) ? ', corked' : ''}${selected ? ', picked up' : ''}`;
}
