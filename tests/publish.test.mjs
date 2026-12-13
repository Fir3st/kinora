import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtempDisposable, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { editTree } from '../dist/model.mjs'
import { approval, publicRelease } from '../dist/public.mjs'
import { nextSource, publishNext, reconcile } from '../publish.mjs'

const initial = {
  format: 'kinora/1', id: 'hiddenTree', title: 'Skrytý název', revision: 'hiddenRev', extra: 'skrytá příloha',
  people: [
    { id: 'hiddenA', name: 'Alena', sex: 'F', birth: '7 OCT 1901', death: 'ABT 1988', birthPlace: 'Znojmo', deathPlace: 'Brno', notes: 'skrytá poznámka', sources: 'matrika', extra: 'skrytá data' },
    { id: 'hiddenB', name: 'Bohumil', sex: 'M', birth: '1900', death: '', birthPlace: '', deathPlace: '', notes: '', sources: '' },
    { id: 'hiddenC', name: 'Cyril', sex: 'M', birth: '1925', death: '', birthPlace: '', deathPlace: '', notes: '', sources: '' }
  ],
  families: [
    { id: 'hiddenF', parents: ['hiddenA', 'hiddenB'], children: ['hiddenC'], marriage: '1924', marriagePlace: 'Brno', divorce: '', notes: 'skrytá poznámka' }
  ],
  links: [{ personId: 'hiddenB', treeId: 'hiddenForeign', targetId: 'hiddenOther' }]
}

const policy = approval(initial, new Set(['hiddenA', 'hiddenC']), true, true)
const excluded = /hidden|skryt|Bohumil|\b(1900|1924)\b|OCT|ABT|matrika|Brno|Znojmo|extra|history/i

test('only approved names, years and links appear in the release and search index', async () => {
  const release = await publicRelease(initial, policy)
  const { tree, index } = release
  const [a, c] = tree.people
  assert.deepEqual(tree.people.map(p => [p.name, p.sex, p.birth, p.death]), [
    ['Alena', 'U', '1901', '1988'], ['Cyril', 'U', '1925', '']
  ])
  assert.deepEqual(tree.links, [])
  assert.equal(tree.families.length, 1)
  assert.deepEqual(tree.families[0].parents, [a.id])
  assert.deepEqual(tree.families[0].children, [c.id])
  assert.deepEqual(index.people[c.id].childIn, [tree.families[0].id])
  assert.doesNotMatch(JSON.stringify(release), excluded)
  await assert.rejects(publicRelease({ ...initial, id: 'another' }, policy), /jinému rodokmenu/)
})

test('changed values lose approval even when the IDs stay the same', async () => {
  const changed = editTree(initial, {
    people: [{ id: 'hiddenA', birth: '1902' }, { id: 'hiddenC', name: 'Celestýn' }]
  })
  const release = await publicRelease(changed, policy)
  assert.deepEqual(release.tree.people.map(p => [p.name, p.birth, p.death]), [['Alena', '', '1988']])
  assert.deepEqual(release.tree.families, [])
  assert.doesNotMatch(JSON.stringify(release), /\b(1901|1902|1925)\b|Cyril|Celestýn|history/)
  const reversed = editTree(initial, { families: [{ id: 'hiddenF', parents: ['hiddenC'], children: ['hiddenA'] }] })
  assert.deepEqual((await publicRelease(reversed, policy)).tree.families, [])
})

