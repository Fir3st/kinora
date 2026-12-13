// Projection for Kinora's editable fields. Extra GEDCOM structures travel as JSON,
// never HTML, URLs to load, or preformatted lines to concatenate into an export.
const MAX_TEXT = 20 * 1024 * 1024
const MAX_LEVEL = 64
const MAX_LINES = 500_000
const memberTags = new Set(['HUSB', 'WIFE', 'CHIL', 'FAMS', 'FAMC'])
const tags = /^[A-Z_][A-Z_0-9.-]*$/
const noteTag = node => node.tag === 'NOTE' || node.tag === 'SNOTE'
const child = (node, tag) => node?.children?.find(item => item.tag === tag)
const field = (node, tag) => child(node, tag)?.value || ''
const eventDate = node => field(node, 'DATE') || field(child(node, 'DATE'), 'PHRASE')

function readRecords(text) {
  if (typeof text !== 'string' || text.length > MAX_TEXT) throw Error('GEDCOM přesahuje 20 MiB.')
  if (/[\u0000\uFFFD]/.test(text)) throw Error('Převeďte soubor GEDCOM do kódování UTF-8.')
  const records = []
  const stack = []
  let persons = 0
  let families = 0
  let modern = false
  let lineNo = 0
  for (const [line] of text.replace(/^\ufeff/, '').matchAll(/[^\r\n]+/g)) {
    if (++lineNo > MAX_LINES) throw Error('GEDCOM má více než 500 000 řádků.')
    const parts = /^[ \t]*(\d+)[ \t]+(?:@([^@\s]+)@[ \t]+)?([a-zA-Z_][a-zA-Z_\d.-]*)(?:[ \t]([\s\S]*))?$/.exec(line)
    if (!parts && !line.trim()) continue
    if (!parts) throw Error('Neplatný řádek GEDCOM č. ' + lineNo)
    const [, number, id, type, raw = ''] = parts
    const level = Number(number)
    const tag = type.toUpperCase()
    if (level > MAX_LEVEL || level > stack.length || (level && id)) {
      throw Error('Neplatná úroveň GEDCOM na řádku ' + lineNo)
    }
    stack.length = level
    const parent = stack.at(-1)
    if (tag === 'VERS' && parent?.tag === 'GEDC') modern = raw.startsWith('7')
    const value = modern ? raw.replace(/^@@/, '@') : raw.replaceAll('@@', '@')
    if (tag === 'CONC' || tag === 'CONT') {
      if (!parent || parent.ref) throw Error('Chybné pokračování na řádku ' + lineNo)
      parent.value += (tag === 'CONT' ? '\n' : '') + value
      continue
    }

    const pointer = level && /^@([^@\s]+)@\s*$/.exec(raw)
    const node = pointer ? { tag, ref: pointer[1] } : { tag, value }
    if (tag === 'NOTE' && (!level || pointer)) node.tag = 'SNOTE'
    if (parent) {
      parent.children ??= []
      parent.children.push(node)
    } else {
      if (tag === 'INDI' && ++persons > 50_000) throw Error('Soubor obsahuje více než 50 000 osob.')
      if (tag === 'FAM' && ++families > 100_000) throw Error('Soubor obsahuje více než 100 000 rodin.')
      if (id) node.id = id
      records.push(node)
    }
    stack.push(node)
  }
  return records
}

// Allocate identifiers globally. Reserve valid originals before assigning any
// substitute, so a forward reference cannot become a link to the wrong record.
function assignIds(records, pattern) {
  const names = new Set(records.map(record => record.id))
  const used = new Set(['VOID'])
  const ids = new Map()
  let serial = 0
  for (const record of records) {
    let id = record.id
    if (!id || !pattern.test(id) || used.has(id)) {
      do { id = 'K' + (++serial) } while (names.has(id))
    }
    ids.set(record, id)
    used.add(id)
  }
  return ids
}

