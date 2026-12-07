import { mountGame } from './game.js';
import { PLAYTEST_STORAGE_KEY, parseMapPack } from './tilemap.js';

const playtest = new URLSearchParams(location.search).get('editor') === '1';
const options = {};
if (playtest) {
  options.bestKey = 'tiny-tanks-test-best';
  document.getElementById('editor-link').setAttribute('aria-label', '編集に戻る');
  try {
    options.maps = parseMapPack(sessionStorage.getItem(PLAYTEST_STORAGE_KEY));
    options.initialCard = {label:'試遊を開始'};
  } catch {
    options.initialCard = {
      label:'標準ステージで遊ぶ',
      title:'!',
      announcement:'編集データを読み込めませんでした。エディタからもう一度試遊してください。',
    };
  }
}
mountGame(options);
