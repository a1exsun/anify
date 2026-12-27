// Serves two production builds on one origin: the page before and after a UE scene and error reports are configured. It also takes the reports.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const builds = { old: process.env.ANIFY_E2E_OLD_BUILD!, new: process.env.ANIFY_E2E_NEW_BUILD! };
const TYPES: Record<string, string> = {
  '.css': 'text/css', '.html': 'text/html', '.jpg': 'image/jpeg', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp',
};
let build: keyof typeof builds = 'new';
let reports: string[] = [];

/** The rules this project emits: a path or a trailing `*`, then headers to set or, after `!`, to remove. */
async function headersFor(pathname: string): Promise<Record<string, string>> {
  const file = await readFile(join(builds[build], '_headers'), 'utf8').catch(() => '');
  const headers: Record<string, string> = {};
  let applies = false;
  for (const line of file.split('\n').filter(Boolean)) {
    if (!line.startsWith(' ')) applies = line.endsWith('*') ? pathname.startsWith(line.slice(0, -1)) : pathname === line;
    else if (applies && line.trim().startsWith('!')) delete headers[line.trim().slice(2)];
    else if (applies) headers[line.slice(0, line.indexOf(':')).trim()] = line.slice(line.indexOf(':') + 1).trim();
  }
  return headers;
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url!, 'http://localhost');
  if (pathname === '/__build' && !request.headers['sec-fetch-mode']) {
    for await (const chunk of request) build = String(chunk) as keyof typeof builds;
    return void response.end(build);
  }
  if (pathname === '/api/1/envelope/') {
    let report = '';
    for await (const chunk of request) report += chunk;
    reports.push(report);
    return void response.setHeader('Content-Type', 'application/json').end('{}');
  }
  if (pathname === '/__reports' && !request.headers['sec-fetch-mode']) {
    if (request.method === 'DELETE') reports = [];
    return void response.end(JSON.stringify(reports));
  }
  // Every API answer comes from the test, so one that reaches this server is missing there.
  if (/^\/(api|r2)\//.test(pathname)) return void response.writeHead(501).end();
  const name = extname(pathname) ? normalize(pathname) : 'index.html';
  const body = await readFile(join(builds[build], name)).catch(() => null);
  response.writeHead(body ? 200 : 404, {
    'Cache-Control': 'no-cache', 'Content-Type': TYPES[extname(name)] ?? 'application/octet-stream', ...await headersFor(pathname),
  });
  response.end(body);
}).listen(Number(process.env.ANIFY_E2E_PORT), '127.0.0.1');
