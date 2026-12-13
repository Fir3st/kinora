import { test } from 'node:test'
import assert from 'node:assert/strict'
import { executeTool } from '../dist/tools.mjs'
import { Workspace } from '../dist/workspace.mjs'

const forest = {
  format: 'kinora/1', id: 'a', revision: 'r1', title: 'Rodina', extra: 'skrytá příloha',
  history: [{ revision: 'r0', title: 'skrytý titul' }],
  people: [
    { id: 'I1', name: 'Jan Kovář', sex: 'M', birth: '1910', birthPlace: 'Třeboň', death: '1975', deathPlace: '', notes: 'učitel', sources: 'matrika', extra: 'skrytá poznámka' },
    { id: 'I2', name: 'Eva Kovářová', sex: 'F', birth: '1931', birthPlace: 'Praha', death: '', deathPlace: '', notes: '', sources: '' },
    { id: 'I3', name: 'Josef Krátký', sex: 'M', birth: '1934', birthPlace: 'Třeboň', death: '', deathPlace: '', notes: '', sources: '' }
  ],
  families: [
    { id: 'F1', parents: ['I1'], children: ['I2', 'I3'], marriage: '1930', marriagePlace: 'Písek', divorce: '', notes: '', extra: 'skrytá příloha' }
  ],
  links: [{ personId: 'I2', treeId: 'b', targetId: 'I3' }]
}

// Exercise the real workspace, revision checks, index and edit model. Replace
// only the external storage that enforces read / write access.
function open(workspace, kind = 'drive', id = 'a') {
  const storage = {
    tree: structuredClone({ ...forest, id, links: id === 'a' ? forest.links : [] }),
    readAllowed: true, canEdit: true, writes: 0,
    async read(fileId) {
      if (!this.readAllowed || fileId !== id) throw new Error('Zamítnuto')
      return { fileId, version: this.tree.revision, tree: structuredClone(this.tree), canEdit: this.canEdit }
    },
    async save(fileId, tree, version) {
      if (fileId !== id || !this.canEdit || version !== this.tree.revision) throw new Error('Konflikt')
      this.writes++
      this.tree = structuredClone(tree)
      return { fileId }
    }
  }
  workspace.open(kind, storage, { fileId: id, tree: structuredClone(storage.tree), canEdit: true })
  return storage
}

test('discovery and reads exclude revoked, demo and published snapshots', async () => {
  const workspace = new Workspace()
  const revoked = open(workspace)
  revoked.readAllowed = false
  open(workspace, 'demo', 'd')
  open(workspace, 'public', 'p')
  const file = open(workspace, 'file', 'f')
  file.canEdit = false
  file.tree.title = 'Změněný název'
  file.tree.revision = 'r2'
  const result = await executeTool(workspace, 'kinora_trees', {})
  assert.deepEqual(result.items, [{
    title: 'Změněný název', kind: 'file', treeId: 'f', revision: 'r2', canEdit: false, personCount: 3, familyCount: 1
  }])
  assert.equal(result.unavailable, 1)
  await assert.rejects(executeTool(workspace, 'kinora_person', { treeId: 'a', personId: 'I1' }))
  await assert.rejects(executeTool(workspace, 'kinora_search', { treeId: 'd' }))
  await assert.rejects(executeTool(workspace, 'kinora_search', { treeId: 'p' }))
})

test('search returns limited pages, detailed queries isolate fields and report related IDs', async () => {
  const workspace = new Workspace()
  open(workspace)
  const query = { treeId: 'a', query: 'trebon', limit: 1 }
  const first = await executeTool(workspace, 'kinora_search', query)
  assert.deepEqual(first.items, [
    { id: 'I1', name: 'Jan Kovář', sex: 'M', birth: '1910', birthPlace: 'Třeboň', death: '1975', deathPlace: '' }
  ])
  assert.equal(first.total, 2)
  assert.equal(first.nextOffset, 1)
  const last = await executeTool(workspace, 'kinora_search', { ...query, offset: first.nextOffset })
  assert.equal(last.items[0].id, 'I3')
  assert.equal(last.nextOffset, null)
  const father = await executeTool(workspace, 'kinora_person', { treeId: 'a', personId: 'I1' })
  assert.equal(father.person.notes, 'učitel')
  assert.equal(father.person.sources, 'matrika')
  assert.deepEqual(father.parentIn.items, ['F1'])
  assert.deepEqual(father.children.items, ['I2', 'I3'])
  const child = await executeTool(workspace, 'kinora_person', { treeId: 'a', personId: 'I2' })
  assert.deepEqual(child.parents.items, ['I1'])
  assert.deepEqual(child.siblings.items, ['I3'])
  assert.deepEqual(child.links.items, [{ personId: 'I2', treeId: 'b', targetId: 'I3' }])
  const union = await executeTool(workspace, 'kinora_family', { treeId: 'a', familyId: 'F1', limit: 1 })
  assert.equal(union.family.marriage, '1930')
  assert.deepEqual(union.family.children, { items: ['I2'], total: 2, nextOffset: 1 })
  assert.doesNotMatch(JSON.stringify([first, father, child, union]), /skryt|extra|history|fileId/)
})

