import { MUSIC_PROGRAMS } from '../src/music-score.js';

function chunk(id, data) {
  const header = Buffer.alloc(8);
  header.write(id, 0, 4, 'ascii');
  header.writeUInt32LE(data.length, 4);
  const parts = [header, data];
  if (data.length % 2) parts.push(Buffer.alloc(1));
  return Buffer.concat(parts);
}

const list = (type, chunks) => chunk('LIST', Buffer.concat([Buffer.from(type), ...chunks]));

function infoText(id, value) {
  const data = Buffer.alloc(Math.ceil((value.length + 1) / 2) * 2);
  data.write(value, 'ascii');
  return chunk(id, data);
}

function presetHeader(name, program, bag) {
  const record = Buffer.alloc(38);
  record.write(name, 0, 20, 'ascii');
  record.writeUInt16LE(program, 20);
  record.writeUInt16LE(bag, 24);
  return record;
}

function instrumentHeader(name, bag) {
  const record = Buffer.alloc(22);
  record.write(name, 0, 20, 'ascii');
  record.writeUInt16LE(bag, 20);
  return record;
}

function sampleHeader(name, start, end, loopStart, loopEnd, rate, root) {
  const record = Buffer.alloc(46);
  record.write(name, 0, 20, 'ascii');
  record.writeUInt32LE(start, 20);
  record.writeUInt32LE(end, 24);
  record.writeUInt32LE(loopStart, 28);
  record.writeUInt32LE(loopEnd, 32);
  record.writeUInt32LE(rate, 36);
  record.writeUInt8(root, 40);
  record.writeUInt16LE(1, 44); // Mono sample.
  return record;
}

function bag(generatorIndex) {
  const record = Buffer.alloc(4);
  record.writeUInt16LE(generatorIndex);
  return record;
}

function generator(operator, amount) {
  const record = Buffer.alloc(4);
  record.writeUInt16LE(operator);
  record.writeInt16LE(amount, 2);
  return record;
}

const keyRange = (low, high) => generator(43, low | (high << 8));
const velocityRange = (low, high) => generator(44, low | (high << 8));
const timecents = seconds => Math.max(-12000, Math.round(1200 * Math.log2(seconds)));
const centibels = amplitude => Math.round(-200 * Math.log10(amplitude));

