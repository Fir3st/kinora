import assert from 'node:assert/strict'
import test from 'node:test'
import { parseGedcom, exportGedcom } from '../dist/gedcom.mjs'

const historic = `0 HEAD
1 GEDC
2 VERS 5.5.1
1 CHAR UTF-8
0 @F1@ FAM
1 WIFE @I1@
1 HUSB @I2@
1 CHIL @I3@
1 MARR
2 DATE BET 1850 AND 1853
2 PLAC Liberec
1 DIV
2 DATE 1874
1 NOTE První manželství
0 @I1@ INDI
1 NAME Marie /Černá/
1 SEX F
1 BIRT
2 DATE ABT 1830
2 PLAC Jablonec nad Nisou
2 SOUR @S1@
3 PAGE 27
1 DEAT Y
1 FAMS @F1@
1 FAMS @F2@
1 SOUR Sčítání lidu
1 NOTE @N1@
0 @I2@ INDI
1 NAME
2 GIVN Josef
2 SURN Horký
0 @I3@ INDI
1 NAME Věra /Horká/
1 FAMC @F1@
2 PEDI ADOPTED
0 @F2@ FAM
1 WIFE @I1@
1 CHIL @I4@
0 @I4@ INDI
1 NAME Jan /Novák/
0 @S1@ SOUR
1 TITL Matrika narozených
0 @N1@ NOTE Země
1 CONC dělka
1 CONT
1 CONT  info@@example.cz
0 TRLR`

test('přečte společné poznámky, citace a dopředné odkazy i u nevlastních sourozenců', () => {
  const tree = parseGedcom('\ufeff' + historic.replaceAll('\n', '\r\n'))
  assert.deepEqual(tree.warnings, [])
  const { extra, ...first } = tree.people[0]
  assert.deepEqual(first, {
    id: 'I1', name: 'Marie Černá', sex: 'F', birth: 'ABT 1830', birthPlace: 'Jablonec nad Nisou',
    death: '', deathPlace: '', notes: 'Zemědělka\n\n info@example.cz',
    sources: 'Sčítání lidu\nNarození, Matrika narozených, 27'
  })
  assert.equal(tree.people[1].name, 'Josef Horký')
  assert.equal(tree.people[1].sex, 'U')
  assert.deepEqual(tree.families[0].parents, ['I1', 'I2'])
  assert.deepEqual(tree.families[0].children, ['I3'])
  assert.equal(tree.families[0].marriage, 'BET 1850 AND 1853')
  assert.equal(tree.families[0].marriagePlace, 'Liberec')
  assert.equal(tree.families[0].divorce, '1874')
  assert.equal(tree.families[0].notes, 'První manželství')
  assert.deepEqual(tree.families[1].parents, ['I1'])
  assert.deepEqual(tree.families[1].children, ['I4'])
})