function normalizeRecords(records, warn) {
  const names = new Map()
  const ids = assignIds(records, /^[A-Za-z0-9_-]{1,64}$/)
  for (const record of records) {
    if (record.id) {
      if (names.has(record.id) || record.id === 'VOID') throw Error('Duplicitní nebo vyhrazené ID ' + record.id)
      names.set(record.id, ids.get(record))
    }
    if (record.tag !== 'HEAD' && record.tag !== 'TRLR') record.id = ids.get(record)
  }

  function normalize(node) {
    if (node.ref && node.ref !== 'VOID') {
      if (!names.has(node.ref)) warn('Odkaz míří na chybějící záznam ' + node.ref)
      node.ref = names.get(node.ref) || 'VOID'
    }
    for (const nested of node.children || []) {
      normalize(nested)
      // GEDCOM 5.5 allowed inline citations. Version 7 uses a void
      // pointer and stores free-form citation text in PAGE.
      if (nested.tag === 'SOUR' && !nested.ref && node.tag !== 'HEAD') {
        nested.ref = 'VOID'
        if (nested.value) {
          nested.children ??= []
          nested.children.unshift({ tag: 'PAGE', value: nested.value })
        }
        delete nested.value
      }
    }
  }
  for (const record of records) normalize(record)
}

function fullName(node) {
  const name = node?.value || [field(node, 'GIVN'), field(node, 'SURN')].join(' ')
  return name.replaceAll('/', ' ').replace(/\s+/gu, ' ').trim()
}

// Display shared text without copying unbounded amounts from a single note
// referenced by many people. Keep the references for an unedited export.
function displayText(records) {
  const shared = new Map()
  for (const node of records) {
    if (node.tag === 'SNOTE') shared.set(node.id, node.value)
    if (node.tag === 'SOUR') shared.set(node.id, field(node, 'TITL') || field(node, 'ABBR') || field(node, 'AUTH'))
  }
  let remaining = MAX_TEXT
  function take(value) {
    remaining -= value.length + 1
    if (remaining < 0) throw Error('Rozbalené poznámky a zdroje přesahují 20 MiB.')
    return value
  }
  function notes(nodes) {
    return nodes.filter(noteTag).map(node => take(node.ref ? shared.get(node.ref) || '' : node.value)).join('\n')
  }
  function sources(nodes) {
    const lines = []
    function add(node, context) {
      const title = shared.get(node.ref)
      const page = field(node, 'PAGE')
      const label = title || (!page && node.ref !== 'VOID' ? node.ref : '')
      lines.push([context, take(label), take(page)].filter(Boolean).join(', '))
    }
    for (const node of nodes) if (node.tag === 'SOUR') add(node, '')
    for (const [tag, context] of [['NAME', 'Jméno'], ['BIRT', 'Narození'], ['DEAT', 'Úmrtí']]) {
      const event = nodes.find(node => node.tag === tag)
      for (const item of event?.children || []) if (item.tag === 'SOUR') add(item, context)
    }
    return lines.join('\n')
  }
  return { notes, sources }
}

// Only keep fields that the plain editor cannot reconstruct on its own.
// For example, a death with no date still has meaning and must survive.
function details(record) {
  const nodes = record.children || []
  const plainNote = nodes.filter(noteTag).length === 1
  const count = new Map()
  for (const node of nodes) count.set(node.tag, (count.get(node.tag) || 0) + 1)
  const events = record.tag === 'INDI' ? ['BIRT', 'DEAT'] : ['MARR', 'DIV']
  const extras = nodes.filter(node => {
    const { tag, value, children } = node
    if (tag === 'HUSB' || tag === 'WIFE') return true
    if (memberTags.has(tag)) return !!children
    if (tag === 'NOTE' && plainNote && !children) return false
    // Export edits the first occurrence. Keep it alongside alternate claims
    // even if the primary value would otherwise need no extra details.
    if (count.get(tag) > 1) return true
    if (record.tag === 'INDI' && tag === 'NAME') return !!children || value !== fullName(node)
    if (record.tag === 'INDI' && tag === 'SEX') return !!children
    if (!events.includes(tag)) return true
    return !!value || !children || children.some(item =>
      item.children || !item.value || (item.tag !== 'DATE' && (tag === 'DIV' || item.tag !== 'PLAC'))
    )
  })
  return extras.length ? { extra: JSON.stringify(extras) } : {}
}

