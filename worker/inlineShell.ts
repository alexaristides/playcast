/**
 * Serves the built web app (HTML, JS, CSS) from inside the Worker.
 *
 * Normally Cloudflare's static-asset layer serves those files and this is not used. It exists for
 * `npm run deploy:cf:inline`, which deploys from a machine that cannot use Cloudflare's direct file
 * upload (see scripts/deploy-cf-inline.mjs). The artwork still comes from the static-asset layer.
 */

export interface ShellFile {
  body: ArrayBuffer;
  /** Content-Type header. */
  type: string;
  /** Quoted entity tag made from the file's contents. */
  etag: string;
  /** The file name carries a content hash, so browsers may keep it for good. */
  immutable: boolean;
}

interface FetchHandler<E> {
  fetch(request: Request, env: E, ctx?: unknown): Response | Promise<Response>;
}

/** A page of the app (`/`, `/play/ABCD`) rather than a file: no extension on the last part. */
function isPageRoute(path: string): boolean {
  const last = path.slice(path.lastIndexOf('/') + 1);
  return !last.includes('.');
}

function respond(file: ShellFile, request: Request): Response {
  const headers = new Headers({
    'content-type': file.type,
    etag: file.etag,
    'cache-control': file.immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
  });
  const seen = request.headers.get('if-none-match');
  if (seen && seen.split(',').some((tag) => tag.trim().replace(/^W\//, '') === file.etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === 'HEAD' ? null : file.body, { headers });
}

/**
 * Wraps the Worker so that the given files, keyed by URL path, are answered here. Page routes get
 * `/index.html`. The socket, the API, writes and every other file go to the wrapped Worker.
 */
export function withInlineShell<E>(inner: FetchHandler<E>, files: Record<string, ShellFile>): FetchHandler<E> {
  const index: ShellFile | undefined = files['/index.html'];
  return {
    fetch(request, env, ctx) {
      const path = new URL(request.url).pathname;
      const reading = request.method === 'GET' || request.method === 'HEAD';
      if (!reading || path === '/ws' || path.startsWith('/api/')) return inner.fetch(request, env, ctx);
      const file = Object.hasOwn(files, path) ? files[path] : isPageRoute(path) ? index : undefined;
      return file ? respond(file, request) : inner.fetch(request, env, ctx);
    },
  };
}