export function encodeSoundFont({MUSIC_PATCHES, MUSIC_PCM, MUSIC_SAMPLES, TABLET_INSTRUMENTS}, {synthetic = false} = {}) {
  const voices = Object.entries(MUSIC_PATCHES).map(([voice, patches]) => [
    voice,
    patches.flatMap(patch => {
      // SF2 has no round robin. Use adjacent velocity ranges for different recorded takes.
      const takes = [patch.sample, ...(patch.alternates ?? [])];
      const [low, high] = patch.velocities;
      const boundary = index => low + Math.floor(index * (high - low + 1) / takes.length);
      return takes.map((sample, index) => ({...patch, sample, velocities:[boundary(index), boundary(index+1)-1]}));
    }),
  ]);
  // SoundFont only supports attenuation. Preserve the mix by giving every patch the same headroom.
  const gainReference = Math.max(1, ...voices.flatMap(([, patches]) => patches.map(patch => patch.gain)));
  const instrumentIndex = new Map(voices.map(([voice], index) => [voice, index]));
  const roots = new Map(voices.flatMap(([, patches]) => patches.map(patch => [patch.sample, patch.root])));
  const sampleBank = Buffer.from(MUSIC_PCM, 'base64');
  const sampleHeaders = [];
  const sampleParts = [];
  let sampleStart = 0;

  for (const [index, {offset, length, rate, loopStart, loopEnd}] of MUSIC_SAMPLES.entries()) {
    const pcm = sampleBank.subarray(offset * 2, (offset + length) * 2);
    const loopStartFrame = Math.round(loopStart * rate);
    const loopEndFrame = Math.round(loopEnd * rate);
    // Carry the loop's first few frames past its end for interpolation.
    const tail = loopEndFrame ? pcm.subarray(loopStartFrame * 2, (loopStartFrame + 16) * 2) : Buffer.alloc(0);
    const end = sampleStart + length + tail.length / 2;
    sampleHeaders.push(sampleHeader(
      TABLET_INSTRUMENTS[index], sampleStart, end,
      sampleStart + (loopEndFrame ? loopStartFrame : 8),
      sampleStart + (loopEndFrame || length - 8),
      rate, roots.get(index),
    ));
    sampleParts.push(pcm, tail, Buffer.alloc(92)); // SoundFont requires 46 silent frames after each sample.
    sampleStart = end + 46;
  }

  const endSample = Buffer.alloc(46);
  endSample.write('EOS', 'ascii');
  sampleHeaders.push(endSample);

  const instrumentHeaders = [], instrumentBags = [], instrumentGenerators = [];
  for (const [voice, patches] of voices) {
    instrumentHeaders.push(instrumentHeader(voice, instrumentBags.length));
    for (const patch of patches) {
      instrumentBags.push(bag(instrumentGenerators.length));
      instrumentGenerators.push(
        keyRange(...patch.keys),
        velocityRange(...patch.velocities),
        generator(34, timecents(patch.attack)),
        generator(36, timecents(patch.decay)),
        generator(37, centibels(patch.sustain)),
        generator(38, timecents(patch.oneShot
          ? Math.max(patch.release, 2*MUSIC_SAMPLES[patch.sample].length/MUSIC_SAMPLES[patch.sample].rate)
          : patch.release)),
        generator(48, centibels(patch.gain / gainReference)),
        generator(52, Math.round(patch.tune)),
        generator(54, patch.mode),
        generator(53, patch.sample), // Sample ID terminates the zone.
      );
    }
  }
  instrumentHeaders.push(instrumentHeader('EOI', instrumentBags.length));
  instrumentBags.push(bag(instrumentGenerators.length));
  instrumentGenerators.push(Buffer.alloc(4));

  // Keep the same bank/program assignments as the project's existing MIDI exports.
  const presets = [
    ['Piccolo', 'piccolo', [['piccolo', 0, 127]]],
    ['March Snare', 'snare', [['snare', 26, 26]]],
    ['March Percussion', 'timpani', [['bassDrum', 24, 24], ['timpani', 25, 42], ['cymbal', 43, 43]]],
    ['Soft Triangle', 'triangle', [['triangle', 21, 22]]],
    ['Round Tuba', 'tuba', [['tuba', 0, 127]]],
    ['Sawtooth', 'sawtooth', [['sawtooth', 0, 127]]],
    ['Chimes', 'chimes', [['chimes', 0, 127]]],
  ];
  const presetHeaders = [], presetBags = [], presetGenerators = [];
  for (const [name, program, zones] of presets) {
    presetHeaders.push(presetHeader(name, MUSIC_PROGRAMS[program], presetBags.length));
    for (const [voice, low, high] of zones) {
      presetBags.push(bag(presetGenerators.length));
      presetGenerators.push(keyRange(low, high), generator(41, instrumentIndex.get(voice)));
    }
  }
  presetHeaders.push(presetHeader('EOP', 0, presetBags.length));
  presetBags.push(bag(presetGenerators.length));
  presetGenerators.push(Buffer.alloc(4));

  return chunk('RIFF', Buffer.concat([
    Buffer.from('sfbk'),
    list('INFO', [
      chunk('ifil', Buffer.from([2,0,1,0])),
      infoText('isng', 'EMU8000'),
      infoText('INAM', synthetic ? 'Tiny Tanks Synth' : 'Tiny Tanks March'),
      infoText('ICMT', synthetic ? 'All waveforms synthesized for Tiny Tanks' :
        'Versilian Studios VSCO 2 CE and VCSL recordings (CC0) and original sawtooth synthesis'),
    ]),
    list('sdta', [chunk('smpl', Buffer.concat(sampleParts))]),
    list('pdta', [
      chunk('phdr', Buffer.concat(presetHeaders)),
      chunk('pbag', Buffer.concat(presetBags)),
      chunk('pmod', Buffer.alloc(10)),
      chunk('pgen', Buffer.concat(presetGenerators)),
      chunk('inst', Buffer.concat(instrumentHeaders)),
      chunk('ibag', Buffer.concat(instrumentBags)),
      chunk('imod', Buffer.alloc(10)),
      chunk('igen', Buffer.concat(instrumentGenerators)),
      chunk('shdr', Buffer.concat(sampleHeaders)),
    ]),
  ]));
}
