import { newTree, editTree } from './model.mjs'
import { icon, btn, esc } from './icons.mjs'
import { life } from './build.mjs'

const examples = [
  ['Josef Novák','M','1924','1998','Olomouc'],['Marie Nováková','F','1928','2009','Prostějov'],
  ['Karel Dvořák','M','1926','2001','Brno'],['Anna Dvořáková','F','1930','2016','Znojmo'],
  ['Petr Novák','M','1953','','Olomouc'],['Jana Nováková','F','1956','','Brno'],
  ['Klára Nováková','F','1981','','Brno'],['Tomáš Novák','M','1985','','Brno'],
  ['Eva Nováková','F','1989','','Brno']
]
export function demo() {
  const people = examples.map(([name,sex,birth,death,birthPlace],i) =>
    ({id:'p'+i,name,sex,birth,death,birthPlace}))
  const families = [
    {id:'f0',parents:['p0','p1'],children:['p4'],marriage:'1949'},
    {id:'f1',parents:['p2','p3'],children:['p5'],marriage:'1951'},
    {id:'f2',parents:['p4','p5'],children:['p6','p7','p8'],marriage:'1979',marriagePlace:'Brno'}
  ]
  const tree = editTree(newTree('Rodina Novákových'),{people,families})
  delete tree.history
  return tree
}
export function person(entry,id) {
  return entry.tree.people[entry.index.people[id].index]
}
export function portrait(entry,p) {
  const i = Number(p.id.slice(1))
  const initials = p.name.trim().split(/\s+/).slice(0,2).map(x => x[0]).join('')
  if (p.photo) return `<img class="portrait" src="${esc(p.photo)}" width="76" height="76" alt="">`
  if (entry.kind === 'demo' && /^p[0-8]$/.test(p.id))
    return `<span class="portrait photo" style="background-position:${i%3*50}% ${Math.floor(i/3)*50}%"></span>`
  return `<span class="portrait">${esc(initials)}</span>`
}
export function personRow(entry,id,action='profile',description) {
  const p = person(entry,id)
  return `<button type="button" class="personRow" data-cmd="${action}" data-value="${esc(id)}">${portrait(entry,p)}
    <span><b>${esc(p.name)}</b><small>${esc(description ?? life(p))}</small></span></button>`
}

