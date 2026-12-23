// Shared by run.mjs and serve.mjs: a fresh local D1 with the schema, and `wrangler dev` on 127.0.0.1:8788 only,
// from the site's one config (the root wrangler.jsonc), so the tests run the bindings, limits and vars that ship.
// The files served beside the Worker are worker/stub-site, or the folder named in ASSETS (web/dist for the
// built page). Local only: no command here talks to a Cloudflare account.
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const WORKER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const ROOT = path.resolve(WORKER, '..')
export const PORT = 8788
export const BASE = `http://127.0.0.1:${PORT}`
const WRANGLER = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const CONFIG = path.join(ROOT, 'wrangler.jsonc')
const ASSETS = path.resolve(ROOT, process.env.ASSETS || path.join('worker', 'stub-site'))
const ENV = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1', FORCE_COLOR: '0', WRANGLER_HIDE_BANNER: 'true' }

export function freshDir(name) {
  const dir = path.join(WORKER, '.wrangler-test', name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function wranglerSync(args) {
  const r = spawnSync(process.execPath, [WRANGLER, ...args, '--config', CONFIG], { cwd: ROOT, env: ENV, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`wrangler ${args[0]} ${args[1] || ''} failed: ${(r.stderr || r.stdout || '').slice(0, 400)}`)
  return r.stdout
}

export function applySchema(persist) {
  wranglerSync(['d1', 'execute', 'wctm-year-log', '--local', '--persist-to', persist, '--file', path.join(WORKER, 'schema.sql'), '--yes'])
}

// Runs SQL on the local D1 and returns the rows of the last statement.
export function d1(persist, sql) {
  const out = wranglerSync(['d1', 'execute', 'wctm-year-log', '--local', '--persist-to', persist, '--command', sql, '--json'])
  const parsed = JSON.parse(out.slice(out.indexOf('[')))
  return parsed[parsed.length - 1].results
}

// node:http, so methods and headers go out exactly as written.
export function req(method, p, { headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const h = body !== undefined ? { ...headers, 'content-length': Buffer.byteLength(body) } : headers
    const r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: h, agent: false }, (res) => {
      const parts = []
      res.on('data', (c) => parts.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(parts).toString('utf8') }))
    })
    r.setTimeout(10000, () => r.destroy(new Error('timeout')))
    r.on('error', (e) => resolve({ status: 0, headers: {}, text: String(e.message || e) }))
    if (body !== undefined) r.write(body)
    r.end()
  })
}

export async function portBusy() {
  return (await req('GET', '/')).status !== 0
}

// Starts wrangler dev; resolves once GET / answers. Returns { child, logs(), stop() }.
export async function startDev(persist, vars = {}) {
  if (await portBusy()) throw new Error(`something already answers on ${BASE}; not starting (and not stopping it)`)
  const args = [WRANGLER, 'dev', '--config', CONFIG, '--assets', ASSETS, '--ip', '127.0.0.1', '--port', String(PORT), '--persist-to', persist,
    '--inspector-port', '0', '--show-interactive-dev-session=false', '--log-level', 'info']
  for (const [k, v] of Object.entries(vars)) args.push('--var', `${k}:${v}`)
  const child = spawn(process.execPath, args, { cwd: ROOT, env: ENV, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
  let out = ''
  child.stdout.on('data', (c) => { out += c })
  child.stderr.on('data', (c) => { out += c })
  const stop = () => {
    if (child.exitCode !== null) return
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
      else process.kill(-child.pid, 'SIGTERM')
    } catch { /* already gone */ }
  }
  for (let i = 0; i < 360; i++) {
    await new Promise((r) => setTimeout(r, 250))
    if (child.exitCode !== null) throw new Error(`wrangler dev exited: ${out.slice(-600)}`)
    if ((await req('GET', '/')).status === 200) return { child, logs: () => out, stop }
  }
  stop()
  throw new Error(`wrangler dev did not answer within 90 s: ${out.slice(-600)}`)
}
