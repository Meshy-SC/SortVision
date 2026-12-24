// The game's own effects. Decoded after the first press: browsers keep audio silent until then.
const FILES = {select: 'sound_select.mp3', push: 'push_sound_effect.mp3', error: 'sound_error.mp3', pour: 'sound_reset.mp3', undo: 'sound_undo.mp3', complete: 'sound_complete.mp3', result: 'sound_result.mp3', star: 'star.wav'};
let context = null;
const buffers = {};

export function unlock() {
  if (context) { if (context.state === 'suspended') context.resume().catch(() => {}); return; }
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (!Audio) return;
  context = new Audio();
  for (const [name, file] of Object.entries(FILES)) {
    fetch(`./sounds/${file}`).then((r) => r.arrayBuffer()).then((b) => context.decodeAudioData(b)).then((b) => { buffers[name] = b; }).catch(() => {});
  }
}

export function play(name, on) {
  if (!on || !buffers[name] || context?.state !== 'running') return;
  const source = context.createBufferSource();
  source.buffer = buffers[name];
  source.connect(context.destination);
  source.start();
}

/** Silent when the glasses put the game away. */
document.addEventListener('visibilitychange', () => {
  if (!context) return;
  if (document.hidden) context.suspend(); else context.resume().catch(() => {});
});
