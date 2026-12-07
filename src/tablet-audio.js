import { RESULT_SECONDS } from './mission-sounds.js';
import { SOUND_EFFECTS } from './sound-effects.js';
import { MUSIC_SAMPLES, TABLET_INSTRUMENTS } from './tablet-music-bank.js';

const version = new URL(document.currentScript?.src || location.href).searchParams.get('v');

function decodeSoundFont(context, buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const ascii = (offset, length) => String.fromCharCode(...bytes.subarray(offset, offset + length));
  if (buffer.byteLength < 12 || ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'sfbk') {
    throw new Error('SoundFontのヘッダーが不正です。');
  }
  const riffEnd = view.getUint32(4, true) + 8;
  if (riffEnd > buffer.byteLength) throw new Error('SoundFontのデータが途中で切れています。');

  function chunk(parent, tag, type) {
    for (let offset = parent.start; offset + 8 <= parent.end;) {
      const start = offset + 8;
      const size = view.getUint32(offset + 4, true);
      const end = start + size;
      if (end > parent.end) break;
      if (ascii(offset, 4) === tag && (!type || (size >= 4 && ascii(start, 4) === type))) {
        return {start:start + (type ? 4 : 0), end};
      }
      offset = end + (size % 2);
    }
    throw new Error(`SoundFontに ${type ?? tag} が見つかりません。`);
  }

  const riff = {start:12, end:riffEnd};
  const pcm = chunk(chunk(riff, 'LIST', 'sdta'), 'smpl');
  const headers = chunk(chunk(riff, 'LIST', 'pdta'), 'shdr');
  const headerSize = 46;
  if (headers.end - headers.start !== (MUSIC_SAMPLES.length + 1) * headerSize) {
    throw new Error('SoundFontの楽器数が一致しません。');
  }

  // The game's bank retains round robin and exact envelope settings.
  // SoundFont provides the mono PCM; its stored length may include a loop interpolation guard.
  return MUSIC_SAMPLES.map(({length, rate}, index) => {
    const header = headers.start + index * headerSize;
    const name = ascii(header, 20).split('\0', 1)[0];
    const firstFrame = view.getUint32(header + 20, true);
    const endFrame = view.getUint32(header + 24, true);
    if (name !== TABLET_INSTRUMENTS[index] || view.getUint32(header + 36, true) !== rate ||
        view.getUint16(header + 44, true) !== 1 || endFrame < firstFrame + length ||
        pcm.start + endFrame * 2 > pcm.end) {
      throw new Error(`SoundFontのサンプルが一致しません (${TABLET_INSTRUMENTS[index]})。`);
    }
    const audio = context.createBuffer(1, length, rate);
    const channel = audio.getChannelData(0);
    const start = pcm.start + firstFrame * 2;
    for (let frame = 0; frame < length; frame++) {
      channel[frame] = view.getInt16(start + frame * 2, true) / 32768;
    }
    return audio;
  });
}

export function loadTabletAudio(context) {
  const instruments = [];
  const results = new Map();
  const effects = {};
  async function load(file, decode, store) {
    try {
      const url = new URL(`sounds/${file}`, document.baseURI);
      if (version) url.searchParams.set('v', version);
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      store(await decode(await response.arrayBuffer()));
    } catch (error) {
      console.warn(`[TINY TANKS] 音源を読み込めませんでした (${file})`, error);
    }
  }
  const decodeWave = buffer => context.decodeAudioData(buffer);
  void load('tiny-tanks-original.sf2', buffer => decodeSoundFont(context, buffer),
    samples => instruments.push(...samples));
  for (const kind of Object.keys(RESULT_SECONDS)) {
    void load(`mission-${kind}.wav`, decodeWave, buffer => results.set(kind, buffer));
  }
  for (const name of Object.keys(SOUND_EFFECTS)) {
    void load(`${name}.wav`, decodeWave, buffer => { effects[name] = buffer; });
  }
  return {instruments, results, effects};
}
