import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { dirname, resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { spawn } from 'node:child_process';
const root = resolve(dirname(fileURLToPath(import.meta.url)), 'dist');
const args = process.argv.slice(2), lan = args.includes('--lan');
const port = Number(process.env.ROSCHERK_PORT || 5180);
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('ROSCHERK_PORT: укажите порт от 1 до 65535.'); process.exit(1); }
try { await access(resolve(root, 'index.html')); } catch { console.error('Сначала выполните npm run build (или pnpm build).'); process.exit(1); }
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.ttf':'font/ttf','.wasm':'application/wasm','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.txt':'text/plain; charset=utf-8'};
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-cache'); res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, {Allow:'GET, HEAD'}); res.end('Method not allowed'); return; }
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path.includes('\\') || path.includes('\0') || path.split('/').some(part => part.startsWith('.'))) { res.writeHead(403); res.end('Forbidden'); return; }
    const file = resolve(root, path === '/' ? 'index.html' : '.' + path);
    if (!file.startsWith(root + sep)) { res.writeHead(403); res.end('Forbidden'); return; }
    const info = await stat(file);
    if (!info.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, {'Content-Type':types[extname(file)] || 'application/octet-stream','Content-Length':info.size});
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = createReadStream(file); stream.on('error', () => res.destroy()); stream.pipe(res);
  } catch (error) { res.writeHead(error instanceof URIError ? 400 : 404); res.end('Not found'); }
});
server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? `Порт ${port} уже занят. Закройте другую копию сервиса или задайте ROSCHERK_PORT.` : error.message); process.exitCode = 1; });
server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  const local = `http://127.0.0.1:${port}`;
  console.log(`Росчерк: ${local}\nФайлы обрабатываются в браузере. Остановка: Ctrl+C.`);
  if (lan) for (const entries of Object.values(networkInterfaces())) for (const entry of entries || []) if (entry.family === 'IPv4' && !entry.internal) console.log(`В вашей сети: http://${entry.address}:${port}`);
  if (args.includes('--open')) {
    const command = process.platform === 'darwin' ? ['open',[local]] : process.platform === 'win32' ? ['cmd',['/c','start','',local]] : ['xdg-open',[local]];
    spawn(command[0], command[1], {stdio:'ignore'}).on('error', () => console.log(`Откройте ${local} в браузере.`));
  }
});
