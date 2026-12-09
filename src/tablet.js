import { mountGame } from './game.js';
import { mountRanking } from './tablet-ranking.js';
import { loadTabletAudio } from './tablet-audio.js';

const phone = new URLSearchParams(location.search).get('device') === 'phone';
document.body.classList.toggle('phone-game', phone);
let playId;
const game = mountGame({
  onRunEnd: result => saveResult(result),
  onPlayHistory: async (event, seconds) => {
    if (typeof globalThis.fetchNui !== 'function') return;
    try {
      if (event === 'start') playId = crypto.randomUUID();
      await globalThis.fetchNui('reportPlayHistory', {
        id: playId, device: phone ? 'phone' : 'tablet', event, seconds,
      });
    } catch (error) {
      console.warn('[TINY TANKS] プレイ履歴を送信できませんでした。', error);
    }
  },
  onCampaignProgress: async progress => {
    try {
      await globalThis.fetchNui?.('reportCampaignProgress', phone ? {...progress, device:'phone'} : progress);
    } catch (error) {
      console.warn('[TINY TANKS] ミッション進捗を送信できませんでした。', error);
    }
  },
  loadAudio: loadTabletAudio,
});
const saveResult = mountRanking(game);

// LB Tablet delivers custom app events as messages to the app iframe.
window.addEventListener('message', event => {
  if (event.source !== window.parent && event.source !== window) return;
  const action = event.data?.action ?? event.data?.type;
  if (action === 'tinyTanks:open') game.setActive(true);
  if (action === 'tinyTanks:close') game.setActive(false);
});
