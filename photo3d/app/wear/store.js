/* What is kept on this headset, the locker, and the backup. Nothing here goes online.
   The locker: every locked thing is scrambled (AES-GCM) with a random key; that key is itself
   scrambled with the password (PBKDF2). The password is never kept, so it cannot be recovered. */
const made = new Promise((ok, no) => { const r = indexedDB.open('photo3d-wear', 2); r.onupgradeneeded = () => { for (const s of ['dresses', 'looks', 'shots']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const main = new Promise((ok, no) => { const r = indexedDB.open('photo3d', 2); r.onupgradeneeded = e => { if (e.oldVersion < 1) r.result.createObjectStore('photos', { keyPath: 'id' }); r.result.createObjectStore('models', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = (db, s, m, f) => db.then(d => new Promise((ok, no) => { const t = d.transaction(s, m), r = f(t.objectStore(s)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('storage is full')); }));
const KIND = { dresses: made, looks: made, shots: made, photos: main, models: main }, raw = (s, m, f) => run(KIND[s], s, m, f);

/* any mix of words, numbers, number arrays and pictures, as one file and back */
export async function pack(v) { const parts = []; let at = 0; const add = (b, n, t) => { parts.push(b); const r = { $: t, at, n }; at += n; return r; }, go = x => x instanceof Blob ? { ...add(x, x.size, 'blob'), type: x.type } : ArrayBuffer.isView(x) ? add(x, x.byteLength, x.constructor.name) : Array.isArray(x) ? x.map(go) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, q]) => [k, go(q)])) : x, j = new TextEncoder().encode(JSON.stringify(go(v))); return new Blob([Uint32Array.of(0x31443350, j.length), j, ...parts]); }
const ARR = { Float32Array, Uint32Array, Int32Array, Uint16Array, Uint8Array, Int8Array, Float64Array, Int16Array, Uint8ClampedArray };
export async function unpack(b) { const h = new Uint32Array(await b.slice(0, 8).arrayBuffer()); if (h[0] !== 0x31443350) throw new Error('this is not a Photo3D file'); const j = JSON.parse(await b.slice(8, 8 + h[1]).text()), base = 8 + h[1], go = async x => { if (Array.isArray(x)) return Promise.all(x.map(go)); if (!x || typeof x !== 'object') return x; if (x.$) { const s = b.slice(base + x.at, base + x.at + x.n); if (x.$ === 'blob') return new Blob([await s.arrayBuffer()], { type: x.type }); if (!ARR[x.$]) throw new Error('damaged file'); return new ARR[x.$](await s.arrayBuffer()); } const o = {}; for (const k in x) o[k] = await go(x[k]); return o; }; return go(j); }

/* ---------- the locker ---------- */
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), C = crypto.subtle, rnd = n => crypto.getRandomValues(new Uint8Array(n)), list = () => { try { return JSON.parse(localStorage.lockers || '[]'); } catch (e) { return []; } }, keys = new Map();
const fromPass = async (p, salt, it) => C.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, await C.importKey('raw', new TextEncoder().encode(p.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const wrap = async (id, master, p) => { const salt = rnd(16), iv = rnd(12), it = 600000; return { id, salt: b64(salt), it, iv: b64(iv), key: b64(await C.encrypt({ name: 'AES-GCM', iv }, await fromPass(p, salt, it), master)) }; }, asKey = m => C.importKey('raw', m, 'AES-GCM', false, ['encrypt', 'decrypt']);
export const locker = {
  get made() { return list().length > 0; }, get open() { return keys.size > 0; },
  async create(p) { if (list().length) throw new Error('there is already a locker'); const master = rnd(32), id = b64(rnd(6)); localStorage.lockers = JSON.stringify([await wrap(id, master, p)]); keys.set(id, await asKey(master)); },
  async raws(p) { const out = []; for (const l of list()) try { out.push([l.id, await C.decrypt({ name: 'AES-GCM', iv: un64(l.iv) }, await fromPass(p, un64(l.salt), l.it), un64(l.key))]); } catch (e) { /* another password */ } return out; },
  async unlock(p) { const r = await this.raws(p); for (const [id, m] of r) keys.set(id, await asKey(m)); return r.length > 0; },
  async change(old, p) { const r = await this.raws(old); if (!r.length) return false; const n = new Map(await Promise.all(r.map(async ([id, m]) => [id, await wrap(id, m, p)]))); localStorage.lockers = JSON.stringify(list().map(l => n.get(l.id) || l)); return true; },
  close() { keys.clear(); },
  async seal(rec) { const [id, k] = [...keys.entries()][0] || []; if (!k) throw new Error('the locker is closed'); const iv = rnd(12); return { id: rec.id, sealed: { by: id, iv, data: await C.encrypt({ name: 'AES-GCM', iv }, k, await (await pack({ ...rec, locked: true })).arrayBuffer()) } }; },
  async open1(rec) { if (!rec || !rec.sealed) return rec; const k = keys.get(rec.sealed.by); return k ? { ...await unpack(new Blob([await C.decrypt({ name: 'AES-GCM', iv: rec.sealed.iv }, k, rec.sealed.data)])), locked: true } : null; },
  /* throw away everything locked, and the locker itself */
  async forget() { for (const s in KIND) for (const id of await raw(s, 'readonly', q => q.getAllKeys())) { const r = await raw(s, 'readonly', q => q.get(id)); if (r && r.sealed) await raw(s, 'readwrite', q => q.delete(id)); } keys.clear(); delete localStorage.lockers; }
};
/* closes by itself once the headset has been put down for a while */
let away = 0; if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (away && Date.now() - away > 300000 && locker.open) { locker.close(); dispatchEvent(new Event('locker')); } });

/* ---------- things ---------- */
export async function all(s) { const L = await raw(s, 'readonly', q => q.getAll()), out = []; let hidden = 0; for (const r of L) { const x = await locker.open1(r); if (x) out.push(x); else hidden++; } out.hidden = hidden; return out; }
export const get = async (s, id) => locker.open1(await raw(s, 'readonly', q => q.get(id)));
export const isLocked = async (s, id) => { const r = await raw(s, 'readonly', q => q.get(id)); return !!(r && r.sealed); };
export async function put(s, rec) { const r = rec.locked ? await locker.seal(rec) : rec; await raw(s, 'readwrite', q => q.put(r)); }
export const setLocked = async (s, rec, on) => { rec.locked = on; if (on) return put(s, rec); const { locked, ...r } = rec; await raw(s, 'readwrite', q => q.put(r)); };
export const remove = (s, id) => raw(s, 'readwrite', q => q.delete(id));

/* ---------- backup: every photo, model, garment, look and picture in one file ---------- */
const MAGIC = 'P3DBACK1', KEEP = ['look', 'strength', 'size'];
export async function backup(say = () => 0) { const parts = [MAGIC], note = async v => { const b = await pack(v); parts.push(Float64Array.of(b.size), b); }; await note({ about: { when: new Date().toISOString(), lockers: list(), settings: Object.fromEntries(KEEP.filter(k => localStorage[k]).map(k => [k, localStorage[k]])) } }); let n = 0; for (const s in KIND) for (const id of await raw(s, 'readonly', q => q.getAllKeys())) { await note({ s, rec: sealedOut(await raw(s, 'readonly', q => q.get(id))) }); say(++n); } return { file: new Blob(parts, { type: 'application/octet-stream' }), n }; }
const sealedOut = r => r.sealed ? { id: r.id, sealed: { ...r.sealed, data: new Uint8Array(r.sealed.data) } } : r, sealedIn = r => r.sealed ? { id: r.id, sealed: { ...r.sealed, data: r.sealed.data.buffer } } : r;
export async function restore(file, say = () => 0) { if (await file.slice(0, 8).text() !== MAGIC) throw new Error('that is not a Photo3D backup'); let at = 8, n = 0; while (at < file.size) { const len = new Float64Array(await file.slice(at, at + 8).arrayBuffer())[0]; if (!(len > 0) || at + 8 + len > file.size) throw new Error('the backup file is cut short; ' + n + ' things were brought back'); const v = await unpack(file.slice(at + 8, at + 8 + len)); at += 8 + len; if (v.about) { const have = list(), ids = new Set(have.map(l => l.id)); localStorage.lockers = JSON.stringify([...have, ...(v.about.lockers || []).filter(l => !ids.has(l.id))]); if (!list().length) delete localStorage.lockers; for (const k of KEEP) if (v.about.settings[k] && !localStorage[k]) localStorage[k] = v.about.settings[k]; } else if (KIND[v.s] && v.rec && v.rec.id !== undefined) { await raw(v.s, 'readwrite', q => q.put(sealedIn(v.rec))); say(++n); } } return n; }
export const give = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
