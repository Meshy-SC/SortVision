import {play, unlock} from './audio.js';
import {Board, LIFT, describeTube} from './board.js';
import './focus.js';
import {SortGame, starsFor} from './rules.js';

const $ = (id) => document.getElementById(id);
const SAVE = 'sortvision.glasses.save.v1';

// --- What is kept: stars, best moves and the sound switch, on the glasses only. ---
function load() {
  const clean = {best: {}, sound: true};
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE));
    clean.sound = raw?.sound !== false;
    for (const [n, moves] of Object.entries(raw?.best ?? {})) if (Number.isInteger(moves) && moves > 0) clean.best[n] = moves;
  } catch { /* unreadable or blocked: start fresh */ }
  return clean;
}
function store() {
  try { localStorage.setItem(SAVE, JSON.stringify(save)); } catch { /* full or blocked: play on */ }
}
const save = load();

const levels = await fetch('./levels.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .catch((error) => { $('loading').textContent = 'SortVision could not load. Check the connection and open it again.'; throw error; });
const starsOf = (level) => (save.best[level.number] ? starsFor(save.best[level.number], level.par) : 0);
/** Level 1 of every world is open; the others open once the one before is solved (Catalog.kt). */
const isOpen = (i) => levels[i].slot === 1 || Boolean(save.best[levels[i - 1].number]);
const nameOf = (level) => `${level.world} ${level.slot}`;
const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

const board = new Board($('canvas'));
let current = 0, game = null, busy = false, timer = 0;

// --- Screens. The system's Back walks the browser history: levels, then a level or the help. ---
function screen(name) {
  document.body.dataset.screen = name;
  for (const s of document.querySelectorAll('[data-view]')) s.hidden = s.dataset.view !== name;
}
function route(state) {
  clearTimeout(timer);
  board.cancel();
  busy = false;
  if (state?.screen === 'play' && levels[state.level] && isOpen(state.level)) start(state.level);
  else if (state?.screen === 'help') { screen('help'); $('help-close').focus(); }
  else showLevels();
}
function go(state) { history.pushState(state, ''); route(state); }
addEventListener('popstate', (event) => route(event.state));

// --- Levels ---
function showLevels() {
  screen('levels');
  const solved = levels.filter((l) => save.best[l.number]).length;
  $('progress').textContent = `${solved} of ${levels.length} solved · ${levels.reduce((n, l) => n + starsOf(l), 0)} ★`;
  $('grid').replaceChildren(...levels.map((level, i) => {
    const b = document.createElement('button'), stars = starsOf(level), open = isOpen(i);
    b.type = 'button';
    b.className = 'level';
    b.dataset.level = i;
    b.setAttribute('aria-disabled', String(!open));
    b.setAttribute('aria-label', open ? `${nameOf(level)}, ${stars} of 3 stars` : `${nameOf(level)}, locked. Solve ${nameOf(levels[i - 1])} first.`);
    b.innerHTML = `<b>${i < 10 ? nameOf(level) : level.world}</b><i>${open ? starText(stars) : 'locked'}</i>`;
    b.addEventListener('click', () => { if (open) go({screen: 'play', level: i}); else { play('error', save.sound); hint(); } });
    b.addEventListener('focus', hint);
    b.hint = hint;
    function hint() { $('level-name').textContent = open ? `${nameOf(level)} · par ${level.par}` : `Solve ${nameOf(levels[i - 1])} first`; }
    return b;
  }));
  $('sound').textContent = save.sound ? 'Sound on' : 'Sound off';
  const next = levels.findIndex((l, i) => isOpen(i) && !save.best[l.number]);
  const first = $('grid').children[document.body.dataset.last ?? (next < 0 ? 0 : next)];
  first.focus();
  first.hint();
}
$('sound').addEventListener('click', () => {
  save.sound = !save.sound;
  store();
  $('sound').textContent = save.sound ? 'Sound on' : 'Sound off';
  play('select', save.sound);
});
$('help').addEventListener('click', () => go({screen: 'help'}));
$('help-close').addEventListener('click', () => history.back());

// --- Playing ---
function start(i) {
  current = i;
  game = new SortGame(levels[i]);
  screen('play');
  $('result').hidden = true;
  $('table').inert = false;
  $('title').textContent = nameOf(levels[i]);
  $('tubes').replaceChildren(...game.tubes.map((_, t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tube';
    b.addEventListener('click', () => act(game.tap.bind(game, t), 'pour'));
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
  const {par} = levels[current], left = starsFor(Math.max(game.moves, 1), par);
  $('moves').textContent = `Moves ${game.moves} / ${par}`;
  $('moves').dataset.stars = left;
  $('moves').setAttribute('aria-label', `${game.moves} moves, par ${par}`);
  enable($('undo'), game.canUndo);
  enable($('restart'), game.moves > 0);
  game.tubes.forEach((t, i) => {
    const b = $('tubes').children[i], raised = game.selected === i;
    b.setAttribute('aria-label', describeTube(t, i, raised));
    b.style.translate = raised ? `0 ${-LIFT * board.scale}px` : '';
  });
}
/** Out of the arrows' way when it does nothing, except while it holds the focus: disabling it would drop that. */
function enable(button, on) {
  button.setAttribute('aria-disabled', String(!on));
  button.disabled = !on && document.activeElement !== button;
}
for (const id of ['undo', 'restart']) $(id).addEventListener('blur', () => { if (game) refresh(); });
/** Runs a move; presses wait while liquid moves. */
function act(move, kind) {
  if (busy || game.isOver) return;
  const playing = game, {cues, pour} = move();
  if (!pour) { cues.forEach((c) => play(c, save.sound)); board.wake(); refresh(); return; }
  busy = true;
  cues.slice(0, cues.indexOf('pour')).forEach((c) => play(c, save.sound));
  refresh();
  board.pour(pour, kind, () => play('pour', save.sound), () => {
    if (playing !== game) return;
    busy = false;
    if (game.isOver) solved();
  });
}
$('undo').addEventListener('click', () => { if (game.canUndo) act(() => game.undo(), 'undo'); });
$('restart').addEventListener('click', () => {
  if (busy || game.isOver || !game.moves) return;
  play('undo', save.sound);
  game.restart();
  board.show(game);
  refresh();
});
$('to-levels').addEventListener('click', () => history.back());

function solved() {
  const level = levels[current], {moves} = game, stars = starsFor(moves, level.par), old = save.best[level.number];
  save.best[level.number] = Math.min(moves, old ?? Infinity);
  store();
  document.body.dataset.last = levels[current + 1] && isOpen(current + 1) ? current + 1 : current;
  play('complete', save.sound);
  timer = setTimeout(() => {
    const all = levels.every((l) => save.best[l.number]), more = current + 1 < levels.length;
    $('result-title').textContent = all && !more ? 'All levels solved!' : 'Level complete!';
    $('result-stars').textContent = starText(stars);
    $('result-stars').setAttribute('aria-label', `${stars} of 3 stars`);
    $('result-text').textContent = `${moves} moves · par ${level.par}${old && moves < old ? ' · new best' : ''}`;
    $('next').hidden = !more;
    $('table').inert = true;
    $('result').hidden = false;
    (more ? $('next') : $('again')).focus();
    for (let i = 0; i < stars; i++) setTimeout(() => play('star', save.sound), 120 + i * 180);
  }, 700);
}
function replace(i) {
  const state = {screen: 'play', level: i};
  history.replaceState(state, '');
  route(state);
}
$('next').addEventListener('click', () => replace(current + 1));
$('again').addEventListener('click', () => replace(current));
$('result-levels').addEventListener('click', () => history.back());

addEventListener('keydown', unlock, {capture: true});
addEventListener('pointerdown', unlock, {capture: true});

$('loading').remove();
// A reload (the glasses' Restart) returns to the same screen, with the same way back.
if (!history.state) history.replaceState({screen: 'levels'}, '');
route(history.state);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