test('při úpravě osob zachová nejistá data, citace, osvojení a vazby v obou směrech', () => {
  const tree = parseGedcom(historic)
  tree.people[0].birth = 'BEF 1830'
  tree.people[1].name = 'Josef Horský'
  const output = exportGedcom(tree)
  assert.match(output, /^0 HEAD\n1 GEDC\n2 VERS 7\.0\n/)
  assert.match(output, /1 NAME Marie \/Černá\//)
  assert.match(output, /1 BIRT\n2 DATE BEF 1830\n2 PLAC Jablonec nad Nisou\n2 SOUR @S1@\n3 PAGE 27/)
  assert.match(output, /1 DEAT Y/)
  assert.match(output, /1 FAMC @F1@\n2 PEDI ADOPTED/)
  assert.match(output, /1 WIFE @I1@\n1 HUSB @I2@\n1 CHIL @I3@/)
  assert.match(output, /0 @I4@ INDI[^@]*1 FAMC @F2@/)
  assert.doesNotMatch(output, /Horký|ABT 1830/)
  const restored = parseGedcom(output)
  assert.equal(restored.people[0].notes, 'Zemědělka\n\n info@example.cz')
  assert.equal(restored.people[0].sources, 'Sčítání lidu\nNarození, Matrika narozených, 27')
  assert.deepEqual(restored.warnings, [])
})

test('opraví jednostranné vazby, nahlásí chybějící cíle a nerozmnoží stejné dítě', () => {
  const tree = parseGedcom(`0 @I1@ INDI
1 NAME Jan/Malý/
1 FAMS @R@
0 @I2@ INDI
1 NAME Lenka
1 FAMC @R@
0 @R@ FAM
1 CHIL @I2@
1 CHIL @I2@
1 CHIL @I404@`)
  assert.equal(tree.people[0].name, 'Jan Malý')
  assert.deepEqual(tree.families[0].parents, ['I1'])
  assert.deepEqual(tree.families[0].children, ['I2'])
  assert.match(tree.warnings.join(' '), /Opakovaná vazba/)
  assert.match(tree.warnings.join(' '), /I404/)
  assert.match(tree.warnings.join(' '), /HEAD/)
  assert.match(tree.warnings.join(' '), /TRLR/)
})

test('obnoví doplňky jen pro existující vazby a nepřepíše ruční úpravy', () => {
  const tree = parseGedcom(historic)
  tree.people[0].sources = 'Zápis v kronice'
  tree.people[0].notes = ''
  tree.families[0].children = []
  const output = exportGedcom(tree)
  assert.doesNotMatch(output, /FAMC @F1@|PEDI ADOPTED|CHIL @I3@|1 SNOTE @N1@|2 SOUR @S1@/)
  const changed = parseGedcom(output)
  assert.equal(changed.people[0].sources, 'Zápis v kronice')
  assert.equal(changed.people[0].notes, '')
})

test('nezamění text za odkaz, vytvoří jedinečné identifikátory a nevloží cizí záznam', () => {
  const output = exportGedcom({
    people: [
      { id: 'P', name: 'Anna', sex: 'F', notes: '@A@\r\n0 TRLR\n@@B@\ntext@@text', sources: 'List\nDopis' },
      { id: 'k-1', name: 'Petr', sex: 'X' }
    ],
    families: [{ id: 'P', parents: ['P'], children: ['k-1'] }]
  })
  assert.match(output, /1 NOTE @@A@\n2 CONT 0 TRLR\n2 CONT @@@B@\n2 CONT text@@text/)
  assert.match(output, /1 WIFE @P@/)
  const restored = parseGedcom(output)
  assert.equal(restored.people[0].notes, '@A@\n0 TRLR\n@@B@\ntext@@text')
  assert.equal(restored.people[0].sources, 'List\nDopis')
  assert.equal(restored.people[1].sex, 'X')
  assert.deepEqual(restored.families[0].parents, ['P'])
  assert.deepEqual(restored.families[0].children, [restored.people[1].id])
  assert.notEqual(restored.families[0].id, 'P')
})

test('přepíše neplatné identifikátory i v doplňkových událostech a citacích', () => {
  const tree = parseGedcom(`0 HEAD
1 GEDC
2 VERS 7.0
0 @A.1@ INDI
1 NAME Eva
1 OCCU Lékařka
2 SOUR @S.2@
1 FAMS @F.3@
0 @F.3@ FAM
1 WIFE @A.1@
0 @S.2@ SOUR
1 TITL Kronika
0 TRLR`)
  assert.match(tree.people[0].id, /^[A-Za-z0-9_-]{1,64}$/)
  const output = exportGedcom(tree)
  assert.match(output, /1 OCCU Lékařka\n2 SOUR @([A-Z0-9_]+)@[\s\S]*0 @\1@ SOUR\n1 TITL Kronika/)
  assert.doesNotMatch(output, /@\w\.\d@/)
})

test('při úpravě hlavního údaje nepoužije jako předlohu druhou variantu', () => {
  const tree = parseGedcom(`0 HEAD
1 GEDC
2 VERS 7.0
0 @I@ INDI
1 NAME Anna
1 NAME Marie /Dvořáková/
1 BIRT
2 DATE 1800
1 BIRT
2 DATE 1801
2 SOUR @VOID@
3 PAGE Str. 2
1 DEAT
2 DATE
3 PHRASE Před válkou
0 @F@ FAM
1 WIFE @I@
1 MARR
2 DATE 1820
1 MARR
2 DATE 1821
0 TRLR`)
  assert.equal(tree.people[0].death, 'Před válkou')
  tree.people[0].birth = 'ABT 1800'
  const output = exportGedcom(tree)
  assert.match(output, /1 NAME Anna\n[\s\S]*1 NAME Marie \/Dvořáková\//)
  assert.match(output, /1 BIRT\n2 DATE ABT 1800\n[\s\S]*1 BIRT\n2 DATE 1801\n2 SOUR @VOID@\n3 PAGE Str. 2/)
  assert.match(output, /1 DEAT\n2 DATE\n3 PHRASE Před válkou/)
  assert.match(output, /1 MARR\n2 DATE 1820\n[\s\S]*1 MARR\n2 DATE 1821/)
})

test('omezí i rozbalené sdílené poznámky', () => {
  const raw = '0 @N@ NOTE ' + 'a'.repeat(150000) + '\n0 @I@ INDI' + '\n1 NOTE @N@'.repeat(150)
  assert.throws(() => parseGedcom(raw), /poznámky/i)
})

test('nepřijme cizí záznam v doplňkovém poli', () => {
  assert.throws(() => exportGedcom({ people: [], families: [], extra: '[{"tag":"INDI","id":"CIZI"}]' }), /doplňkové/)
})

for (const [failure, input, cause] of [
  ['neplatný formát', 'A B C', /řádek/i],
  ['strom bez osob', '0 HEAD\n0 TRLR', /osob/i],
  ['duplicitní ID', '0 @P@ INDI\n0 @P@ FAM', /duplicit/i],
  ['chybějící úroveň', '0 INDI\n2 NAME Pavel', /úroveň/i],
  ['chybné kódování', '0 INDI\n1 NAME Ji\uFFFDí', /UTF-8/],
  ['příliš mnoho rodičů', '0 @A@ INDI\n0 @B@ INDI\n0 @C@ INDI\n0 FAM\n1 HUSB @A@\n1 WIFE @B@\n1 WIFE @C@', /rodič/i],
]) {
  test('odmítne import při chybě – ' + failure, () => {
    assert.throws(() => parseGedcom(input), cause)
  })
}
