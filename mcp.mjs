import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { agentOrigin } from './dist/bridge.mjs'
import { toolDefinitions } from './dist/tools.mjs'
import { Cloud, cloudTool, onboarding } from './cloud.mjs'

const address = new URL(agentOrigin)
const cloud = new Cloud(process.argv[2] === '--home' ? process.argv[3] : undefined)
const help = onboarding + ' Pro editaci otevřete ' + agentOrigin + ', načtěte rodokmen a připojte agenta.'
const serverInfo = { name: 'kinora', version: '1.1.0' }
const capabilities = { tools: {} }
const versions = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const statusTool = {
  name: 'kinora_status', description: 'Zjistí připojení ke kartě Kinory a adresu pro připojení. ' + onboarding,
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true }
}
const unknownOutcome = 'Výsledek není znám. Ověřte stav rodokmenu před dalším zápisem.'
const maxSize = 21 * 1024 * 1024
let legacy = false
let tab
let pending
let sequence = 0

function reply(id, response) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...response }) + '\n')
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function finish(value, failed = false) {
  const call = pending
  if (!call) return
  pending = undefined
  clearTimeout(call.timer)
  if (!call.cancelled) {
    if (!failed && call.name === 'kinora_edit' && value?.kind === 'file') {
      value.backup = 'Check kinora_cloud discover for this tree and complete any approved queued backup now.'
    }
    call.respond(value, failed)
  }
}

function detach() {
  const connection = tab
  tab = undefined
  connection?.stream.end()
  finish(pending?.claimed ? unknownOutcome : 'Karta se odpojila před spuštěním operace.', true)
}

function receive(line) {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return reply(null, { error: { code: -32700, message: 'Neplatný JSON.' } })
  }
  const { id, method, params = {} } = message ?? {}
  if (message?.jsonrpc !== '2.0' || typeof method !== 'string' ||
      (id !== undefined && typeof id !== 'string' && !Number.isSafeInteger(id))) {
    return reply(null, { error: { code: -32600, message: 'Neplatný požadavek.' } })
  }
  if (id === undefined) {
    if (method === 'notifications/cancelled' && pending && !pending.cancelled && params?.requestId === pending.id) {
      // Zápis předaný úložišti nemusí jít zastavit. Druhý zatím nespustíme.
      pending.cancelled = true
      if (pending.claimed) tab.stream.write(-pending.seq + '\n')
      else finish()
    }
    return
  }
  const fail = (code, message, data) => reply(id, { error: { code, message, data } })
  if (!isObject(params)) return fail(-32602, 'Parametry musí být objekt.')
  if (method === 'initialize') {
    legacy = true
    return reply(id, { result: {
      protocolVersion: versions.slice(1).includes(params.protocolVersion) ? params.protocolVersion : versions[1],
      capabilities, serverInfo, instructions: help
    } })
  }
  const version = params._meta?.['io.modelcontextprotocol/protocolVersion']
  const modern = version !== undefined || !legacy
  if (modern) {
    if (typeof version !== 'string' || !isObject(params._meta?.['io.modelcontextprotocol/clientCapabilities'])) {
      return fail(-32602, 'Chybí verze protokolu nebo schopnosti klienta.')
    }
    if (version !== versions[0]) {
      return fail(-32022, 'Nepodporovaná verze protokolu.', { supported: versions, requested: version })
    }
  }
  const send = result => reply(id, { result: modern ? {
    resultType: 'complete', _meta: { 'io.modelcontextprotocol/serverInfo': serverInfo }, ...result
  } : result })
  if (method === 'server/discover' && modern) {
    return send({ supportedVersions: versions, capabilities, serverInfo, instructions: help })
  }
  if (method === 'ping') return send({})
  if (method === 'tools/list') return send({ tools: [statusTool, ...toolDefinitions, cloudTool] })
  if (method !== 'tools/call') return fail(-32601, 'Neznámá metoda.')

  const { name, arguments: args = {} } = params
  const respond = (value, failed = false) => send({
    content: [{ type: 'text', text: failed ? value : JSON.stringify(value) }], isError: failed
  })
  if (!isObject(args)) return fail(-32602, 'Vstup nástroje musí být objekt.')
  if (name === statusTool.name) {
    if (Object.keys(args).length) return fail(-32602, 'Tento nástroj nemá argumenty.')
    return respond({ connected: Boolean(tab), url: agentOrigin, help: tab ? onboarding : help })
  }
  if (name === cloudTool.name) {
    if (pending) return respond('Vyčkejte na dokončení operace.',true)
    void cloud.run(args).then(result=>respond(result),error=>{
      const message = error instanceof SyntaxError ? 'Poškozený soubor Kinory.' :
        error.code ? 'Úložiště není dostupné. Zkontrolujte soubor a práva.' : error.message
      respond(message,true)
    })
    return
  }
  if (!toolDefinitions.some(tool => tool.name === name)) return fail(-32602, 'Neznámý nástroj.')
  if (!tab) return respond(help, true)
  if (pending) return respond('Předchozí operace ještě probíhá. Tato nebyla spuštěna.', true)
  const seq = ++sequence
  const timer = setTimeout(detach, 60_000)
  pending = { id, seq, name, args, respond, timer, deadline: Date.now() + 60_000 }
  tab.stream.write(seq + '\n')
}

