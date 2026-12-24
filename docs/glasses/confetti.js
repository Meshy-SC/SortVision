// Paper in the liquids' colours, in front of everything. The canvas takes no presses, and
// it stops drawing when the last piece has gone.
import {COLOURS} from './bottle.js';

const canvas = document.getElementById('confetti'), ctx = canvas.getContext('2d');
let pieces = [], frame = 0, last = 0;

export function confetti(count) {
  clearConfetti();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1, unit = Math.min(w, h) / 100;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const any = (a, b) => a + Math.random() * (b - a);
  pieces = Array.from({length: count}, (_, i) => ({
    x: any(0, w), y: any(-0.55, -0.03) * h, vx: any(-6, 6) * unit, vy: any(30, 52) * unit, turn: any(0, 6), spin: any(-5, 5), flip: any(0, 6), flips: any(5, 11),
    sway: any(0, 6), size: any(1.3, 2.3) * unit, colour: COLOURS[i % COLOURS.length][1], bottom: h + 4 * unit,
  }));
  last = 0;
  frame = requestAnimationFrame(draw);
}
export function clearConfetti() {
  cancelAnimationFrame(frame);
  frame = 0;
  pieces = [];
  ctx.save();
  ctx.resetTransform();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}
function draw(now) {
  const dt = Math.min(last ? (now - last) / 1000 : 0.016, 0.05);
  last = now;
  ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  pieces = pieces.filter((p) => p.y < p.bottom);
  for (const p of pieces) {
    p.y += p.vy * dt;
    p.sway += dt * 2.4;
    p.x += (p.vx + Math.sin(p.sway) * p.size * 5) * dt;
    p.turn += p.spin * dt;
    p.flip += p.flips * dt;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.turn);
    ctx.scale(1, Math.cos(p.flip));
    ctx.fillStyle = p.colour;
    ctx.fillRect(-p.size / 2, -p.size * 0.8, p.size, p.size * 1.6);
    ctx.restore();
  }
  frame = pieces.length ? requestAnimationFrame(draw) : 0;
}
