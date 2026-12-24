import {play, unlock} from './audio.js';
import {Board, LIFT} from './board.js';
import {MARGIN, describeTube, drawBottle} from './bottle.js';
import {clearConfetti, confetti} from './confetti.js';
import './focus.js';
import {PER_WORLD, WORLDS, nameOf, parseLevel, slotOf, worldOf} from './levels.js';
import {HEIGHT} from './liquid.js';
import {CAPACITY, SortGame, starsFor} from './rules.js';

const $ = (id) => document.getElementById(id);
const SAVE = 'sortvision.glasses.save.v1';

const levels = await fetch('./levels.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((all) => all.map(parseLevel))
  .catch((error) => { $('loading').textContent = 'SortVision could not load. Check the connection and open it again.'; throw error; });
const exists = (n) => Number.isInteger(n) && n >= 1 && n <= levels.length;

// --- What is kept: best moves by level number, the last level and the sound switch, on the glasses only. ---
function load() {
  const clean = {best: {}, sound: true, last: 0};
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE));
    clean.sound = raw?.sound !== false;
    if (exists(raw?.last)) clean.last = raw.last;
    for (const [n, moves] of Object.entries(raw?.best ?? {})) if (exists(Number(n)) && Number.isInteger(moves) && moves > 0) clean.best[n] = moves;
  } catch { /* unreadable or blocked: start fresh */ }
  return clean;
}
function store() {
  try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch { /* full or blocked: play on */ }
}
const save = load();

const level = (n) => levels[n - 1];
const starsOf = (n) => (save.best[n] ? starsFor(save.best[n], level(n).par) : 0);
const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
const thousands = (n) => n.toLocaleString('en-US');
function tally(from, to) {
  let solved = 0, stars = 0;
  for (let n = from; n <= to; n++) if (save.best[n]) { solved++; stars += starsOf(n); }
  return {solved, stars};
}
const worldTally = (w) => tally(w * PER_WORLD + 1, (w + 1) * PER_WORLD);
/** The first unsolved level from `n` on, starting over at the end; `n` itself when all are solved. */
function unsolvedFrom(n) {
  for (let i = 0; i < levels.length; i++) { const m = ((n - 1 + i) % levels.length) + 1; if (!save.best[m]) return m; }
  return n;
}

const board = new Board($('canvas'));
let current = 0, game = null, busy = false, waiting = [], timers = [];
const later = (ms, run) => timers.push(setTimeout(run, ms));

// --- Screens. The system's Back walks the browser history: worlds, then a world's levels, then a level. ---
function screen(name) {
  document.body.dataset.screen = name;
  for (const s of document.querySelectorAll('[data-view]')) s.hidden = s.dataset.view !== name;
}
function route(state) {
  timers.forEach(clearTimeout);
  timers = [];
  waiting = [];
  board.cancel();
  clearConfetti();
  busy = false;
  const from = document.body.dataset.screen;
  if (state?.screen === 'play' && exists(state.number)) start(state.number);
  else if (state?.screen === 'levels' && WORLDS[state.world]) showLevels(state.world);
  else if (state?.screen === 'help') { screen('help'); $('help-close').focus(); }
  else showWorlds(from);
}
function go(state) { history.pushState(state, ''); route(state); }
function swap(state) { history.replaceState(state, ''); route(state); }
addEventListener('popstate', ({state}) => {
  // "Next level" may have walked into another world: Back then shows that one.
  if (state?.screen === 'levels' && document.body.dataset.screen === 'play' && state.world !== worldOf(current)) swap({screen: 'levels', world: worldOf(current)});
  else route(state);
});

