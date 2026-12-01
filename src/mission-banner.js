export const START_BANNER_SECONDS = .6;

// Use the simulation clocks so pause, retry and muted playback stay in sync.
export function missionBanner(game,paused=false){
  if(paused||game.state!=='playing')return null;
  if(game.introRemaining>0)return {phase:'intro',title:game.levels[game.level].name||'ミッション',opacity:1};
  if(game.time<START_BANNER_SECONDS)return {phase:'start',title:'START',opacity:Math.min(1,(START_BANNER_SECONDS-game.time)/.15)};
  return null;
}
