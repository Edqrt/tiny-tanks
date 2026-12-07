import { mkdir, writeFile } from 'node:fs/promises';
import { encodeSoundFont } from './tablet-soundfont.mjs';

const synthetic = process.argv.includes('--synth');
const bank = synthetic
  ? await import('./synth-soundfont-bank.mjs')
  : await import('../src/tablet-music-bank.js');

const output = new URL('../artifacts/audio/', import.meta.url);
const filename = synthetic ? 'tiny-tanks-synth.sf2' : 'tiny-tanks-original.sf2';
await mkdir(output, {recursive:true});
await writeFile(new URL(filename, output), encodeSoundFont(bank, {synthetic}));
console.log(`TINY TANKSのSoundFontを書き出しました（artifacts/audio/${filename}）`);
