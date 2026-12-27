import { describe, expect, it } from 'vitest';
import { withInlineShell, type ShellFile } from '../../worker/inlineShell';

const bytes = (text: string): ArrayBuffer => new TextEncoder().encode(text).buffer as ArrayBuffer;

const files: Record<string, ShellFile> = {
  '/index.html': { body: bytes('<!doctype html>app'), type: 'text/html; charset=utf-8', etag: '"aaa"', immutable: false },
  '/assets/index-CDcuA6_8.js': { body: bytes('console.log(1)'), type: 'text/javascript; charset=utf-8', etag: '"bbb"', immutable: true },
};

/** Stands in for the real Worker: says which request reached it. */
const inner = { fetch: (request: Request) => new Response(`inner ${request.method} ${new URL(request.url).pathname}`, { status: 299 }) };
const app = withInlineShell(inner, files);
const get = (path: string, init?: RequestInit) => app.fetch(new Request(`https://fun.example${path}`, init), {});

describe('Worker: built web app served from inside the Worker (inline deploy)', () => {
  it('serves the app for the TV page, a phone join link and the index file itself', async () => {
    for (const path of ['/', '/play/ABCD', '/play/ABCD/', '/index.html', '/anything/else']) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get('content-type'), path).toBe('text/html; charset=utf-8');
      expect(res.headers.get('cache-control'), path).toBe('public, max-age=0, must-revalidate');
      expect(await res.text(), path).toBe('<!doctype html>app');
    }
  });

  it('serves the hashed script with its type and lets browsers keep it', async () => {
    const res = await get('/assets/index-CDcuA6_8.js');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(res.headers.get('etag')).toBe('"bbb"');
    expect(await res.text()).toBe('console.log(1)');
  });

  it('never answers the game socket, the API or a write itself', async () => {
    expect(await (await get('/ws?room=ABCD')).text()).toBe('inner GET /ws');
    expect(await (await get('/api/health')).text()).toBe('inner GET /api/health');
    expect(await (await get('/api/games')).text()).toBe('inner GET /api/games');
    expect(await (await get('/', { method: 'POST' })).text()).toBe('inner POST /');
  });

  it('passes every other file on (artwork, and a script from an older build), never the app page', async () => {
    for (const path of ['/art/lobby-neon.jpg', '/assets/index-OLDHASH1.js', '/favicon.ico', '/play/x.png']) {
      const res = await get(path);
      expect(res.status, path).toBe(299);
      expect(await res.text(), path).toBe(`inner GET ${path}`);
    }
  });

  it('answers 304 with no body when the browser already has the file', async () => {
    for (const header of ['"bbb"', 'W/"bbb"', '"zzz", "bbb"']) {
      const res = await get('/assets/index-CDcuA6_8.js', { headers: { 'if-none-match': header } });
      expect(res.status, header).toBe(304);
      expect(await res.text(), header).toBe('');
    }
    expect((await get('/assets/index-CDcuA6_8.js', { headers: { 'if-none-match': '"old"' } })).status).toBe(200);
  });

  it('answers HEAD with the headers and no body', async () => {
    const res = await get('/', { method: 'HEAD' });
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe('"aaa"');
    expect(await res.text()).toBe('');
  });

  it('is not fooled by a path named like an object method', async () => {
    const res = await get('/constructor');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<!doctype html>app');
    expect((await get('/toString.js')).status).toBe(299);
  });
});
