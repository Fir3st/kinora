import { newTree, maxBytes, requireThat, validateTree } from './model.mjs'
import { search, relatives, life } from './build.mjs'
import { btn, esc, icon } from './icons.mjs'
import { branch, Camera, demo, person, personRow, portrait } from './view.mjs'
import { Workspace, localFile, readSource } from './workspace.mjs'
import { connectDrive, prepareDrive } from './drive.mjs'
import { parseGedcom, exportGedcom } from './gedcom.mjs'
import { connectAgent, agentOrigin } from './bridge.mjs'
import { executeTool, toolDefinitions } from './tools.mjs'
import { approval, stamp } from './public.mjs'

const $ = selector => document.querySelector(selector)
const dialog = $('dialog'), surface = $('#surface')
const camera = new Camera(surface)
const workspace = new Workspace()
let entry, focus, union, drive, disconnect, webAgent
let tab = 'tree', filter = '', page = 0, release, toastTimer
const actions = {}
const block = (text) => `<p>${esc(text)}</p>`
const field = (name,label,value='',attrs='') =>
  `<label>${esc(label)}<input name="${name}" maxlength="512" value="${esc(value)}" ${attrs}></label>`
const area = (name,label,value='') =>
  `<label>${label}<textarea maxlength="200000" name="${name}" rows="3">${esc(value)}</textarea></label>`
const opt = (value,label,selected=false) => `<option value="${esc(value)}" ${selected?'selected':''}>${esc(label)}</option>`
const submit = (text='Uložit') => `<button type="submit" class="primary">${esc(text)}</button>`
function notice(text) {
  clearTimeout(toastTimer)
  $('#toast').textContent = text
  toastTimer = setTimeout(() => { $('#toast').textContent = '' },5500)
}
function failure(error) {
  if (error?.name === 'AbortError') return
  const message = error instanceof SyntaxError ? 'Soubor má neplatnou strukturu.' : error.message
  if (dialog.open) {
    const target = $('#error')
    target.textContent = message
    target.scrollIntoView({block:'nearest'})
  } else notice(message)
}
function modal(title,content,onSave) {
  dialog.innerHTML = `<form><header><h2 id="modalTitle">${esc(title)}</h2>${btn('close','Zavřít','close','square')}</header>
   <div class="body">${content}<div id="error" role="alert"></div></div></form>`
  const form = dialog.querySelector('form')
  form.onsubmit = async event => {
    event.preventDefault()
    if (!onSave || form.hasAttribute('aria-busy')) return
    form.setAttribute('aria-busy','true')
    try { await onSave(new FormData(form)) } catch (error) { failure(error) }
    finally { form.removeAttribute('aria-busy') }
  }
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  form.querySelector('[autofocus]')?.focus()
}
function download(name,data,type='application/json') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data],{type}))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href),10000)
}

function activate(next,id,unionId) {
  entry = next
  focus = Object.hasOwn(entry.index.people,id) ? id : next.index.start
  union = unionId
  page = 0
  tab = 'tree'
  filter = ''
  dialog.close()
  render()
}

function render() {
  const {tree,kind,canEdit} = entry
  const nav = [['tree','Rodokmen'],['people','Osoby'],['calendar','Události']]
  $('#top').innerHTML = `<button class="brand" data-cmd="tree"><img src="mark.svg" width="38" height="38" alt="">Kinora</button>
    <nav>${nav.map(([key,label]) => btn(key,label,key,tab===key?'current':'')).join('')}
    ${btn('agent',disconnect||webAgent?'Připojeno':'AI agent','agent',disconnect||webAgent?'connected':'')}</nav>
    <div class="right">${btn('storage','Úložiště','cloud','adaptive')}
    ${btn('share','Sdílet','share','outline')}
    ${btn('more','Další možnosti','more','square mobile')}</div>`
  const info = kind === 'demo' ? 'Cvičný strom' : kind === 'public' ? 'Vydaná verze' :
    (kind === 'drive' ? 'Disk Google' : 'Soubor') + (canEdit?'':' · Pro čtení')
  $('#bar').innerHTML = `<div class="name">
    <button class="title" data-cmd="trees"><h1>${esc(tree.title)}</h1>${icon('down')}</button>
    <button class="info" data-cmd="${entry.storage?'status':'storage'}">${icon(entry.storage?'lock':'eye')}${info}</button></div>
    <div class="right">
      <label class="search">${icon('search')}<input id="query" type="search" autocomplete="off" aria-label="Najít osobu" placeholder="Najít osobu…" value="${esc(filter)}"><kbd>/</kbd></label>
      ${btn('search','Najít osobu','search','square mobile outline')}
      ${canEdit?btn('newPerson','Přidat osobu','plus','primary adaptive'):btn('storage','Otevřít strom','folder','primary adaptive')}
      ${btn('more','Další možnosti','more','square outline desktop')}</div>`
  $('#query').oninput = e => {
    filter = e.target.value
    page = 0
    draw()
  }
  $('#query').onkeydown = event => {
    if (event.key === 'Escape') { filter = ''; event.target.value = ''; draw() }
    if (event.key === 'Enter' && filter) surface.querySelector('button')?.click()
  }
  draw()
}

