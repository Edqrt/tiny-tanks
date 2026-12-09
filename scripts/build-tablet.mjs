import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTabletAssets } from './tablet-assets.mjs';
import { MISSION_CLEAR_SCORE } from '../src/engine.js';
import { getEnemyProfile } from '../src/enemy-profiles.js';
import { TILE_LEVELS } from '../src/levels.js';
import { INTRO_SECONDS } from '../src/mission-intro.js';

const output = resolve(process.argv[2] ?? fileURLToPath(new URL(
  '../../FiveM-Mods/resources/[standalone]/relife_tanks/html/', import.meta.url,
)));
const {files} = await buildTabletAssets();
let score = 0, destroyed = 0;
const missions = TILE_LEVELS.map(({enemies}) => {
  score += MISSION_CLEAR_SCORE + enemies.reduce((total, enemy) => total + getEnemyProfile(enemy.type).score, 0);
  destroyed += enemies.length;
  return {score, destroyed};
});
files['campaign.json'] = JSON.stringify({introMs: INTRO_SECONDS * 1000, missions}) + '\n';
await mkdir(resolve(output, 'sounds'), {recursive:true});
await Promise.all(Object.entries(files).map(([name, data]) => writeFile(resolve(output, name), data)));
