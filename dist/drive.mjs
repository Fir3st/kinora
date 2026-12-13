import { maxBytes, validateTree } from './model.mjs'

const scope = 'https://www.googleapis.com/auth/drive.file'
const fields = 'id,title,etag,headRevisionId,fileSize,labels(trashed),permissions(type),capabilities(canEdit,canModifyContent,canShare)'
const tooLarge = 'Rodokmen překračuje limit 20 MiB.'
const messages = {
  DRIVE_AUTH: 'Připojte znovu Disk Google a otevřete soubor.',
  DRIVE_DENIED: 'Disk Google nepovolil tuto operaci. Zkontrolujte oprávnění k souboru.',
  DRIVE_CONFLICT: 'Soubor se změnil. Před další úpravou načtěte aktuální verzi.',
  DRIVE_UNKNOWN: 'Výsledek zápisu není znám. Před opakováním zkontrolujte soubor a sdílení na Disku Google.',
  DRIVE_READ: 'Soubor se nepodařilo načíst. Zkontrolujte připojení k Disku Google.',
}

function failure(code) {
  return Object.assign(new Error(messages[code]), { code })
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      script.remove()
      reject(new Error('Nelze načíst služby Google. Zkontrolujte připojení a povolení skriptů.'))
    }
    const timer = setTimeout(fail, 15000)
    script.onload = () => { clearTimeout(timer); resolve() }
    script.onerror = () => { clearTimeout(timer); fail() }
    script.src = src
    document.head.append(script)
  })
}

// Load only after the user chooses Drive. Preload before the sign-in click so
// the browser still considers the Google popup part of the user gesture.
let identity
export function prepareDrive() {
  identity ??= loadScript('https://accounts.google.com/gsi/client').catch(error => {
    identity = undefined
    throw error
  })
  return identity
}

async function loadPicker() {
  if (globalThis.google?.picker) return
  if (!globalThis.gapi) await loadScript('https://apis.google.com/js/api.js')
  await new Promise((resolve, reject) => {
    const fail = () => reject(new Error('Nelze načíst výběr souborů z Disku Google.'))
    globalThis.gapi.load('picker', { callback: resolve, onerror: fail, timeout: 15000, ontimeout: fail })
  })
}

export async function connectDrive({ clientId, pickerKey }) {
  const project = /^(\d+)(?:-[\w-]+)?\.apps\.googleusercontent\.com$/.exec(clientId)?.[1]
  if (!project || !pickerKey) throw new Error('Zkontrolujte ID webového klienta a klíč Google Picker.')
  await prepareDrive()
  const oauth = globalThis.google.accounts.oauth2
  let access = await new Promise((resolve, reject) => {
    oauth.initTokenClient({
      client_id: clientId,
      scope,
      include_granted_scopes: false,
      prompt: 'select_account',
      callback(response) {
        if (response.error || !response.access_token || !oauth.hasGrantedAllScopes(response, scope)) {
          reject(new Error('Povolte Kinoře přístup k vybraným souborům na Disku Google.'))
        } else {
          resolve(response.access_token)
        }
      },
      error_callback: () => reject(new Error('Přihlášení bylo zrušeno nebo prohlížeč zablokoval přihlašovací okno.')),
    }).requestAccessToken()
  })

  let cancelPicker
  return driveFiles({
    fetch(url, options) {
      options.headers.Authorization = 'Bearer ' + access
      return fetch(url, options)
    },
    async chooseFile() {
      if (cancelPicker) throw new Error('Výběr souboru už je otevřený.')
      await loadPicker()
      if (!access) throw failure('DRIVE_AUTH')
      const picker = globalThis.google.picker
      return new Promise((resolve, reject) => {
        const view = new picker.DocsView(picker.ViewId.DOCS)
          .setMode(picker.DocsViewMode.LIST)
          .setIncludeFolders(true)
        const dialog = new picker.PickerBuilder()
          .setAppId(project)
          .setDeveloperKey(pickerKey)
          .setOAuthToken(access)
          .setLocale('cs')
          .setTitle('Vyberte soubor .kinora.json')
          .addView(view)
          .setCallback(({ action, docs }) => {
            if (action === picker.Action.PICKED) finish(docs[0].id)
            if (action === picker.Action.CANCEL) finish(null)
            if (action === picker.Action.ERROR) finish(null, new Error('Výběr souboru selhal. Zkontrolujte nastavení Google Picker.'))
          })
          .build()
        function finish(id, error) {
          cancelPicker = undefined
          dialog.dispose()
          if (error) reject(error)
          else resolve(id)
        }
        cancelPicker = () => finish(null)
        dialog.setVisible(true)
      })
    },
    close() {
      access = pickerKey = ''
      cancelPicker?.()
    },
  })
}