function draw() {
  const {tree,index} = entry
  const controls = $('#controls')
  controls.innerHTML = ''
  surface.innerHTML = ''
  surface.className = ''
  camera.mount(null)
  if (filter || tab !== 'tree') {
    surface.className = 'list'
    const events = tab === 'calendar' && !filter
    const list = events ? index.events : search(index,filter)
    const size = 40
    const titles = {birth:'Narození',death:'Úmrtí',marriage:'Sňatek',divorce:'Rozvod'}
    function row(event) {
      const {id,type,date,place} = event
      const family = ['marriage','divorce'].includes(type)
      const names = family ? tree.families[index.families[id]].parents.map(p => person(entry,p).name).join(' a ') : person(entry,id).name
      return `<button class="event" data-cmd="${family?'family':'profile'}" data-value="${id}">
        <time>${esc(date || '?')}</time><span>${titles[type]}<b>${esc(names)}</b></span><span>${esc(place)}</span></button>`
    }
    const items = list.slice(page*size,(page+1)*size).map(item => events ? row(item) : personRow(entry,item))
    surface.innerHTML = `<article><h2>${events?'Rodinné události':'Osoby'} (${list.length})</h2>
      ${items.join('') || block('Žádný záznam.')}
      <footer>${page?btn('previous','Předchozí'):''}${(page+1)*size<list.length?btn('next','Další'):''}</footer></article>`
    surface.scrollTop = 0
    return
  }
  if (!tree.people.length) {
    surface.innerHTML = `<div class="empty"><img src="mark.svg" width="66" height="66" alt="">
    <h2>${entry.canEdit?'Založte první větev':'Soukromý rodokmen'}</h2>
    ${entry.canEdit?btn('newPerson','Přidat osobu','plus','primary'):block('Pro zobrazení vyberte svůj soubor nebo se přihlaste k Disku Google.')+btn('storage','Otevřít strom','lock','primary')}</div>`
    return
  }
  const graph = branch(entry,focus,union,surface.clientWidth)
  surface.className = 'chart'
  surface.innerHTML = graph.html
  controls.innerHTML = `<div class="zoom">${btn('out','Oddálit','minus','square')}${btn('zoomReset','100%')}
    ${btn('in','Přiblížit','plus','square')}<i></i>${btn('fit','Zobrazit celou větev','fit','square')}</div>
    ${graph.note}${btn('import','Import GEDCOM','upload','outline import')}</div>`
  camera.mount(graph)
}
window.addEventListener('resize',()=>{ if (camera.graph) draw() })

async function commit(changes,expected,selected=focus) {
  const updated = await workspace.commit(entry.tree.id,expected,changes)
  activate(updated,selected)
  notice(updated.kind==='demo'?'Upraveno v cvičném stromu v této kartě.':
    updated.kind==='file'?'Uloženo do hlavního souboru. Stav zálohy najdete v Úložišti.':
    'Uloženo. Vydání webu čeká na agenta vlastníka.')
}

