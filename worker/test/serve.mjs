// For check-http (worker/security.json "start"): a fresh local D1 with the schema, then wrangler dev on
// 127.0.0.1:8788 until this process is stopped. Optional env: DAILY_CAP, IP_DAILY_SHARE.
import { freshDir, applySchema, startDev } from './lib.mjs'

const persist = freshDir('http')
applySchema(persist)
const vars = {}
for (const k of ['DAILY_CAP', 'IP_DAILY_SHARE']) if (process.env[k]) vars[k] = process.env[k]
const dev = await startDev(persist, vars)
const quit = () => { dev.stop(); process.exit(0) }
process.on('SIGINT', quit)
process.on('SIGTERM', quit)
dev.child.on('exit', () => process.exit(1))
