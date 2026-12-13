import { editTree, maxBytes, requireThat, validateTree } from './model.mjs'
import { build } from './build.mjs'

export async function readSource(file) {
  requireThat(file.size <= maxBytes && file.name.endsWith('.kinora.json'), 'Vyberte soubor .kinora.json do 20 MiB.')
  const tree = JSON.parse(await file.text())
  validateTree(tree)
  return tree
}

export function localFile(handle) {
  const fileId = handle.name
  async function read() {
    const file = await handle.getFile()
    const tree = await readSource(file)
    const canEdit = await handle.queryPermission({mode:'readwrite'}) === 'granted'
    return {tree,fileId,version:tree.revision,canEdit,canShare:false}
  }
  async function persist(tree,version) {
    validateTree(tree)
    const stream = await handle.createWritable({mode:'exclusive'})
    try {
      if (version) {
        const previous = await read()
        requireThat(previous.canEdit && previous.tree.id === tree.id && previous.version === version,
          'Soubor se změnil nebo nemáte právo zápisu. Otevřete jej znovu.')
      } else {
        requireThat((await handle.getFile()).size === 0,'Pro nový strom vyberte prázdný soubor.')
      }
      await stream.write(JSON.stringify(tree))
      await stream.close()
    } catch (error) {
      await stream.abort().catch(() => {})
      throw error
    }
    return {fileId,version:tree.revision}
  }
  return {read, create:tree => persist(tree), save:(id,tree,version) => persist(tree,version)}
}

export class Workspace {
  entries = new Map()
  busy = new Set()
  drafts = new Map()

  open(kind,storage,record,index) {
    const entry = {...record,storage,kind,index:index ?? build(record.tree)}
    this.entries.set(record.tree.id,entry)
    return entry
  }

  async refresh(id) {
    const old = this.entries.get(id)
    requireThat(old?.storage && !this.busy.has(id),'Rodokmen nelze právě teď načíst.')
    this.busy.add(id)
    try {
      const current = await old.storage.read(old.fileId)
      requireThat(current.tree.id === id && this.entries.get(id) === old, 'Rodokmen byl změněn nebo zavřen.')
      return this.open(old.kind,old.storage,current)
    } finally {
      this.busy.delete(id)
    }
  }

  async commit(id,revision,changes) {
    const current = this.entries.get(id)
    requireThat(current?.canEdit, 'Rodokmen je jen ke čtení.')
    requireThat(current.tree.revision === revision,'Záznam se mezitím změnil. Znovu jej otevřete.')
    for (const link of changes.link ?? []) {
      const target = this.entries.get(link.treeId)
      requireThat(target?.storage && Object.hasOwn(target.index.people,link.targetId),
        'Otevřete cílový rodokmen a vyberte existující osobu.')
    }
    const candidate = editTree(current.tree,changes)
    if (current.kind === 'demo') return this.open('demo',null,{tree:candidate,canEdit:true})
    return this.persist(current.kind,current.storage,candidate,current)
  }

  async persist(kind,storage,tree,previous) {
    const id = tree.id
    requireThat(!this.busy.has(id),'Počkejte na dokončení zápisu.')
    requireThat(previous === this.entries.get(id),'Rodokmen je již otevřený v jiné verzi.')
    validateTree(tree)
    this.busy.add(id)
    this.drafts.set(id,tree)
    try {
      const saved = previous
        ? await storage.save(previous.fileId,tree,previous.version)
        : await storage.create(tree)
      // Use the canonical read-back, never an optimistic browser draft.
      const current = await storage.read(saved.fileId)
      requireThat(current.tree.id === id && current.tree.revision === tree.revision,
        'Po uložení byla zjištěna jiná verze. Ověřte soubor v úložišti.')
      const entry = this.open(kind,storage,current)
      this.drafts.delete(id)
      return entry
    } finally {
      this.busy.delete(id)
    }
  }
}
