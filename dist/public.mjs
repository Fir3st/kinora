import { build, year } from './build.mjs'
import { requireThat } from './model.mjs'

// A release is authorized by a separate file on the owner's machine. The shared
// source cannot grant permission. Publish only exact unchanged, approved values.
export function approval(tree, ids, dates, relations) {
  const people = tree.people.filter(p => ids.has(p.id)).map(p => ({
    id:p.id, name:p.name, birth:dates ? year(p.birth) : '', death:dates ? year(p.death) : ''
  }))
  const families = []
  if (relations) {
    for (const f of tree.families) {
      const parents = f.parents.filter(id => ids.has(id))
      const children = f.children.filter(id => ids.has(id))
      if (parents.length + children.length > 1) families.push({id:f.id,parents,children})
    }
  }
  return {treeId:tree.id,people,families}
}

export async function stamp(tree,content='') {
  const bytes = new TextEncoder().encode(tree.id + '/' + tree.revision + content)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  return Array.from(hash.slice(0,16), x => x.toString(16).padStart(2,'0')).join('')
}

export async function publicRelease(tree, policy) {
  const revision = await stamp(tree)
  const published = { format:'kinora/1', id:'published', revision, title:'Rodokmen',
    people:[], families:[], links:[] }
  if (policy) {
    requireThat(policy.treeId === tree.id, 'Výběr údajů patří jinému rodokmenu.')
    const allowed = new Map(policy.people.map(p => [p.id,p]))
    const mapping = new Map()
    for (const p of tree.people) {
      const ok = allowed.get(p.id)
      if (!ok || ok.name !== p.name) continue
      const id = 'p' + mapping.size
      mapping.set(p.id,id)
      published.people.push({id,name:p.name,sex:'U',
        birth:year(p.birth) === ok.birth ? ok.birth : '', death:year(p.death) === ok.death ? ok.death : '',
        birthPlace:'',deathPlace:'',notes:'',sources:''})
    }
    const source = new Map(tree.families.map(f => [f.id,f]))
    for (const f of policy.families) {
      const original = source.get(f.id)
      if (!original) continue
      const selected = key => {
        const members = new Set(original[key])
        return f[key].filter(id => mapping.has(id) && members.has(id)).map(id => mapping.get(id))
      }
      const parents = selected('parents'), children = selected('children')
      if (parents.length + children.length > 1) published.families.push({
        id:'f'+published.families.length, parents,children,marriage:'',marriagePlace:'',divorce:'',notes:''})
    }
  }
  published.revision = await stamp(tree,JSON.stringify(published))
  return {source:revision,tree:published,index:build(published)}
}
