import test from 'node:test'
import assert from 'node:assert/strict'
import { driveFiles } from '../dist/drive.mjs'

const original = {
  format: 'kinora/1', title: 'Říhovi', id: 'rihovi', revision: 'r1',
  people: [], families: [], links: [],
}
const edited = { ...original, title: 'Říhovi z Písku', revision: 'r2' }
const file = {
  id: 'd-7', title: 'Říhovi.kinora.json', etag: '"abc"', headRevisionId: 'v4',
  fileSize: String(Buffer.byteLength(JSON.stringify(original))), labels: { trashed: false },
  capabilities: { canEdit: true, canModifyContent: true, canShare: true },
  permissions: [{ type: 'user' }],
}
const meta = 'GET /drive/v2/files/d-7'
const media = meta + '?alt=media'
const upload = 'PUT /upload/drive/v2/files/d-7'
const acl = '/drive/v3/files/d-7/permissions'
const opened = [[meta, file], [media, original]]

// Script only Drive's external responses. All file validation, version checks,
// request serialization and access decisions run in the actual adapter.
function fixture(steps, chosenId = 'd-7') {
  const writes = []
  const drive = driveFiles({
    chooseFile: async () => chosenId,
    close() {},
    async fetch(input, { method, headers, body }) {
      const { origin, pathname, searchParams } = new URL(input)
      assert.equal(origin, 'https://www.googleapis.com')
      if (method !== 'GET') writes.push({ method, pathname, headers, body, searchParams })
      const [expected, result] = steps.shift() ?? []
      const selected = new URLSearchParams()
      for (const key of ['alt', 'pageToken']) if (searchParams.has(key)) selected.set(key, searchParams.get(key))
      assert.equal(method + ' ' + pathname + (selected.size ? '?' + selected : ''), expected)
      if (result instanceof Error) throw result
      return result instanceof Response ? result : Response.json(result)
    },
  })
  return { drive, writes }
}

test('nový soubor je soukromý a editorům ve výchozím stavu nepovolí další sdílení', async () => {
  const { drive, writes } = fixture([['POST /upload/drive/v2/files', file]])
  const created = await drive.create(original)
  assert.equal(created.fileId, 'd-7')
  assert.equal(created.version, 'v4')
  assert.equal(writes.length, 1)
  const [{ searchParams, body, headers }] = writes
  assert.equal(searchParams.get('visibility'), 'PRIVATE')
  assert.equal(searchParams.get('uploadType'), 'multipart')
  const boundary = headers['Content-Type'].split('boundary=')[1]
  const parts = (await body.text()).split('--' + boundary)
  assert.deepEqual(JSON.parse(parts[1].split('\r\n\r\n')[1]), {
    title: 'Říhovi.kinora.json', mimeType: 'application/json', writersCanShare: false,
  })
  assert.deepEqual(JSON.parse(parts[2].split('\r\n\r\n')[1]), original)
})

test('volba souboru, zápis se současným ETag a odmítnutí opakovaného starého zápisu', async () => {
  const current = { ...file, etag: '"new"', capabilities: { ...file.capabilities, canShare: false } }
  const { drive, writes } = fixture([...opened, [meta, current], [upload, { ...current, headRevisionId: 'v5' }]])
  const loaded = await drive.pick()
  assert.deepEqual(loaded, {
    tree: original, fileId: 'd-7', version: 'v4', canEdit: true, canShare: true,
    url: 'https://drive.google.com/open?id=d-7',
  })
  const saved = await drive.save('d-7', edited, 'v4')
  assert.equal(saved.version, 'v5')
  assert.equal(saved.canShare, false)
  await assert.rejects(drive.save('d-7', edited, 'v4'), { code: 'DRIVE_CONFLICT' })
  assert.equal(writes.length, 1)
  assert.equal(writes[0].headers['If-Match'], '"new"')
  assert.deepEqual(JSON.parse(await writes[0].body.text()), edited)
})

test('nelze přepsat cizí soubor, prohodit stromy ani používat ukončenou relaci', async () => {
  const { drive, writes } = fixture([...opened], null)
  assert.equal(await drive.pick(), null)
  await drive.read('d-7')
  await assert.rejects(drive.save('d-9', edited, 'v4'), { code: 'DRIVE_AUTH' })
  await assert.rejects(drive.save('d-7', { ...edited, id: 'other' }, 'v4'), { code: 'DRIVE_CONFLICT' })
  drive.close()
  await assert.rejects(drive.save('d-7', edited, 'v4'), { code: 'DRIVE_AUTH' })
  await assert.rejects(drive.pick(), { code: 'DRIVE_AUTH' })
  assert.deepEqual(writes, [])
})

test('kontrola velikosti před stahováním a detekce změny při přenosu', async () => {
  const { drive, writes } = fixture([
    [meta, { ...file, fileSize: '20971521' }], [meta, file], [media, edited],
  ])
  await assert.rejects(drive.read('d-7'), /20 MiB/)
  await assert.rejects(drive.read('d-7'), { code: 'DRIVE_CONFLICT' })
  await assert.rejects(drive.save('d-7', edited, 'v4'), { code: 'DRIVE_AUTH' })
  assert.deepEqual(writes, [])
})

