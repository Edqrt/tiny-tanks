import { watch } from 'node:fs';
import { buildTabletAssets, tabletSource } from './tablet-assets.mjs';

const types = {
  'index.html':'text/html; charset=utf-8',
  'style.css':'text/css; charset=utf-8',
  'game.bundle.js':'text/javascript; charset=utf-8',
  'sounds/tiny-tanks-original.sf2':'application/octet-stream',
};

export async function createTabletPreview() {
  const build = () => buildTabletAssets({liveReload:true});
  let current = await build();
  const listeners = new Set();
  let timer;
  let rebuilding = false;
  let pending = false;

  async function rebuild() {
    pending = true;
    if (rebuilding) return;
    rebuilding = true;
    while (pending) {
      pending = false;
      try {
        const assets = await build();
        if (assets.revision === current.revision) continue;
        current = assets;
        for (const response of listeners) response.write(`data: ${current.revision}\n\n`);
      } catch (error) {
        console.error('タブレット版の更新に失敗しました。', error.message);
      }
    }
    rebuilding = false;
  }

  const watcher = watch(tabletSource, {recursive:true}, (_event, filename) => {
    if (filename && !/\.(js|html|css)$/i.test(filename)) return;
    clearTimeout(timer);
    timer = setTimeout(rebuild, 80);
  });
  watcher.unref();

  return function serveTablet(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, {'Allow':'GET, HEAD'}).end();
      return;
    }
    if (pathname === '/tablet') {
      res.writeHead(308, {'Location':'/tablet/'}).end();
      return;
    }

    const file = pathname.slice('/tablet/'.length) || 'index.html';
    if (file === 'events' && req.method === 'GET') {
      res.writeHead(200, {'Content-Type':'text/event-stream', 'Cache-Control':'no-store'});
      listeners.add(res);
      res.on('close', () => listeners.delete(res));
      res.write(`data: ${current.revision}\n\n`);
    } else if (Object.hasOwn(current.files, file)) {
      const type = file.endsWith('.wav') ? 'audio/wav' : types[file];
      res.writeHead(200, {'Content-Type':type, 'Cache-Control':'no-store'});
      res.end(req.method === 'HEAD' ? undefined : current.files[file]);
    } else {
      res.writeHead(404).end();
    }
  };
}