// Local family view. Other unions and ancestor branches are reached from profiles.
export function branch(entry,focus,unionId,viewport) {
  const {index,tree} = entry
  const get = fid => fid && tree.families[index.families[fid]]
  const current = index.people[focus]
  const union = get(unionId ?? current.parentIn[0] ?? current.childIn[0])
  const middle = union?.parents.length ? union.parents : [focus]
  const children = union?.parents.length ? union.children : []
  const above = middle.map(id => get(index.people[id].childIn[0]))
  const levels = above.some(f => f?.parents.length) ? 1 : 0
  const compact = viewport < 760
  const dx = compact ? Math.min(140,Math.max(92,(viewport-10)/4)) : 238
  const dy = compact ? 182 : 208
  const pairStep = compact ? Math.max(154,dx) : dx
  const childStep = compact ? Math.max(122,dx) : dx
  const depth = levels + (children.length ? 1 : 0)
  const width = Math.max(212, Math.min(12,children.length) * childStep,
    middle.length * pairStep, ...above.map(f => (f?.parents.length ?? 0)*middle.length*dx))
  const height = 152 + depth*dy
  let cards = '', lines = '', hearts = ''
  const card = (id,x,y) => {
    const p = person(entry,id)
    const active = id === focus
    const level = y < midY ? 'older' : y > midY ? 'younger' : 'central'
    const name = compact && level === 'older' ? esc(p.name).replace(/\s+/,'<br>') : esc(p.name)
    cards += `<div class="node ${level} ${active?'active':''}" style="left:${x}px;top:${y}px">
      <button class="bio" data-cmd="profile" data-value="${id}" title="${esc(p.name)}">
      ${portrait(entry,p)}<strong>${name}</strong><small>${esc(life(p))}</small></button>
      ${entry.canEdit?btn('relative','Přidat příbuzného','plus','square add',id):''}
    </div>`
  }
  const line = d => { lines += `<path d="${d}"/>` }
  const heart = (x,y,f) => {
    const span = y === midY ? pairStep : dx
    line(`M${x-span/2} ${y}h${span}`)
    hearts += `<button class="heart square" style="left:${x}px;top:${y}px" data-cmd="family" data-value="${f.id}" title="Rodina a sňatek" aria-label="Rodina a sňatek">${icon('heart')}</button>`
  }
  const connect = (x,y,dest) => {
    const end = y+dy-(compact ? 61 : 74)
    const turn = y+(compact ? 92 : 100)
    if (dest === x) return line(`M${x} ${y}V${end}`)
    const r = Math.sign(dest-x)*10
    line(`M${x} ${y}V${turn-10}q0 10 ${r} 10H${dest-r}q${r} 0 ${r} 10V${end}`)
  }
  const midY = 76+levels*dy, cx = width/2
  middle.forEach((id,i) => {
    const x = cx+(i-(middle.length-1)/2)*pairStep
    card(id,x,midY)
    const f = above[i]
    if (!f?.parents.length) return
    const topX = middle.length === 1 ? cx : cx+(i-.5)*dx*2
    f.parents.forEach((p,j) => card(p,topX+(j-(f.parents.length-1)/2)*dx,76))
    if (f.parents.length === 2) heart(topX,76,f)
    connect(topX,76,x)
  })
  if (middle.length === 2) heart(cx,midY,union)
  // Large sibling groups are paged in the family view. Keep the focal child present.
  const limit = 12
  const offset = Math.max(0,children.indexOf(focus)-Math.floor(limit/2))
  const visible = children.slice(offset,offset+limit)
  visible.forEach((id,i) => {
    const x = cx+(i-(visible.length-1)/2)*childStep
    card(id,x,midY+dy)
    connect(cx,midY,x)
  })
  const note = visible.length < children.length ? btn('family','Všechny děti ('+children.length+')','people','outline',union.id) : ''
  return {width,height,note,compact,
    html:`<div id="graph" style="width:${width}px;height:${height}px">
      <svg class="lines" width="${width}" height="${height}" aria-hidden="true">${lines}</svg>
      ${cards}${hearts}</div>`}
}

export class Camera {
  constructor(surface) {
    this.surface = surface
    let drag
    surface.addEventListener('pointerdown', e => {
      if (!this.graph || e.target.closest('button')) return
      drag = [e.clientX-this.x,e.clientY-this.y]
      surface.setPointerCapture(e.pointerId)
    })
    surface.addEventListener('pointermove', e => {
      if (!drag) return
      this.x = e.clientX-drag[0]
      this.y = e.clientY-drag[1]
      this.show()
    })
    surface.addEventListener('lostpointercapture',() => {drag=null})
    surface.addEventListener('wheel',e => {
      if (!this.graph || e.ctrlKey) return
      e.preventDefault()
      this.zoom(e.deltaY > 0 ? -.08 : .08)
    },{passive:false})
    new ResizeObserver(() => this.fit()).observe(surface)
  }
  mount(dimensions) {
    this.dimensions = dimensions
    this.graph = this.surface.querySelector('#graph')
    this.fit()
  }
  fit(all=false) {
    if (!this.graph) return
    const {width,height} = this.dimensions
    const {clientWidth:w,clientHeight:h} = this.surface
    const padding = this.dimensions.compact ? 6 : 32
    this.scale = Math.min(1, Math.max(all ? .1 : .79,(w-padding)/width), Math.max(all ? .1 : .65,(h-24)/height))
    this.x = this.y = 0
    this.show()
  }
  zoom(amount) {
    const old = this.scale
    this.scale = Math.min(2,Math.max(.15,this.scale + amount))
    this.x *= this.scale / old
    this.y *= this.scale / old
    this.show()
  }
  show() {
    this.graph.style.transform = `translate(-50%,-50%) translate(${this.x}px,${this.y}px) scale(${this.scale})`
    const value = document.querySelector('[data-cmd="zoomReset"] span')
    if (value) value.textContent = Math.round(this.scale*100)+'%'
  }
}