function linkFamilies(records, families, people, warn) {
  const members = new Set(people.map(person => person.id))
  const links = new Map(families.map(family => [family.id, { parents: new Set(), children: new Set() }]))
  // Family order is significant, especially for children. Repair missing links
  // from INDI records only after collecting the explicit family-side lists.
  for (const type of ['FAM', 'INDI']) {
    for (const record of records) {
      if (record.tag !== type) continue
      for (const { tag, ref } of record.children || []) {
        const isFamily = type === 'FAM'
        if (isFamily ? !['HUSB', 'WIFE', 'CHIL'].includes(tag) : !['FAMS', 'FAMC'].includes(tag)) continue
        const family = links.get(isFamily ? record.id : ref)
        const id = isFamily ? ref : record.id
        if (!family || !members.has(id)) {
          warn('Neúplná rodinná vazba u záznamu ' + record.id + ' byla vynechána.')
          continue
        }
        const list = tag === 'FAMC' || tag === 'CHIL' ? family.children : family.parents
        if (isFamily && list.has(id)) warn('Opakovaná vazba u rodiny ' + record.id + ' byla sloučena.')
        if (!isFamily && !list.has(id)) warn('Doplněna jednostranná vazba u osoby ' + id)
        list.add(id)
      }
    }
  }
  return families.filter(family => {
    const { parents, children } = links.get(family.id)
    if (parents.size > 2) throw Error('Rodina ' + family.id + ' má více než dva rodiče.')
    family.parents = [...parents]
    family.children = [...children]
    const keep = parents.size + children.size > 0
    if (!keep) warn('Prázdná rodina ' + family.id + ' byla vynechána.')
    return keep
  })
}

export function parseGedcom(text) {
  const records = readRecords(text)
  const warnings = []
  function warn(message) {
    if (warnings.length < 50) warnings.push(message.slice(0, 256))
    else if (warnings.length === 50) warnings.push('Další upozornění byla zkrácena.')
  }
  if (records[0]?.tag !== 'HEAD') warn('Chybí úvodní záznam HEAD.')
  if (records.at(-1)?.tag !== 'TRLR') warn('Chybí závěrečný záznam TRLR. Soubor může být neúplný.')
  normalizeRecords(records, warn)
  const extras = []
  const people = []
  const families = []
  const display = displayText(records)
  for (const record of records) {
    const { tag, id, children = [] } = record
    if (tag === 'TRLR') continue
    if (tag === 'HEAD') {
      const charset = field(record, 'CHAR').trim()
      if (charset && !/^(?:UTF-?8|ASCII)$/i.test(charset)) warn('Zkontrolujte diakritiku. Soubor uvádí kódování ' + charset)
      const metadata = children.filter(node => ['SCHMA', 'SUBM', 'COPR', 'LANG', 'PLAC', 'NOTE', 'SNOTE'].includes(node.tag))
      if (metadata.length) extras.push({ tag, children: metadata })
    } else if (tag === 'INDI') {
      const name = fullName(child(record, 'NAME'))
      if (!name) warn('Chybí jméno u osoby ' + id)
      const birth = child(record, 'BIRT')
      const death = child(record, 'DEAT')
      const sex = field(record, 'SEX').trim().toUpperCase()
      if (sex && !['M', 'F', 'X', 'U'].includes(sex)) warn('Neznámý údaj SEX u osoby ' + id)
      people.push({
        id, name: name || 'Neznámá osoba', sex: ['M', 'F', 'X'].includes(sex) ? sex : 'U',
        birth: eventDate(birth), birthPlace: field(birth, 'PLAC'),
        death: eventDate(death), deathPlace: field(death, 'PLAC'),
        notes: display.notes(children), sources: display.sources(children), ...details(record)
      })
    } else if (tag === 'FAM') {
      const marriage = child(record, 'MARR')
      families.push({
        id, marriage: eventDate(marriage), marriagePlace: field(marriage, 'PLAC'),
        divorce: eventDate(child(record, 'DIV')), notes: display.notes(children), ...details(record)
      })
    } else {
      extras.push(record)
    }
  }
  if (!people.length) throw Error('Soubor neobsahuje žádné osoby (INDI).')
  return {
    people, families: linkFamilies(records, families, people, warn), warnings,
    ...(extras.length && { extra: JSON.stringify(extras) })
  }
}

