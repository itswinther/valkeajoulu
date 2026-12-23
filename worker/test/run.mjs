// Local tests for the year-log Worker, no Cloudflare account: node worker/test/run.mjs
// Starts wrangler dev on 127.0.0.1:8788 (never 8787), on throwaway local D1 folders under worker/.wrangler-test/,
// stops every server it started, and prints PASS or FAIL as its last line.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { WORKER, BASE, freshDir, applySchema, d1, req, startDev } from './lib.mjs'

let fails = 0, oks = 0
const ok = (cond, what, detail = '') => {
  if (cond) { oks++; return true }
  fails++; console.log(`FAIL  ${what}${detail !== '' ? ': ' + detail : ''}`); return false
}
const seen = [] // every response, for the leak check
const usedIps = new Set(['127.0.0.1'])
const post = async (body, { ip, headers = {}, path: p = '/api/log', method = 'POST' } = {}) => {
  const h = { 'content-type': 'application/json', ...headers }
  if (ip) { h['cf-connecting-ip'] = ip; usedIps.add(ip) }
  const r = await req(method, p, { headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) })
  seen.push(r)
  return r
}
const valid = (year = 1987, first = true) => ({ year, first })
let servers = []
const stopAll = () => { for (const s of servers) s.stop(); servers = [] }
process.on('exit', stopAll)

// The rate limiter counts in wall-clock minutes; start a per-minute test early in a minute so it cannot straddle two.
async function earlyInMinute() {
  const s = new Date().getUTCSeconds()
  if (s > 30) await new Promise((r) => setTimeout(r, (61 - s) * 1000))
}