Object.assign(actions,{
  close:()=>dialog.close(),
  tree:()=>activate(entry,focus,union),
  people:()=>{ tab='people'; filter=''; page=0; render() },
  calendar:()=>{ tab='calendar'; filter=''; page=0; render() },
  previous:()=>{page--;draw()}, next:()=>{page++;draw()},
  in:()=>camera.zoom(.12),out:()=>camera.zoom(-.12),fit:()=>camera.fit(true),
  zoomReset:()=>{camera.fit();camera.zoom(1-camera.scale)},
  trees() {
    modal('Rodokmeny',`<div class="choices">${[...workspace.entries.values()].map(item =>
      btn('switch',item.tree.title,item===entry?'check':'tree','',item.tree.id)).join('')}
      <hr>${btn('create','Nový rodokmen','plus')+btn('storage','Otevřít z úložiště','folder')+btn('import','Import GEDCOM','upload')}
      ${entry.storage || entry.kind==='readonly' ? btn('forget','Zavřít tento rodokmen','close'):''}</div>`)
  },
  switch:id=>activate(workspace.entries.get(id)),
  more() {
    modal('Možnosti rodokmenu',`<div class="choices">
      ${btn('trees','Spravovat rodokmeny','tree')+btn('storage','Úložiště','folder')}
      ${entry.canEdit?btn('rename','Přejmenovat strom','edit'):''}
      ${entry.storage?btn('refresh','Načíst aktuální verzi','reload')+btn('status','Stav nasazení','cloud')+btn('publication','Výběr pro zveřejnění','eye'):''}
      ${btn('import','Import GEDCOM','upload')+btn('exportGed','Export GEDCOM','download')}
      ${entry.kind!=='public'?btn('exportJson','Stáhnout soubor Kinory','download'):''}
      ${workspace.drafts.size?btn('draft','Zachránit neuložené změny','download'):''}
      </div>`)
  },
  exportJson:()=>download('rodokmen.kinora.json',JSON.stringify(entry.tree)),
  exportGed:()=>download('rodokmen.ged',exportGedcom(entry.tree),'text/plain;charset=utf-8'),
  draft:()=>modal('Neuložené změny',[...workspace.drafts.values()].map(t=>btn('getDraft',t.title,'download','',t.id)).join('')),
  getDraft:id=>download('koncept.kinora.json',JSON.stringify(workspace.drafts.get(id))),
  rename() {
    const {revision,title} = entry.tree
    modal('Název rodokmenu',field('title','Název',title,'required autofocus')+submit(),form => commit({title:form.get('title').trim()},revision))
  },
  async refresh() { activate(await workspace.refresh(entry.tree.id),focus); notice('Načteno z úložiště.') },
  center:id=>activate(entry,id),
  centerFamily:id=>{
    const f = entry.tree.families[entry.index.families[id]]
    activate(entry,f.parents[0] ?? f.children[0],id)
  }
})

function picker(title,source,onPick,exclude=[]) {
  modal(title,field('query','Jméno, místo nebo rok','','autofocus')+'<div id="results"></div>')
  const query = dialog.querySelector('input')
  const redraw = () => {
    const ids = search(source.index,query.value).filter(id=>!exclude.includes(id))
    $('#results').innerHTML = ids.slice(0,40).map(id => personRow(source,id,'choose')).join('') +
      (ids.length > 40 ? block('Zpřesněte hledání. Celkem '+ids.length+' osob.') : ids.length ? '' : block('Nikdo nenalezen.'))
  }
  actions.choose = onPick
  query.oninput = redraw
  redraw()
}
actions.search = () => picker('Najít osobu',entry,id => actions.profile(id))

function familyButton(f) {
  const members = f.parents.map(id=>person(entry,id).name).join(' a ')
  return btn('family',(members || 'Rodina')+' · děti '+f.children.length,'heart','',f.id)
}
actions.profile = id => {
  const p = person(entry,id)
  const {index,tree,canEdit} = entry
  const rel = relatives(entry,id)
  const relations = {parents:'Rodiče',partners:'Partneři',children:'Děti',siblings:'Sourozenci'}
  const personal = [['Narození',[p.birth,p.birthPlace].filter(Boolean).join(', ')],
    ['Úmrtí',[p.death,p.deathPlace].filter(Boolean).join(', ')],['Poznámky',p.notes],['Prameny',p.sources]]
  const links = tree.links.map((link,n) => {
    if (link.personId !== id) return ''
    const other = workspace.entries.get(link.treeId)
    const exists = other?.storage && Object.hasOwn(other.index.people,link.targetId)
    return `<div class="line">${exists?btn('visit',other.tree.title+' · '+person(other,link.targetId).name,'link','',n)
      :btn('storage','Otevřít propojený soubor','folder')}
      ${canEdit?btn('unlink','Zrušit propojení','close','square',n):''}</div>`
  }).join('')
  modal('Profil osoby',`<div class="identity">${portrait(entry,p)}<h2>${esc(p.name)}</h2></div>
    <div class="line">${btn('center','Do středu','center','outline',id)}
    ${canEdit?btn('edit','Upravit','edit','outline',id)+btn('relative','Příbuzný','plus','primary',id):''}</div>
    <dl>${personal.filter(([,v])=>v).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${index.people[id].parentIn.concat(index.people[id].childIn).map(fid=>familyButton(tree.families[index.families[fid]])).join('')}
    ${Object.entries(rel).filter(([,list])=>list.length).map(([key,list])=>
      `<h3>${relations[key]}</h3>${list.slice(0,20).map(p=>personRow(entry,p)).join('')}
       ${list.length>20?btn('showRel','Všichni ('+list.length+')','','',key):''}`).join('')}
    ${links}${entry.storage&&canEdit?btn('link','Propojit s jiným stromem','link','outline',id):''}`)
  actions.showRel = key => showGroup(relations[key],rel[key])
  actions.unlink = n => commit({unlink:[tree.links[n]]},tree.revision,id)
}
function showGroup(title,ids,offset=0) {
  modal(title,ids.slice(offset,offset+50).map(id=>personRow(entry,id)).join('') +
    (offset?btn('backGroup','Předchozí'): '')+(offset+50<ids.length?btn('nextGroup','Další'):''))
  actions.backGroup=()=>showGroup(title,ids,offset-50)
  actions.nextGroup=()=>showGroup(title,ids,offset+50)
}
actions.visit = async n => {
  const link = entry.tree.links[n]
  const target = await workspace.refresh(link.treeId)
  requireThat(Object.hasOwn(target.index.people,link.targetId),'Propojená osoba již není v rodokmenu.')
  activate(target,link.targetId)
}
actions.link = personId => {
  const others = [...workspace.entries.values()].filter(item=>item!==entry&&item.storage)
  const {revision} = entry.tree
  modal('Propojit tutéž osobu',block('Vyberte druhý strom a v něm stejnou osobu. Odkaz nezmění práva ani nezkopíruje data.') +
    others.map(item=>btn('selectTree',item.tree.title,'tree','outline',item.tree.id)).join('')+
    btn('storage','Otevřít další strom','folder'))
  actions.selectTree = async treeId => {
    const other = await workspace.refresh(treeId)
    picker('Vybrat osobu',other,targetId => commit({link:[{personId,treeId,targetId}]},revision,personId))
  }
}

