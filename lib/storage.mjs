import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {AppError, defaultState, validateState} from './validation.mjs';

async function exists(file) { try { await fs.access(file); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } }
async function regular(file, allowMissing = true) {
  try { const s = await fs.lstat(file); if (!s.isFile() || s.isSymbolicLink()) throw new AppError('Storage target must be a regular file.', 500); }
  catch (e) { if (!(allowMissing && e.code === 'ENOENT')) throw e; }
}
export async function atomicWrite(file, content) {
  await regular(file);
  const temporary = file + '.tmp-' + randomUUID();
  let handle;
  try {
    handle = await fs.open(temporary, 'wx', 0o600);
    await handle.writeFile(content, 'utf8'); await handle.sync(); await handle.close(); handle = null;
    await fs.rename(temporary, file);
  } finally {
    if (handle) await handle.close().catch(() => {});
    await fs.unlink(temporary).catch(e => { if (e.code !== 'ENOENT') throw e; });
  }
}
export async function createStore(dataPath, {lock = true} = {}) {
  dataPath = path.resolve(dataPath);
  await fs.mkdir(dataPath, {recursive: true});
  dataPath = await fs.realpath(dataPath);
  const file = path.join(dataPath, 'state.json');
  const backupPath = path.join(dataPath, 'backups');
  const lockPath = path.join(dataPath, '.writer.lock');
  const token = randomUUID();
  if (lock) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try { await fs.writeFile(lockPath, JSON.stringify({pid: process.pid, token}), {flag: 'wx', mode: 0o600}); break; }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        await regular(lockPath, false);
        let previous;
        try { previous = JSON.parse(await fs.readFile(lockPath, 'utf8')); } catch { throw new AppError('Writer lock is unreadable; inspect it before restarting.', 503); }
        if (!Number.isSafeInteger(previous.pid) || previous.pid <= 0) throw new AppError('Writer lock is invalid; inspect it before restarting.', 503);
        let alive = true;
        try { process.kill(previous.pid, 0); } catch (e) { if (e.code === 'ESRCH') alive = false; }
        if (alive || attempt > 0) throw new AppError('Another Explorer writer owns this data directory.', 503);
        if (await fs.readFile(lockPath, 'utf8') !== JSON.stringify(previous)) throw new AppError('Writer lock changed; retry startup.', 503);
        await fs.unlink(lockPath);
      }
    }
  }
  let state;
  const unlock = async () => {
    if (!lock) return;
    try { const current = JSON.parse(await fs.readFile(lockPath, 'utf8')); if (current.token === token) await fs.unlink(lockPath); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  };
  try {
    await fs.mkdir(backupPath, {recursive: true});
    await regular(file);
    if (await exists(file)) state = validateState(JSON.parse(await fs.readFile(file, 'utf8')));
    else { state = defaultState(); await atomicWrite(file, JSON.stringify(state, null, 2)); }
  } catch (error) { await unlock(); throw error; }
  let queue = Promise.resolve();
  let closed = false;
  const enqueue = action => {
    if (closed) return Promise.reject(new AppError('Storage is closing.', 503));
    const result = queue.then(action); queue = result.catch(() => {}); return result;
  };
  return {
    dataPath, file, backupPath,
    read: () => structuredClone(state),
    replace(input, expectedRevision, reason = 'save') {
      // Validate before entering the write queue, without modifying memory or disk.
      let validated;
      try { validated = validateState(input); } catch (e) { return Promise.reject(e); }
      return enqueue(async () => {
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new AppError('Supply the current revision in If-Match.', 428);
        if (expectedRevision !== state.revision) throw new AppError('This workspace changed in another tab. Reload before saving.', 409);
        const next = {...validated, revision: state.revision + 1};
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const backupName = timestamp + '-r' + state.revision + '-' + reason + '-' + randomUUID().slice(0, 8) + '.json';
        await atomicWrite(path.join(backupPath, backupName), JSON.stringify(state, null, 2));
        await atomicWrite(file, JSON.stringify(next, null, 2));
        state = next;
        return structuredClone(state);
      });
    },
    async close() { closed = true; await queue; await unlock(); }
  };
}