function readExtra(record) {
  const structures = record.extra ? JSON.parse(record.extra) : []
  function check(nodes, depth) {
    if (!Array.isArray(nodes) || depth > MAX_LEVEL) throw Error('Neplatné doplňkové struktury GEDCOM.')
    for (const { tag, value, children, ref } of nodes) {
      if (typeof tag !== 'string' || !tags.test(tag) || (value != null && typeof value !== 'string')
        || (ref != null && typeof ref !== 'string')) throw Error('Neplatné doplňkové údaje GEDCOM.')
      if (children) check(children, depth + 1)
    }
  }
  check(structures, 1)
  return structures
}

function eventNode(tag, date, place, original) {
  if (!date && !place && !original) return null
  const children = [...(original?.children || [])]
  for (const [type, value] of [['DATE', date], ['PLAC', place]]) {
    if (type === 'PLAC' && tag === 'DIV') continue
    if (type === 'DATE' && date === eventDate(original)) continue
    const index = children.findIndex(item => item.tag === type)
    if (index < 0 && value) children.push({ tag: type, value })
    if (index >= 0 && value) children[index].value = value
    if (index >= 0 && !value) children.splice(index, 1)
  }
  const value = date || place ? '' : original?.value
  return { tag, value, children }
}

function exportFields(record, person, links, display) {
  let nodes = readExtra(record)
  const output = []
  if (person && record.sources !== display.sources(nodes)) {
    nodes = nodes.filter(node => node.tag !== 'SOUR')
    for (const tag of ['NAME', 'BIRT', 'DEAT']) {
      const first = nodes.find(node => node.tag === tag)
      if (first?.children) first.children = first.children.filter(node => node.tag !== 'SOUR')
    }
    if (record.sources) nodes.push({ tag: 'SOUR', ref: 'VOID', children: [{ tag: 'PAGE', value: record.sources }] })
  }
  if (record.notes !== display.notes(nodes)) {
    nodes = nodes.filter(node => !noteTag(node))
    if (record.notes) nodes.push({ tag: 'NOTE', value: record.notes })
  }
  const edges = new Map(nodes.filter(node => memberTags.has(node.tag)).map(node => [node.tag + ':' + node.ref, node]))
  nodes = nodes.filter(node => !memberTags.has(node.tag))
  function take(tag) {
    const index = nodes.findIndex(node => node.tag === tag)
    if (index >= 0) return nodes.splice(index, 1)[0]
  }
  if (person) {
    const name = take('NAME') || { tag: 'NAME' }
    if (record.name !== fullName(name)) {
      name.value = record.name
      name.children = name.children?.filter(node => !['NPFX', 'GIVN', 'SPFX', 'SURN', 'NSFX'].includes(node.tag))
    } else if (!name.value) {
      const surname = field(name, 'SURN')
      name.value = [field(name, 'GIVN'), surname && '/' + surname + '/'].filter(Boolean).join(' ')
    }
    output.push(name, { ...take('SEX'), tag: 'SEX', value: record.sex || 'U' })
    output.push(eventNode('BIRT', record.birth, record.birthPlace, take('BIRT')))
    output.push(eventNode('DEAT', record.death, record.deathPlace, take('DEAT')))
  } else {
    const roles = new Set(['HUSB', 'WIFE'])
    for (const link of links) {
      if (!link.tag) {
        const previous = ['HUSB', 'WIFE'].find(role => edges.has(role + ':' + link.ref))
        const preferred = previous || (link.sex === 'F' ? 'WIFE' : 'HUSB')
        link.tag = roles.has(preferred) ? preferred : roles.values().next().value
        if (!link.tag) throw Error('Rodina má více než dva rodiče.')
        roles.delete(link.tag)
      }
    }
    output.push(eventNode('MARR', record.marriage, record.marriagePlace, take('MARR')))
    output.push(eventNode('DIV', record.divorce, undefined, take('DIV')))
  }
  for (const link of links) output.push(edges.get(link.tag + ':' + link.ref) || link)
  return output.filter(Boolean).concat(nodes)
}

