import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTabletAssets } from './tablet-assets.mjs';

const output = resolve(process.argv[2] ?? fileURLToPath(new URL(
  '../../FiveM-Mods/resources/[standalone]/relife_tanks/html/', import.meta.url,
)));
const {files} = await buildTabletAssets();
await mkdir(resolve(output, 'sounds'), {recursive:true});
await Promise.all(Object.entries(files).map(([name, data]) => writeFile(resolve(output, name), data)));