// --- Worlds ---
let lastWorld = 0;
$('worlds').append(...WORLDS.map((world, w) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'world';
  b.dataset.world = w;
  b.innerHTML = `<canvas aria-hidden="true"></canvas><b style="color:${world.colour}">${world.name}</b>`;
  b.addEventListener('click', () => go({screen: 'levels', world: w}));
  b.addEventListener('focus', () => {
    const {solved, stars} = worldTally(w);
    lastWorld = w;
    $('world-info').textContent = `${world.name} · ${solved} of ${PER_WORLD} solved · ${stars} ★`;
  });
  return b;
}));
function showWorlds(from) {
  screen('worlds');
  const {solved, stars} = tally(1, levels.length), n = unsolvedFrom(save.last || 1);
  $('progress').textContent = `${thousands(solved)} of ${thousands(levels.length)} solved · ${thousands(stars)} ★`;
  $('play').textContent = `Play ${nameOf(n)}`;
  $('play').dataset.number = n;
  $('sound').textContent = save.sound ? 'Sound on' : 'Sound off';
  WORLDS.forEach((world, w) => {
    const {solved: done, stars: won} = worldTally(w);
    $('worlds').children[w].setAttribute('aria-label', `${world.name}: ${done} of ${PER_WORLD} levels solved, ${won} stars`);
  });
  drawWorlds();
  if (from === 'levels') $('worlds').children[lastWorld].focus();
  else if (from === 'help') $('help').focus();
  else $('play').focus();
  if (document.activeElement === $('play')) $('play').dispatchEvent(new Event('focus'));
}
$('play').addEventListener('focus', () => { $('world-info').textContent = save.last ? 'Go on where you stopped, or open a world.' : `10 worlds, ${thousands(levels.length)} levels. Open any of them.`; });
function drawWorlds() {
  const dpr = devicePixelRatio || 1;
  WORLDS.forEach((world, w) => {
    const canvas = $('worlds').children[w].firstChild, {clientWidth: cw, clientHeight: ch} = canvas, {solved} = worldTally(w);
    if (!cw || !ch) return;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    const ctx = canvas.getContext('2d'), k = (ch / (HEIGHT + MARGIN.top + MARGIN.foot)) * dpr;
    ctx.translate(canvas.width / 2, canvas.height - MARGIN.foot * k);
    ctx.scale(k, k);
    // A single solved level already shows.
    const volume = solved ? 0.25 + (solved / PER_WORLD) * (CAPACITY - 0.25) : 0;
    drawBottle(ctx, {segments: volume ? [{group: 0, volume}] : [], hidden: 0}, {colour: world.colour, tint: world.colour, marks: false, cork: solved === PER_WORLD ? 1 : null});
  });
}
new ResizeObserver(() => { if (document.body.dataset.screen === 'worlds') drawWorlds(); }).observe($('worlds'));
$('play').addEventListener('click', () => go({screen: 'play', number: Number($('play').dataset.number)}));
$('sound').addEventListener('click', () => {
  save.sound = !save.sound;
  store();
  $('sound').textContent = save.sound ? 'Sound on' : 'Sound off';
  play('select', save.sound);
});
for (const id of ['sound', 'help']) $(id).addEventListener('focus', () => { $('world-info').textContent = ''; });
$('help').addEventListener('click', () => go({screen: 'help'}));
$('help-close').addEventListener('click', () => history.back());

// --- A world's hundred levels: the tens down, the ones across. ---
function showLevels(w) {
  screen('levels');
  lastWorld = w;
  const {solved, stars} = worldTally(w), first = w * PER_WORLD + 1;
  $('world-title').textContent = WORLDS[w].name;
  $('world-progress').textContent = `${solved} of ${PER_WORLD} solved · ${stars} ★`;
  $('grid').style.setProperty('--world', WORLDS[w].colour);
  $('grid').replaceChildren(...Array.from({length: PER_WORLD}, (_, i) => {
    const n = first + i, b = document.createElement('button'), won = starsOf(n);
    b.type = 'button';
    b.className = 'level';
    b.dataset.number = n;
    if (won) b.dataset.stars = won;
    b.setAttribute('aria-label', `${nameOf(n)}, ${won ? `${won} of 3 stars` : 'not solved'}`);
    b.innerHTML = `<b>${i + 1}</b>${won ? `<i>${'<s></s>'.repeat(won)}</i>` : ''}`;
    b.addEventListener('click', () => go({screen: 'play', number: n, listed: true}));
    b.addEventListener('focus', () => { $('level-info').textContent = `${nameOf(n)} · par ${level(n).par}${won ? ` · best ${save.best[n]} · ${starText(won)}` : ''}`; });
    return b;
  }));
  const from = save.last && worldOf(save.last) === w ? save.last : first, next = unsolvedFrom(from);
  const target = worldOf(next) === w ? next : from;
  $('grid').children[slotOf(target) - 1].focus();
}

