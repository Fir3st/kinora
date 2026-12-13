import { validateTree } from './model.mjs'

export function fold(value) {
  return value.toLocaleLowerCase('cs').normalize('NFD').replace(/\p{M}/gu,'')
}
export const year = text => text.match(/\b\d{3,4}\b/)?.[0] ?? ''
export const life = p => [year(p.birth) || p.birth || '?',year(p.death) || p.death].filter(Boolean).join(' – ')

// Compile lookup tables once per revision. Family membership is not a clique:
// even a large sibling group only costs one entry per child.
export function build(tree) {
  validateTree(tree)
  const people = Object.create(null), families = Object.create(null)
  const events = []
  function add(date,place,type,id) {
    if (date || place) events.push({date,place,type,id})
  }
  for (const [index,p] of tree.people.entries()) {
    people[p.id] = {index, childIn:[], parentIn:[], search:fold([p.name,p.birth,p.death,p.birthPlace,p.deathPlace].join(' '))}
    add(p.birth,p.birthPlace,'birth',p.id)
    add(p.death,p.deathPlace,'death',p.id)
  }
  for (const [index,f] of tree.families.entries()) {
    families[f.id] = index
    for (const id of f.parents) people[id].parentIn.push(f.id)
    for (const id of f.children) people[id].childIn.push(f.id)
    add(f.marriage,f.marriagePlace,'marriage',f.id)
    add(f.divorce,'','divorce',f.id)
  }
  events.sort((a,b) => Number(year(a.date) || Infinity) - Number(year(b.date) || Infinity))
  const names = tree.people.map(p => p.id)
  const collator = new Intl.Collator('cs')
  names.sort((a,b) => collator.compare(tree.people[people[a].index].name, tree.people[people[b].index].name))
  const main = tree.families.find(f => f.children.length && f.parents.some(id => people[id].childIn.length))
    ?? tree.families.find(f => f.children.length) ?? tree.families[0]
  return {treeId:tree.id,revision:tree.revision,people,families,events,names,
    start:main?.parents[0] ?? main?.children[0] ?? names[0] ?? null}
}

export function search(index,query) {
  const words = fold(query).trim().split(/\s+/)
  return index.names.filter(id => words.every(word => index.people[id].search.includes(word)))
}

export function relatives({tree,index}, id) {
  const person = index.people[id]
  const family = fid => tree.families[index.families[fid]]
  const above = person.childIn.map(family), below = person.parentIn.map(family)
  const members = (list,key) => [...new Set(list.flatMap(f => f[key]))].filter(p => p !== id)
  return { parents:members(above,'parents'),siblings:members(above,'children'),
    partners:members(below,'parents'),children:members(below,'children') }
}
