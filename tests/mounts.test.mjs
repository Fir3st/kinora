import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtempDisposable, realpath, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { discoverMounts } from '../mounts.mjs'

async function home(t) {
  const tmp = await mkdtempDisposable('./kinora-mounts-test-')
  t.after(() => tmp.remove())
  return realpath(tmp.path)
}

test('only known home folders are candidates, with stable IDs for matching after restart', async t => {
  const root = await home(t)
  assert.deepEqual(await discoverMounts(root), [])
  const dropbox = join(root, 'Dropbox')
  await mkdir(dropbox)
  await mkdir(join(root, 'Documents', 'Box'), {recursive:true})
  await writeFile(join(root, 'Nextcloud'), 'ordinary file')
  const [candidate] = await discoverMounts(root)
  assert.deepEqual(candidate, {
    label: 'Dropbox', directory: dropbox, id: createHash('sha256').update(dropbox).digest('hex')
  })
  await mkdir(join(root, 'OneDrive'))
  await mkdir(join(root, 'Google Drive'))
  const options = await discoverMounts(root)
  assert.deepEqual(options.map(x => x.label), ['Dropbox','Google Drive','OneDrive'])
  assert.deepEqual(options[0], candidate)
})

test('macOS account labels distinguish drives, and Google targets personal folders only', async t => {
  const root = await home(t)
  const cloud = join(root, 'Library', 'CloudStorage')
  const first = join(cloud, 'GoogleDrive-first', 'Můj disk')
  const second = join(cloud, 'GoogleDrive-second', 'My Drive')
  const iCloud = join(root, 'Library', 'Mobile Documents', 'com~apple~CloudDocs')
  await mkdir(first, {recursive:true})
  await mkdir(second, {recursive:true})
  await mkdir(iCloud, {recursive:true})
  await mkdir(join(cloud, 'GoogleDrive-third', 'Shared drives'), {recursive:true})
  await mkdir(join(cloud, 'Dropbox-Team'))
  await mkdir(join(cloud, 'Box-Box'))
  await mkdir(join(cloud, 'OneDrive-Personal'))
  await mkdir(join(cloud, 'OneDriveArchive'))
  const options = await discoverMounts(root)
  assert.deepEqual(options.map(x => x.directory).sort(), [
    await realpath(first), second, iCloud, join(cloud, 'Dropbox-Team'), join(cloud, 'Box-Box'),
    join(cloud, 'OneDrive-Personal')
  ].sort())
  assert.equal(new Set(options.map(x => x.label)).size, 6)
  assert.equal(new Set(options.map(x => x.id)).size, 6)
})

test('a symlink cannot redirect a provider, its personal drive or the CloudStorage container', async t => {
  const root = await home(t)
  const target = join(root, 'unrelated')
  await mkdir(join(target, 'Box'), {recursive:true})
  await symlink(target, join(root, 'Dropbox'), 'junction')
  const library = join(root, 'Library')
  await mkdir(library)
  await symlink(target, join(library, 'CloudStorage'), 'junction')
  assert.deepEqual(await discoverMounts(root), [])
  const other = await home(t)
  const drive = join(other, 'Library', 'CloudStorage', 'GoogleDrive-sample')
  await mkdir(drive, {recursive:true})
  await symlink(target, join(drive, 'My Drive'), 'junction')
  assert.deepEqual(await discoverMounts(other), [])
})