test('each call reconstructs only the next unpublished revision after offline edits and deletion', () => {
  const added = editTree(initial, {
    title: 'Nový název', people: [{ id: 'newPerson', name: 'Daniel' }, { id: 'hiddenA', birth: '1898' }],
    families: [{ id: 'second', parents: ['hiddenB'], children: ['newPerson'] }]
  })
  const removed = editTree(added, { removePeople: ['hiddenB', 'newPerson'] })
  const latest = editTree(removed, { people: [{ id: 'hiddenC', name: 'Cecílie' }] })
  const { history: firstHistory, ...first } = added
  const { history: secondHistory, ...second } = removed
  const { history, ...last } = latest
  assert.deepEqual(second.people.map(p => p.name), ['Alena', 'Cyril'])
  assert.deepEqual(second.families.map(f => f.parents), [['hiddenA']])
  assert.deepEqual(second.links, [])
  assert.deepEqual(nextSource(latest), initial)
  assert.deepEqual(nextSource(latest, initial.revision), first)
  assert.deepEqual(nextSource(latest, added.revision), second)
  assert.deepEqual(nextSource(latest, removed.revision), last)
  assert.equal(nextSource(latest, latest.revision), null)
  assert.throws(() => nextSource(latest, 'unrelated'), /Historie/)
  const broken = structuredClone(latest)
  broken.history[1].people.restored[0][0] = 100
  assert.throws(() => nextSource(broken), /pozice/)
})

// Keep the real file I/O, build and journal. Only the Sites deployment is simulated.
async function staging(t, source = initial) {
  const tmp = await mkdtempDisposable(new URL('./.publish-test-', import.meta.url))
  t.after(() => tmp.remove())
  const file = join(tmp.path, 'rodina.kinora.json')
  const directory = join(tmp.path, 'publisher')
  await mkdir(directory)
  await writeFile(file, JSON.stringify(source))
  const attempts = []
  async function deploy(stage, project, release) {
    const result = {
      status: 'succeeded', projectId: 'siteA', deploymentId: 'job' + attempts.length,
      url: 'https://kinora.test', release
    }
    attempts.push({ output: join(stage, 'dist'), project, result })
    return result
  }
  return { file, directory, attempts, deploy }
}

