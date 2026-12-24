// Plays offline after the first visit. REVISION is the contents' own stamp: run
// tools/stamp.mjs after any change to the site (tests/site.test.mjs checks it and the list).
const REVISION = '1ef007a7fc92';
const PREFIX = 'sortvision-glasses-';
const CACHE = PREFIX + REVISION;
const FILES = [
  './', './styles.css', './app.js', './audio.js', './board.js', './bottle.js', './confetti.js', './focus.js', './levels.js', './liquid.js', './rules.js', './levels.json', './icon.svg', './fonts/lilita_one.ttf',
  './sounds/sound_select.mp3', './sounds/push_sound_effect.mp3', './sounds/sound_error.mp3', './sounds/sound_reset.mp3',
  './sounds/sound_undo.mp3', './sounds/sound_complete.mp3', './sounds/sound_result.mp3', './sounds/star.wav',
];

self.addEventListener('install', (event) => event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener('activate', (event) => event.waitUntil(caches.keys().then((names) =>
  Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n))))));
self.addEventListener('fetch', (event) => {
  const {request} = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(request, {ignoreSearch: request.mode === 'navigate'})) ?? fetch(request)));
});
