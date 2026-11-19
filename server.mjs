import {mergeResearch} from './public/research-data.mjs';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {createStore, atomicWrite} from './lib/storage.mjs';
import {AppError} from './lib/validation.mjs';
import {createResearchAssistant} from './lib/ai.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MIME = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8','.md':'text/markdown; charset=utf-8','.csv':'text/csv; charset=utf-8','.ics':'text/calendar; charset=utf-8','.woff2':'font/woff2'};
const MAX_BODY = 20_000_000;
function reply(res, status, data, extra = {}) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra});
  res.end(JSON.stringify(data));
}
function revision(req) {
  const raw = req.headers['if-match'];
  if (typeof raw !== 'string' || !/^(?:\d+|"\d+")$/.test(raw)) throw new AppError('Supply the current revision in If-Match.', 428);
  return Number(raw.replaceAll('"', ''));
}
async function readJSON(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new AppError('Use application/json for this request.', 415);
  if (Number(req.headers['content-length']) > MAX_BODY) throw new AppError('Request exceeds the 20 MB limit.', 413);
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length; if (size > MAX_BODY) throw new AppError('Request exceeds the 20 MB limit.', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new AppError('Request is not valid JSON.', 400); }
}
function safeName(name) {
  if (typeof name !== 'string' || name.length > 220 || !/^[a-zA-Z0-9][a-zA-Z0-9._ -]*\.(?:html|json|md|csv|ics|txt)$/i.test(name) || name.includes('..') || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(name)) throw new AppError('Use a simple export filename ending in html, json, md, csv, ics or txt.', 422);
  return name;
}
async function containedFile(base, relative) {
  const file = path.resolve(base, relative);
  if (!file.startsWith(base + path.sep)) throw new AppError('Path is outside the public directory.', 403);
  let real;
  try { real = await fs.realpath(file); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') throw new AppError('File not found.', 404); throw e; }
  if (!real.startsWith(base + path.sep)) throw new AppError('Path is outside the public directory.', 403);
  const stat = await fs.stat(real);
  if (!stat.isFile()) throw new AppError('File not found.', 404);
  return {real, size:stat.size};
}
export async function startServer(options = {}) {
  const assistant = createResearchAssistant(options.aiOptions);
  const port = options.port ?? Number(process.env.PORT ?? 48765);
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be an integer from 0 to 65535.');
  const requestedData = path.resolve(options.dataPath ?? process.env.EXPLORER_DATA_DIR ?? path.join(ROOT, 'data'));
  const store = await createStore(requestedData);
  let publicPath, realExports;
  try {
    publicPath = await fs.realpath(options.publicPath ?? path.join(ROOT, 'public'));
    const exportPath = path.resolve(options.exportPath ?? process.env.EXPLORER_EXPORT_DIR ?? (requestedData === path.join(ROOT,'data') ? path.join(ROOT, 'exports') : path.join(store.dataPath, 'exports')));
    await fs.mkdir(exportPath, {recursive:true});
    realExports = await fs.realpath(exportPath);
  } catch (error) { await store.close(); throw error; }
  let listeningPort = port;
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'");
    try {
      const hosts = ['127.0.0.1:' + listeningPort, 'localhost:' + listeningPort];
      if (!hosts.includes(req.headers.host)) throw new AppError('This service accepts only its local host address.', 403);
      if (req.headers.origin && !hosts.map(h => 'http://' + h).includes(req.headers.origin)) throw new AppError('Cross-origin access is not allowed.', 403);
      if (req.headers['sec-fetch-site'] === 'cross-site') throw new AppError('Cross-site access is not allowed.', 403);
      const rawPath = (req.url || '/').split('?')[0];
      let pathname;
      try { pathname = decodeURIComponent(rawPath); } catch { throw new AppError('Invalid URL encoding.', 400); }
      if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').some(part => part === '..' || part === '.')) throw new AppError('Invalid request path.', 403);
      if (pathname === '/api/health' && req.method === 'GET') return reply(res, 200, {ok:true, version:'1.0.0', dataPath:store.dataPath, exportPath:realExports});
      if (pathname === '/api/stop' && req.method === 'POST') { const body=await readJSON(req);if(body?.confirm!==true)throw new AppError('Explicit stop confirmation required.',422);reply(res,200,{stopping:true});setImmediate(()=>close().catch(()=>{}));return; }
      if (pathname === '/api/ai/status' && req.method === 'GET') return reply(res,200,await assistant.status());
      if (pathname === '/api/ai/research' && req.method === 'POST') { const body=await readJSON(req); const base=JSON.parse(await fs.readFile(path.join(publicPath,'data/research.json'),'utf8'));let expansion;try{expansion=JSON.parse(await fs.readFile(path.join(publicPath,'data/research-expansion.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}const research=mergeResearch(base,expansion); return reply(res,200,await assistant.run(body,research)); }
      if (pathname === '/api/state' && req.method === 'GET') { const state = store.read(); return reply(res, 200, state, {ETag:'"' + state.revision + '"'}); }
      if (pathname === '/api/state' && req.method === 'PUT') {
        const expected = revision(req); const input = await readJSON(req);
        const state = await store.replace(input, expected);
        return reply(res, 200, state, {ETag:'"' + state.revision + '"'});
      }
      if (pathname === '/api/export' && req.method === 'GET') {
        const state = store.read();
        return reply(res, 200, state, {'Content-Disposition':'attachment; filename="explorer-backup-' + new Date().toISOString().slice(0,10) + '.json"'});
      }
      if (pathname === '/api/import' && req.method === 'POST') {
        const expected = revision(req); const body = await readJSON(req);
        const input = body && typeof body === 'object' && Object.hasOwn(body, 'state') ? body.state : body;
        const state = await store.replace(input, expected, 'pre-import');
        return reply(res, 200, state);
      }
      if (pathname === '/api/save-export' && req.method === 'POST') {
        const body = await readJSON(req);
        if (!body || typeof body !== 'object') throw new AppError('Export must be an object.', 422);
        if (typeof body.name !== 'string' || body.name.length > 140) throw new AppError('Export filenames must be at most 140 characters.', 422);
        let name = safeName(body.name);
        if (typeof body.content !== 'string' || Buffer.byteLength(body.content) > 18_000_000) throw new AppError('Export content must be text no larger than 18 MB.', 422);
        const ext = path.extname(name), stem = name.slice(0, -ext.length);
        // Every export is retained: two clicks cannot overwrite an earlier artifact.
        name = stem + '-' + new Date().toISOString().replace(/[:.]/g,'-') + '-' + randomUUID().slice(0,8) + ext;
        await atomicWrite(path.join(realExports,name),body.content);
        return reply(res,201,{name,path:path.join(realExports,name),url:'/exports/' + encodeURIComponent(name)});
      }
      if (pathname === '/api/exports' && req.method === 'GET') {
        const entries = await fs.readdir(realExports, {withFileTypes:true});
        const files = await Promise.all(entries.filter(e=>e.isFile() && !e.name.includes('.tmp-')).slice(-500).map(async entry => {
          const stat = await fs.stat(path.join(realExports, entry.name));
          return {name:entry.name,bytes:stat.size,modified:stat.mtime.toISOString(),url:'/exports/' + encodeURIComponent(entry.name)};
        }));
        return reply(res,200,{files:files.sort((a,b)=>b.modified.localeCompare(a.modified))});
      }
      if (pathname.startsWith('/api/')) throw new AppError('API route or method not found.',404);
      if (!['GET','HEAD'].includes(req.method)) throw new AppError('Method not allowed.',405);
      let base = publicPath, relative = pathname === '/' ? 'index.html' : pathname.slice(1), attachment = false;
      if (pathname.startsWith('/exports/')) { base = realExports; relative = safeName(pathname.slice('/exports/'.length)); attachment = true; }
      const {real,size} = await containedFile(base,relative);
      res.writeHead(200,{'Content-Type':MIME[path.extname(real).toLowerCase()] || 'application/octet-stream','Content-Length':size,'Cache-Control':'no-cache',...(attachment?{'Content-Disposition':'attachment; filename="' + path.basename(real) + '"'}:{})});
      if (req.method === 'HEAD') return res.end();
      res.end(await fs.readFile(real));
    } catch (error) {
      if (res.headersSent) return res.end();
      const status = error instanceof AppError ? error.status : 500;
      if (status === 500) console.error('Explorer request failed:', error.code || error.name);
      reply(res,status,{error:status === 500 ? 'Local storage or server error. Your last saved data has been retained; retry or inspect the local server log.' : error.message});
    }
  });
  server.requestTimeout = 30_000; server.headersTimeout = 15_000; server.keepAliveTimeout = 5_000;
  try { await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});}); }
  catch (error) { await store.close(); throw error; }
  listeningPort = server.address().port;
  let closePromise;
  const close = () => closePromise ??= (async()=>{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));await store.close();})();
  return {server,store,url:'http://127.0.0.1:' + listeningPort,exportPath:realExports,close};
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const app = await startServer();
    console.log('Explorer local preview: ' + app.url);
    console.log('Data: ' + app.store.dataPath);
    console.log('Exports: ' + app.exportPath);
    for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>app.close().then(()=>process.exit(0),()=>process.exit(1)));
  } catch (error) { console.error('Explorer could not start: ' + error.message); process.exitCode = 1; }
}
