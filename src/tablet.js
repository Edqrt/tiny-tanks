import { mountGame } from './game.js';
import { mountRanking } from './tablet-ranking.js';
import { loadTabletAudio } from './tablet-audio.js';

const game = mountGame({onRunEnd: result => saveResult(result), loadAudio:loadTabletAudio});
const saveResult = mountRanking(game);

// LB Tablet delivers custom app events as messages to the app iframe.
window.addEventListener('message', event => {
  if (event.source !== window.parent && event.source !== window) return;
  const action = event.data?.action ?? event.data?.type;
  if (action === 'tinyTanks:open') game.setActive(true);
  if (action === 'tinyTanks:close') game.setActive(false);
});
