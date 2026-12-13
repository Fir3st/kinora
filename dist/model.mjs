export const maxBytes = 20 * 1024 * 1024
export const personFields = ['name','sex','birth','birthPlace','death','deathPlace','notes','sources']
export const familyFields = ['parents','children','marriage','marriagePlace','divorce','notes']
const limit = { name:256, notes:200000, sources:200000, extra:5000000 }

export function newTree(title, data = {}) {
  const { people = [], families = [], extra = '' } = data
  return { format:'kinora/1', id:crypto.randomUUID(), revision:crypto.randomUUID(),
    title, people, families, links:[], extra }
}

export function requireThat(valid, message) {
  if (!valid) throw new Error(message)
}
export const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value)
export function plainFields(value, allowed) {
  requireThat(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => allowed.includes(key)), 'Nepodporované pole nebo formát záznamu.')
}

function checkText(value, key) {
  requireThat(typeof value === 'string' && value.length <= (limit[key] ?? 512),
    'Neplatný nebo příliš dlouhý údaj (' + key + ').')
}

function checkRecords(records, fields) {
  const ids = new Set()
  for (const record of records) {
    plainFields(record,fields === personFields ? ['id','extra','photo',...fields] : ['id','extra',...fields])
    requireThat(isId(record.id) && !ids.has(record.id),'Chybné nebo opakované ID záznamu.')
    ids.add(record.id)
    if (record.extra !== undefined) checkText(record.extra,'extra')
    for (const key of fields) {
      if (key !== 'parents' && key !== 'children') checkText(record[key],key)
    }
  }
  return ids
}

export function validateTree(tree) {
  plainFields(tree,['format','id','title','revision','people','families','extra','links','history'])
  if (tree.history !== undefined) {
    requireThat(Array.isArray(tree.history) && tree.history.length <= 50000 &&
      tree.history.every(h => isId(h?.revision)) &&
      new Set([tree.revision,...tree.history.map(h => h.revision)]).size === tree.history.length + 1,
      'Neplatná historie změn.')
  }
  requireThat(tree.format === 'kinora/1' && isId(tree.id) && isId(tree.revision),'Neznámý formát rodokmenu.')
  checkText(tree.title,'name')
  requireThat(tree.title.trim(),'Zadejte název rodokmenu.')
  if (tree.extra !== undefined) checkText(tree.extra,'extra')
  requireThat(Array.isArray(tree.people) && tree.people.length <= 50000 &&
    Array.isArray(tree.families) && tree.families.length <= 100000 &&
    Array.isArray(tree.links) && tree.links.length <= 100000, 'Neplatný nebo příliš rozsáhlý rodokmen.')
  const ids = checkRecords(tree.people, personFields)
  checkRecords(tree.families, familyFields)
  for (const p of tree.people) {
    requireThat(p.name.trim() && ['M','F','U','X'].includes(p.sex),'Zkontrolujte jméno a pohlaví osoby.')
    if (p.photo !== undefined) requireThat(typeof p.photo === 'string' && (!p.photo ||
      (p.photo.length < 200000 && /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(p.photo))),
      'Neplatný portrét. Zvolte prosím jiný obrázek.')
  }
  // Iterative topological check also works for very deep imported branches.
  const degrees = new Map(), descendants = new Map()
  for (const {parents,children} of tree.families) {
    requireThat(Array.isArray(parents) && parents.length <= 2 && Array.isArray(children) &&
      parents.length + children.length > 0, 'Rodina musí mít alespoň jednoho člena a nejvýše dva rodiče.')
    const members = [...parents,...children]
    requireThat(new Set(members).size === members.length && members.every(id => ids.has(id)),
      'Člen rodiny chybí nebo je uveden vícekrát.')
    for (const parent of parents) {
      if (!descendants.has(parent)) descendants.set(parent, [])
      for (const child of children) {
        descendants.get(parent).push(child)
        degrees.set(child, (degrees.get(child) || 0) + 1)
      }
    }
  }
  const queue = [...ids].filter(id => !degrees.has(id))
  for (const parent of queue) {
    for (const child of descendants.get(parent) ?? []) {
      degrees.set(child, degrees.get(child) - 1)
      if (!degrees.get(child)) queue.push(child)
    }
  }
  requireThat(queue.length === ids.size,'Osoba nemůže být svým vlastním předkem.')
  const links = new Set()
  for (const link of tree.links) {
    plainFields(link, ['personId','treeId','targetId'])
    const key = [link.personId,link.treeId,link.targetId].join('/')
    requireThat(ids.has(link.personId) && isId(link.treeId) && link.treeId !== tree.id &&
      isId(link.targetId) && !links.has(key),'Neplatné nebo duplicitní propojení.')
    links.add(key)
  }
  requireThat(new Blob([JSON.stringify(tree)]).size <= maxBytes,'Rodokmen přesahuje 20 MiB.')
}

