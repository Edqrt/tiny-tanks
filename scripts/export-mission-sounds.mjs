import {mkdir,writeFile} from 'node:fs/promises';
import {renderMissionSound,RESULT_SAMPLE_RATE} from '../src/mission-sounds.js';
import {monoWave} from './mono-wave.mjs';

const directory=new URL('../artifacts/audio/',import.meta.url);
await mkdir(directory,{recursive:true});
for(const kind of ['clear','fail']){
  const wav=monoWave(renderMissionSound(kind),RESULT_SAMPLE_RATE);
  const path=new URL(`mission-${kind}.wav`,directory);
  await writeFile(path,wav);
  console.log(path.pathname);
}