async function smallPortrait(file) {
  requireThat(file.size <= 10 * 1024 * 1024 && ['image/jpeg','image/webp','image/png'].includes(file.type),
    'Vyberte portrét JPEG, PNG nebo WebP do 10 MiB.')
  const image = await createImageBitmap(file)
  const edge = Math.min(image.width,image.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.fillStyle = '#fff'
  ctx.fillRect(0,0,256,256)
  ctx.drawImage(image,(image.width-edge)/2,(image.height-edge)/2,edge,edge,0,0,256,256)
  image.close()
  return canvas.toDataURL('image/jpeg',.84)
}

function personForm(p={},join) {
  const {revision} = entry.tree
  modal(p.id?'Upravit osobu':'Přidat osobu',
    field('name','Jméno a příjmení',p.name,'required autofocus')+
    `<label>Pohlaví<select name="sex">${[['U','Neuvedeno'],['F','Žena'],['M','Muž'],['X','Jiné']].map(([v,t])=>opt(v,t,p.sex===v)).join('')}</select></label>
    <div class="pair">${field('birth','Datum narození',p.birth,'placeholder="14 MAR 1928"')}${field('birthPlace','Místo narození',p.birthPlace)}
    ${field('death','Datum úmrtí',p.death)}${field('deathPlace','Místo úmrtí',p.deathPlace)}</div>
    <label>Soukromý portrét<input name="picture" type="file" accept="image/jpeg,image/webp,image/png"></label>
    ${p.photo?'<label class="tick"><input type="checkbox" name="clear">Odebrat portrét</label>':''}
    ${area('notes','Poznámky',p.notes)}${area('sources','Prameny',p.sources)}
    <footer>${p.id?btn('remove','Odstranit','trash','danger',p.id):''}${submit(p.id?'Uložit změny':'Přidat osobu')}</footer>`,
    async form => {
      const file = form.get('picture'), clear = form.has('clear')
      form.delete('picture')
      form.delete('clear')
      const item = {id:p.id||crypto.randomUUID(),...Object.fromEntries(form)}
      if (clear) item.photo = ''
      else if (file.size) item.photo = await smallPortrait(file)
      item.name = item.name.trim()
      if (join) return join(item.id,item)
      return commit({people:[item]},revision,item.id)
    })
}
actions.edit = id=>personForm(person(entry,id))
actions.newPerson = ()=>personForm()
actions.remove = id => {
  const {revision} = entry.tree
  modal('Odstranit osobu?',block(person(entry,id).name+' zmizí i ze všech rodinných vazeb. Starší verze zůstávají v historii souboru.')+
    submit('Odstranit osobu'),()=>commit({removePeople:[id]},revision))
}

actions.relative = id => {
  const {tree,index} = entry
  const records = index.people[id]
  const get = fid=>tree.families[index.families[fid]]
  const choices = [
    {label:'Partner nebo partnerka',parents:[id],type:'parents'},
    {label:'Dítě v nové rodině',parents:[id],type:'children'},
    {label:'Rodič v nové rodině',children:[id],type:'parents'}
  ]
  for (const fid of [...records.parentIn,...records.childIn]) {
    const f = get(fid)
    const names = f.parents.map(pid=>person(entry,pid).name).join(' a ')
    const label = names || 'Rodina '+fid
    choices.unshift({label:(f.children.includes(id)?'Sourozenec':'Dítě')+' · '+label,f,type:'children'})
    if (f.parents.length<2) choices.unshift({label:(f.children.includes(id)?'Rodič':'Partner')+' · '+label,f,type:'parents'})
  }
  modal('Přidat příbuzného',block(person(entry,id).name)+
    `<label>Vztah<select id="relation">${choices.map((item,i)=>opt(i,item.label)).join('')}</select></label>
    <footer>${btn('existing','Vybrat ze stromu','search','outline')+btn('addRelative','Nová osoba','plus','primary')}</footer>`)
  function start(existing) {
    const choice = choices[$('#relation').value]
    const f = choice.f ?? {id:crypto.randomUUID(),parents:choice.parents??[],children:choice.children??[]}
    const join = (pid,newPerson) => commit({people:newPerson?[newPerson]:[],
      families:[{id:f.id,parents:f.parents,children:f.children,[choice.type]:[...f[choice.type],pid]}]},tree.revision,pid)
    if (existing) picker('Vybrat příbuzného',entry,join,[...f.parents,...f.children])
    else personForm({},join)
  }
  actions.existing = ()=>start(true)
  actions.addRelative = ()=>start(false)
}

actions.family = id => {
  const {tree,index,canEdit} = entry
  const f = tree.families[index.families[id]]
  const list = (title,key) => `<h3>${title}</h3>${f[key].slice(0,20).map(pid=>
    `<div class="line">${personRow(entry,pid)}${canEdit?btn('detach','Odebrat z rodiny','close','square',pid):''}</div>`).join('')}
    ${f[key].length>20?btn('allMembers','Všichni ('+f[key].length+')','','',key):''}`
  modal('Rodina',btn('centerFamily','Zobrazit větev','tree','outline',id)+list('Rodiče','parents')+list('Děti','children')+
    (canEdit?field('marriage','Datum sňatku',f.marriage)+field('marriagePlace','Místo sňatku',f.marriagePlace)+
      field('divorce','Rozvod',f.divorce)+area('notes','Poznámky',f.notes)+
      `<footer>${btn('dropFamily','Zrušit rodinu','trash','danger')+submit()}</footer>`:
      block([f.marriage,f.marriagePlace,f.divorce,f.notes].filter(Boolean).join(', '))),
    form=>commit({families:[{id,...Object.fromEntries(form)}]},tree.revision))
  actions.allMembers = key=>showGroup('Členové rodiny',f[key])
  actions.dropFamily = ()=>modal('Zrušit rodinné vazby?',block('Jednotlivé osoby ve stromu zůstanou.')+submit('Zrušit rodinu'),()=>commit({removeFamilies:[id]},tree.revision))
  actions.detach = pid => {
    if (f.parents.length+f.children.length===1) return actions.dropFamily()
    const updated = {id,parents:f.parents.filter(p=>p!==pid),children:f.children.filter(p=>p!==pid)}
    modal('Odebrat z rodiny?',block(person(entry,pid).name)+submit('Odebrat z rodiny'),()=>commit({families:[updated]},tree.revision))
  }
}


function stopAgent() {
  webAgent?.abort()
  webAgent = null
  disconnect?.()
  disconnect = null
}
function openRecord(kind,storage,record) {
  requireThat(!workspace.entries.has(record.tree.id),'Rodokmen se stejným ID už je otevřený. Nejprve jej zavřete.')
  stopAgent()
  activate(workspace.open(kind,storage,record))
}
const fileOptions = {types:[{description:'Rodokmen Kinora',accept:{'application/json':['.json']}}]}
const backupMessages = {
  none:'Pro tento strom zatím není zapnutá záloha.',
  folder:'Kopie je v synchronizované složce. Přenos do cloudu ověřte v aplikaci služby.',
  verified:'Agent ověřil kopii této revize v cloudu.',
  queued:'Hlavní soubor je uložený. Kopie čeká na synchronizaci.',
  unconfirmed:'Přenos čeká na ověření. Požádejte agenta o kontrolu před dalším zápisem.',
  offline:'Kopii se nepodařilo ověřit. Zkontrolujte připojení úložiště.',
  conflict:'Kopie se liší. Porovnejte obě verze s agentem před další synchronizací.'
}
async function showBackupState() {
  const state = $('#backupState')
  if (!state || !disconnect || entry.kind!=='file') return
  state.textContent = 'Zjišťuji stav zálohy…'
  try {
    const result = await disconnect.backup(entry.tree.id,entry.tree.revision)
    state.textContent = backupMessages[result] ?? backupMessages.offline
  } catch { state.textContent = backupMessages.offline }
}
const setupRequest = 'Spusť Kinoru a zkontroluj zálohy. Pokud ještě žádnou nemám, nabídni mi připojená úložiště a před zapnutím se mě zeptej.'
actions.backup = () => {
  modal('Záloha přes agenta',
    block('V chatu s Kinorou spusťte nastavení nebo pošlete tuto zprávu.')+
    '<p class="request">'+esc(setupRequest)+'</p>'+
    btn('copyRequest','Kopírovat zprávu','agent','primary')+
    block('Agent nabídne dostupné účty a složky. Potvrďte, kam smí ukládat úplnou kopii včetně fotek, poznámek a historie. Hlavní soubor zůstane u vás.')+
    block('Bez agenta můžete dál ukládat do hlavního souboru. Při dalším spuštění Kinory v chatu agent zkontroluje čekající změny.')+
    '<a href="https://fir3st.github.io/kinora/backup.html" target="_blank" rel="noopener noreferrer">Jak připojit Kinoru k agentovi</a>')
}
actions.copyRequest = async () => {
  await navigator.clipboard.writeText(setupRequest)
  $('#modalTitle').textContent = 'Zpráva zkopírována'
}
actions.storage = () => {
  const local = window.showOpenFilePicker
  modal('Úložiště',`<section class="backup">
    <h3>${icon('cloud')} Cloudová záloha</h3>
    <p id="backupState" role="status">Agent vám nabídne připojené služby, třeba Disk Google nebo Dropbox. Hlavní soubor zůstane u vás.</p>
    ${btn('backup','Záloha přes agenta','agent','primary')}
    </section><div class="choices">
    ${local?btn('pickFile','Otevřít soubor pro úpravy','folder'):''}
    ${btn('readFile','Otevřít jen pro čtení','eye')}
    ${btn('create','Nový rodokmen','plus')+btn('import','Import GEDCOM','upload')}</div>
    ${drive ? btn('pickDrive','Otevřít z Disku Google','cloud','outline')+btn('signout','Odpojit Disk Google','close')
      :'<details><summary>Přímé sdílení na Disku Google</summary>'+block('Pro instalace s vlastním nastavením Google Cloud. Pro zálohu přes agenta toto nastavení nepotřebujete.')+btn('login','Připojit Disk Google','cloud','outline')+'</details>'}
    ${local?'':block('Pro přímé ukládání do souborů otevřete Kinoru v desktopovém Chromu nebo Edge.')}`)
  void showBackupState()
}
actions.pickFile = async () => {
  const [handle] = await window.showOpenFilePicker(fileOptions)
  const storage = localFile(handle)
  await handle.requestPermission({mode:'readwrite'})
  openRecord('file',storage,await storage.read())
}
actions.readFile = () => modal('Otevřít jen pro čtení',
  '<label>Soubor Kinory<input type="file" name="source" accept=".json" required></label>'+submit('Otevřít'),
  async form=>openRecord('readonly',null,{tree:await readSource(form.get('source')),canEdit:false}))

actions.login = (next) => {
  prepareDrive().catch(failure)
  modal('Připojit Disk Google',block('Použijte údaje webové aplikace vlastníka z Google Cloud. Přístup platí jen pro vybrané soubory v této relaci.') +
    field('clientId','OAuth Client ID','','autocomplete="off" required')+
    field('pickerKey','Klíč Google Picker','','type="password" autocomplete="off" required')+
    submit('Přihlásit přes Google'),async form=>{
      drive = await connectDrive(Object.fromEntries(form))
      if (typeof next === 'function') return next()
      actions.storage()
    })
}
actions.pickDrive = async () => {
  dialog.close()
  const record = await drive.pick()
  if (record) openRecord('drive',drive,record)
}
function forget(leave) {
  requireThat(!workspace.busy.size,'Počkejte na dokončení operace.')
  stopAgent()
  for (const [id,item] of workspace.entries) {
    if (leave(item)) {
      workspace.entries.delete(id)
      workspace.drafts.delete(id)
    }
  }
  activate(workspace.entries.get(entry.tree.id) ?? workspace.entries.values().next().value)
}
actions.signout = () => { forget(item=>item.kind==='drive'); drive.close(); drive=null }
actions.forget = () => forget(item=>item===entry)
actions.create = () => modal('Nový rodokmen',field('title','Název rodokmenu','','required autofocus placeholder="Rodina…"')+
  submit('Vybrat úložiště'),form=>saveAs(newTree(form.get('title').trim())))

function saveAs(tree,warnings=[]) {
  validateTree(tree)
  const summary = `<h3>${esc(tree.title)}</h3><p>Osob ${tree.people.length}, rodin ${tree.families.length}.</p>
    ${warnings.length?`<details><summary>Upozornění (${warnings.length})</summary>${warnings.map(block).join('')}</details>`:''}`
  modal('Uložit nový rodokmen',summary+
    block('Uložte hlavní soubor do svého počítače. V Úložišti pak můžete s agentem přidat zálohu na Disk Google, Dropbox nebo jinam.')+
    (window.showSaveFilePicker?btn('saveFile','Uložit hlavní soubor','folder','primary'):'')+
    btn('saveCopy','Stáhnout samostatný soubor','download','outline')+
    (drive?btn('saveDrive','Disk Google','cloud','outline'):
      '<details><summary>Přímé sdílení na Disku Google</summary>'+btn('saveDrive','Disk Google','cloud','outline')+'</details>'))
  const save = async(kind,storage)=>{
    stopAgent()
    const saved = await workspace.persist(kind,storage,tree)
    activate(saved)
    notice(kind==='file'?'Uloženo. Cloudovou zálohu můžete zapnout v Úložišti.':'Soubor uložen na Disk Google.')
  }
  actions.saveDrive = ()=>drive?save('drive',drive):actions.login(()=>saveAs(tree,warnings))
  actions.saveFile = async ()=>{
    const handle = await window.showSaveFilePicker({...fileOptions,suggestedName:'rodokmen.kinora.json'})
    await save('file', localFile(handle))
  }
  actions.saveCopy = ()=>download('rodokmen.kinora.json',JSON.stringify(tree))
}
actions.import = () => modal('Import GEDCOM',block('Import vytvoří samostatný rodokmen. Podporujeme GEDCOM 5.5.x a 7 v UTF-8 do 20 MiB. Média zůstávají jako odkazy.')+
  '<label>Soubor GEDCOM<input name="ged" type="file" accept=".ged,.gedcom,.txt" required></label>'+
  field('title','Název rodokmenu','','required')+submit('Zkontrolovat import'),async form=>{
    const file = form.get('ged')
    requireThat(file.size<=maxBytes,'Překročen limit 20 MiB.')
    const data = parseGedcom(await file.text())
    saveAs(newTree(form.get('title').trim(),data),data.warnings)
  })

actions.share = async () => {
  if (entry.kind!=='drive') {
    modal('Sdílení rodokmenu',block(entry.kind==='file'
      ?'Přístup nastavte u svého poskytovatele synchronizace. Propojení vytvoříte v profilu osoby, když otevřete oba soubory.'
      :'Pro pozvání příbuzných otevřete vlastní rodokmen na Disku Google. Každý může používat svou vlastní Kinoru.')+
      btn('storage','Otevřít úložiště','cloud','primary') + (entry.kind==='demo'?btn('create','Založit vlastní strom','plus'):''))
    return
  }
  const {canShare,fileId,url} = entry
  const roles = (selected)=> opt('reader','Čtenář',selected==='reader')+opt('writer','Editor',selected==='writer')
  const rows = canShare ? await drive.permissions(fileId) : []
  modal('Sdílení rodokmenu',`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Spravovat na Disku Google</a>
    ${canShare?rows.map((r,i)=>`<div class="line"><span>${esc(r.emailAddress||r.displayName||r.type)}</span>
      ${r.type==='user'&&['reader','writer'].includes(r.role)?btn('rights',r.role==='reader'?'Čtenář':'Editor','edit','outline',i):esc(r.role)}</div>`).join('')+
      field('email','E-mail příbuzného','','type="email" required')+
      `<label>Práva<select name="role">${roles()}</select></label>`+
      block('Disk Google odešle pozvánku e-mailem. Zpřístupníte celý soubor včetně historie a původních údajů z GEDCOM.')+
      submit('Odeslat pozvánku'):block('Přístup k souboru spravuje jeho vlastník.')}`,
    async form=>{
      await drive.invite(fileId,form.get('email'),form.get('role'))
      await actions.share()
    })
  actions.rights = n => {
    const r=rows[n]
    modal('Přístup k souboru',block(r.emailAddress||r.displayName)+
      `<label>Práva<select name="role">${roles(r.role)}${opt('','Odebrat přístup')}</select></label>`+submit(),
      async form=>{await drive.change(fileId,r.id,form.get('role')||null);await actions.share()})
  }
}

actions.publication = () => {
  const {tree,index} = entry
  const selected = new Set()
  modal('Výběr pro zveřejnění',block('Veřejná verze obsahuje jen vybraná jména. Volitelně přidá roky narození a úmrtí a vztahy mezi vybranými osobami.')+
    field('query','Hledat osobu')+'<div id="selection"></div><p id="count"></p>'+
    '<label class="tick"><input name="years" type="checkbox">Zahrnout roky</label>'+
    '<label class="tick"><input name="families" type="checkbox">Zahrnout rodinné vazby</label>'+
    block('Tento výběr se projeví, až vlastník uloží public.json do složky svého publikačního procesu. Prázdný výběr skryje všechny osoby.')+
    submit('Stáhnout výběr'),form=>download('public.json',JSON.stringify(approval(tree,selected,form.has('years'),form.has('families')))))
  const input = dialog.querySelector('input')
  function display() {
    const ids = search(index,input.value)
    $('#selection').innerHTML = ids.slice(0,40).map(id=>
      `<label class="tick"><input type="checkbox" value="${id}" ${selected.has(id)?'checked':''}>${esc(person(entry,id).name)} (${esc(life(person(entry,id)))})</label>`).join('')+
      (ids.length>40?block('Pro další osoby zpřesněte hledání.'): '')
    $('#count').textContent = 'Vybráno osob: '+selected.size
  }
  input.oninput = display
  $('#selection').onchange = e => {
    if (e.target.checked) selected.add(e.target.value)
    else selected.delete(e.target.value)
    $('#count').textContent = 'Vybráno osob: '+selected.size
  }
  display()
}
actions.status = async ()=>{
  const live = await fetch('release.json',{cache:'no-store'}).then(r=>r.json())
  const same = live?.source === await stamp(entry.tree)
  modal('Stav nasazení',block('Uloženo v úložišti. Revize '+entry.tree.revision)+
    block(same?'Tato adresa zobrazuje vydání z aktuální revize.':'Tato adresa zatím nepotvrzuje vydání aktuální revize. Zkontrolujte proces vlastníka a správnou adresu Site.')+
    btn('refresh','Načíst zdroj znovu','reload','outline')+btn('publication','Výběr pro zveřejnění','eye'))
}

async function execute(name,args,signal) {
  try {
    return await executeTool(workspace,name,args,signal)
  } finally {
    const latest = workspace.entries.get(entry.tree.id)
    const changed = latest.tree.revision !== entry.tree.revision || latest.canEdit !== entry.canEdit
    entry = latest
    if (changed) {
      focus = Object.hasOwn(entry.index.people,focus)?focus:entry.index.start
      union = undefined
      render()
      notice('Agent načetl novou verzi nebo oprávnění. Otevřený formulář zůstává beze změny.')
    }
  }
}
actions.agent = () => {
  const ready = entry.storage
  const active = webAgent||disconnect
  const web = document.modelContext?.registerTool
  const local = location.origin === agentOrigin
  modal('AI agent',active?block('Připojený agent má přístup k otevřeným souborům podle vašich práv.')+btn('stop','Odpojit agenta','close','outline'):
    btn('backup','Záloha přes agenta','cloud','outline')+
    block('Spusťte Kinoru v Codexu nebo Claude. Pro úpravy otevřete '+agentOrigin+' a vyberte hlavní soubor.')+
    block('Připojený agent může číst všechny otevřené soubory a rovnou do nich zapisovat podle vašich práv. Každá změna čeká na vydání vlastníkem.')+
    (!ready?btn('storage','Otevřít vlastní strom','folder','primary'):
      (local?btn('attach','Připojit přes MCP','agent','primary'):'')+(web?btn('web','Povolit WebMCP','link','outline'):''))+
    block('Zkuste agentovi zadat „Najdi babičku Marii a doplň podle přiloženého záznamu její datum narození a pramen.“'))
}
actions.stop = ()=>{stopAgent();dialog.close();render()}
actions.attach = async ()=>{
  disconnect = await connectAgent(execute,error=>{disconnect=null;render();failure(error)})
  dialog.close()
  render()
}
actions.web = async ()=>{
  webAgent = new AbortController()
  const {signal} = webAgent
  try {
    for (const def of toolDefinitions) {
      await document.modelContext.registerTool({...def,execute:args=>execute(def.name,args,signal)},{signal})
    }
  } catch (error) {stopAgent();throw error}
  dialog.close()
  render()
}
document.addEventListener('click',async event=>{
  const button = event.target.closest('button[data-cmd]')
  if (!button || button.disabled || dialog.querySelector('[aria-busy]')) return
  button.disabled = true
  try { await actions[button.dataset.cmd](button.dataset.value) }
  catch (error) { failure(error) }
  finally {button.disabled = false}
})
document.addEventListener('keydown',e=>{
  if (dialog.open || e.target.matches('input,textarea,select')) return
  if (e.key==='/') {
    e.preventDefault()
    if ($('#query').clientWidth) $('#query').focus()
    else actions.search()
  }
})
window.addEventListener('beforeunload',event=>{
  if (workspace.busy.size || workspace.drafts.size) {event.preventDefault();event.returnValue=true}
})
try {
  const response = await fetch('release.json',{cache:'no-store'})
  if (!response.ok) throw new Error('Vydání se nepodařilo načíst.')
  release = await response.json()
  if (release) {
    validateTree(release.tree)
    activate(workspace.open('public',null,{tree:release.tree,canEdit:false},release.index))
  } else activate(workspace.open('demo',null,{tree:demo(),canEdit:true}))
} catch (error) {
  surface.innerHTML = '<div class="empty"><h2>Vydání nelze otevřít</h2>'+block(error.message)+'</div>'
}