test('one revision persists a batch with links to two other read-only trees, stale replay fails', async () => {
  const workspace = new Workspace()
  const owner = open(workspace)
  const b = open(workspace, 'file', 'b')
  const c = open(workspace, 'drive', 'c')
  b.canEdit = false
  c.canEdit = false
  const batch = {
    treeId: 'a', expectedRevision: 'r1',
    changes: {
      people: [{ id: 'I4', name: 'Dana' }, { id: 'I1', birth: '1911' }],
      families: [{ id: 'F1', children: ['I2', 'I3', 'I4'] }],
      link: [{ personId: 'I4', treeId: 'b', targetId: 'I1' }, { personId: 'I4', treeId: 'c', targetId: 'I2' }]
    }
  }
  const result = await executeTool(workspace, 'kinora_edit', batch)
  assert.equal(result.revision, owner.tree.revision)
  assert.notEqual(result.revision, 'r1')
  assert.match(result.message, /čeká/)
  assert.equal(owner.tree.people[0].birth, '1911')
  assert.equal(owner.tree.people[0].extra, 'skrytá poznámka')
  assert.deepEqual(owner.tree.families[0].children, ['I2', 'I3', 'I4'])
  assert.deepEqual(owner.tree.links.slice(1), batch.changes.link)
  await assert.rejects(executeTool(workspace, 'kinora_edit', batch), /revizi/)
  assert.equal(owner.writes, 1)
  assert.equal(b.writes + c.writes, 0)
})

test('revoked write access or target access blocks a complete batch', async () => {
  const workspace = new Workspace()
  const owner = open(workspace)
  const target = open(workspace, 'file', 'b')
  const batch = {
    treeId: 'a', expectedRevision: 'r1',
    changes: { title: 'Přepsat', link: [{ personId: 'I1', treeId: 'b', targetId: 'I1' }] }
  }
  owner.canEdit = false
  await assert.rejects(executeTool(workspace, 'kinora_edit', batch), /čtení/)
  owner.canEdit = true
  target.readAllowed = false
  await assert.rejects(executeTool(workspace, 'kinora_edit', batch))
  target.readAllowed = true
  target.tree.people = []
  target.tree.families = []
  await assert.rejects(executeTool(workspace, 'kinora_edit', batch))
  assert.equal(owner.writes, 0)
  assert.equal(owner.tree.title, 'Rodina')
})

test('switching the source to a demo during target lookup aborts the write', async () => {
  const workspace = new Workspace()
  const owner = open(workspace)
  const target = open(workspace, 'file', 'b')
  const read = target.read.bind(target)
  target.read = async fileId => {
    workspace.open('demo', null, { tree: structuredClone(forest), canEdit: true })
    return read(fileId)
  }
  await assert.rejects(executeTool(workspace, 'kinora_edit', {
    treeId: 'a', expectedRevision: 'r1',
    changes: { link: [{ personId: 'I1', treeId: 'b', targetId: 'I1' }] }
  }))
  assert.equal(owner.writes, 0)
  assert.equal(workspace.entries.get('a').tree.revision, 'r1')
})

test('disconnecting the agent while refreshing the revision blocks a pending commit', async () => {
  const workspace = new Workspace()
  const owner = open(workspace)
  const controller = new AbortController()
  const promise = executeTool(workspace, 'kinora_edit', {
    treeId: 'a', expectedRevision: 'r1', changes: { title: 'Po odpojení' }
  }, controller.signal)
  controller.abort()
  await assert.rejects(promise, { name: 'AbortError' })
  assert.equal(owner.writes, 0)
})

for (const [tool, args] of [
  ['kinora_person', { personId: 'toString' }],
  ['kinora_family', { familyId: 'constructor' }],
  ['kinora_search', { limit: 51 }],
  ['kinora_search', { offset: -1 }],
  ['kinora_edit', { expectedRevision: 'r1', changes: { people: [{ id: 'I1', extra: 'inject' }] } }],
  ['kinora_edit', { expectedRevision: 'r1', changes: { title: 'Špatný strom', families: [{ id: 'F2', parents: ['I2'], children: ['I1'] }] } }],
  ['kinora_edit', { expectedRevision: 'r1', changes: { title: 'Změna' }, canEdit: true }]
]) {
  test('invalid input cannot mutate data: ' + tool + ' ' + JSON.stringify(args), async () => {
    const workspace = new Workspace()
    const owner = open(workspace)
    await assert.rejects(executeTool(workspace, tool, { treeId: 'a', ...args }))
    assert.equal(owner.writes, 0)
    assert.equal(owner.tree.revision, 'r1')
  })
}
