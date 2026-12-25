// node demo/serve.mjs [port]. Loopback only: the overlay page on port, the simulated game on port + 1.
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname} from 'node:path';

const TYPES = {'.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8'};
const port = Number(process.argv[2] ?? 4178);
// The same strictness as the web app, so the overlay cannot come to rely on inline styles or outside hosts.
const POLICY = `default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; frame-src http://127.0.0.1:${port + 1}`;

async function serve(request, response) {
  const {pathname} = new URL(request.url, 'http://127.0.0.1');
  if (pathname === '/') return response.writeHead(302, {location: '/demo/index.html'}).end();
  if (!/^\/(src|demo)\/[a-z-]+\.(html|js|css)$/.test(pathname)) return response.writeHead(404).end();
  try {
    const content = await readFile(new URL('..' + pathname, import.meta.url));
    response.writeHead(200, {'content-type': TYPES[extname(pathname)], 'cache-control': 'no-store', 'content-security-policy': POLICY}).end(content);
  } catch {
    response.writeHead(404).end();
  }
}
for (const each of [port, port + 1]) createServer(serve).listen(each, '127.0.0.1');
console.log(`模拟演示 http://127.0.0.1:${port}/`);
