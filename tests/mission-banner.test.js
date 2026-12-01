import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../src/engine.js';
import {missionBanner,START_BANNER_SECONDS} from '../src/mission-banner.js';

test('stage title switches to START at the exact intro boundary',()=>{
  const game=new Game(()=>.5);
  assert.equal(missionBanner(game),null);
  game.start();game.beginIntro();
  game.levels[0].name='作戦 <テスト> & 防衛';
  for(let i=0;i<479;i++)game.update(1/120);
  assert.deepEqual(missionBanner(game),{
    phase:'intro',title:'作戦 <テスト> & 防衛',opacity:1,
  });
  game.update(1/120);
  assert.equal(game.introRemaining,0);assert.equal(game.time,0);
  assert.equal(missionBanner(game).title,'START');
  assert.equal(missionBanner(game).opacity,1);
  game.time=START_BANNER_SECONDS-.1;
  assert.ok(missionBanner(game).opacity>0&&missionBanner(game).opacity<1);
  game.time=START_BANNER_SECONDS;
  assert.equal(missionBanner(game),null);
});

test('pause hides the banner without consuming either phase',()=>{
  const game=new Game(()=>.5);game.start();game.beginIntro();
  const intro=missionBanner(game);
  assert.equal(missionBanner(game,true),null);
  assert.deepEqual(missionBanner(game),intro);
  game.introRemaining=0;game.time=START_BANNER_SECONDS-.1;
  const start=missionBanner(game);
  assert.equal(missionBanner(game,true),null);
  assert.deepEqual(missionBanner(game),start);
  for(const state of ['dead','clear','won','gameover']){
    game.state=state;assert.equal(missionBanner(game),null);
  }
});

test('next mission and retry show their stage title again',()=>{
  const game=new Game(()=>.5);game.start();game.time=10;
  game.state='clear';game.next();game.beginIntro();
  assert.equal(missionBanner(game).title,game.levels[1].name);
  game.state='dead';game.retry();game.beginIntro();
  assert.equal(missionBanner(game).phase,'intro');
  assert.equal(missionBanner(game).title,game.levels[1].name);
});
