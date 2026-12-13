import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtempDisposable, readFile, readdir, realpath, rename, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Cloud } from '../cloud.mjs'
import { editTree, newTree } from '../dist/model.mjs'

const connector = {provider:'Test Drive',account:'owner',folder:'my-files'}
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

async function fixture(t) {
  const tmp = await mkdtempDisposable('./kinora-cloud-test-')
  t.after(()=>tmp.remove())
  const home = await realpath(tmp.path)
  const cloud = new Cloud(home)
  const folder = join(home,'Dropbox')
  await mkdir(folder)
  const tree = editTree(newTree('Test'),{people:[{id:'p',name:'Eva',notes:'Only in the file'}]})
  const source = join(home,'test.kinora.json')
  await writeFile(source,JSON.stringify(tree))
  const treeId = tree.id
  const {folders} = await cloud.run({action:'discover'})
  const connect = {action:'connect',approved:true,source}
  return {home,cloud,source,tree,folder,treeId,
    mount:{...connect,mountId:folders[0].id}, link:{...connect,connector},
    prepare:{action:'prepare',treeId,connector,remote:null}, check:{action:'check',treeId}}
}

test('discovery and refusal do not create any state or copies', async t=>{
  const {home,cloud,mount,link,folder} = await fixture(t)
  await assert.rejects(cloud.run({...mount,approved:false}),/souhlas/)
  await assert.rejects(cloud.run({...link,approved:'true'}),/souhlas/)
  await assert.rejects(cloud.run({action:'create',title:'Test'}),/souhlas/)
  assert.deepEqual((await readdir(home)).sort(),['Dropbox','test.kinora.json'])
  assert.deepEqual(await readdir(folder),[])
})

test('desktop backup resumes from the local source and stops on external edits or a missing copy', async t=>{
  const {home,cloud,tree,source,mount,check,folder} = await fixture(t)
  const result = await cloud.run(mount)
  assert.equal(result.status,'folder')
  const file = join(folder,result.name)
  assert.deepEqual(JSON.parse(await readFile(file)),tree)
  const updated = editTree(tree,{title:'From web'})
  await writeFile(source,JSON.stringify(updated))
  const restart = new Cloud(home)
  await restart.tick()
  assert.deepEqual(JSON.parse(await readFile(file)),updated)
  const foreign = editTree(updated,{title:'From elsewhere'})
  await writeFile(file,JSON.stringify(foreign))
  await restart.tick()
  assert.equal((await restart.run(check)).status,'conflict')
  assert.deepEqual(JSON.parse(await readFile(file)),foreign)
  assert.deepEqual(JSON.parse(await readFile(source)),updated)
  await rename(file,join(folder,'other.kinora.json'))
  assert.equal((await restart.run(check)).status,'conflict')
  assert.deepEqual(await readdir(folder),['other.kinora.json'])
})

test('a replaced source, an unrelated revision, or a redirect cannot change an approved backup', async t=>{
  const {cloud,tree,source,folder,mount,check} = await fixture(t)
  const first = await cloud.run(mount)
  await writeFile(source,JSON.stringify({...tree,title:'changed outside Kinora'}))
  assert.equal((await cloud.run(check)).status,'conflict')
  await writeFile(source,JSON.stringify(newTree('Other')))
  await assert.rejects(cloud.run(check),/jinému/)
  assert.deepEqual(JSON.parse(await readFile(join(folder,first.name))),tree)
  const redirect = join(folder,'redirect.kinora.json')
  await symlink(source,redirect)
  await assert.rejects(cloud.run({...mount,source:redirect}),/odkazů/)
})

test('a disconnected folder comes back and receives the latest owner change', async t=>{
  const {cloud,tree,source,folder,mount,treeId} = await fixture(t)
  const first = await cloud.run(mount)
  await rename(folder,folder+'-away')
  const updated = editTree(tree,{title:'Offline'})
  await writeFile(source,JSON.stringify(updated))
  await cloud.tick()
  assert.equal(await cloud.status(treeId,updated.revision),'offline')
  await rename(folder+'-away',folder)
  await cloud.tick()
  assert.deepEqual(JSON.parse(await readFile(join(folder,first.name))),updated)
  assert.equal(await cloud.status(treeId,updated.revision),'folder')
})

