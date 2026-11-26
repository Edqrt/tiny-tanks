import {mkdir,writeFile} from 'node:fs/promises';
import {renderMissionSound,RESULT_SAMPLE_RATE} from '../src/mission-sounds.js';

const directory=new URL('../artifacts/audio/',import.meta.url);
await mkdir(directory,{recursive:true});
for(const kind of ['clear','fail']){
  const pcm=renderMissionSound(kind),wav=Buffer.alloc(44+pcm.length*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(RESULT_SAMPLE_RATE,24);wav.writeUInt32LE(RESULT_SAMPLE_RATE*2,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);
  wav.writeUInt32LE(pcm.length*2,40);
  for(let i=0;i<pcm.length;i++)wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,pcm[i]))*32767),44+i*2);
  const path=new URL(`mission-${kind}.wav`,directory);
  await writeFile(path,wav);
  console.log(path.pathname);
}
