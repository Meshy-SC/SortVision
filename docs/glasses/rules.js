// The board and its rules: SortGame.kt (itself Swift's GameEngine), line by line.
// tests/parity.test.mjs holds it to the Swift engine on all 1,000 levels.

export const CAPACITY = 4;

const total = (tube) => tube.segments.reduce((n, s) => n + s.volume, 0);
const top = (tube) => tube.segments.at(-1);
export const isFull = (tube) => total(tube) >= CAPACITY;
export const isEmpty = (tube) => tube.segments.length === 0;
/** One of the bottom `hidden` segments, never the top one. */
export const isHidden = (tube, i) => i < tube.hidden && i < tube.segments.length - 1;

function makeTube({values, hidden = 0}) {
  const segments = [];
  for (const group of values) {
    const last = segments.at(-1);
    if (last?.group === group) last.volume += 1;
    else segments.push({group, volume: 1});
  }
  return {segments, hidden};
}

/** The hidden count can't exceed the segments under the top one. */
const revealed = (segments, hidden) => ({segments, hidden: Math.min(hidden, Math.max(0, segments.length - 1))});

const NOTHING = Object.freeze({cues: [], pour: null});

export class SortGame {
  constructor(level) {
    this.level = level;
    this.restart();
  }

  restart() {
    this.tubes = this.level.tubes.map(makeTube);
    this.selected = -1;
    this.moves = 0;
    this.isOver = false;
    this.history = [];
  }

  get canUndo() {
    return this.history.length > 0 && !this.isOver;
  }

  /** Select, deselect, pour or refuse. Returns the sounds and the pour to animate, if any. */
  tap(index) {
    const tube = this.tubes[index];
    if (this.isOver || !tube) return NOTHING;
    const from = this.selected;
    if (from >= 0 && from !== index) {
      const canPour = isEmpty(tube) || (top(this.tubes[from])?.group === top(tube).group && !isFull(tube));
      if (canPour) return this.pour(from, index);
      // Refused: the selection moves to the tube that refused.
      this.selected = isEmpty(tube) ? -1 : index;
      return {cues: isEmpty(tube) ? ['error'] : ['error', 'select'], pour: null};
    }
    if (isEmpty(tube)) return NOTHING;
    this.selected = from === index ? -1 : index;
    return {cues: [this.selected === index ? 'select' : 'push'], pour: null};
  }

  /** Puts the raised tube down. */
  background() {
    if (this.isOver || this.selected < 0) return NOTHING;
    this.selected = -1;
    return {cues: ['push'], pour: null};
  }

  pour(from, to) {
    const source = this.tubes[from];
    const target = this.tubes[to];
    if (this.isOver || !source || !target || from === to) return NOTHING;
    const liquid = top(source);
    if (!liquid || isFull(target) || (!isEmpty(target) && top(target).group !== liquid.group)) return NOTHING;

    this.selected = -1;
    this.moves += 1;
    const amount = Math.min(liquid.volume, CAPACITY - total(target));
    const before = this.tubes;
    this.history.push({tubes: before, from, to, amount, group: liquid.group});

    const next = [...before];
    const landing = top(target);
    next[to] = revealed(landing
      ? [...target.segments.slice(0, -1), {...landing, volume: landing.volume + amount}]
      : [{group: liquid.group, volume: amount}], target.hidden);
    const left = liquid.volume - amount;
    next[from] = revealed(left > 0
      ? [...source.segments.slice(0, -1), {...liquid, volume: left}]
      : source.segments.slice(0, -1), source.hidden);
    this.tubes = next;

    const cues = ['pour'];
    if (this.isSolved()) {
      this.isOver = true;
      cues.push('complete');
    }
    return {cues, pour: {from, to, group: liquid.group, amount, before}};
  }

  /** Every tube holds one colour and no colour is split. */
  isSolved() {
    if (!this.tubes.every((t) => t.segments.length <= 1)) return false;
    const groups = this.tubes.flatMap((t) => t.segments.map((s) => s.group));
    return new Set(groups).size === groups.length;
  }

  undo() {
    if (!this.canUndo) return NOTHING;
    const last = this.history.pop();
    this.moves = Math.max(0, this.moves - 1);
    const before = this.tubes;
    this.tubes = last.tubes;
    if (this.selected === last.to) this.selected = -1;
    return {cues: ['undo', 'pour'], pour: {from: last.to, to: last.from, group: last.group, amount: last.amount, before}};
  }
}

/** 3 stars within par, 2 within one and a half times par, else 1 (Scoring.stars). */
export function starsFor(moves, par) {
  if (moves <= par) return 3;
  return moves <= Math.floor(par * 1.5) ? 2 : 1;
}
