import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { request } from 'node:http'
import { mkdir, mkdtempDisposable, readFile, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { connectAgent } from '../dist/bridge.mjs'
import { executeTool } from '../dist/tools.mjs'
import { Workspace } from '../dist/workspace.mjs'
import { newTree } from '../dist/model.mjs'

const origin = 'http://127.0.0.1:43187'
const meta = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {}
}

async function start(t) {
  const tmp = await mkdtempDisposable('./kinora-bridge-test-')
  const home = await realpath(tmp.path)
  const child = spawn(process.execPath, ['mcp.mjs','--home',home], {
    cwd: new URL('../', import.meta.url), stdio: ['pipe', 'pipe', 'inherit'], env: {}
  })
  const finished = once(child, 'close')
  t.after(async () => {
    child.stdin.end()
    const [exit] = await finished
    await tmp.remove()
    assert.equal(exit, 0)
  })
  const replies = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const send = (id, method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  async function next() {
    const { value, done } = await replies.next()
    assert.equal(done, false)
    return JSON.parse(value)
  }
  async function ask(id, method, params) {
    send(id, method, params)
    const result = await next()
    assert.equal(result.id, id)
    return result
  }
  const discovery = await ask(1, 'server/discover', { _meta: meta })
  assert.equal(discovery.result.resultType, 'complete')
  assert.deepEqual(discovery.result.capabilities, { tools: {} })
  assert.ok(discovery.result.supportedVersions.includes('2026-07-28'))
  return { send, next, ask, input: child.stdin, home }
}

async function legacy(t) {
  const client = await start(t)
  const init = await client.ask(2, 'initialize', {
    protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' }
  })
  assert.equal(init.result.protocolVersion, '2025-11-25')
  client.send(undefined, 'notifications/initialized')
  const listing = await client.ask(3, 'tools/list')
  const exercise = listing.result.tools.find(tool => tool.name !== 'kinora_status')
  return { ...client, call: { name: exercise.name, arguments: { name: 'Jiří\nNovák' } } }
}

function post(action, tab, body, from = origin) {
  const headers = { 'Content-Type': 'application/json', Origin: from }
  if (tab) headers['X-Kinora-Tab'] = tab
  return fetch(origin + '/agent/' + action, { method: 'POST', headers, body: JSON.stringify(body) })
}

async function pair() {
  const tab = crypto.randomUUID()
  const response = await post('open', tab)
  assert.equal(response.status, 200)
  const commands = createInterface({ input: Readable.fromWeb(response.body) })[Symbol.asyncIterator]()
  assert.equal((await commands.next()).value, '')
  return { tab, commands }
}

test('discovery and status work without a tab, malformed and unsupported calls fail closed', async t => {
  const { ask } = await start(t)
  assert.equal((await ask(2, 'tools/list')).error.code, -32602)
  const future = { ...meta, 'io.modelcontextprotocol/protocolVersion': '9999-01-01' }
  assert.equal((await ask(3, 'server/discover', { _meta: future })).error.code, -32022)
  const status = await ask(4, 'tools/call', { _meta: meta, name: 'kinora_status' })
  const info = JSON.parse(status.result.content[0].text)
  assert.equal(info.connected, false)
  assert.equal(info.url, origin)
  assert.equal((await ask(5, 'tools/call', { _meta: meta, name: 'unknown' })).error.code, -32602)
  const tools = (await ask(6, 'tools/list', { _meta: meta })).result.tools
  const name = tools.find(tool => tool.name !== 'kinora_status').name
  assert.equal((await ask(7, 'tools/call', { _meta: meta, name })).result.isError, true)
})

test('malformed and oversized frames do not consume the next command', async t => {
  const { input, next, ask } = await start(t)
  input.write('{\n')
  assert.equal((await next()).error.code, -32700)
  input.write('x'.repeat(21 * 1024 * 1024 + 1) + '\n')
  assert.equal((await next()).error.code, -32600)
  const reply = await ask('Žofie', 'tools/call', { _meta: meta, name: 'kinora_status' })
  assert.equal(reply.result.isError, false)
})

test('the bridge only serves Kinora assets and accepts explicit same-origin pairing', async t => {
  await start(t)
  const script = await fetch(origin + '/bridge.mjs')
  assert.equal(script.status, 200)
  assert.match(script.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/)
  assert.equal((await fetch(origin + '/mcp.mjs')).status, 404)
  const wrongHost = request(origin + '/bridge.mjs', { headers: { Host: 'wrong.invalid' } })
  wrongHost.end()
  const [response] = await once(wrongHost, 'response')
  assert.equal(response.statusCode, 403)
  response.resume()
  assert.equal((await post('open', crypto.randomUUID(), undefined, 'https://wrong.invalid')).status, 403)
  assert.equal((await post('open', undefined)).status, 403)
  const { tab } = await pair()
  assert.equal((await post('open', crypto.randomUUID())).status, 409)
  assert.equal((await post('end', crypto.randomUUID())).status, 403)
  assert.equal((await post('end', tab)).status, 204)
  await pair()
})

test('a command can be claimed once, a second tab cannot inject results, and errors propagate', async t => {
  const { ask, send, next, call } = await legacy(t)
  const { tab, commands } = await pair()
  send('a', 'tools/call', call)
  const seq = Number((await commands.next()).value)
  assert.equal((await post('claim', crypto.randomUUID(), { seq })).status, 403)
  const task = await (await post('claim', tab, { seq })).json()
  assert.equal(task.name, call.name)
  assert.deepEqual(task.args, { name: 'Jiří\nNovák' })
  assert.equal((await post('claim', tab, { seq })).status, 409)
  assert.equal((await ask('b', 'tools/call', call)).result.isError, true)
  assert.equal((await post('complete', crypto.randomUUID(), { seq, value: 'wrong' })).status, 403)
  const answer = { seq, value: { count: 4 } }
  assert.equal((await post('complete', tab, answer)).status, 204)
  const success = await next()
  assert.equal(success.id, 'a')
  assert.deepEqual(JSON.parse(success.result.content[0].text), { count: 4 })
  send('c', 'tools/call', call)
  const current = { seq: Number((await commands.next()).value) }
  assert.equal((await post('claim', tab, current)).status, 200)
  assert.equal((await post('complete', tab, answer)).status, 409)
  assert.equal((await post('complete', tab, { ...current, error: 'Jen pro čtení' })).status, 204)
  const failure = await next()
  assert.equal(failure.id, 'c')
  assert.equal(failure.result.isError, true)
  assert.equal(failure.result.content[0].text, 'Jen pro čtení')
})

test('cancellation stops pending work, suppresses late replies and never replays on reconnection', async t => {
  const { ask, send, call, next } = await legacy(t)
  const { tab, commands } = await pair()
  send(4, 'tools/call', call)
  const first = { seq: Number((await commands.next()).value) }
  send(undefined, 'notifications/cancelled', { requestId: 4 })
  await ask(5, 'ping')
  assert.equal((await post('claim', tab, first)).status, 409)
  send(6, 'tools/call', call)
  const second = { seq: Number((await commands.next()).value) }
  assert.equal((await post('claim', tab, second)).status, 200)
  send(undefined, 'notifications/cancelled', { requestId: 6 })
  await ask(7, 'ping')
  assert.equal((await commands.next()).value, String(-second.seq))
  assert.equal((await post('complete', tab, { ...second, value: {} })).status, 204)
  await ask(8, 'ping')
  send(9, 'tools/call', call)
  const last = { seq: Number((await commands.next()).value) }
  assert.equal((await post('claim', tab, last)).status, 200)
  assert.equal((await post('end', tab)).status, 204)
  const lost = await next()
  assert.equal(lost.id, 9)
  assert.equal(lost.result.isError, true)
  assert.match(lost.result.content[0].text, /není znám/)
  const fresh = await pair()
  assert.equal((await post('claim', fresh.tab, last)).status, 409)
})

test('stdio to the browser bridge and back persists an edit and reports a later access change', async t => {
  const { ask } = await start(t)
  // Node has no document origin. Supply browser URL resolution and Origin,
  // but keep the real HTTP connection, response stream and browser bridge.
  const network = globalThis.fetch
  const tab = new EventTarget()
  tab.top = tab
  globalThis.window = tab
  globalThis.location = new URL(origin)
  globalThis.fetch = (path, init) => {
    const url = new URL(path, origin)
    assert.equal(url.origin, origin)
    return network(url, { ...init, headers: { ...init.headers, Origin: origin } })
  }
  t.after(() => {
    globalThis.fetch = network
    delete globalThis.window
    delete globalThis.location
  })

  const workspace = new Workspace()
  const storage = {
    tree: newTree('Test'), canEdit: true,
    async read() {
      return { fileId: 'test', tree: structuredClone(this.tree), canEdit: this.canEdit, version: this.tree.revision }
    },
    async save(id, tree, version) {
      assert.equal(id, 'test')
      assert.equal(version, this.tree.revision)
      assert.ok(this.canEdit)
      this.tree = structuredClone(tree)
      return { fileId: id }
    }
  }
  workspace.open('file', storage, await storage.read())
  const disconnect = await connectAgent((...args) => executeTool(workspace, ...args), assert.fail)
  const edit = {
    _meta: meta, name: 'kinora_edit',
    arguments: { treeId: storage.tree.id, expectedRevision: storage.tree.revision,
      changes: { people: [{ id: 'I1', name: 'Žofie' }] } }
  }
  const result = await ask(2, 'tools/call', edit)
  assert.equal(result.result.isError, false)
  assert.equal(storage.tree.people[0].name, 'Žofie')
  assert.equal(JSON.parse(result.result.content[0].text).revision, storage.tree.revision)

  storage.canEdit = false
  edit.arguments.expectedRevision = storage.tree.revision
  edit.arguments.changes = { title: 'Neoprávněná změna' }
  const denied = await ask(3, 'tools/call', edit)
  assert.equal(denied.result.isError, true)
  assert.match(denied.result.content[0].text, /čtení/)
  assert.equal(storage.tree.title, 'Test')

  await disconnect()
  const status = await ask(4, 'tools/call', { _meta: meta, name: 'kinora_status' })
  assert.equal(JSON.parse(status.result.content[0].text).connected, false)
})

test('agent offers a folder before pairing, creates an approved local tree and reports backup only to the paired tab', async t => {
  const { ask, home } = await start(t)
  const tools = (await ask(2,'tools/list',{_meta:meta})).result.tools
  assert.ok(tools.some(t=>t.name==='kinora_cloud'))
  const call = async (id,args) => (await ask(id,'tools/call',{_meta:meta,name:'kinora_cloud',arguments:args})).result
  const result = async (id,args) => {
    const response = await call(id,args)
    assert.equal(response.isError,false,response.content[0].text)
    return JSON.parse(response.content[0].text)
  }
  await mkdir(join(home,'Dropbox'))
  const discovery = await result(3,{action:'discover'})
  assert.equal(discovery.folders[0].label,'Dropbox')
  assert.deepEqual(discovery.backups,[])
  const create = {action:'create',title:'Rodina Test'}
  assert.equal((await call(4,create)).isError,true)
  const local = await result(5,{...create,approved:true})
  const copy = await result(6,{action:'connect',mountId:discovery.folders[0].id,source:local.source,approved:true})
  assert.equal(copy.status,'folder')
  const tree = JSON.parse(await readFile(join(home,'Dropbox',copy.name)))
  assert.equal(tree.title,'Rodina Test')
  const {tab} = await pair()
  const check = {treeId:tree.id,revision:tree.revision}
  assert.equal((await post('backup',crypto.randomUUID(),check)).status,403)
  assert.deepEqual(await (await post('backup',tab,check)).json(),{state:'folder'})
  assert.equal((await fetch(origin+'/cloud.mjs')).status,404)
  assert.equal((await fetch(origin+'/sync.json')).status,404)
  assert.equal((await post('end',tab)).status,204)
})
