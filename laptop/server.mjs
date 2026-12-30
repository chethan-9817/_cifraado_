import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const binary = fileURLToPath(new URL('../baseline/target/debug/cifrado' + (process.platform === 'win32' ? '.exe' : ''), import.meta.url))
const routes = new Map([
  ['/', ['../dist/index.html', 'text/html']],
  ['/app', ['index.html', 'text/html']],
  ['/app.css', ['app.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/inter.woff2', ['../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2','font/woff2']]
])
const operations = ['','create','unlock','card','inspect','trust','seal','unseal','protect','open']
const idle = 5 * 60 * 1000
const max = 32 * 1024 * 1024

// Validate the entire request before writing to the pipe. One HTTP request is one operation.
function validate(body, op) {
  let offset = 0
  for (const limit of [32, 262144, op <= 5 ? 4096 : op === 6 || op === 8 ? 8388608 : max]) {
    if (offset + 4 > body.length) return false
    const size = body.readUInt32BE(offset)
    if (size > limit) return false
    offset += 4 + size
  }
  return offset === body.length
}

function exchange(child, op, body) {
  return new Promise((resolve,reject) => {
    const chunks = []
    let length = 0
    const timer = setTimeout(() => child.kill(), 60000)
    function cleanup() {
      clearTimeout(timer)
      child.off('close', failed)
      child.stdout.off('data', read)
    }
    function failed() { cleanup(); reject(new Error('Worker stopped')) }
    function read(chunk) {
      chunks.push(chunk)
      length += chunk.length
      if (length < 5) return
      const header = chunks[0].length >= 5 ? chunks[0] : Buffer.concat(chunks,5)
      const expected = header.readUInt32BE(1) + 5
      if (expected > max + 5 || length > expected) return child.kill()
      if (length === expected) {
        cleanup()
        resolve(header[0] ? null : Buffer.concat(chunks).subarray(5))
      }
    }
    child.once('close', failed)
    child.stdout.on('data', read)
    child.stdin.write(Buffer.from([op]))
    child.stdin.write(body)
  })
}

export function createLaptop(env = process.env) {
  const sessions = new Map()
  function close(id) {
    const state = sessions.get(id)
    if (!state) return
    sessions.delete(id)
    clearTimeout(state.timer)
    state.child.kill()
  }
  function start(id) {
    const child = spawn(binary,['laptop'],{env, windowsHide:true, stdio:['pipe','pipe','ignore']})
    child.on('error', () => close(id))
    child.on('close', () => close(id))
    child.stdin.on('error', () => close(id))
    const state = {child, busy:false}
    sessions.set(id,state)
    return state
  }
  const server = createServer(async (req,res) => {
    const host = '127.0.0.1:' + server.address().port
    const send = (code, body = '', mime = 'application/octet-stream') => {
      res.writeHead(code,{'Content-Type':mime})
      res.end(body)
    }
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; img-src 'self' blob: data:; font-src 'self' data:;" +
      (req.url === '/' ? " script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'" : ''))
    if (req.headers.host !== host) return send(403)
    if (req.method === 'GET' && routes.has(req.url)) {
      const [path,mime] = routes.get(req.url)
      try { return send(200,await readFile(new URL(path,import.meta.url)),mime) }
      catch { return send(404) }
    }
    if (req.method !== 'POST' || req.headers.origin !== 'http://' + host ||
        req.headers['content-type'] !== 'application/octet-stream' ||
        req.headers['x-cifrado'] !== '1') return send(403)
    let id = req.headers['x-session']
    if (req.url === '/api/lock') { close(id); return send(204) }
    const op = operations.indexOf(req.url.slice(5))
    if (!req.url.startsWith('/api/') || op < 1) return send(404)
    const length = Number(req.headers['content-length'])
    if (!Number.isInteger(length) || length > max + 262200) return send(413)
    const chunks = []
    try {
      for await (const chunk of req) chunks.push(chunk)
    } catch { return send(400) }
    const body = Buffer.concat(chunks)
    if (!validate(body,op)) return send(400)
    const login = op <= 2
    if (login) {
      if (sessions.size >= 4) return send(429)
      id = randomBytes(32).toString('hex')
      start(id)
    }
    const state = sessions.get(id)
    if (!state) return send(401)
    if (state.busy) return send(409)
    clearTimeout(state.timer)
    state.busy = true
    try {
      const result = await exchange(state.child,op,body)
      if (!result) {
        if (login) close(id)
        return send(422)
      }
      if (login) res.setHeader('X-Session',id)
      send(200,result)
    } catch {
      close(id)
      send(503)
    } finally {
      body.fill(0)
      for (const chunk of chunks) chunk.fill(0)
      state.busy = false
      if (sessions.has(id)) state.timer = setTimeout(() => close(id),idle).unref()
    }
  })
  server.on('close',()=>{for (const id of sessions.keys()) close(id)})
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createLaptop().listen(4173,'127.0.0.1',()=>console.log('Cifrado laptop • http://127.0.0.1:4173/app'))
}