// --- Playing ---
function start(n) {
  current = n;
  if (save.last !== n) { save.last = n; store(); }
  game = new SortGame(level(n));
  screen('play');
  $('result').hidden = true;
  $('table').inert = false;
  $('title').textContent = nameOf(n);
  $('tubes').replaceChildren(...game.tubes.map((_, t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tube';
    b.addEventListener('click', () => act(() => game.tap(t), 'pour', t));
    b.addEventListener('focus', () => board.look(t));
    return b;
  }));
  board.show(game);
  place();
  refresh();
  $('tubes').firstChild.focus();
}
function place() {
  board.measure().forEach((s, i) => Object.assign($('tubes').children[i].style, {left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px`}));
}
new ResizeObserver(() => { if (game && !$('table').hidden) place(); }).observe($('canvas'));

function refresh() {
  const {par} = level(current), left = starsFor(Math.max(game.moves, 1), par);
  $('moves').innerHTML = `Moves ${game.moves} / ${par}<b>${starText(left)}</b>`;
  $('moves').setAttribute('aria-label', `${game.moves} moves, par ${par}, ${left} stars left`);
  enable($('undo'), game.canUndo);
  enable($('restart'), game.moves > 0);
  game.tubes.forEach((t, i) => {
    const b = $('tubes').children[i], raised = game.selected === i;
    b.setAttribute('aria-label', describeTube(t, i, raised));
    b.style.translate = raised ? `0 ${-LIFT * board.scale}px` : '';
  });
  const tip = tipFor(current);
  $('tip').hidden = !tip || busy;
  $('tip').textContent = tip;
}
/** Words only where something is new: the very first level, and the first one with "?". */
function tipFor(n) {
  if (game.isOver || save.best[n]) return '';
  if (n === 1) return game.selected >= 0 ? 'Now move to another bottle and select it to pour.' : game.moves ? 'Pour onto the same colour, or into an empty bottle.' : 'Select a bottle to pick it up.';
  if (n === 301 && !game.moves) return 'A ? shows its colour once the liquid above it is gone.';
  return '';
}
/** Out of the arrows' way when it does nothing, except while it holds the focus: disabling it would drop that. */
function enable(button, on) {
  button.setAttribute('aria-disabled', String(!on));
  button.disabled = !on && document.activeElement !== button;
}
for (const id of ['undo', 'restart']) {
  $(id).addEventListener('blur', () => { if (game) refresh(); });
  $(id).addEventListener('focus', () => board.look(-1));
}
$('to-levels').addEventListener('focus', () => board.look(-1));

/** Runs a move. Presses made while liquid moves wait for it: the next bottle and its target. */
function act(move, kind, pressed) {
  if (game.isOver) return;
  if (busy) { if (waiting.length < 2) waiting.push([move, kind, pressed]); return; }
  const playing = game, {cues, pour} = move();
  if (!pour) {
    cues.forEach((c) => play(c, save.sound));
    if (cues[0] === 'error') board.refuse(pressed);
    board.wake();
    refresh();
    return;
  }
  busy = true;
  cues.slice(0, cues.indexOf('pour')).forEach((c) => play(c, save.sound));
  refresh();
  board.pour(pour, kind, () => play('pour', save.sound), () => {
    if (playing !== game) return;
    busy = false;
    if (game.isOver) { solved(); return; }
    refresh();
    while (waiting.length && !busy) act(...waiting.shift());
  });
}
$('undo').addEventListener('click', () => { if (game.canUndo) act(() => game.undo(), 'undo'); });
$('restart').addEventListener('click', () => {
  if (game.isOver || !game.moves) return;
  play('undo', save.sound);
  waiting = [];
  busy = false;
  game.restart();
  board.show(game);
  refresh();
});
/** To the level list: back to it, or in its place when the level was opened from the worlds. */
function toLevels() {
  if (history.state?.listed) history.back(); else swap({screen: 'levels', world: worldOf(current)});
}
$('to-levels').addEventListener('click', toLevels);
$('result-levels').addEventListener('click', toLevels);

function solved() {
  const n = current, {par} = level(n), {moves} = game, stars = starsFor(moves, par), old = save.best[n], before = worldTally(worldOf(n)).solved;
  save.best[n] = Math.min(moves, old ?? Infinity);
  const next = n % levels.length + 1;
  if (n < levels.length) save.last = next;
  store();
  refresh();
  play('complete', save.sound);
  board.cheer();
  const world = !old && before === PER_WORLD - 1, all = world && Object.keys(save.best).length === levels.length;
  confetti(world ? 130 : 70);
  later(900, () => {
    $('result-title').textContent = all ? `All ${thousands(levels.length)} levels solved!` : world ? `${WORLDS[worldOf(n)].name} complete!` : 'Level complete!';
    $('result-stars').innerHTML = [0, 1, 2].map((i) => `<s style="--i:${i}"${i < stars ? ' class="won"' : ''}>★</s>`).join('');
    $('result-stars').setAttribute('aria-label', `${stars} of 3 stars`);
    $('result-text').textContent = `${moves} moves · par ${par}${old && moves < old ? ' · new best' : ''}`;
    $('next').hidden = n === levels.length;
    $('next').textContent = `Next: ${nameOf(next)}`;
    $('table').inert = true;
    $('result').hidden = false;
    ($('next').hidden ? $('again') : $('next')).focus();
    play('result', save.sound);
    for (let i = 0; i < stars; i++) later(120 + i * 180, () => play('star', save.sound));
  });
}
const again = (number) => swap({...history.state, number});
$('next').addEventListener('click', () => again(current + 1));
$('again').addEventListener('click', () => again(current));

addEventListener('keydown', unlock, {capture: true});
addEventListener('pointerdown', unlock, {capture: true});

$('loading').remove();
// A reload (the glasses' Restart) returns to the same screen, with the same way back.
if (!history.state) history.replaceState({screen: 'worlds'}, '');
route(history.state);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
