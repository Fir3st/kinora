import { constants } from 'node:fs'
import { lstat, open, mkdir, rename, realpath, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { homedir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { discoverMounts } from './mounts.mjs'
import { isId, maxBytes, newTree, plainFields, requireThat, validateTree } from './dist/model.mjs'

const actions = ['discover','create','connect','check','prepare','verify','retry','disconnect']
const text = {type:'string',minLength:1,maxLength:256}
const object = (properties,required) => ({type:'object',properties,required,additionalProperties:false})
const destination = object({provider:text,account:text,folder:text},['provider','account','folder'])
const remote = object({id:text,version:text,checksum:text},['id','version','checksum'])
export const cloudTool = {
  name:'kinora_cloud',
  description:'Cloud backup for a local owner file. Start with discover and inspect actual connected host apps. Ask in chat before create/connect/retry/disconnect. Never request keys. For a connector check the exact destination, then prepare with fresh remote metadata or explicit null for confirmed absence. Upload only the returned file, conditionally, then verify using fresh provider metadata. See instructions.',
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},
  inputSchema:object({
    action:{enum:actions,type:'string'}, approved:{type:'boolean'}, title:text, source:{type:'string',maxLength:4096},
    treeId:text, mountId:text, localFolder:{type:'string',maxLength:4096},
    connector:destination, remote:{anyOf:[remote,{type:'null'}]}, transferId:text
  },['action'])
}
export const onboarding = 'When Kinora is first used, call kinora_cloud discover. Inspect the host’s live connected storage tools and permissions. Offer a private backup in chat, preferring an available desktop folder. Get explicit approval for the local owner file, account and destination. Never ask for developer keys. No writes on refusal. On reconnect and after edits, review outstanding copies. For agent-only storage use the Kinora setup skill. Never infer sync from installation or a successful local save.'

const mode = {flag:'wx',mode:0o600}
const conflict = 'Kopie se liší. Zkontrolujte obě verze s vlastníkem. Nic se nepřepíše.'
const approval = 'Nejprve vyžádejte souhlas vlastníka s konkrétním souborem a cílem.'
const hash = data => createHash('sha256').update(data).digest('hex')
const validText = s => typeof s === 'string' && s.trim() && s.length <= 256 && !/[\p{Cc}\p{Cf}]/u.test(s)
const validFile = file => typeof file === 'string' && path.isAbsolute(file) && file.length <= 4096 &&
  file.endsWith('.kinora.json') && !/(?:secret|token|credential|cert|crt|csr|keystore|truststore|vault|private|pass|enc|\.env)/i.test(path.basename(file))

async function directory(folder) {
  try { await mkdir(folder,{mode:0o700}) }
  catch (error) { if (error.code !== 'EEXIST') throw error }
  requireThat((await lstat(folder)).isDirectory(),'Složka Kinory nesmí být odkaz.')
}

async function folderIdentity(folder) {
  const stat = await lstat(folder,{bigint:true})
  requireThat(stat.isDirectory(),'Očekávám složku bez přesměrování.')
  return stat.dev + '/' + stat.ino
}

async function metadata(file) {
  try {
    const stat = await lstat(file,{bigint:true})
    requireThat(stat.isFile() && stat.nlink === 1n && stat.size <= maxBytes,'Očekávám běžný soubor do 20 MiB bez odkazů.')
    return [stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join('/')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function bytes(file) {
  const before = await metadata(file)
  requireThat(before,'Soubor není dostupný.')
  const handle = await open(file,constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const data = await handle.readFile()
    requireThat(data.length <= maxBytes && before === await metadata(file),'Soubor se během čtení změnil.')
    return data
  } finally { await handle.close() }
}

async function source(file) {
  requireThat(validFile(file),'Vyberte místní soubor .kinora.json.')
  const data = await bytes(file)
  const tree = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))
  validateTree(tree)
  return {tree,data,digest:hash(data)}
}

function checksums(data) {
  const blocks = createHash('sha256')
  const size = 4 * 1024 * 1024
  for (let i=0;i<data.length;i+=size) {
    blocks.update(createHash('sha256').update(data.subarray(i,i+size)).digest())
  }
  return ['sha256:'+hash(data),'dropbox:'+blocks.digest('hex')]
}

function checkDestination(target) {
  plainFields(target,['provider','account','folder'])
  requireThat([target.provider,target.account,target.folder].every(validText),'Vyberte službu, účet a soukromou složku.')
}

function sameRemote(expected,observed) {
  if (!expected || !observed) return expected === observed
  return expected.id === observed.id && expected.version === observed.version && expected.checksum === observed.checksum
}

function describe(plan,status) {
  return {treeId:plan.treeId, name:plan.name, status,
    ...(plan.connector ? {connector:plan.connector} : {folder:plan.label}),
    ...(plan.pending ? {transferId:plan.pending.id} : {}),
    ...(plan.last ? {lastRevision:plan.last.revision} : {})}
}

// A different process (the owner’s background watcher) can use the same registry.
// Hold the lock only for local operations, never while awaiting a host tool.
export class Cloud {
  constructor(home=homedir()) {
    this.home = home
    this.root = path.join(home,'.kinora')
    this.registry = path.join(this.root,'sync.json')
    this.seen = new Map()
  }

  async plans() {
    try { requireThat((await lstat(this.root)).isDirectory(),'Neplatná složka Kinory.') }
    catch (error) { if (error.code === 'ENOENT') return []; throw error }
    if (!await metadata(this.registry)) return []
    const plans = JSON.parse(await bytes(this.registry))
    requireThat(Array.isArray(plans) && plans.every(p=>isId(p.treeId) && validFile(p.source) &&
      /^Kinora-[a-f0-9-]{36}\.kinora\.json$/.test(p.name) &&
      (!p.pending || /^[a-f0-9-]{36}$/.test(p.pending.id))), 'Neplatný seznam záloh.')
    return plans
  }

  async store(plans) {
    const tmp = path.join(this.root,randomUUID()+'.tmp')
    await writeFile(tmp,JSON.stringify(plans),mode)
    await rename(tmp,this.registry)
  }

  state(plan,revision) {
    if (!plan) return 'none'
    if (plan.pending) return 'unconfirmed'
    if (plan.conflict) return 'conflict'
    if (this.problems.has(plan.treeId)) return this.problems.get(plan.treeId)
    if (plan.last?.revision!==revision) return 'queued'
    return plan.directory?'folder':'verified'
  }

  async status(treeId,revision) {
    return this.state((await this.plans()).find(p=>p.treeId===treeId),revision)
  }

  async run(args) {
    plainFields(args,Object.keys(cloudTool.inputSchema.properties))
    const {action,approved,treeId} = args
    requireThat(actions.includes(action),'Neznámá volba úložiště.')
    if (action === 'discover') {
      const folders = (await discoverMounts(this.home)).map(({id,label})=>({id,label}))
      const backups = []
      for (const plan of await this.plans()) {
        try {
          const {tree,digest} = await source(plan.source)
          let state = this.state(plan,tree.revision)
          if (plan.treeId !== tree.id || (plan.last?.revision===tree.revision && plan.last.digest!==digest)) state='conflict'
          backups.push(describe(plan,state))
        } catch { backups.push(describe(plan,'offline')) }
      }
      return {folders,backups,instructions:onboarding}
    }
    if (['create','connect','disconnect','retry'].includes(action)) requireThat(approved === true,approval)
    if (action === 'create') {
      requireThat(validText(args.title),'Zadejte název rodokmenu.')
      const tree = newTree(args.title.trim())
      const folder = path.join(this.home,'Kinora')
      await directory(folder)
      const filename = path.join(folder,tree.id+'.kinora.json')
      await writeFile(filename,JSON.stringify(tree),mode)
      return {source:filename,treeId:tree.id,status:'local'}
    }
    if (action !== 'connect') requireThat(isId(treeId),'Zvolte zálohu.')
    await directory(this.root)
    const lock = path.join(this.root,'sync.lock')
    try { await writeFile(lock,String(process.pid),mode) }
    catch (error) {
      if (error.code === 'EEXIST') throw Error('Probíhá jiná synchronizace. Zkontrolujte stav před dalším pokusem.')
      throw error
    }
    try {
      const plans = await this.plans()
      if (action === 'connect') return await this.connect(plans,args)
      const plan = plans.find(p=>p.treeId===treeId)
      requireThat(plan,'Tento rodokmen nemá nastavenou zálohu.')
      if (action === 'disconnect') {
        if (plan.pending) requireThat(args.transferId===plan.pending.id,'Ověřte rozpracovaný přenos a výslovně potvrďte jeho odpojení.')
        await this.store(plans.filter(p=>p!==plan))
        if (plan.pending) await unlink(path.join(this.root,plan.pending.id+'.kinora.json')).catch(error=>{
          if (error.code!=='ENOENT') throw error
        })
        this.seen.delete(treeId)
        this.problems.delete(treeId)
        return {treeId,status:'disconnected'}
      }
      const result = await this.sync(plans,plan,args)
      if (result.status==='conflict' && !plan.conflict) {
        plan.conflict = true
        await this.store(plans)
      }
      if (result.status==='folder') this.problems.delete(treeId)
      return result
    } finally { await unlink(lock) }
  }

  async connect(plans,args) {
    const current = await source(args.source)
    const {tree} = current
    requireThat(!plans.some(p=>p.treeId===tree.id),'Rodokmen už má zálohu. Nejdříve ověřte její stav.')
    const plan = {treeId:tree.id,source:args.source,name:'Kinora-'+randomUUID()+'.kinora.json'}
    requireThat([args.mountId,args.localFolder,args.connector].filter(Boolean).length===1,'Vyberte právě jeden cíl.')
    if (args.connector) {
      checkDestination(args.connector)
      plan.connector = args.connector
    } else {
      if (args.mountId) {
        const mount = (await discoverMounts(this.home)).find(m=>m.id===args.mountId)
        requireThat(mount,'Složka není dostupná. Zopakujte vyhledání.')
        plan.directory = mount.directory
        plan.label = mount.label
      } else {
        const folder = args.localFolder
        requireThat(typeof folder==='string' && folder.length<=4096 && path.isAbsolute(folder) &&
          folder===await realpath(folder),'Potvrďte přesnou cestu k existující složce bez přesměrování.')
        plan.directory = folder
        plan.label = path.basename(folder)
      }
      const relative = path.relative(plan.directory,await realpath(args.source))
      requireThat(relative.startsWith('..'+path.sep) || path.isAbsolute(relative),'Vyberte hlavní soubor mimo cílovou složku.')
      plan.identity = await folderIdentity(plan.directory)
    }
    plans.push(plan)
    await this.store(plans)
    return plan.directory ? this.mirror(plans,plan,current) : describe(plan,'queued')
  }

  async sync(plans,plan,args) {
    const current = await source(plan.source)
    const {tree,digest} = current
    requireThat(tree.id===plan.treeId,'Cesta nyní patří jinému rodokmenu. Záloha zastavena.')
    if (plan.pending || args.action === 'verify' || args.action === 'retry') {
      if (args.action === 'check') return describe(plan,'unconfirmed')
      return this.finish(plans,plan,current,args)
    }
    const last = plan.last
    if (last && last.digest!==digest && !tree.history?.some(r=>r.revision===last.revision)) return describe(plan,'conflict')
    if (plan.directory) {
      requireThat(args.action==='check','Tuto kopii spravuje synchronizovaná složka.')
      return this.mirror(plans,plan,current)
    }
    if (args.action==='check') return describe(plan,this.state(plan,tree.revision))
    requireThat(args.action==='prepare','Nejdříve připravte přenos.')
    this.observe(plan,args)
    if (!sameRemote(last?.remote ?? null,args.remote)) return describe(plan,'conflict')
    if (plan.conflict) {
      delete plan.conflict
      await this.store(plans)
    }
    if (last?.digest===digest) return describe(plan,'verified')
    const id = randomUUID()
    const file = path.join(this.root,id+'.kinora.json')
    await writeFile(file,current.data,mode)
    plan.pending = {id,revision:tree.revision,digest,checksums:checksums(current.data)}
    await this.store(plans)
    return {...describe(plan,'upload'),file,ifVersion:args.remote?.version ?? null,
      operation:args.remote?'update-if-version-matches':'create-if-absent'}
  }

  observe(plan,args) {
    checkDestination(args.connector)
    requireThat(['provider','account','folder'].every(k=>plan.connector[k]===args.connector[k]),'Cíl neodpovídá souhlasu.')
    if (args.remote===null) return
    plainFields(args.remote,['id','version','checksum'])
    const {id,version,checksum} = args.remote
    requireThat(validText(id) && validText(version) && /^(sha256|dropbox):[a-f0-9]{64}$/.test(checksum),
      'Ověřte ID, verzi a kontrolní součet souboru u poskytovatele.')
  }

  async finish(plans,plan,current,args) {
    const pending = plan.pending
    requireThat(pending && args.transferId===pending.id && ['verify','retry'].includes(args.action),
      'Ověřte stav posledního přenosu. Neopakujte zápis.')
    this.observe(plan,args)
    const file = path.join(this.root,pending.id+'.kinora.json')
    if (args.action==='retry') {
      requireThat(sameRemote(plan.last?.remote ?? null,args.remote),conflict)
    } else {
      requireThat(args.remote && (!plan.last || args.remote.id===plan.last.remote.id) &&
        pending.checksums.includes(args.remote.checksum),conflict)
      plan.last = {revision:pending.revision,digest:pending.digest,remote:args.remote}
    }
    delete plan.pending
    await this.store(plans)
    await unlink(file).catch(error=>{ if (error.code!=='ENOENT') throw error })
    return describe(plan,plan.last?.digest===current.digest?'verified':'queued')
  }

  async mirror(plans,plan,current) {
    try {
      if (await realpath(plan.directory)!==plan.directory || await folderIdentity(plan.directory)!==plan.identity) {
        return describe(plan,'conflict')
      }
    } catch (error) {
      if (error.code==='ENOENT') return describe(plan,'offline')
      throw error
    }
    const file = path.join(plan.directory,plan.name)
    const before = await metadata(file)
    const observed = before ? hash(await bytes(file)) : null
    if (observed!==current.digest) {
      if (observed!==(plan.last?.digest ?? null)) return describe(plan,'conflict')
      if (before===null) {
        await writeFile(file,current.data,mode)
      } else {
        const tmp = path.join(plan.directory,'.kinora-'+randomUUID()+'.tmp')
        await writeFile(tmp,current.data,mode)
        try {
          requireThat(await metadata(file)===before,conflict)
          await rename(tmp,file)
        } catch (error) { await unlink(tmp); throw error }
      }
      requireThat(hash(await bytes(file))===current.digest,conflict)
    }
    if (plan.conflict || plan.last?.digest!==current.digest) {
      delete plan.conflict
      plan.last = {revision:current.tree.revision,digest:current.digest}
      await this.store(plans)
    }
    return describe(plan,'folder')
  }

  problems = new Map()

  // Check metadata only when idle. A restart always reconciles actual file contents.
  async tick() {
    for (const p of await this.plans()) {
      if (!p.directory) continue
      try {
        const identity = await folderIdentity(p.directory)
        const version = JSON.stringify([p.name,identity,await metadata(p.source),
          identity===p.identity ? await metadata(path.join(p.directory,p.name)) : null])
        if (version===this.seen.get(p.treeId)) continue
        const result = await this.run({action:'check',treeId:p.treeId})
        if (result.status!=='offline') this.seen.set(p.treeId,version)
        if (result.status==='folder') this.problems.delete(p.treeId)
        else this.problems.set(p.treeId,result.status)
      } catch {
        this.seen.delete(p.treeId)
        this.problems.set(p.treeId,'offline')
      }
    }
  }

  watch() {
    let busy = false
    const check = async () => {
      if (busy) return
      busy = true
      try {
        const previous = new Map(this.problems)
        await this.tick()
        for (const [id,state] of this.problems) if (previous.get(id)!==state) console.error('Kinora:',state)
      } catch { console.error('Kinora: nelze zkontrolovat zálohy.') }
      finally { busy = false }
    }
    void check()
    return setInterval(check,5000)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  requireThat(process.argv[2]==='watch','Použití: node cloud.mjs watch')
  new Cloud().watch()
}
