// Storage layer. Production: Upstash Redis (REST). Local dev/test: in-memory + JSON file (DEV ONLY).
import { Redis } from '@upstash/redis';
import IORedis from 'ioredis';
import fs from 'node:fs';
import path from 'node:path';

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
// Vercel's official Redis (Redis Cloud) integration injects only REDIS_URL (TCP).
const redisUrl = process.env.REDIS_URL || process.env.KV_URL;

// Redis-style inclusive [a, b] (negative = from the end) -> Array.slice args
function range(len, a, b) {
  const i = a < 0 ? Math.max(0, len + a) : a;
  const j = b < 0 ? len + b : Math.min(b, len - 1);
  return [i, Math.max(i, j + 1)];
}

// ---- DEV-ONLY local store (never used on Vercel; data is NOT persistent there) ----
function devStore() {
  const g = globalThis;
  if (g.__devStore) return g.__devStore;
  const file = process.env.DEV_STORE_FILE || path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'dev-store.json');
  let db = {};
  try { db = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, 'utf8')); } catch {}
  const save = () => {
    try { fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true }); fs.writeFileSync(/*turbopackIgnore: true*/ file, JSON.stringify(db)); } catch {}
  };
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const s = {
    kind: 'dev-local-file',
    async get(k) { return clone(db[k] ?? null); },
    async set(k, v) { db[k] = clone(v); save(); },
    async setnx(k, v) { if (db[k] !== undefined) return false; db[k] = clone(v); save(); return true; },
    async del(k) { delete db[k]; save(); },
    async incr(k) { db[k] = (db[k] || 0) + 1; save(); return db[k]; },
    async hgetall(k) { return clone(db[k] || {}); },
    async hget(k, f) { return clone((db[k] || {})[f] ?? null); },
    async hset(k, f, v) { db[k] = db[k] || {}; db[k][f] = clone(v); save(); },
    async hdel(k, f) { if (db[k]) { delete db[k][f]; save(); } },
    // lists + expiry (Team Chat, rate limits)
    async rpush(k, v) { db[k] = Array.isArray(db[k]) ? db[k] : []; db[k].push(clone(v)); save(); return db[k].length; },
    async lrange(k, a, b) { const l = Array.isArray(db[k]) ? db[k] : []; return clone(l.slice(...range(l.length, a, b))); },
    async ltrim(k, a, b) { if (Array.isArray(db[k])) { db[k] = db[k].slice(...range(db[k].length, a, b)); save(); } },
    async expire(k, sec) { setTimeout(() => { delete db[k]; save(); }, sec * 1000).unref?.(); },
  };
  g.__devStore = s;
  return s;
}

function redisStore() {
  const r = new Redis({ url, token });
  return {
    kind: 'redis',
    async get(k) { return (await r.get(k)) ?? null; },
    async set(k, v) { await r.set(k, v); },
    async setnx(k, v) { return (await r.set(k, v, { nx: true })) === 'OK'; },
    async del(k) { await r.del(k); },
    async incr(k) { return r.incr(k); },
    async hgetall(k) { return (await r.hgetall(k)) || {}; },
    async hget(k, f) { return (await r.hget(k, f)) ?? null; },
    async hset(k, f, v) { await r.hset(k, { [f]: v }); },
    async hdel(k, f) { await r.hdel(k, f); },
    async rpush(k, v) { return r.rpush(k, v); },
    async lrange(k, a, b) { return (await r.lrange(k, a, b)) || []; },
    async ltrim(k, a, b) { await r.ltrim(k, a, b); },
    async expire(k, sec) { await r.expire(k, sec); },
  };
}

function tcpRedisStore() {
  const r = new IORedis(redisUrl, { maxRetriesPerRequest: 3, enableReadyCheck: true, lazyConnect: false });
  const enc = (v) => JSON.stringify(v);
  const dec = (v) => { if (v === null || v === undefined) return null; try { return JSON.parse(v); } catch { return v; } };
  return {
    kind: 'redis-tcp',
    async get(k) { return dec(await r.get(k)); },
    async set(k, v) { await r.set(k, enc(v)); },
    async setnx(k, v) { return (await r.set(k, enc(v), 'NX')) === 'OK'; },
    async del(k) { await r.del(k); },
    async incr(k) { return r.incr(k); },
    async hgetall(k) { const o = (await r.hgetall(k)) || {}; const out = {}; for (const [f, v] of Object.entries(o)) out[f] = dec(v); return out; },
    async hget(k, f) { return dec(await r.hget(k, f)); },
    async hset(k, f, v) { await r.hset(k, f, enc(v)); },
    async hdel(k, f) { await r.hdel(k, f); },
    async rpush(k, v) { return r.rpush(k, enc(v)); },
    async lrange(k, a, b) { return ((await r.lrange(k, a, b)) || []).map(dec); },
    async ltrim(k, a, b) { await r.ltrim(k, a, b); },
    async expire(k, sec) { await r.expire(k, sec); },
  };
}

export function getStore() {
  if (url && token) {
    globalThis.__redisStore ||= redisStore();
    return globalThis.__redisStore;
  }
  if (redisUrl) {
    globalThis.__tcpRedisStore ||= tcpRedisStore();
    return globalThis.__tcpRedisStore;
  }
  if (process.env.VERCEL) {
    throw new Error('Redis is not configured. Add the Upstash Redis integration in Vercel (Storage) and redeploy.');
  }
  return devStore();
}
export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
