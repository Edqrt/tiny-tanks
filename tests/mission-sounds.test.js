import test from 'node:test';
import assert from 'node:assert/strict';
import {MissionSounds,missionResultSound,renderMissionSound,RESULT_SAMPLE_RATE,RESULT_SECONDS,RESULT_NOTES} from '../src/mission-sounds.js';
import {sampleRegion} from '../src/music.js';
import {MUSIC_PROGRAMS} from '../src/music-score.js';
import {RESULT_SCORE} from '../src/mission-result-score.js';

test('MasterMOD result orchestration, tempo and phrasing are retained',()=>{
  const clear=RESULT_SCORE.clear,fail=RESULT_SCORE.fail;
  assert.equal(clear.bpm,80);assert.equal(fail.bpm,120);
  assert.deepEqual([...new Set(clear.notes.map(n=>n[1]))],['piccolo']);
  assert.deepEqual([...new Set(fail.notes.map(n=>n[1]))],['piccolo','chimes']);
  assert.equal(clear.notes.length,19);assert.equal(fail.notes.length,12);
  assert.deepEqual([...new Set(clear.notes.map(n=>n[0]))],[0,40,80,120,160,200,240,480,720,1080,1200]);
  assert.deepEqual([...new Set(fail.notes.map(n=>n[0]))],[0,160,320,480,960,1440]);
  assert.equal(RESULT_NOTES.clear.find(n=>n[0]>0)[0],.0625);
  assert.deepEqual(RESULT_NOTES.fail.at(-1).slice(0,4),[1.5,'chimes',69,479/960]);
});

test('every result note uses a playable main BGM instrument and sample',()=>{
  for(const notes of Object.values(RESULT_NOTES)){
    for(const [,voice,note,,velocity] of notes){
      assert.ok(Object.hasOwn(MUSIC_PROGRAMS,voice));
      assert.ok(sampleRegion(voice,note,velocity));
    }
  }
});

test('mission results cover retries, game over and the final victory',()=>{
  for(const state of ['clear','won'])assert.equal(missionResultSound(state),'clear');
  for(const state of ['dead','gameover'])assert.equal(missionResultSound(state),'fail');
  for(const state of ['ready','playing'])assert.equal(missionResultSound(state),null);
});

test('both stingers have audible, finite PCM, headroom and silent boundaries',()=>{
  for(const kind of ['clear','fail']){
    const pcm=renderMissionSound(kind);
    assert.equal(pcm.length,Math.ceil(RESULT_SECONDS[kind]*RESULT_SAMPLE_RATE));
    assert.equal(pcm[0],0);
    let peak=0,energy=0;
    for(const sample of pcm){assert.ok(Number.isFinite(sample));peak=Math.max(peak,Math.abs(sample));energy+=sample*sample;}
    assert.ok(peak>.1&&peak<.9,`${kind}: ${peak}`);
    assert.ok(Math.sqrt(energy/pcm.length)>.025);
    assert.ok(pcm.slice(-441).every(sample=>sample===0));
  }
  assert.throws(()=>renderMissionSound('unknown'),RangeError);
});

test('replacement, cancellation and stale ended callbacks preserve the current sound',()=>{
  const sources=[];
  const context={destination:{},
    createBuffer:(_,length)=>({getChannelData:()=>new Float32Array(length)}),
    createBufferSource:()=>{
      const source={connect(target){this.target=target;},disconnect(){},start(){this.started=true;},stop(){this.stopped=true;}};
      sources.push(source);return source;
    },
  };
  const destination={},sounds=new MissionSounds(context,destination);
  sounds.play('clear');
  const clear=sources[0];
  assert.equal(clear.target,destination);assert.equal(clear.started,true);
  sounds.play('fail');
  assert.equal(clear.stopped,true);
  clear.onended();assert.equal(sounds.source,sources[1]);
  sources[1].onended();assert.equal(sounds.source,null);
  sounds.play('clear');assert.equal(sources[2].buffer,clear.buffer);
  sounds.stop();sounds.stop();assert.equal(sources[2].stopped,true);assert.equal(sounds.source,null);
});