function saveRecord(records, data, fields) {
  plainFields(data,fields === personFields ? ['id','photo',...fields] : ['id',...fields])
  requireThat(isId(data.id),'Zadejte ID záznamu.')
  const previous = records.get(data.id)
  const defaults = Object.fromEntries(fields.map(key => [key, '']))
  const base = fields === familyFields ? {...defaults,parents:[],children:[]} : {...defaults,sex:'U'}
  records.set(data.id,{...(previous ?? base),...data})
}

// A batch is applied to an isolated candidate. No partial updates reach the original.
export function editTree(tree, changes) {
  plainFields(changes,['title','people','families','removePeople','removeFamilies','link','unlink'])
  const {title = tree.title, people = [], families = [], removePeople = [], removeFamilies = [],
    link = [], unlink = []} = changes
  const lists = [people, families, removePeople, removeFamilies, link, unlink]
  requireThat(lists.every(Array.isArray) && lists.reduce((n,list) => n + list.length,0) <= 500 &&
    (title !== tree.title || lists.some(list => list.length)), 'Zadejte změnu až 500 záznamů.')
  const persons = new Map(tree.people.map(p => [p.id,p]))
  const unions = new Map(tree.families.map(f => [f.id,f]))
  for (const record of people) saveRecord(persons,record,personFields)
  for (const record of families) saveRecord(unions,record,familyFields)
  for (const id of removeFamilies) requireThat(unions.delete(id),'Rodina nenalezena.')
  for (const id of removePeople) requireThat(persons.delete(id),'Osoba nenalezena.')
  if (removePeople.length) {
    for (const [id,f] of unions) {
      const parents = f.parents.filter(p => persons.has(p))
      const children = f.children.filter(p => persons.has(p))
      if (parents.length + children.length) unions.set(id,{...f,parents,children})
      else unions.delete(id)
    }
  }
  const links = tree.links.filter(l => persons.has(l.personId)).concat(link)
  for (const item of unlink) {
    plainFields(item, ['personId','treeId','targetId'])
    const i = links.findIndex(l => l.personId === item.personId && l.treeId === item.treeId && l.targetId === item.targetId)
    requireThat(i >= 0,'Propojení už neexistuje.')
    links.splice(i,1)
  }
  const candidate = {...tree, title, revision:crypto.randomUUID(), people:[...persons.values()], families:[...unions.values()], links}
  // Keep the publication queue in the same conditional write as its source.
  // Old values allow the owner to rebuild intermediate versions after offline sync.
  const undo = {revision:tree.revision}
  if (title !== tree.title) undo.title = tree.title
  for (const [field, updated] of [['people',persons],['families',unions]]) {
    const restored = [], created = new Set(updated.keys())
    tree[field].forEach((item, position) => {
      created.delete(item.id)
      const current = updated.get(item.id)
      if (current !== item && JSON.stringify(current) !== JSON.stringify(item)) restored.push([position,item])
    })
    if (created.size || restored.length) undo[field] = {created:[...created],restored}
  }
  if (JSON.stringify(links) !== JSON.stringify(tree.links)) undo.links = tree.links
  requireThat(Object.keys(undo).length > 1,'Nedošlo k žádné změně.')
  candidate.history = [...(tree.history || []), undo]
  validateTree(candidate)
  return candidate
}
