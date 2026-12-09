import { Game, WIDTH, HEIGHT, BOUNDS, clamp, isTankVisible } from './engine.js';
import { TILE_SIZE } from './tilemap.js';
import { drawHole, drawMineBlast, createBulletSmokeRenderer } from './terrain-render.js';
import { createTrackLayer } from './track-render.js';
import { AdaptiveMusic } from './music.js';
import { MissionSounds, missionResultSound } from './mission-sounds.js';
import { missionBanner } from './mission-banner.js';
import { SOUND_EFFECTS } from './sound-effects.js';

const TICKS_PER_SECOND = 120;
const GAME_STEP = 1/TICKS_PER_SECOND;

export function mountGame({maps, bestKey='tiny-tanks-best', initialCard, onRunEnd, onCampaignProgress, onPlayHistory, loadAudio}={}){
  const $ = id => document.getElementById(id);
  const canvas=$('game'),ctx=canvas.getContext('2d');
  const overlay=$('overlay'),primaryButton=$('primary');
  const formatResult=new Intl.NumberFormat('ja-JP');
  const volumeInput=$('sound-volume');
  const trackLayer=createTrackLayer(WIDTH,HEIGHT);
  const drawBulletSmoke=createBulletSmokeRenderer();
  const game=new Game(Math.random,maps);
  const keys=new Set(),pointer={x:560,y:320},stick={x:0,y:0};
  let firing=false,paused=false,sound=true,audio,masterGain,music,missionSounds,previous,accumulator=0,lastState='ready',stateAge=0,shake=0,joystickPointer=null;
  let audioAssets,volumePointer=null;
  let active=true,frameId;
  let playTicks=0;
  const rotatedPhone=document.body.classList.contains('phone-game')
    ? window.matchMedia('(orientation: portrait)')
    : null;
  const volumeKey='tiny-tanks-volume';
  let volume=33;
  try{
    const saved=localStorage.getItem(volumeKey);
    if(saved!==null&&saved.trim()!==''&&Number.isFinite(Number(saved)))volume=clamp(Number(saved),0,100);
  }catch{}
  function applyVolume(){
    volumeInput.value=volume;
    $('sound-volume-value').textContent=`${Math.round(volume)}%`;
    if(masterGain)masterGain.gain.setTargetAtTime(sound?volume/100:0,audio.currentTime,.01);
    if(!sound)missionSounds?.stop();
  }
  applyVolume();
  let best=0;try{best=Number(localStorage.getItem(bestKey))||0;}catch{}
  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function enableAudio(){
    audio??=new (window.AudioContext||window.webkitAudioContext)();
    if(!masterGain){
      masterGain=audio.createGain();
      masterGain.gain.value=sound?volume/100:0;
      masterGain.connect(audio.destination);
      audioAssets=loadAudio?.(audio);
    }
    music??=new AdaptiveMusic(audio,masterGain,audioAssets?.instruments);
    missionSounds??=new MissionSounds(audio,masterGain,audioAssets?.results);
    if(audio.state==='suspended')audio.resume().catch(()=>{});
  }
  function syncMusic(){music?.update(game.enemies,sound&&!paused&&!document.hidden&&game.state==='playing',game.introRemaining);}
  function playEffect(name){
    if(!sound)return;
    try{
      enableAudio();
      const buffer=audioAssets?.effects[name];
      if(buffer){
        const source=audio.createBufferSource();
        source.buffer=buffer;source.connect(masterGain);
        source.onended=()=>source.disconnect();
        source.start();
        return;
      }
      const {frequency,duration,wave,gain:volume,slide}=SOUND_EFFECTS[name];
      const now=audio.currentTime,osc=audio.createOscillator(),gain=audio.createGain();
      osc.type=wave;osc.frequency.setValueAtTime(frequency,now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(25,frequency+slide),now+duration);
      gain.gain.setValueAtTime(volume,now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);
      osc.connect(gain);gain.connect(masterGain);osc.start();osc.stop(now+duration);
    }catch{}
  }
  function eventSound(type){
    if(Object.hasOwn(SOUND_EFFECTS,type))playEffect(type);
    if(type==='explosion')shake=reducedMotion?0:6;
  }

  function resultSound(state){
    const kind=missionResultSound(state);
    if(!kind||!sound||document.hidden)return;
    try{enableAudio();music.stop();missionSounds.play(kind);}catch{}
  }

  function rounded(x,y,w,h,r,fill,stroke,target=ctx){
    target.beginPath();target.roundRect(x,y,w,h,r);
    if(fill){target.fillStyle=fill;target.fill();}
    if(stroke){target.strokeStyle=stroke;target.stroke();}
  }

  // Cache the wood grain so rendering doesn't generate noise each frame.
  const floor=document.createElement('canvas');floor.width=WIDTH;floor.height=HEIGHT;
  const f=floor.getContext('2d');
  let seed=1234;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  const {x:fx,y:fy,w:fw,h:fh}=BOUNDS;
  f.fillStyle='#b38d56';f.fillRect(0,0,WIDTH,HEIGHT);
  const fg=f.createLinearGradient(fx,fy,fx+fw,fy+fh);fg.addColorStop(0,'#ead5a6');fg.addColorStop(.6,'#dfc18c');fg.addColorStop(1,'#d5b77f');
  f.fillStyle=fg;f.fillRect(fx,fy,fw,fh);
  f.save();f.beginPath();f.rect(fx,fy,fw,fh);f.clip();
  for(let y=fy;y<fy+fh;y+=76){
    f.fillStyle='#9d79371c';f.fillRect(fx,y,fw,1);f.fillStyle='#fff1c54a';f.fillRect(fx,y+1,fw,1);
    for(let k=0;k<60;k++){
      const x=fx+rand()*fw,gy=y+rand()*75;
      f.strokeStyle=`rgba(131,93,49,${.025+rand()*.04})`;f.lineWidth=.5;f.beginPath();f.moveTo(x,gy);f.bezierCurveTo(x+30,gy-2,x+70,gy+2,x+70+rand()*160,gy);f.stroke();
    }
  }
  f.strokeStyle='#9e783f33';f.lineWidth=1;
  for(let y=fy+TILE_SIZE;y<fy+fh;y+=TILE_SIZE)for(let x=fx+TILE_SIZE;x<fx+fw;x+=TILE_SIZE){f.beginPath();f.moveTo(x-2,y);f.lineTo(x+2,y);f.moveTo(x,y-2);f.lineTo(x,y+2);f.stroke();}
  f.restore();f.strokeStyle='#87673f';f.lineWidth=2;f.strokeRect(fx-1,fy-1,fw+2,fh+2);
  f.strokeStyle='#efd4a3';f.lineWidth=4;f.strokeRect(fx-14,fy-14,fw+28,fh+28);
  for(const x of [fx-25,fx+fw+25])for(const y of [fy-25,fy+fh+25]){f.fillStyle='#8e744f';f.beginPath();f.arc(x,y,3,0,Math.PI*2);f.fill();}

  const wallLayer=document.createElement('canvas'),holeLayer=document.createElement('canvas');
  for(const layer of [wallLayer,holeLayer]){layer.width=WIDTH;layer.height=HEIGHT;}
  const wallContext=wallLayer.getContext('2d'),holeContext=holeLayer.getContext('2d');
  let wallSource,holeSource;

  function wall(w){
    const tile=TILE_SIZE,ctx=wallContext;
    rounded(w.x+5,w.y+9,w.w,w.h,3,'#5f482133',null,ctx);
    for(let x=w.x;x<w.x+w.w;x+=tile)for(let y=w.y;y<w.y+w.h;y+=tile){
      const tw=Math.min(tile,w.x+w.w-x),th=Math.min(tile,w.y+w.h-y);
      rounded(x,y,tw,th,2,w.soft?'#bd9565':'#b69f72','#8b774e',ctx);
      ctx.fillStyle=w.soft?'#d9b788':'#d8c69b';ctx.fillRect(x+2,y+2,tw-4,5);ctx.fillRect(x+2,y+2,4,th-4);
      ctx.fillStyle=w.soft?'#a77d50':'#968253';ctx.fillRect(x+3,y+th-6,tw-5,4);ctx.fillRect(x+tw-5,y+5,3,th-7);
      ctx.strokeStyle='#e9d8ad33';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x+tw*.225,y+th*.35);ctx.lineTo(x+tw*.775,y+th*.35);ctx.moveTo(x+tw*.225,y+th*.55);ctx.lineTo(x+tw*.775,y+th*.55);ctx.stroke();
      if(w.soft){ctx.strokeStyle='#86653e';ctx.lineWidth=1.7;ctx.beginPath();ctx.moveTo(x+tw*.525,y+th*.075);ctx.lineTo(x+tw*.4,y+th*.35);ctx.lineTo(x+tw*.625,y+th*.55);ctx.lineTo(x+tw*.45,y+th*.925);ctx.moveTo(x+tw*.625,y+th*.55);ctx.lineTo(x+tw*.925,y+th*.425);ctx.stroke();}
    }
  }
  const playerPalette=['#447c91','#70a9bc','#315c6c'];
  function tank(t){
    if(!t.alive||!isTankVisible(t,game.state,game.introRemaining))return;
    ctx.save();ctx.translate(t.x+4,t.y+6);ctx.rotate(t.angle);rounded(-21,-18,42,36,7,'#5e472746');ctx.restore();
    const [base,light,dark]=t.profile?t.profile.palette:playerPalette;
    ctx.save();ctx.translate(t.x,t.y);ctx.rotate(t.angle);
    for(const side of [-1,1]){
      const y=side<0?-19:10;rounded(-21,y,42,9,3,'#3b4037');
      for(let i=0;i<7;i++){const x=-19+(i*6+t.tread*.6)%38;ctx.fillStyle='#6a6b54';ctx.fillRect(x,y+1,3,7);}
    }
    rounded(-18,-13,36,26,4,base);ctx.fillStyle=light;ctx.fillRect(-15,-12,28,3);ctx.fillStyle=dark;ctx.fillRect(-16,9,31,3);
    ctx.strokeStyle=dark;ctx.lineWidth=1.2;for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(-12+i*4,-7);ctx.lineTo(-12+i*4,6);ctx.stroke();}
    ctx.restore();
    ctx.save();ctx.translate(t.x,t.y);ctx.rotate(t.aim);
    rounded(-11,-11,23,23,5,dark);rounded(-12,-13,23,23,5,light);rounded(3,-4,30,8,1,dark);ctx.fillStyle=base;ctx.fillRect(5,-4,25,3);ctx.fillStyle=light;ctx.fillRect(28,-5,5,10);
    rounded(-6,-8,9,11,3,base);ctx.fillStyle='#e5e1bcaa';ctx.fillRect(-9,6,4,2);ctx.restore();
    if(t.type==='player'){
      ctx.fillStyle='#44778a';ctx.beginPath();ctx.moveTo(t.x-4,t.y-34);ctx.lineTo(t.x+4,t.y-34);ctx.lineTo(t.x,t.y-28);ctx.fill();
    }
  }

  function updateTerrainLayers(){
    // The engine replaces these arrays on load and when breakable walls are removed.
    if(wallSource!==game.walls){
      wallSource=game.walls;
      wallContext.clearRect(0,0,WIDTH,HEIGHT);
      wallSource.forEach(wall);
    }
    if(holeSource!==game.holes){
      holeSource=game.holes;
      holeContext.clearRect(0,0,WIDTH,HEIGHT);
      for(const hole of holeSource)drawHole(holeContext,hole);
    }
  }

  function render(){
    updateTerrainLayers();
    ctx.clearRect(0,0,WIDTH,HEIGHT);ctx.save();
    if(shake>.1){ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);shake*=.88;}
    ctx.drawImage(floor,0,0);
    trackLayer.draw(ctx,game.tracks);
    if(holeSource.length)ctx.drawImage(holeLayer,0,0);
    // Discrete tracks and wrecks remain readable against the wooden board.
    for(const w of game.wrecks){ctx.save();ctx.translate(w.x,w.y);ctx.rotate(w.angle);ctx.fillStyle='#594f3b44';ctx.beginPath();ctx.ellipse(0,0,28,22,0,0,Math.PI*2);ctx.fill();rounded(-17,-15,34,30,4,'#685d4655');ctx.strokeStyle='#4a463d88';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-9,-8);ctx.lineTo(9,8);ctx.moveTo(-9,8);ctx.lineTo(9,-8);ctx.stroke();ctx.restore();}
    for(const m of game.mines){ctx.fillStyle='#594b2a33';ctx.beginPath();ctx.ellipse(m.x+3,m.y+4,13,9,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#6b7250';ctx.beginPath();ctx.arc(m.x,m.y,10,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#d1bc7b';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle=m.age>.7&&Math.sin(m.age*15)>0?'#f17a43':'#b6b286';ctx.beginPath();ctx.arc(m.x,m.y,3,0,Math.PI*2);ctx.fill();}
    if(game.state==='playing'&&!paused){
      const p=game.player;ctx.save();ctx.strokeStyle='#366b7855';ctx.lineWidth=1.5;ctx.setLineDash([3,9]);ctx.beginPath();
      ctx.moveTo(p.x+Math.cos(p.aim)*38,p.y+Math.sin(p.aim)*38);ctx.lineTo(p.x+Math.cos(p.aim)*170,p.y+Math.sin(p.aim)*170);ctx.stroke();ctx.restore();
      ctx.save();ctx.strokeStyle='#376d7b99';ctx.lineWidth=1;ctx.beginPath();ctx.arc(pointer.x,pointer.y,8,0,Math.PI*2);for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){ctx.moveTo(pointer.x+dx*11,pointer.y+dy*11);ctx.lineTo(pointer.x+dx*15,pointer.y+dy*15);}ctx.stroke();ctx.restore();
    }
    if(wallSource.length)ctx.drawImage(wallLayer,0,0);
    drawBulletSmoke(ctx,game.bulletSmoke,reducedMotion);
    game.enemies.forEach(tank);tank(game.player);
    for(const b of game.bullets){
      ctx.fillStyle=b.player?'#fff9ce':'#ffe3a4';ctx.strokeStyle='#967044';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(b.x,b.y,4,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    for(const blast of game.mineBlasts)drawMineBlast(ctx,blast,reducedMotion);
    for(const p of game.particles){ctx.globalAlpha=clamp(p.life/p.max,0,1);ctx.fillStyle=p.color;ctx.fillRect(p.x-p.size/2,p.y-p.size/2,p.size,p.size);}ctx.globalAlpha=1;
    ctx.restore();
  }

  function updateMissionBanner(){
    const banner=$('mission-banner'),state=missionBanner(game,paused);
    if(banner.hidden!==!state)banner.hidden=!state;
    if(!state)return;
    if(banner.dataset.phase!==state.phase)banner.dataset.phase=state.phase;
    const opacity=String(state.opacity);
    if(banner.style.opacity!==opacity)banner.style.opacity=opacity;
    const title=$('mission-banner-title');
    if(title.textContent!==state.title)title.textContent=state.title;
  }

  const hudValues = new Map();
  function hudChanged(key,value){
    if(hudValues.get(key)===value)return false;
    hudValues.set(key,value);
    return true;
  }
  function hud(){
    updateMissionBanner();
    if(hudChanged('mission',game.level)){
      $('mission').innerHTML=`${String(game.level+1).padStart(2,'0')} <span>/ ${game.levels.length}</span>`;
    }
    if(hudChanged('lives',game.lives)){
      $('lives').textContent=Array.from({length:Math.max(3,game.lives)},(_,i)=>i<game.lives?'◆':'◇').join(' ');
    }
    const targets=game.enemies.filter(e=>e.alive).length;
    if(hudChanged('targets',targets))$('targets').textContent=String(targets).padStart(2,'0');
    if(hudChanged('score',game.score))$('score').textContent=String(game.score).padStart(5,'0');
    const shots=game.bullets.filter(b=>b.owner===game.player.id).length;
    if(hudChanged('ammo',shots)){
      $('ammo').textContent=Array.from({length:5},(_,i)=>i<5-shots?'●':'○').join(' ');
    }
    const mines=2-game.mines.filter(m=>m.owner===game.player.id).length;
    if(hudChanged('mines',mines))$('mines').textContent=mines;
    if(hudChanged('pause',paused)){
      const button=$('pause');
      button.textContent=paused?'▶':'Ⅱ';
      button.setAttribute('aria-label',paused?'ゲームを再開':'一時停止');
    }
  }
  function card(buttonText,label,title='',result=''){
    if(result)overlay.dataset.result=result;
    else delete overlay.dataset.result;
    $('run-stats').hidden=!result;
    $('card-title').textContent=title;$('card-title').hidden=!title;
    const lifeBonus=(game.state==='clear'||game.state==='won')&&(game.level+1)%5===0;
    $('life-bonus').hidden=!lifeBonus;
    primaryButton.textContent=buttonText;primaryButton.setAttribute('aria-label',label);
    overlay.hidden=false;$('announcement').textContent=(title||label)+(lifeBonus?' 残機＋1':'');
  }
  function showRunResult(){
    const won=game.state==='won';
    best=Math.max(best,game.score);try{localStorage.setItem(bestKey,String(best));}catch{}
    $('run-score').textContent=formatResult.format(game.score);
    $('run-mission-label').textContent=won?'クリア数':'到達ミッション';
    $('run-mission').textContent=`${game.level+1} / ${game.levels.length}`;
    $('run-destroyed').textContent=formatResult.format(game.destroyed);
    card('最初から挑戦','最初から挑戦',won?'完全制覇':'ゲームオーバー',game.state);
    if(active&&(document.activeElement===canvas||document.activeElement===document.body)){
      primaryButton.focus({preventScroll:true});
    }
  }
  function showState(){
    if(paused){card('▶','ゲームを再開','Ⅱ');return;}
    if(game.state==='playing'){overlay.hidden=true;return;}
    if(game.state==='clear')card('→','次のミッションへ','✓');
    if(game.state==='dead')card('↻','再出撃する','×');
    if(game.state==='gameover'||game.state==='won')showRunResult();
  }
  function clearInput(){keys.clear();firing=false;stick.x=stick.y=0;joystickPointer=null;$('joystick').firstElementChild.style.transform='';}
  function focusGame(){
    if(active&&game.state==='playing')canvas.focus({preventScroll:true});
  }
  function togglePause(){
    if(game.state!=='playing')return;
    paused=!paused;clearInput();syncMusic();showState();hud();
    if(paused)reportPlayHistory('checkpoint');
    else focusGame();
  }
  function pauseForInactivity(){
    clearInput();
    missionSounds?.stop();
    if(game.state==='playing'&&!paused)togglePause();
  }
  function setActive(next){
    if(active===next)return;
    active=next;
    if(active){
      previous=undefined;
      accumulator=0;
      frameId=requestAnimationFrame(frame);
    }else{
      cancelAnimationFrame(frameId);
      pauseForInactivity();
      audio?.suspend().catch(()=>{});
    }
  }
  function reportPlayHistory(event){
    onPlayHistory?.(event,Math.floor(playTicks/TICKS_PER_SECOND));
  }
  function primary(){
    if(!active)return;
    if(sound){try{enableAudio();}catch{}}
    const previousEnemies=game.enemies;
    if(paused){paused=false;}
    else if(game.state==='ready'||game.state==='gameover'||game.state==='won'){
      game.start();
      playTicks=0;
      reportPlayHistory('start');
      onCampaignProgress?.({level:0});
    }
    else if(game.state==='clear')game.next();
    else if(game.state==='dead')game.retry();
    if(game.enemies!==previousEnemies){missionSounds?.stop();game.beginIntro();}
    clearInput();lastState=game.state;stateAge=0;syncMusic();showState();hud();focusGame();
  }
  primaryButton.addEventListener('click',primary);$('pause').addEventListener('click',togglePause);
  volumeInput.addEventListener('input',()=>{
    volume=Number(volumeInput.value);
    applyVolume();
    try{localStorage.setItem(volumeKey,String(volume));}catch{}
  });
  volumeInput.addEventListener('focus',clearInput);
  volumeInput.addEventListener('blur',()=>{volumePointer=null;});
  volumeInput.addEventListener('pointerdown',e=>{
    if(e.button===0)volumePointer=e.pointerId;
  });
  function finishVolumeDrag(e){
    if(volumePointer!==e.pointerId)return;
    volumePointer=null;
    if(document.activeElement===volumeInput)focusGame();
  }
  window.addEventListener('pointerup',finishVolumeDrag);
  window.addEventListener('pointercancel',finishVolumeDrag);
  volumeInput.addEventListener('keydown',e=>{
    if(e.code==='Escape'&&active&&game.state==='playing'){
      e.stopPropagation();
      focusGame();
    }
  });
  $('sound').addEventListener('click',()=>{sound=!sound;applyVolume();$('sound').textContent=sound?'♫':'♪';$('sound').setAttribute('aria-pressed',String(sound));$('sound').setAttribute('aria-label',sound?'サウンドを無効にする':'サウンドを有効にする');if(sound)playEffect('sound-on');syncMusic();focusGame();});
  window.addEventListener('keydown',e=>{
    if(!active||e.target.tagName==='INPUT')return;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)&&e.target.tagName!=='BUTTON')e.preventDefault();
    if(e.repeat)return;
    if(e.code==='KeyP'||e.code==='Escape'){togglePause();return;}
    if(e.code==='KeyR'&&game.state==='dead'){primary();return;}
    keys.add(e.code);
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',pauseForInactivity);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseForInactivity();});
  function pointerPosition(e,element){
    const rect=element.getBoundingClientRect();
    if(rotatedPhone?.matches){
      return {x:e.clientY-rect.top,y:rect.right-e.clientX,width:rect.height,height:rect.width};
    }
    return {x:e.clientX-rect.left,y:e.clientY-rect.top,width:rect.width,height:rect.height};
  }
  function aim(e){
    const {x,y,width,height}=pointerPosition(e,canvas),scale=Math.min(width/WIDTH,height/HEIGHT);
    if(!scale)return;
    pointer.x=clamp((x-(width-WIDTH*scale)/2)/scale,BOUNDS.x,BOUNDS.x+BOUNDS.w);
    pointer.y=clamp((y-(height-HEIGHT*scale)/2)/scale,BOUNDS.y,BOUNDS.y+BOUNDS.h);
  }
  canvas.addEventListener('pointermove',aim);
  function plantMine(){
    if(active&&game.state==='playing'&&!paused)game.plant();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'||e.button!==0)return;
    aim(e);
    focusGame();
    if(e.pointerType!=='touch')firing=true;
  });
  canvas.addEventListener('mousedown',e=>{
    if(e.sourceCapabilities?.firesTouchEvents||(e.button!==0&&e.button!==2))return;
    focusGame();
    if(e.button===2){
      e.preventDefault();
      plantMine();
      return;
    }
    aim(e);
    firing=true;
  });
  window.addEventListener('mouseup',e=>{if(e.button===0)firing=false;});
  window.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')firing=false;});
  window.addEventListener('pointercancel',()=>{firing=false;});
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  const joy=$('joystick');
  function moveStick(e){
    const {x,y,width,height}=pointerPosition(e,joy);
    const dx=(x-width/2)/28,dy=(y-height/2)/28,n=Math.max(1,Math.hypot(dx,dy));
    stick.x=dx/n;stick.y=dy/n;
    joy.firstElementChild.style.transform=`translate(${stick.x*22}px,${stick.y*22}px)`;
  }
  joy.addEventListener('pointerdown',e=>{joystickPointer=e.pointerId;joy.setPointerCapture(e.pointerId);moveStick(e);});
  joy.addEventListener('pointermove',e=>{if(e.pointerId===joystickPointer)moveStick(e);});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])joy.addEventListener(name,()=>{joystickPointer=null;stick.x=stick.y=0;joy.firstElementChild.style.transform='';});
  $('touch-fire').addEventListener('pointerdown',e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);firing=true;});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])$('touch-fire').addEventListener(name,()=>{firing=false;});
  $('touch-mine').addEventListener('pointerdown',e=>{e.preventDefault();plantMine();});

  function frame(now){
    const elapsed=previous===undefined?0:Math.min((now-previous)/1000,.06);previous=now;
    accumulator+=elapsed;
    while(accumulator>=GAME_STEP){
      if(!paused){
        if(onPlayHistory&&game.state==='playing'&&++playTicks%(15*TICKS_PER_SECOND)===0)reportPlayHistory('checkpoint');
        game.update(GAME_STEP,{x:Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))+stick.x,y:Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'))+stick.y,aim:pointer,fire:firing});
        for(const event of game.events)eventSound(event.type);game.events.length=0;
        if(game.state!==lastState){
          lastState=game.state;stateAge=0;clearInput();resultSound(game.state);
          if(game.state==='clear'||game.state==='won'){
            onCampaignProgress?.({level:game.level+1,score:game.score,destroyed:game.destroyed});
          }
          if(game.state==='gameover'||game.state==='won'){
            reportPlayHistory(game.state);
            onRunEnd?.({score:game.score,level:game.level+1,destroyed:game.destroyed});
          }
          if(game.state==='clear'||game.state==='dead')reportPlayHistory('checkpoint');
        }
        if(game.state!=='ready'&&game.state!=='playing'){stateAge+=GAME_STEP;if(stateAge>=.8&&overlay.hidden)showState();}
      }
      accumulator-=GAME_STEP;
    }
    syncMusic();render();hud();frameId=requestAnimationFrame(frame);
  }
  if(initialCard){
    card('▶',initialCard.label,initialCard.title);
    if(initialCard.announcement)$('announcement').textContent=initialCard.announcement;
  }
  hud();frameId=requestAnimationFrame(frame);
  return {setActive,pause:pauseForInactivity};
}
