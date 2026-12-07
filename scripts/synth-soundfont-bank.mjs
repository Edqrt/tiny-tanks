import { TWO_PI, bandNoise, dampedModes } from '../src/tablet-synthesis.js';

const rate = 32000;
// Pitch refers to the MIDI key in TINY TANKS. Drum resonances are specified in Hz.
const instruments = [
  {name:'Piccolo low', voice:'piccolo', root:69, keys:[0,74], gain:.71, harmonics:[.83,.065,.18,.025,.021],
    noise:[1150,6400,.26,.022], vibrato:.29, attack:.004, release:.052, decay:.07, sustain:.87},
  {name:'Piccolo high', voice:'piccolo', root:79, keys:[75,127], gain:.63, harmonics:[.79,.045,.215,.020,.018],
    noise:[1500,7100,.22,.019], vibrato:.23, attack:.004, release:.046, decay:.07, sustain:.85},
  {name:'Snare soft', voice:'snare', root:26, velocities:[0,48], gain:.72, duration:.17, release:.045,
    modes:[[184,.28,.036],[296,.13,.025],[446,.07,.018]], noise:[960,6100,.72,.031]},
  {name:'Snare medium', voice:'snare', root:26, velocities:[49,80], gain:.74, duration:.20, release:.047,
    modes:[[188,.37,.039],[307,.18,.027],[449,.085,.018]], noise:[1030,7250,1.04,.037]},
  {name:'Snare accent', voice:'snare', root:26, velocities:[81,127], gain:.77, duration:.24, release:.050,
    modes:[[192,.43,.044],[318,.22,.027],[475,.09,.018]], noise:[1220,8500,1.31,.043]},
  {name:'Timpani', voice:'timpani', root:38, gain:.60, duration:.70, release:.15,
    modes:[[73.42,.65,.25],[109.8,.40,.16],[147,.18,.094],[191,.09,.081],[252,.06,.039]],
    noise:[180,3100,.41,.020]},
  {name:'Triangle', voice:'triangle', root:21, gain:.28, duration:.68, release:.15,
    modes:[[1852,.34,.19],[2494,.27,.13],[3187,.19,.10],[4476,.16,.051],[5709,.115,.027]],
    noise:[2900,10000,.22,.014]},
  {name:'Tuba', voice:'tuba', root:29, gain:.60, harmonics:[.53,.63,.29,.14,.065,.024],
    noise:[130,2400,.34,.033], vibrato:.23, attack:.016, release:.085},
  {name:'Sawtooth', voice:'sawtooth', root:40, gain:.18, harmonics:[.60,.285,.18,.12,.088,.064,.047,.035],
    attack:.008, release:.060},
  {name:'Chimes', voice:'chimes', root:72, gain:.45, duration:1.42, release:.26,
    modes:[[523.25,.58,.36],[1051,.24,.23],[1378,.18,.15],[2051,.16,.095],[2746,.088,.048]],
    noise:[1700,6400,.19,.012]},
  {name:'Bass drum', voice:'bassDrum', root:24, gain:.62, duration:.45, release:.105, kick:true,
    modes:[[86,.26,.057],[142,.10,.022]], noise:[105,2050,.33,.026]},
  {name:'Cymbal', voice:'cymbal', root:43, gain:.33, duration:1.17, release:.23,
    modes:[[1349,.13,.23],[2145,.115,.20],[2891,.16,.17],[3956,.12,.12],[5284,.078,.13],[6850,.065,.085]],
    noise:[1450,10500,.92,.24]},
];

function shapeSample(design, seed) {
  const {root,noise,harmonics,duration,modes,vibrato=0,kick=false} = design;
  const frequency = 440 * 2 ** ((root - 69) / 12);
  const period = Math.round(rate / frequency);
  const loopStart = harmonics ? period * Math.ceil(.064 * rate / period) : 0;
  const loopLength = harmonics ? period * Math.ceil(.58 * rate / period) : 0;
  const length = harmonics ? loopStart + loopLength : Math.round(duration * rate);
  const noiseAt = noise && bandNoise(seed, rate, noise[0], noise[1]);
  const values = new Float64Array(length);
  let peak = 0;
  for (let frame = 0; frame < length; frame++) {
    const time = frame / rate;
    const noiseSample = noiseAt ? noiseAt() * noise[2] * Math.exp(-time / noise[3]) : 0;
    let value;
    if (harmonics) {
      const motion = TWO_PI * (frame - loopStart) / loopLength;
      const onset = Math.max(0, 1 - frame / loopStart);
      const phase = TWO_PI * (frame % period) / period + (1 - onset) * vibrato * Math.sin(3 * motion);
      let tone = 0;
      for (const [index, amplitude] of harmonics.entries()) {
        // The attack opens up the upper partials, then the steady tone takes over.
        tone += Math.sin((index + 1) * phase) * amplitude * (1 + index * .13 * onset);
      }
      value = Math.min(1, time / .007) * ((1 + .035 * Math.sin(motion)) * tone + onset * noiseSample);
    } else {
      let body = dampedModes(modes, time);
      if (kick) {
        const phase = TWO_PI * (49 * time + 2.15 * (1 - Math.exp(-time / .026)));
        body += .73 * Math.sin(phase) * Math.exp(-time / .104);
      }
      const fade = Math.min(1, (length - 1 - frame) / (rate * .023));
      value = (body + noiseSample) * Math.min(1, time / .002) * fade;
    }
    values[frame] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  const gain = Math.min(1, .90 / peak);
  const pcm = Buffer.alloc(length * 2);
  for (const [frame, value] of values.entries()) {
    pcm.writeInt16LE(Math.round(value * gain * 32767), frame * 2);
  }
  return {
    pcm,
    sample:{length, rate, loopStart:loopStart/rate, loopEnd:loopLength ? length/rate : 0},
    tune:loopLength ? 1200 * Math.log2(frequency * period / rate) : 0,
  };
}

export const TABLET_INSTRUMENTS = instruments.map(({name}) => name);
export const MUSIC_SAMPLES = [];
export const MUSIC_PATCHES = {};
const sampleParts = [];
let offset = 0;
for (const [index, design] of instruments.entries()) {
  const {pcm, sample, tune} = shapeSample(design, index + 207);
  const {
    voice, root, gain, attack=.003, release=.08, decay=.11, sustain=.78,
    keys=[0,127], velocities=[0,127],
  } = design;
  MUSIC_SAMPLES.push({offset,...sample});
  sampleParts.push(pcm);
  offset += sample.length;
  (MUSIC_PATCHES[voice] ??= []).push({
    sample:index, root, gain, keys, velocities, tune, attack, release,
    mode:sample.loopEnd ? 1 : 0, decay, sustain,
  });
}
export const MUSIC_PCM = Buffer.concat(sampleParts).toString('base64');