test('nesprávný formát ani s příponou .kinora.json neotevře', async () => {
  const invalid = { ...original, format: 'invalid!' }
  const { drive, writes } = fixture([[meta, file], [media, invalid]])
  await assert.rejects(drive.read('d-7'), /formát/i)
  await assert.rejects(drive.save('d-7', edited, 'v4'), { code: 'DRIVE_AUTH' })
  assert.deepEqual(writes, [])
})

test('změna obsahu nebo práv mezi načtením a uložením zablokuje zápis', async () => {
  const reader = { ...file, capabilities: { canEdit: false, canModifyContent: false, canShare: false } }
  const { drive, writes } = fixture([...opened, [meta, { ...file, headRevisionId: 'v5' }], [meta, reader], [meta, reader]])
  await drive.read('d-7')
  await assert.rejects(drive.save('d-7', edited, 'v4'), { code: 'DRIVE_CONFLICT' })
  await assert.rejects(drive.save('d-7', edited, 'v4'), { code: 'DRIVE_DENIED' })
  await assert.rejects(drive.invite('d-7', 'editor@example.org', 'writer'), { code: 'DRIVE_DENIED' })
  assert.deepEqual(writes, [])
})

test('při veřejném sdílení lze soubor otevřít, změnu ale nelze uložit', async () => {
  const publicFile = { ...file, permissions: [{ type: 'user' }, { type: 'anyone' }] }
  const { drive, writes } = fixture([[meta, publicFile], [media, original], [meta, publicFile]])
  const opened = await drive.read('d-7')
  assert.equal(opened.canEdit, false)
  await assert.rejects(drive.save('d-7', edited, 'v4'), { code: 'DRIVE_DENIED' })
  assert.deepEqual(writes, [])
})

test('souběžný zápis, selhání podmínky a neznámý výsledek nevyvolají opakování požadavku', async () => {
  const { drive, writes } = fixture([
    ...opened, [meta, file], [upload, new Response(null, { status: 412 })],
    [meta, file], [upload, new TypeError('Network failure')],
  ])
  await drive.read('d-7')
  const first = drive.save('d-7', edited, 'v4')
  await assert.rejects(drive.save('d-7', edited, 'v4'), /Počkejte/)
  await assert.rejects(first, { code: 'DRIVE_CONFLICT' })
  await assert.rejects(drive.save('d-7', edited, 'v4'), { code: 'DRIVE_UNKNOWN' })
  await assert.rejects(drive.save('d-7', edited, 'v4'), { code: 'DRIVE_AUTH' })
  assert.equal(writes.length, 2)
})

test('pozvání konkrétního účtu, stránkování oprávnění, povýšení a odebrání přístupu', async () => {
  const recipient = { type: 'user', emailAddress: 'vera@example.org', role: 'reader' }
  const grant = { ...recipient, id: '27' }
  const owner = { type: 'user', role: 'owner', id: '42' }
  const editor = { ...grant, role: 'writer' }
  const { drive, writes } = fixture([
    ...opened, [meta, file], ['POST ' + acl, grant],
    ['GET ' + acl, { permissions: [owner], nextPageToken: 'next' }],
    ['GET ' + acl + '?pageToken=next', { permissions: [grant] }],
    [meta, file], ['GET ' + acl + '/27', grant], ['PATCH ' + acl + '/27', editor],
    [meta, file], ['GET ' + acl + '/27', editor], ['DELETE ' + acl + '/27', new Response(null, { status: 204 })],
  ])
  await drive.read('d-7')
  await drive.invite('d-7', 'vera@example.org', 'reader')
  assert.deepEqual(await drive.permissions('d-7'), [owner, grant])
  await drive.change('d-7', '27', 'writer')
  await drive.change('d-7', '27', null)
  assert.deepEqual(JSON.parse(writes[0].body), recipient)
  assert.equal(writes[0].searchParams.get('sendNotificationEmail'), 'true')
  assert.deepEqual(JSON.parse(writes[1].body), { role: 'writer' })
  assert.equal(writes[2].method, 'DELETE')
})

test('vlastník ani veřejná práva se přes Kinoru nedají přidělit nebo změnit', async () => {
  const { drive, writes } = fixture([
    ...opened, [meta, file], ['GET ' + acl + '/42', { type: 'user', role: 'owner' }],
    [meta, file], ['GET ' + acl + '/anyone', { type: 'anyone', role: 'reader' }],
  ])
  await drive.read('d-7')
  await assert.rejects(drive.invite('d-7', 'vera@example.org', 'owner'), /role/)
  await assert.rejects(drive.change('d-7', '42', null), { code: 'DRIVE_DENIED' })
  await assert.rejects(drive.change('d-7', 'anyone', 'writer'), { code: 'DRIVE_DENIED' })
  assert.deepEqual(writes, [])
})