function asJson(tree) {
  validateTree(tree)
  return new Blob([JSON.stringify(tree)], { type: 'application/json' })
}

function checkId(id) {
  if (typeof id !== 'string' || !/^[\w-]{1,256}$/.test(id)) throw new Error('Neplatné ID na Disku Google.')
}

function canWrite(meta) {
  return meta.capabilities?.canEdit === true && meta.capabilities.canModifyContent === true &&
    !meta.permissions?.some(permission => permission.type === 'anyone')
}

// Stream into an allocation bounded by trusted Drive metadata. The media body
// is user-controlled and could have changed since that metadata was read.
async function download(response, size) {
  const bytes = new Uint8Array(size)
  let offset = 0
  for await (const chunk of response.body) {
    if (offset + chunk.length > size) throw failure('DRIVE_CONFLICT')
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  if (offset !== size) throw failure('DRIVE_CONFLICT')
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error('Vybraný soubor neobsahuje platný JSON v UTF-8.')
  }
}

// The transport owns browser authorization. Only this layer sees Drive file
// identities, versions and permissions. Never accept a write to an arbitrary ID.
export function driveFiles(transport) {
  const session = new AbortController()
  const opened = new Map()
  const pending = new Set()

  async function request(path, { method = 'GET', body, headers = {}, size } = {}) {
    if (session.signal.aborted) throw failure('DRIVE_AUTH')
    const uncertain = method === 'GET' ? 'DRIVE_READ' : 'DRIVE_UNKNOWN'
    try {
      const response = await transport.fetch('https://www.googleapis.com' + path, {
        method, headers, body, cache: 'no-store', credentials: 'omit', redirect: 'error',
        signal: AbortSignal.any([session.signal, AbortSignal.timeout(60000)]),
      })
      if (response.status === 401) throw failure('DRIVE_AUTH')
      if (response.status === 403 || response.status === 404) throw failure('DRIVE_DENIED')
      if (response.status === 409 || response.status === 412) throw failure('DRIVE_CONFLICT')
      if (response.status === 429) throw new Error('Příliš mnoho požadavků na Disk Google. Zkuste to později.')
      if (response.status >= 500) throw failure(uncertain)
      if (!response.ok) throw new Error('Disk Google zamítl požadavek (' + response.status + ').')
      if (method === 'DELETE' || response.status === 204) return
      if (size !== undefined) return await download(response, size)
      return await response.json()
    } catch (error) {
      if (error instanceof TypeError || error instanceof SyntaxError || error instanceof DOMException) {
        throw failure(uncertain)
      }
      throw error
    }
  }

  function remember(meta, tree) {
    if (!meta?.id || !meta.headRevisionId || session.signal.aborted) throw failure('DRIVE_UNKNOWN')
    checkId(meta.id)
    const version = meta.headRevisionId
    opened.set(meta.id, { treeId: tree.id, version })
    return {
      tree, fileId: meta.id, version,
      canEdit: canWrite(meta), canShare: meta.capabilities?.canShare === true,
      url: 'https://drive.google.com/open?id=' + meta.id,
    }
  }

  // Drive v2 exposes the file ETag as a JSON field. Use the content revision
  // as the stable version so editing permissions alone does not lose a draft.
  async function metadata(id) {
    checkId(id)
    const meta = await request('/drive/v2/files/' + id + '?fields=' + fields + '&supportsAllDrives=true')
    if (meta.id !== id || !meta.headRevisionId || !meta.etag || meta.labels?.trashed ||
        !/\.kinora\.json$/i.test(meta.title)) {
      throw new Error('Vyberte existující soubor s příponou .kinora.json.')
    }
    if (!(Number(meta.fileSize) > 0 && Number(meta.fileSize) <= maxBytes)) throw new Error(tooLarge)
    return meta
  }

  async function read(id) {
    const meta = await metadata(id)
    const tree = await request('/drive/v2/files/' + id + '?alt=media&supportsAllDrives=true', {
      headers: { 'If-Match': meta.etag }, size: Number(meta.fileSize),
    })
    validateTree(tree)
    return remember(meta, tree)
  }

  function openedFile(id) {
    if (session.signal.aborted || !opened.has(id)) throw failure('DRIVE_AUTH')
    return opened.get(id)
  }

  // Concurrent permission changes on one file are unsupported by Drive.
  // Reject overlapping writes in this session and never auto-retry a mutation.
  async function write(id, operation) {
    const last = openedFile(id)
    if (pending.has(id)) throw new Error('Počkejte na dokončení předchozí změny.')
    pending.add(id)
    try {
      const meta = await metadata(id)
      if (last.version !== meta.headRevisionId) throw failure('DRIVE_CONFLICT')
      return await operation(meta)
    } catch (error) {
      if (error.code === 'DRIVE_UNKNOWN') opened.delete(id)
      throw error
    } finally {
      pending.delete(id)
    }
  }

  function permissionPath(id) {
    openedFile(id)
    return '/drive/v3/files/' + id + '/permissions'
  }

  function checkRole(role) {
    if (!['reader', 'writer'].includes(role)) throw new Error('Povolena je role čtenáře nebo editora.')
  }

  return {
    read,
    async pick() {
      if (session.signal.aborted) throw failure('DRIVE_AUTH')
      const id = await transport.chooseFile()
      return id === null ? null : read(id)
    },
    async create(tree) {
      const json = asJson(tree)
      const boundary = crypto.randomUUID()
      const metadata = { title: tree.title + '.kinora.json', mimeType: 'application/json', writersCanShare: false }
      const part = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'
      const body = new Blob([part, JSON.stringify(metadata), '\r\n', part, json, '\r\n--' + boundary + '--\r\n'])
      const meta = await request('/upload/drive/v2/files?uploadType=multipart&visibility=PRIVATE&fields=' + fields, {
        method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body,
      })
      return remember(meta, tree)
    },
    async save(id, tree, version) {
      const last = openedFile(id)
      if (last.treeId !== tree.id || last.version !== version) throw failure('DRIVE_CONFLICT')
      const body = asJson(tree)
      return write(id, async meta => {
        if (!canWrite(meta)) throw failure('DRIVE_DENIED')
        const updated = await request('/upload/drive/v2/files/' + id + '?uploadType=media&newRevision=true&supportsAllDrives=true&fields=' + fields, {
          method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': meta.etag }, body,
        })
        if (updated?.id !== id || updated.headRevisionId === version) throw failure('DRIVE_UNKNOWN')
        return remember(updated, tree)
      })
    },
    async permissions(id) {
      const path = permissionPath(id)
      const results = []
      const query = new URLSearchParams({
        fields: 'nextPageToken,permissions(id,emailAddress,role,type,displayName)',
        supportsAllDrives: 'true', pageSize: '100',
      })
      while (true) {
        const page = await request(path + '?' + query)
        results.push(...(page.permissions ?? []))
        if (!page.nextPageToken) return results
        query.set('pageToken', page.nextPageToken)
      }
    },
    async invite(id, email, role) {
      checkRole(role)
      if (typeof email !== 'string' || !/^[^\s@,;]+@[^\s@,;]+$/.test(email)) throw new Error('Zkontrolujte e-mailovou adresu.')
      return write(id, meta => {
        if (!meta.capabilities?.canShare) throw failure('DRIVE_DENIED')
        return request(permissionPath(id) + '?supportsAllDrives=true&sendNotificationEmail=true', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'user', emailAddress: email, role }),
        })
      })
    },
    async change(id, permissionId, role) {
      if (role !== null) checkRole(role)
      checkId(permissionId)
      return write(id, async meta => {
        if (!meta.capabilities?.canShare) throw failure('DRIVE_DENIED')
        const path = permissionPath(id) + '/' + permissionId + '?supportsAllDrives=true'
        const existing = await request(path + '&fields=type,role')
        if (existing.type !== 'user' || existing.role === 'owner') throw failure('DRIVE_DENIED')
        return request(path, role === null ? { method: 'DELETE' } : {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }),
        })
      })
    },
    close() {
      session.abort()
      opened.clear()
      transport.close()
    },
  }
}
