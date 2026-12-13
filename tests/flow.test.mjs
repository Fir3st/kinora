import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtempDisposable, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { newTree, editTree, validateTree } from '../dist/model.mjs'
import { Workspace, localFile } from '../dist/workspace.mjs'
import { executeTool } from '../dist/tools.mjs'
import { approval } from '../dist/public.mjs'
import { parseGedcom } from '../dist/gedcom.mjs'
import { publishNext } from '../publish.mjs'

const sample = parseGedcom(await readFile(new URL('rodina.ged',import.meta.url),'utf8'))

test('three independent workspaces edit, link and release an imported family without publicly exposing edits',async t=>{
  const dir = await mkdtempDisposable(new URL('./.flow-test-',import.meta.url))
  t.after(()=>dir.remove())
  const filename = path.join(dir.path,'a.kinora.json')
  const publish = path.join(dir.path,'work')
  await mkdir(publish)
  const owner = new Workspace(), editor = new Workspace(), reader = new Workspace()
  // The sync provider is replaced by local test files with the same role boundaries.
  const grants = {a:'owner',b:'writer',c:'reader'}
  function as(user) {
    return {
      async read(fileId) {
        if (!grants[user]) throw Error('revoked')
        const tree = JSON.parse(await readFile(fileId,'utf8'))
        return {tree,version:tree.revision,canEdit:grants[user]!=='reader',fileId}
      },
      async create(tree) {
        assert.equal(user,'a')
        await writeFile(filename,JSON.stringify(tree),{flag:'wx'})
        return {fileId:filename}
      },
      async save(fileId,tree,version){
        const current = await this.read(fileId)
        if (!current.canEdit || current.version !== version) throw Error('storage conflict')
        await writeFile(fileId,JSON.stringify(tree))
        return {fileId}
      }
    }
  }
  const main = newTree('Malí',sample)
  const a = as('a'), b = as('b'), c = as('c')
  await owner.persist('drive',a,main)
  editor.open('drive',b,await b.read(filename))
  reader.open('drive',c,await c.read(filename))
  const other = newTree('Malí ze severu',sample)
  const otherFile = path.join(dir.path,'b.kinora.json')
  await writeFile(otherFile,JSON.stringify(other))
  editor.open('drive',b,await b.read(otherFile))
  const third = newTree('Příbuzní z Moravy',sample)
  const thirdFile = path.join(dir.path,'c.kinora.json')
  await writeFile(thirdFile,JSON.stringify(third))
  editor.open('drive',b,await b.read(thirdFile))
  const visible = approval(main,new Set(['I1','I2']),true,true)
  await writeFile(path.join(publish,'public.json'),JSON.stringify(visible))
  const releases = []
  async function deploy(stage,project,release) {
    releases.push(JSON.parse(await readFile(path.join(stage,'dist','release.json'),'utf8')))
    return {projectId:project,status:'succeeded',deploymentId:crypto.randomUUID(),url:'https://demo.test',release}
  }
  const issue = () => publishNext(filename,publish,'siteA',deploy)
  await issue()
  const original = {treeId:main.id,expectedRevision:main.revision,changes:{
    people:[{id:'I3',notes:'další zápis'}],
    link:[{personId:'I1',treeId:other.id,targetId:'I1'},{personId:'I2',treeId:third.id,targetId:'I2'}]
  }}
  await assert.rejects(executeTool(reader,'kinora_edit',original), /čtení/)
  const result = await executeTool(editor,'kinora_edit',original)
  const stored = JSON.parse(await readFile(filename,'utf8'))
  assert.equal(stored.people[2].notes,'další zápis')
  assert.deepEqual(stored.links,original.changes.link)
  assert.equal(stored.revision,result.revision)
  await assert.rejects(owner.commit(main.id,main.revision,{title:'Přepsat'}), /storage conflict/)
  assert.equal(owner.drafts.get(main.id).title,'Přepsat')
  assert.equal(owner.entries.get(main.id).tree.title,'Malí')
  await owner.refresh(main.id)
  const latest = await owner.commit(main.id,result.revision,{people:[{id:'I1',name:'Změněné jméno'}]})
  assert.equal(owner.drafts.size,0)
  assert.equal((await reader.refresh(main.id)).tree.people[0].name,'Změněné jméno')
  grants.b = 'reader'
  await assert.rejects(executeTool(editor,'kinora_edit',{...original,expectedRevision:latest.tree.revision}),/čtení/)
  delete grants.c
  await assert.rejects(executeTool(reader,'kinora_person',{treeId:main.id,personId:'I1'}),/revoked/)
  assert.equal((await issue()).last,result.revision)
  assert.equal((await issue()).last,latest.tree.revision)
  assert.equal(await issue(),null)
  assert.equal(new Set(releases.map(x=>x.tree.revision)).size,3)
  assert.deepEqual(releases[2].tree.people.map(p=>p.name),['Ludmila Malá'])
  assert.doesNotMatch(JSON.stringify(releases),/Zdeněk|Rodinná poznámka|další zápis|Změněné jméno|Boskovice/)
})

test('genealogical cycles, duplicate family members and broken links never alter the source',()=>{
  const tree = newTree('Malí',sample)
  const before = structuredClone(tree)
  assert.throws(()=>editTree(tree,{families:[{id:'F2',parents:['I3'],children:['I1']}]}),/předkem/)
  assert.throws(()=>editTree(tree,{families:[{id:'F1',parents:['I1','I1']}]}),/vícekrát/)
  assert.throws(()=>editTree(tree,{link:[{personId:'missing',treeId:'b',targetId:'a'}]}),/propojení/)
  assert.deepEqual(tree,before)
  validateTree(tree)
})

test('file adapter stages writes and refuses a changed file before replacing its contents',async()=>{
  let content = '', saved = 0, aborted = 0
  const name = 'strom.kinora.json'
  const handle = {
    name, async getFile(){return new File([content],name)},
    async queryPermission(){return 'granted'},
    async createWritable(){
      let next
      return {async write(data){next=data},async close(){content=next;saved++},async abort(){aborted++}}
    }
  }
  const workspace = new Workspace()
  const initial = newTree('Malí',sample)
  const storage = localFile(handle)
  await workspace.persist('file',storage,initial)
  const remote = editTree(initial,{title:'Rodina'})
  content = JSON.stringify(remote)
  await assert.rejects(workspace.commit(initial.id,initial.revision,{title:'Můj strom'}),/změnil/)
  assert.equal(saved,1)
  assert.equal(aborted,1)
  assert.deepEqual(JSON.parse(content),remote)
  await workspace.refresh(initial.id)
  const updated = await workspace.commit(initial.id,remote.revision,{title:'Společný strom'})
  assert.equal(saved,2)
  assert.equal(updated.tree.title,'Společný strom')
  assert.equal(JSON.parse(content).history.length,2)
})
