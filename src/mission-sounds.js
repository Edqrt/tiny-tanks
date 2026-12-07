import {decodeMusicPcm,sampleRegion} from './music.js';
import {MUSIC_SAMPLES} from './music-bank.js';
import {RESULT_SCORE} from './mission-result-score.js';

// Original result phrases using the same sample bank and patches as the BGM.
export const RESULT_SAMPLE_RATE = 44100;
export const RESULT_SECONDS = {clear:2.8,fail:2.4};

// [start seconds, BGM instrument, MIDI note, held seconds, velocity, volume]
export const RESULT_NOTES = Object.fromEntries(Object.entries(RESULT_SCORE).map(([kind,{bpm,notes}])=>[
  kind,notes.map(([tick,voice,note,length,velocity,volume])=>[
    tick*60/bpm/480,voice,note,length*60/bpm/480,velocity,volume,
  ]),
]));

let samples;
function decodedSamples(){
  if(!samples){
    const pcm=decodeMusicPcm();
    samples=MUSIC_SAMPLES.map(({length,offset})=>{
      const output=new Float32Array(length);
      for(let i=0;i<length;i++)output[i]=pcm.getInt16((offset+i)*2,true)/32768;
      return output;
    });
  }
  return samples;
}

export function missionResultSound(state) {
  if(state==='clear'||state==='won')return 'clear';
  if(state==='dead'||state==='gameover')return 'fail';
  return null;
}

export function renderMissionSound(kind, sampleRate=RESULT_SAMPLE_RATE) {
  if(!Object.hasOwn(RESULT_SECONDS,kind))throw new RangeError(`Unknown result sound: ${kind}`);
  const output=new Float32Array(Math.ceil(RESULT_SECONDS[kind]*sampleRate));
  const bank=decodedSamples();
  for(const [start,voice,note,held,velocity,volume] of RESULT_NOTES[kind]){
    const region=sampleRegion(voice,note,velocity),sample=MUSIC_SAMPLES[region.sample];
    const pcm=bank[region.sample],rate=2**((note-region.root+region.tune/100)/12);
    const loop=(region.mode===1||region.mode===3)&&sample.loopEnd>sample.loopStart;
    const attack=Math.min(held,Math.max(.002,region.attack)),release=Math.max(.015,region.release);
    const naturalLength=sample.length/sample.rate/rate;
    const oneShot=region.oneShot||voice==='snare';
    const level=.65*region.gain*(velocity/127)**2*(volume/127)**2;
    const sustainAt=t=>t<=attack?t/attack:region.sustain+(1-region.sustain)*Math.exp(-(t-attack)/Math.max(.003,region.decay/5));
    const begin=Math.round(start*sampleRate);
    const intended=oneShot?naturalLength:held+release+.02;
    const duration=Math.min(intended,(output.length-begin)/sampleRate);
    const fadeTime=duration < intended ? .045 : .003;
    for(let i=0;i<Math.ceil(duration*sampleRate)&&begin+i<output.length;i++){
      const t=i/sampleRate;
      let position=t*rate*sample.rate;
      const loopStart=sample.loopStart*sample.rate,loopEnd=sample.loopEnd*sample.rate;
      if(loop&&position>=loopEnd)position=loopStart+(position-loopStart)%(loopEnd-loopStart);
      if(position>=pcm.length)break;
      const index=Math.floor(position),fraction=position-index;
      const next=loop&&index+1>=loopEnd?Math.floor(loopStart):(index+1);
      const value=pcm[index]*(1-fraction)+(pcm[next]??0)*fraction;
      const envelope=oneShot?1
        :t<held?sustainAt(t):sustainAt(held)*Math.exp(-(t-held)/(release/5));
      // Match the BGM's centered equal-power panning in this mono preview.
      const fade=Math.min(1,(duration-t)/fadeTime);
      output[begin+i]+=value*level*envelope*fade*Math.SQRT1_2;
    }
  }
  for(let i=0;i<Math.ceil(sampleRate*.001);i++)output[i]*=i/(sampleRate*.001);
  return output;
}

export class MissionSounds {
  constructor(context,destination=context.destination,packagedBuffers=new Map()){
    this.context=context;
    this.destination=destination;
    this.packagedBuffers=packagedBuffers;
    this.buffers=new Map();
    this.source=null;
  }

  play(kind){
    this.stop();
    let buffer=this.packagedBuffers.get(kind)??this.buffers.get(kind);
    if(!buffer){
      const pcm=renderMissionSound(kind);
      buffer=this.context.createBuffer(1,pcm.length,RESULT_SAMPLE_RATE);
      buffer.getChannelData(0).set(pcm);
      this.buffers.set(kind,buffer);
    }
    const source=this.context.createBufferSource();
    source.buffer=buffer;
    source.connect(this.destination);
    source.onended=()=>{source.disconnect();if(this.source===source)this.source=null;};
    this.source=source;
    source.start();
  }

  stop(){
    if(this.source){this.source.stop();this.source.disconnect();this.source=null;}
  }
}