const assets = new Map([
  ['/index.html', 'text/html; charset=utf-8'], ['/style.css', 'text/css'],
  ['/mark.svg', 'image/svg+xml'], ['/portraits.webp', 'image/webp'],
  ['/release.json', 'application/json'], ['/krajina.webp', 'image/webp']
])
for (const module of ['app', 'bridge', 'build', 'drive', 'gedcom', 'icons', 'model', 'public', 'tools', 'view', 'workspace']) {
  assets.set('/' + module + '.mjs', 'text/javascript')
}

async function serve(request, response) {
  const { headers, url, method } = request
  const end = status => response.writeHead(status).end()
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  response.setHeader('Cache-Control', 'no-store')
  if (headers.host !== address.host || (headers.origin && headers.origin !== agentOrigin)) return end(403)
  if (method === 'GET') {
    const path = url === '/' ? '/index.html' : url
    if (!assets.has(path)) return end(404)
    const content = await readFile(new URL('./dist' + path, import.meta.url))
    response.writeHead(200, { 'Content-Type': assets.get(path) }).end(content)
    return
  }

  const binding = headers['x-kinora-tab']
  if (method !== 'POST' || headers.origin !== agentOrigin ||
      headers['content-type'] !== 'application/json' || !/^[0-9a-f-]{36}$/.test(binding)) return end(403)
  if (url === '/agent/open') {
    if (tab) return end(409)
    tab = { binding, stream: response }
    response.on('close', () => {
      if (tab?.stream === response) detach()
    })
    response.writeHead(200, { 'Content-Type': 'text/plain' }).write('\n')
    return
  }
  if (tab?.binding !== binding) return end(403)
  if (url === '/agent/end') {
    detach()
    return end(204)
  }

  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > maxSize) return end(413)
    chunks.push(chunk)
  }
  const body = JSON.parse(Buffer.concat(chunks).toString())
  if (url === '/agent/backup' && tab?.binding === binding) {
    const state = await cloud.status(body.treeId,body.revision)
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({state}))
    return
  }
  if (tab?.binding !== binding || !pending || body?.seq !== pending.seq) return end(409)
  if (url === '/agent/claim' && !pending.claimed) {
    pending.claimed = true
    const { name, args, deadline } = pending
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ name, args, deadline }))
    return
  }
  if (url !== '/agent/complete' || !pending.claimed) return end(409)
  if (typeof body.error === 'string') finish(body.error, true)
  else if (Object.hasOwn(body, 'value')) finish(body.value)
  else return end(400)
  end(204)
}

async function serveAgent() {
  const watcher = cloud.watch()
  // Enforce the limit before a newline arrives, including for a broken client.
  process.stdin.setEncoding('utf8')
  let parts = [], size = 0
  for await (const chunk of process.stdin) {
    const lines = chunk.split('\n')
    for (const [i, part] of lines.entries()) {
      size += Buffer.byteLength(part)
      if (size <= maxSize) parts.push(part)
      if (i === lines.length - 1) continue
      if (size > maxSize) reply(null, { error: { code: -32600, message: 'Zpráva přesahuje 21 MiB.' } })
      else receive(parts.join(''))
      parts = []
      size = 0
      if (process.stdout.writableNeedDrain) await once(process.stdout, 'drain')
    }
  }
  detach()
  clearInterval(watcher)
  server.close()
  server.closeAllConnections()
}

const server = createServer((request, response) => {
  serve(request, response).catch(() => response.writeHead(400).end())
})
server.on('error', error => {
  process.stderr.write('Kinora nemůže otevřít ' + agentOrigin + ' (' + error.code + ').\n')
  process.exitCode = 1
})
server.listen(Number(address.port), address.hostname, serveAgent)