async function main() {
  // 0. The accepted years are in step with data/fmi-dec24.json.
  try {
    execFileSync(process.execPath, [path.join(WORKER, 'scripts', 'sync-years.mjs'), '--check'], { stdio: 'pipe' })
    ok(true, '')
  } catch (e) { ok(false, 'worker/src/years.js is in step with data/fmi-dec24.json', String(e.stderr || e.message).trim()) }

  // ---- Run A: default limits (30 a minute, cap 40000, share 300).
  const a = freshDir('a')
  applySchema(a)
  const devA = await startDev(a)
  servers.push(devA)
  let stored = 0

  // 1. A valid event stores exactly one row with only the three columns.
  let r = await post(valid(1987, true), { ip: '198.51.100.10' })
  if (ok(r.status === 204, 'a valid event answers 204', r.status)) stored++
  ok(r.text === '', 'the 204 has no body', r.text)
  ok(r.headers['cache-control'] === 'no-store', 'Cache-Control: no-store', r.headers['cache-control'])
  ok(r.headers['x-content-type-options'] === 'nosniff', 'X-Content-Type-Options: nosniff')
  const cols = d1(a, 'PRAGMA table_info(year_log)').map((c) => c.name)
  ok(JSON.stringify(cols) === '["year","ts","first"]', 'year_log has only year, ts, first', JSON.stringify(cols))
  let rows = d1(a, 'SELECT * FROM year_log')
  ok(rows.length === 1, 'exactly one row stored', rows.length)
  ok(rows[0] && JSON.stringify(Object.keys(rows[0])) === '["year","ts","first"]', 'the row has only the three columns', JSON.stringify(rows[0]))
  ok(rows[0] && rows[0].year === 1987 && rows[0].first === 1 && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(rows[0].ts), 'the row holds year, first and a UTC second timestamp', JSON.stringify(rows[0]))

  // 2. Refusals.
  let n = 20
  const ip = () => `198.51.100.${n++}`
  r = await post(undefined, { ip: ip(), method: 'GET' })
  ok(r.status === 405 && r.headers.allow === 'POST', 'GET /api/log answers 405 with Allow: POST', `${r.status} ${r.headers.allow}`)
  for (const m of ['PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD']) {
    r = await post(m === 'HEAD' || m === 'OPTIONS' ? undefined : JSON.stringify(valid()), { ip: ip(), method: m })
    ok(r.status === 405 && r.headers.allow === 'POST', `${m} /api/log answers 405 with Allow: POST`, `${r.status} ${r.headers.allow}`)
  }
  for (const p of ['/api/other', '/api/log/', '/api/log/x', '/api']) {
    r = await post(valid(), { ip: ip(), path: p })
    ok(r.status === 404, `POST ${p} answers 404`, r.status)
  }
  for (const [p, to] of [['/2026', '/?y=2026'], ['/1905/', '/?y=1905'], ['/tuntematon', '/'], ['/sv/1987', '/']]) {
    r = await post(undefined, { ip: ip(), path: p, method: 'GET' })
    ok(r.status === 302 && r.headers.location === to, `GET ${p} leads to ${to}`, `${r.status} ${r.headers.location}`)
  }
  for (const p of ['/assets/missing.js', '/missing.png', '/api/other', '/data/missing']) {
    r = await post(undefined, { ip: ip(), path: p, method: 'GET' })
    ok(r.status === 404, `GET ${p} answers 404`, r.status)
  }
  r = await post(JSON.stringify({ year: 1987, first: true, pad: 'x'.repeat(2000) }), { ip: ip() })
  ok(r.status === 413, 'a 2 KB body answers 413 (drained, not cut)', r.status)
  r = await post(JSON.stringify({ x: 'a'.repeat(1024 * 1024) }), { ip: ip() })
  ok(r.status === 413, 'a 1 MB body answers 413 (drained, not cut)', r.status)
  const bad = [
    ['not JSON', 'year=1987'], ['broken JSON', '{"year": '], ['an empty body', ''], ['a JSON array', '[1987, true]'],
    ['a JSON string', '"1987"'], ['null', 'null'], ['year as a string', { year: '1987', first: true }],
    ['a fractional year', { year: 1987.5, first: true }], ['year before the range', { year: 1910, first: true }],
    ['year after the range', { year: 2026, first: true }], ['first as a string', { year: 1987, first: 'yes' }],
    ['first as 1', { year: 1987, first: 1 }], ['an extra key', { year: 1987, first: true, ref: 'x' }],
    ['a missing key', { year: 1987 }], ['no keys', {}],
  ]
  for (const [what, body] of bad) {
    r = await post(body, { ip: ip() })
    ok(r.status === 400, `${what} answers 400`, r.status)
  }
  r = await post(valid(1911, false), { ip: ip() })
  if (ok(r.status === 204, 'the first accepted year (1911) answers 204', r.status)) stored++
  r = await post(valid(2025, false), { ip: ip() })
  if (ok(r.status === 204, 'the last accepted year (2025) answers 204', r.status)) stored++
  r = await post(valid(), { ip: ip(), headers: { origin: 'https://evil.example' } })
  ok(r.status === 403, 'a foreign Origin answers 403', r.status)
  r = await post(valid(), { ip: ip(), headers: { origin: 'null' } })
  ok(r.status === 403, 'Origin: null answers 403', r.status)
  r = await post(valid(), { ip: ip(), headers: { origin: BASE } })
  if (ok(r.status === 204, 'the site\'s own Origin answers 204', r.status)) stored++

  // 3. Per-minute limit: the 31st from one address is refused, a second address is still served, and forwarding
  //    headers do not reset it.
  await earlyInMinute()
  const ipA = '198.51.100.200', ipB = '198.51.100.201'
  let served = 0
  for (let i = 0; i < 30; i++) if ((await post(valid(1990), { ip: ipA })).status === 204) served++
  stored += served
  ok(served === 30, '30 events in a minute from one address are all served', served)
  r = await post(valid(1990), { ip: ipA })
  ok(r.status === 429, 'the 31st in a minute from one address answers 429', r.status)
  ok(/^\d+$/.test(r.headers['retry-after'] || ''), '429 carries Retry-After', r.headers['retry-after'])
  r = await post(valid(1991), { ip: ipB })
  if (ok(r.status === 204, 'a second address is still served', r.status)) stored++
  for (const [hd, v] of [['x-forwarded-for', '203.0.113.9, 127.0.0.1'], ['x-forwarded-for', '203.0.113.10'], ['x-real-ip', '203.0.113.11'],
    ['forwarded', 'for=203.0.113.12'], ['true-client-ip', '203.0.113.13']]) {
    usedIps.add(v.split(',')[0].replace('for=', ''))
    r = await post(valid(1990), { ip: ipA, headers: { [hd]: v } })
    ok(r.status === 429, `a spoofed ${hd} does not reset the limit`, r.status)
  }
  // IPv6: one /64 is one client.
  const v6 = []
  for (let i = 1; i <= 31; i++) v6.push((await post(valid(1992), { ip: `2001:db8:1:2::${i.toString(16)}` })).status)
  stored += v6.filter((s) => s === 204).length
  ok(v6.slice(0, 30).every((s) => s === 204) && v6[30] === 429, 'addresses in one IPv6 /64 share a limit', v6.slice(28).join(','))
  r = await post(valid(1992), { ip: '2001:db8:9:9::1' })
  if (ok(r.status === 204, 'another IPv6 /64 is still served', r.status)) stored++
  // The key itself: a missing or malformed header is one shared bucket, never a way around the limit.
  const { clientKey } = await import('../src/index.js')
  const keyOf = (v) => clientKey(new Headers(v === null ? {} : { 'cf-connecting-ip': v }))
  ok(keyOf(null) === 'none' && keyOf('') === 'none' && keyOf('not an address') === 'none', 'a missing or malformed CF-Connecting-IP is one shared key', [keyOf(null), keyOf(''), keyOf('not an address')].join(','))
  ok(keyOf('203.0.113.7') === 'v4:203.0.113.7' && keyOf('203.0.113.7') !== keyOf('203.0.113.8'), 'IPv4 addresses have their own keys', keyOf('203.0.113.7'))
  ok(keyOf('2001:db8:1:2::1') === keyOf('2001:DB8:1:2:ffff::9') && keyOf('2001:db8:1:2::1') !== keyOf('2001:db8:1:3::1'), 'IPv6 keys are per /64', keyOf('2001:db8:1:2::1'))

  // 4. Nothing a client sees holds an address, a stack or a path; the stored count matches the 204s.
  const leak = [[/\bat [\w.<>$]+ \(?[^)\n]*:\d+:\d+\)?/, 'a stack frame'], [/node_modules|[\\/]src[\\/]|\.js\b/, 'a path'],
    [/[A-Za-z]:\\/, 'a Windows path'], [/(^|\s|")\/(home|Users|srv|root|tmp)\//, 'a machine path'], [/SQLITE|D1_ERROR|Error:/, 'an internal error']]
  let leaks = []
  for (const s of seen) {
    const all = s.text + '\n' + Object.entries(s.headers).map(([k, v]) => `${k}: ${v}`).join('\n')
    for (const a2 of usedIps) if (all.includes(a2)) leaks.push(`address ${a2}`)
    if (/2001:db8/i.test(all)) leaks.push('an IPv6 address')
    for (const [re, what] of leak) if (re.test(all)) leaks.push(what)
    if (s.headers['access-control-allow-origin']) leaks.push('Access-Control-Allow-Origin')
    if (s.headers['x-powered-by'] || /\d/.test(s.headers.server || '')) leaks.push('a framework or version header')
    if (s.status !== 204 && s.text && !/^\{"error":"[a-z ]+"\}$/.test(s.text)) leaks.push(`a non-fixed error body: ${s.text.slice(0, 80)}`)
  }
  ok(leaks.length === 0, `no response (of ${seen.length}) holds an address, stack, path or framework header`, [...new Set(leaks)].join('; '))
  rows = d1(a, 'SELECT COUNT(*) AS c FROM year_log')
  ok(rows[0].c === stored, 'rows stored equal the 204s answered', `${rows[0].c} rows, ${stored} served`)
  const logsA = devA.logs()
  const inLogs = [...usedIps].filter((x) => x !== '127.0.0.1' && logsA.includes(x))
  ok(inLogs.length === 0 && !/2001:db8/i.test(logsA), 'the server logs hold no client address', inLogs.join(', '))
  devA.stop()

  // ---- Run B: small limits (cap 5 a day, share 2 a day). First with no table, to see a storage failure.
  const b = freshDir('b')
  let devB = await startDev(b, { DAILY_CAP: 5, IP_DAILY_SHARE: 2 })
  servers.push(devB)
  r = await post(valid(), { ip: '192.0.2.1' })
  ok(r.status === 204, 'a storage failure still answers 204 to the visitor', r.status)
  await new Promise((res) => setTimeout(res, 500))
  ok(/year_log_store_failed/.test(devB.logs()), 'a storage failure is counted in the Worker log')
  ok(!devB.logs().includes('192.0.2.1'), 'the failure log holds no address')
  devB.stop()

  applySchema(b)
  devB = await startDev(b, { DAILY_CAP: 5, IP_DAILY_SHARE: 2 })
  servers.push(devB)
  const st = async (ipx) => (await post(valid(2000), { ip: ipx })).status
  const x = [await st('192.0.2.10'), await st('192.0.2.10'), await st('192.0.2.10')]
  ok(x.join() === '204,204,429', 'the per-address daily share (2) refuses the 3rd from one address', x.join())
  const y = [await st('192.0.2.11'), await st('192.0.2.11'), await st('192.0.2.12')]
  ok(y.join() === '204,204,204', 'other addresses are served until the daily cap', y.join())
  r = await post(valid(2000), { ip: '192.0.2.13' })
  ok(r.status === 429, 'the whole-site daily cap (5) refuses a fresh address once reached', r.status)
  ok(/^\d+$/.test(r.headers['retry-after'] || '') && Number(r.headers['retry-after']) <= 86400, 'the cap 429 carries Retry-After until midnight UTC', r.headers['retry-after'])
  rows = d1(b, 'SELECT (SELECT COUNT(*) FROM year_log) AS rows_, (SELECT SUM(n) FROM daily_count) AS counted')
  ok(rows[0].rows_ === 5 && rows[0].counted === 5, 'exactly the cap is stored and counted', JSON.stringify(rows[0]))
  devB.stop()
}

main().then(() => {
  stopAll()
  console.log(fails ? `year-log tests: FAIL (${fails} failed, ${oks} ok)` : `year-log tests: PASS (${oks} ok)`)
  process.exit(fails ? 1 : 0)
}).catch((e) => {
  stopAll()
  console.log(`year-log tests: error: ${e.message}`)
  console.log('year-log tests: FAIL')
  process.exit(1)
})