export function exportGedcom(tree) {
  const extras = readExtra(tree)
  if (extras.some(node => ['INDI', 'FAM', 'TRLR'].includes(node.tag))) {
    throw Error('Neplatné doplňkové záznamy GEDCOM.')
  }
  const display = displayText(extras)
  const ids = assignIds([...extras, ...tree.people, ...tree.families], /^[A-Z0-9_]{1,64}$/)
  const people = new Map(tree.people.map(person => [person.id, person]))
  const families = new Map(tree.families.map(family => [family.id, family]))
  const additional = new Map(extras.map(node => [node.id, node]))
  const links = new Map([...people.values(), ...families.values()].map(item => [item, []]))
  for (const family of tree.families) {
    for (const role of ['parents', 'children']) {
      for (const id of family[role]) {
        const person = people.get(id)
        if (!person) throw Error('V rodině chybí osoba ' + id)
        links.get(person).push({ tag: role === 'parents' ? 'FAMS' : 'FAMC', ref: family.id })
        links.get(family).push(role === 'parents' ? { ref: id, sex: person.sex } : { tag: 'CHIL', ref: id })
      }
    }
  }

  const lines = ['0 HEAD', '1 GEDC', '2 VERS 7.0', '1 SOUR Kinora']
  function emit(node, level, id) {
    const { tag, ref, value = '' } = node
    const prefix = level + ' ' + (id ? '@' + id + '@ ' : '') + tag
    if (ref) {
      let target
      if (tag === 'FAMS' || tag === 'FAMC') target = families.get(ref)
      else if (['HUSB', 'WIFE', 'CHIL', 'ALIA', 'ASSO'].includes(tag)) target = people.get(ref)
      else target = additional.get(ref) || people.get(ref) || families.get(ref)
      lines.push(prefix + ' @' + (ids.get(target) || 'VOID') + '@')
    } else {
      const parts = value.split(/\r\n?|\n/)
      for (const [index, part] of parts.entries()) {
        const line = index ? (level + 1) + ' CONT' : prefix
        lines.push(line + (part ? ' ' + part.replace(/^@/, '@@') : ''))
      }
    }
    for (const item of node.children || []) emit(item, level + 1)
  }
  const metadata = extras.find(node => node.tag === 'HEAD')
  for (const item of metadata?.children || []) emit(item, 1)
  for (const person of tree.people) {
    emit({ tag: 'INDI', children: exportFields(person, true, links.get(person), display) }, 0, ids.get(person))
  }
  for (const family of tree.families) {
    emit({ tag: 'FAM', children: exportFields(family, false, links.get(family), display) }, 0, ids.get(family))
  }
  for (const record of extras) if (record.tag !== 'HEAD') emit(record, 0, ids.get(record))
  lines.push('0 TRLR', '')
  return lines.join('\n')
}
