import { createHash } from 'node:crypto'
import { lstat, opendir, realpath } from 'node:fs/promises'
import { join } from 'node:path'

const providers = ['Dropbox', 'Google Drive', 'GoogleDrive', 'OneDrive', 'Box', 'iCloud Drive', 'iCloudDrive', 'Nextcloud']
const unavailable = new Set(['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'ELOOP'])

// Walk only known directories. Do not follow a shortcut into a different location.
async function directory(parent, name) {
  try {
    const path = join(parent, name)
    if ((await lstat(path)).isDirectory()) return await realpath(path)
  } catch (error) {
    if (!unavailable.has(error.code)) throw error
  }
}

async function* cloudFolders(root) {
  try {
    for await (const entry of await opendir(root)) {
      const { name } = entry
      if (!entry.isDirectory() || !providers.some(p => name === p || name.startsWith(p + '-'))) continue
      if (/[\p{Cc}\p{Cf}]|secret|token|credential|cert|crt|csr|keystore|truststore|vault|private|pass|enc/iu.test(name)) continue
      yield name
    }
  } catch (error) {
    if (!unavailable.has(error.code)) throw error
  }
}

// These are candidate folders, never evidence of a working cloud connection.
export async function discoverMounts(home) {
  const found = new Map()
  async function add(parent, name, label = name) {
    let path = await directory(parent, name)
    if (!path) return
    if (name.startsWith('Google')) {
      const personal = await directory(path, 'My Drive') ?? await directory(path, 'Můj disk')
      if (!personal && name.includes('-')) return
      path = personal ?? path
    }
    const id = createHash('sha256').update(path).digest('hex')
    found.set(id, { id, label, directory: path })
  }

  for (const name of [...providers, 'Dropbox (Personal)']) await add(home, name)
  const library = await directory(home, 'Library')
  if (library) {
    const mobile = await directory(library, 'Mobile Documents')
    if (mobile) await add(mobile, 'com~apple~CloudDocs', 'iCloud Drive · Apple')
    const root = await directory(library, 'CloudStorage')
    if (root) {
      for await (const name of cloudFolders(root)) {
        const label = name.includes('-') ? name.replace(/^GoogleDrive/, 'Google Drive').replace('-', ' · ')
          : name + ' · CloudStorage'
        await add(root, name, label)
      }
    }
  }
  return [...found.values()].sort((a,b) => a.label.localeCompare(b.label, 'cs'))
}
