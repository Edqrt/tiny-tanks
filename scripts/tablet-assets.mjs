import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
export const tabletSource = new URL('../src/', import.meta.url);
const buildOptions = {
  absWorkingDir:root,
  bundle:true,
  target:'es2022',
  minify:true,
  write:false,
  plugins:[{
    name:'tablet-music-bank',
    setup(builder) {
      builder.onResolve({filter:/^\.\/music-bank\.js$/}, () => ({
        path:resolve(root, 'src/tablet-music-bank.js'),
      }));
    },
  }],
};

export async function buildTabletAssets({liveReload = false} = {}) {
  const [page, styles, {outputFiles:[bundle]}, {outputFiles:[audioGenerator]}] = await Promise.all([
    readFile(new URL('index.html', tabletSource), 'utf8'),
    readFile(new URL('style.css', tabletSource), 'utf8'),
    build({
      ...buildOptions,
      entryPoints:['src/tablet.js'],
      format:'iife',
      platform:'browser',
    }),
    build({
      ...buildOptions,
      entryPoints:['scripts/tablet-sounds.mjs'],
      format:'esm',
      platform:'node',
    }),
  ]);
  const section = page.match(/<section class="game-section"[\s\S]*?<\/section>/)?.[0];
  if (!section) throw new Error('src/index.html にゲーム画面が見つかりません。');

  const css = styles.replace(/^\uFEFF?@import[^\n]*\n/, '');
  // Load a new generator module when the instrument bank or score changes during development.
  const {sounds} = await import(`data:text/javascript;base64,${Buffer.from(audioGenerator.contents).toString('base64')}`);
  const hash = createHash('sha256').update(section).update(css).update(bundle.contents);
  for (const [name, content] of Object.entries(sounds)) hash.update(name).update(content);
  const revision = hash.digest('hex').slice(0, 12);
  const reload = liveReload ? `
  <script>
    const changes = new EventSource('/tablet/events');
    changes.onmessage = event => {
      if (event.data !== '${revision}') {
        changes.close();
        location.reload();
      }
    };
  </script>
` : '\n';
  return {
    revision,
    files: {
      'index.html':`<!doctype html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TINY TANKS</title>
  <link rel="stylesheet" href="style.css?v=${revision}">
  <script src="game.bundle.js?v=${revision}" defer></script>
</head>
<body>
  <main class="shell">
    ${section}
  </main>${reload}</body>
</html>
`,
      'style.css':css,
      'game.bundle.js':bundle.contents,
      ...sounds,
    },
  };
}
