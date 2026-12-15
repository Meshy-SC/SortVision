// The glasses' browser moves focus with the arrow keys by itself. Desktop Chrome and the simulator
// may not, so when an arrow press left the focus where it was, move it to the nearest control in
// that direction. Nothing here cancels or repeats what the browser did.
const AXIS = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};

export function nearest(from, boxes, [dx, dy]) {
  const centre = (r) => [r.left + r.width / 2, r.top + r.height / 2], [x, y] = centre(from);
  let best = null, score = Infinity;
  for (const [item, box] of boxes) {
    const [bx, by] = centre(box), along = (bx - x) * dx + (by - y) * dy, across = Math.abs((bx - x) * dy) + Math.abs((by - y) * dx);
    // Sideways stays in the row; up and down may change column.
    if (along < 4 || (dx && across > Math.max(from.height, box.height) / 2)) continue;
    const s = along + across * 0.6;
    if (s < score) { score = s; best = item; }
  }
  return best;
}

addEventListener('keydown', (event) => {
  const axis = AXIS[event.key], was = document.activeElement;
  if (!axis || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  setTimeout(() => {
    if (document.activeElement !== was) return;
    const all = [...document.querySelectorAll('button:not(:disabled)')].filter((b) => b.checkVisibility() && !b.closest('[inert]'));
    if (!all.includes(was)) { all[0]?.focus(); return; }
    nearest(was.getBoundingClientRect(), all.filter((b) => b !== was).map((b) => [b, b.getBoundingClientRect()]), axis)?.focus();
  }, 0);
});