test('connector preflight, read-back and restart retain the latest edit without exposing family content', async t=>{
  const {cloud,tree,source,home,link,prepare,check,treeId} = await fixture(t)
  assert.equal((await cloud.run(link)).status,'queued')
  await assert.rejects(cloud.run({...prepare,connector:{...connector,account:'somebody else'}}),/souhlasu/)
  await assert.rejects(cloud.run({...prepare,remote:undefined}))
  const transfer = await cloud.run(prepare)
  assert.equal(transfer.operation,'create-if-absent')
  assert.doesNotMatch(JSON.stringify(transfer),/Eva|Only in the file/)
  const data = await readFile(transfer.file)
  assert.deepEqual(JSON.parse(data),tree)
  const remote = {id:'a',version:'1',checksum:'sha256:'+sha256(data)}
  const finish = {action:'verify',transferId:transfer.transferId,treeId,connector,remote}
  const restarted = new Cloud(home)
  assert.equal((await restarted.run(check)).status,'unconfirmed')
  await assert.rejects(restarted.run(prepare),/Neopakujte/)
  await assert.rejects(restarted.run({...finish,remote:{...remote,checksum:'sha256:'+'0'.repeat(64)}}),/liší/)
  await assert.rejects(restarted.run({...finish,transferId:'wrong'}))
  const next = editTree(tree,{title:'A new revision'})
  await writeFile(source,JSON.stringify(next))
  assert.equal((await restarted.run(finish)).status,'queued')
  await assert.rejects(readFile(transfer.file),{code:'ENOENT'})
  const changed = {...remote,version:'2'}
  assert.equal((await restarted.run({...prepare,remote:changed})).status,'conflict')
  assert.equal((await restarted.run(prepare)).status,'conflict')
  const second = await restarted.run({...prepare,remote})
  assert.equal(second.operation,'update-if-version-matches')
  assert.equal(second.ifVersion,'1')
  const digest = 'sha256:'+sha256(await readFile(source))
  const verified = {...finish,transferId:second.transferId,remote:{...changed,checksum:digest}}
  await assert.rejects(restarted.run({...verified,remote:{...verified.remote,id:'other'}}),/liší/)
  assert.equal((await restarted.run(verified)).status,'verified')
  assert.equal((await restarted.run({...prepare,remote:verified.remote})).status,'verified')
  assert.equal((await restarted.run({action:'discover'})).backups[0].lastRevision,next.revision)
})

test('an uncertain transfer cannot be cleared without specific approval and a matching observation', async t=>{
  const {cloud,link,prepare,treeId} = await fixture(t)
  await cloud.run(link)
  const {transferId} = await cloud.run(prepare)
  const retry = {...prepare,action:'retry',transferId}
  await assert.rejects(cloud.run(retry),/souhlas/)
  await assert.rejects(cloud.run({...retry,approved:true,remote:{id:'b',version:'1',checksum:'sha256:'+'f'.repeat(64)}}),/liší/)
  await assert.rejects(cloud.run({action:'disconnect',approved:true,treeId}),/rozpracovaný/)
  assert.equal((await cloud.run({...retry,approved:true})).status,'queued')
  assert.equal((await cloud.run({action:'disconnect',approved:true,treeId})).status,'disconnected')
  assert.deepEqual((await cloud.run({action:'discover'})).backups,[])
})

test('Dropbox read-back covers data that crosses the four MiB block boundary', async t=>{
  const {cloud,tree,source,link,prepare,treeId} = await fixture(t)
  const data = Buffer.from(JSON.stringify({...tree,extra:'y'.repeat(4_194_304)}))
  await writeFile(source,data)
  await cloud.run(link)
  const {transferId} = await cloud.run(prepare)
  const block1 = sha256(data.subarray(0,4_194_304))
  const block2 = sha256(data.subarray(4_194_304))
  const checksum = 'dropbox:'+sha256(Buffer.from(block1+block2,'hex'))
  const remote = {id:'a',version:'1',checksum}
  assert.equal((await cloud.run({action:'verify',transferId,treeId,connector,remote})).status,'verified')
})

test('a different provider folder at the same path requires a new decision even if the old copy is there', async t=>{
  const {cloud,mount,tree,folder,source,check} = await fixture(t)
  const {name} = await cloud.run(mount)
  await rename(folder,folder+'-former')
  await mkdir(folder)
  await writeFile(join(folder,name),JSON.stringify(tree))
  await writeFile(source,JSON.stringify(editTree(tree,{title:'After account change'})))
  assert.equal((await cloud.run(check)).status,'conflict')
  assert.deepEqual(JSON.parse(await readFile(join(folder,name))),tree)
})

test('detected cloud divergence remains visible after a restart even when the owner file is unchanged', async t=>{
  const {cloud,home,tree,source,link,treeId,prepare} = await fixture(t)
  await cloud.run(link)
  const {transferId} = await cloud.run(prepare)
  const remote = {id:'a',version:'1',checksum:'sha256:'+sha256(await readFile(source))}
  await cloud.run({action:'verify',transferId,treeId,connector,remote})
  const changed = await cloud.run({...prepare,remote:{...remote,version:'2'}})
  assert.equal(changed.status,'conflict')
  assert.equal(await new Cloud(home).status(treeId,tree.revision),'conflict')
})

test('an offline source that returns unchanged clears the warning even with identical file metadata', async t=>{
  const {home,cloud,mount,tree,treeId,source} = await fixture(t)
  await cloud.run(mount)
  await cloud.tick()
  const main = join(home,'test.kinora.json')
  await rename(source,main+'.away')
  await cloud.tick()
  assert.equal(await cloud.status(treeId,tree.revision),'offline')
  await rename(main+'.away',source)
  await cloud.tick()
  assert.equal(await cloud.status(treeId,tree.revision),'folder')
})

test('a provider outside standard locations works only for the precise approved local folder', async t=>{
  const {home,cloud,source,tree,folder} = await fixture(t)
  const localFolder = join(home,'Own sync')
  await mkdir(localFolder)
  const choice = {action:'connect',source,localFolder,approved:true}
  await assert.rejects(cloud.run({...choice,approved:false}),/souhlas/)
  await assert.rejects(cloud.run({...choice,connector}),/jeden cíl/)
  await assert.rejects(cloud.run({...choice,localFolder:home}),/mimo/)
  assert.deepEqual(await readdir(localFolder),[])
  const result = await cloud.run(choice)
  assert.equal(result.status,'folder')
  assert.deepEqual(JSON.parse(await readFile(join(localFolder,result.name))),tree)
  assert.deepEqual(await readdir(folder),[])
})