test('a policy-only change produces a distinct release on the existing Site, without sharing the source', async t => {
  const { file, directory, attempts, deploy } = await staging(t)
  const first = await publishNext(file, directory, 'new', deploy)
  assert.equal(attempts[0].project, null)
  const empty = JSON.parse(await readFile(join(attempts[0].output, 'release.json'), 'utf8'))
  assert.deepEqual(empty.tree.people, [])
  assert.deepEqual(empty.index.names, [])

  const namesOnly = approval(initial, new Set(['hiddenA', 'hiddenC']), false, false)
  await writeFile(join(directory, 'public.json'), JSON.stringify(namesOnly))
  const next = await publishNext(file, directory, 'new', deploy)
  assert.equal(attempts[1].project, 'siteA')
  assert.equal(next.project, 'siteA')
  assert.equal(next.deployment, 'job1')
  assert.equal(next.last, initial.revision)
  const output = attempts[1].output
  const files = await readdir(output)
  const html = await readFile(join(output, 'index.html'), 'utf8')
  const css = await readFile(join(output, 'style.css'), 'utf8')
  const resources = [...html.matchAll(/(?:src|href)="([^"]+)"/g), ...css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)]
  const local = resources.map(match => match[1].replace(/^\.\//, '')).filter(name => !name.startsWith('data:'))
  assert.deepEqual(local.filter(name => !files.includes(name)), [])
  assert.deepEqual(files.filter(name => name.endsWith('.json')), ['release.json'])
  const published = JSON.parse(await readFile(join(output, 'release.json'), 'utf8'))
  assert.equal(published.tree.revision, next.release)
  assert.deepEqual(published.tree.people.map(person => person.name), ['Alena', 'Cyril'])
  assert.deepEqual(published.index.events, [])
  assert.deepEqual(published.tree.families, [])
  assert.doesNotMatch(JSON.stringify(published), excluded)
  assert.equal(await publishNext(file, directory, 'siteA', deploy), null)
  await assert.rejects(publishNext(file, directory, 'siteB', deploy))
  assert.equal(attempts.length, 2)
  assert.notEqual(next.release, first.release)
})

for (const [label, invalid] of [
  ['different project', { projectId: 'siteB' }],
  ['different release', { release: 'other' }],
  ['missing deployment', { deploymentId: '' }],
  ['non-HTTPS URL', { url: 'http://kinora.test' }],
  ['incomplete status', { status: 'pending' }]
]) {
  test('a receipt for ' + label + ' stops the queue before another attempt', async t => {
    const { file, directory, attempts, deploy } = await staging(t)
    const wrong = async (...args) => ({ ...await deploy(...args), ...invalid })
    await assert.rejects(publishNext(file, directory, 'siteA', wrong))
    await assert.rejects(publishNext(file, directory, 'siteA', deploy))
    assert.equal(attempts.length, 1)
  })
}

test('a concurrent publisher cannot start another deployment during the first one', async t => {
  const { file, directory, attempts, deploy } = await staging(t)
  await publishNext(file, directory, 'siteA', async (...args) => {
    await assert.rejects(publishNext(file, directory, 'siteA', deploy))
    return deploy(...args)
  })
  assert.equal(attempts.length, 1)
})

test('after lost confirmation only an exact receipt resumes with the next offline edit', async t => {
  const updated = editTree(initial, { removePeople: ['hiddenA'] })
  const { file, directory, attempts, deploy } = await staging(t, updated)
  await writeFile(join(directory, 'public.json'), JSON.stringify(policy))
  const lost = async (...args) => {
    await deploy(...args)
    throw Error('Connection interrupted')
  }
  await assert.rejects(publishNext(file, directory, 'siteA', lost))
  const { result, output } = attempts[0]
  const original = JSON.parse(await readFile(join(output, 'release.json'), 'utf8'))
  assert.deepEqual(original.tree.people.map(person => person.name), ['Alena', 'Cyril'])
  await assert.rejects(reconcile(directory, 'wrongRelease', result))
  await assert.rejects(reconcile(directory, result.release, { ...result, projectId: 'siteB' }))
  await assert.rejects(publishNext(file, directory, 'siteA', deploy))
  assert.equal(attempts.length, 1)

  await reconcile(directory, result.release, result)
  const next = await publishNext(file, directory, 'siteA', deploy)
  assert.equal(next.last, updated.revision)
  const after = JSON.parse(await readFile(join(attempts[1].output, 'release.json'), 'utf8'))
  assert.deepEqual(after.tree.people.map(person => person.name), ['Cyril'])
  assert.equal(await publishNext(file, directory, 'siteA', deploy), null)
  assert.equal(attempts.length, 2)
})

test('owner-confirmed non-publication permits retry of the same revision only', async t => {
  const { file, directory, attempts, deploy } = await staging(t)
  const failed = async (...args) => ({ ...await deploy(...args), status: 'failed' })
  await assert.rejects(publishNext(file, directory, 'siteA', failed))
  const { release } = attempts[0].result
  await assert.rejects(reconcile(directory, 'wrongRelease', null))
  await reconcile(directory, release, null)
  await writeFile(file, JSON.stringify(editTree(initial, { title: 'Pozdější úprava' })))
  const retried = await publishNext(file, directory, 'siteA', deploy)
  assert.equal(retried.last, initial.revision)
  assert.equal(retried.release, release)
  assert.equal(attempts.length, 2)
})

test('null from a deployment cannot stand in for the owner confirming non-publication', async t => {
  const { file, directory, attempts, deploy } = await staging(t)
  const noReceipt = async (...args) => {
    await deploy(...args)
    return null
  }
  await assert.rejects(publishNext(file, directory, 'siteA', noReceipt))
  await assert.rejects(publishNext(file, directory, 'siteA', deploy))
  assert.equal(attempts.length, 1)
})

test('an externally saved source change is built even if a writer omitted a new revision', async t => {
  const { file,directory,attempts,deploy } = await staging(t)
  await writeFile(join(directory,'public.json'),JSON.stringify(policy))
  await publishNext(file,directory,'siteA',deploy)
  const changed = structuredClone(initial)
  changed.people[0].name = 'Neschválená změna'
  await writeFile(file,JSON.stringify(changed))
  await publishNext(file,directory,'siteA',deploy)
  assert.equal(attempts.length,2)
  const result = JSON.parse(await readFile(join(attempts[1].output,'release.json'),'utf8'))
  assert.deepEqual(result.tree.people.map(p=>p.name),['Cyril'])
  assert.equal(await publishNext(file,directory,'siteA',deploy),null)
})
