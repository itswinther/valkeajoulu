// The year log: the site's only route that changes state. POST /api/log {"year": 1987, "first": true} stores one
// anonymous row (year, ts, first) in D1. No address, user agent, cookie or id is stored or logged.
import { FIRST_YEAR, LAST_YEAR } from './years.js'

const ROUTE = '/api/log'
const MAX_BODY = 1024 // bytes
const DEFAULT_DAILY_CAP = 40000 // events a day for the whole site; 2 D1 rows each, under the free 100,000 rows written
const DEFAULT_IP_DAILY_SHARE = 300 // events a day from one address (best effort, see takeShare)
const MAX_TRACKED = 50000 // addresses held in memory for the daily share before the oldest is dropped

// Every answer carries these; none names a framework or a version, and none is Access-Control-Allow-Origin.
const BASE_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
}

function reply(status, error, extra = {}) {
  const headers = { ...BASE_HEADERS, ...extra }
  if (!error) return new Response(null, { status, headers })
  headers['content-type'] = 'application/json'
  return new Response(JSON.stringify({ error }), { status, headers })
}

// The client is CF-Connecting-IP and nothing else (Cloudflare overwrites it at the edge; X-Forwarded-For, X-Real-IP,
// Forwarded and True-Client-IP are never read). IPv6 is grouped by /64, the block one subscriber usually holds.
// The key lives only in this request, in isolate memory (takeShare) and in the rate limiter's own counter.
export function clientKey(headers) {
  const ip = (headers.get('cf-connecting-ip') || '').trim()
  if (!ip) return 'none'
  const v4 = ip.match(/(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (v4) return 'v4:' + v4[1]
  if (!ip.includes(':')) return 'none'
  const [head, tail = ''] = ip.toLowerCase().split('::')
  const h = head ? head.split(':') : []
  const t = ip.includes('::') ? (tail ? tail.split(':') : []) : []
  const groups = ip.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h
  return 'v6:' + groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':')
}

// Per-address daily share, held in this isolate's memory only: never written to D1, KV or a log. Workers isolates
// are not shared between machines or locations and can be evicted at any time, so this share is best effort; the
// stronger options would each keep a derivative of the address for a day.
let shareDay = -1
const shareCounts = new Map()
function takeShare(key, day, max) {
  if (day !== shareDay) { shareCounts.clear(); shareDay = day }
  const n = shareCounts.get(key) || 0
  // Every touch moves the key to the end, so when the map is full the one dropped is the least recently seen,
  // never a busy address that has just used up its share.
  shareCounts.delete(key)
  if (n === 0 && shareCounts.size >= MAX_TRACKED) shareCounts.delete(shareCounts.keys().next().value)
  shareCounts.set(key, n >= max ? n : n + 1)
  return n < max
}

const intVar = (v, d) => (/^\d+$/.test(String(v ?? '')) && Number(v) > 0 ? Number(v) : d)
const secondsToMidnightUtc = (now) => Math.max(1, 86400 - Math.floor(now / 1000) % 86400)

// Reads at most MAX_BODY bytes; a larger body is drained (read and dropped) so the client gets its 413.
// Cancelling the stream instead was tried (review, Sat 19 Dec): in wrangler dev it kills the connection and the
// next request on it fails with a 500. The per-minute limit runs before this and fails closed.
async function readBody(request) {
  const declared = Number(request.headers.get('content-length') || 0)
  let over = declared > MAX_BODY, size = 0
  const parts = []
  if (request.body) {
    const reader = request.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BODY) over = true
      if (!over) parts.push(value)
    }
  }
  if (over) return { tooBig: true }
  const all = new Uint8Array(size)
  let at = 0
  for (const p of parts) { all.set(p, at); at += p.byteLength }
  return { text: new TextDecoder('utf-8', { fatal: true }).decode(all) }
}

// Exactly {"year": <integer in range>, "first": <boolean>}; anything else is null.
export function parseEvent(text) {
  let v
  try { v = JSON.parse(text) } catch { return null }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const keys = Object.keys(v)
  if (keys.length !== 2 || !keys.includes('year') || !keys.includes('first')) return null
  if (!Number.isInteger(v.year) || v.year < FIRST_YEAR || v.year > LAST_YEAR) return null
  if (typeof v.first !== 'boolean') return null
  return { year: v.year, first: v.first }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== ROUTE) {
      // A page address that does not exist (another year, a mistyped link) opens the page; a missing file stays a 404.
      if ((request.method === 'GET' || request.method === 'HEAD') && !url.pathname.includes('.') && !/^\/(api|assets|data|splats|photos|fonts)(\/|$)/.test(url.pathname)) {
        const year = /^\/([0-9]{4})\/?$/.exec(url.pathname)
        return new Response(null, { status: 302, headers: { location: year ? `/?y=${year[1]}` : '/', 'cache-control': 'no-store' } })
      }
      return reply(404, 'not found')
    }
    if (request.method !== 'POST') return reply(405, 'method not allowed', { allow: 'POST' })
    const origin = request.headers.get('origin')
    if (origin !== null && origin !== url.origin) return reply(403, 'forbidden')

    // Per-address limit per minute: Cloudflare's rate-limiting binding (wrangler.jsonc, 30 a minute per location).
    const key = clientKey(request.headers)
    try {
      const { success } = await env.PER_IP_MINUTE.limit({ key })
      if (!success) return reply(429, 'too many requests', { 'retry-after': '60' })
    } catch {
      // Fail closed: without the per-address limit nothing is written. The page never shows this to a visitor.
      console.error(JSON.stringify({ event: 'year_log_limiter_failed' }))
      return reply(503, 'unavailable')
    }

    let body
    try { body = await readBody(request) } catch { return reply(400, 'bad request') }
    if (body.tooBig) return reply(413, 'payload too large')
    const ev = parseEvent(body.text)
    if (!ev) return reply(400, 'bad request')

    const now = Date.now()
    const day = Math.floor(now / 86400000)
    const retry = { 'retry-after': String(secondsToMidnightUtc(now)) }
    if (!takeShare(key, day, intVar(env.IP_DAILY_SHARE, DEFAULT_IP_DAILY_SHARE))) return reply(429, 'too many requests', retry)

    // Whole-site daily cap and the row, in one D1 batch (one transaction): the counter for today moves only while it
    // is under the cap, and the row is written only if the counter moved. Two rows written per event.
    const ts = new Date(now).toISOString().slice(0, 19) + 'Z'
    try {
      const [bump] = await env.DB.batch([
        env.DB.prepare('INSERT INTO daily_count (day, n) VALUES (?1, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1 WHERE n < ?2')
          .bind(day, intVar(env.DAILY_CAP, DEFAULT_DAILY_CAP)),
        env.DB.prepare('INSERT INTO year_log (year, ts, first) SELECT ?1, ?2, ?3 WHERE changes() = 1')
          .bind(ev.year, ts, ev.first ? 1 : 0),
      ])
      if (bump.meta.changes === 0) return reply(429, 'too many requests', retry)
    } catch (e) {
      // The visitor is not told; the count is in Workers Logs. No address, no SQL, no upstream text.
      console.error(JSON.stringify({ event: 'year_log_store_failed', kind: e && e.name ? String(e.name) : 'error' }))
    }
    return reply(204)
  },
}
