import { renderMissionSound, RESULT_SAMPLE_RATE, RESULT_SECONDS } from '../src/mission-sounds.js';
import { SOUND_EFFECTS } from '../src/sound-effects.js';
import * as bank from '../src/tablet-music-bank.js';
import { encodeSoundFont } from './tablet-soundfont.mjs';
import { bandNoise, dampedModes } from '../src/tablet-synthesis.js';
import { monoWave } from './mono-wave.mjs';

const effects = {
  shot: {duration:.18, modes:[[112,.078,.033],[192,.047,.021],[316,.022,.013]], noise:[120,2850,.21,.029]},
  bounce: {duration:.14, modes:[[790,.048,.025],[1240,.039,.015],[1840,.019,.01]], noise:[450,4100,.075,.014]},
  mine: {duration:.17, modes:[[249,.048,.029],[566,.044,.017],[1045,.017,.012]],
    noise:[260,3300,.085,.016], secondTap:.037},
  explosion: {duration:.53, modes:[[53,.116,.115],[84,.072,.073],[147,.078,.046],[208,.044,.045]],
    noise:[49,1260,.31,.106]},
  'sound-on': {duration:.11, modes:[[523,.04,.032],[784,.014,.022]]},
};

function effectSamples({duration, modes, noise, secondTap}, sampleRate, seed) {
  const makeNoise = noise && bandNoise(seed, sampleRate, noise[0], noise[1]);
  const length = Math.round(duration * sampleRate);
  return Float32Array.from({length}, (_, index) => {
    const time = index / sampleRate;
    let value = dampedModes(modes, time);
    if (makeNoise) value += makeNoise() * noise[2] * Math.exp(-time / noise[3]);
    if (secondTap && time > secondTap) {
      const tapTime = time - secondTap;
      value += .43 * Math.min(1, tapTime / .003) * dampedModes(modes, tapTime);
    }
    const attack = Math.min(1, time / .0025);
    const fade = Math.min(1, (length - 1 - index) / (sampleRate * .022));
    return value * attack * fade;
  });
}

export const sounds = {'sounds/tiny-tanks-original.sf2':encodeSoundFont(bank)};
for (const kind of Object.keys(RESULT_SECONDS)) {
  sounds[`sounds/mission-${kind}.wav`] = monoWave(renderMissionSound(kind), RESULT_SAMPLE_RATE);
}
for (const [index, name] of Object.keys(SOUND_EFFECTS).entries()) {
  const rate = 24000;
  sounds[`sounds/${name}.wav`] = monoWave(effectSamples(effects[name], rate, index + 31), rate);
}
