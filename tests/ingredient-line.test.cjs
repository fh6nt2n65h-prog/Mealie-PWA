// Guards the ingredient/line renderer against the "2 2 leftover chicken thighs"
// double-quantity bug: Mealie's `display` string already carries the quantity and unit.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

function loadUtils() {
  const source = readFileSync('src/lib/utils.ts', 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText

  // Compiled inside the project so `dayjs` resolves from node_modules.
  const dir = join('tests', '.build')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'utils.cjs')
  writeFileSync(file, compiled)
  return require(join(process.cwd(), file))
}

const { formatIngredientLine, formatQuantityValue } = loadUtils()

const tablespoon = { name: 'tablespoon', abbreviation: '', fraction: true }
const gram = { name: 'g', abbreviation: '', aliases: [{ name: 'gram' }] }

// Verbatim ingredient rows from Mealie for "Warm chicken, lentil, chestnut & carrot salad".
const saladIngredients = [
  { quantity: 2, unit: { name: 'teaspoon' }, food: null, note: 'Dijon mustard', display: '2 teaspoon Dijon mustard' },
  { quantity: 1, unit: tablespoon, food: { name: 'Extra virgin Olive Oil' }, note: 'plus 1 tsp', display: '1 tablespoon Extra virgin Olive Oil plus 1 tsp' },
  { quantity: 2, unit: tablespoon, food: { name: 'Red wine vinegar' }, note: 'plus 1 tsp', display: '2 tablespoon Red wine vinegar plus 1 tsp' },
  { quantity: 1, unit: null, food: { name: 'Red Onion' }, note: 'small, finely sliced', display: '1 Red Onion small, finely sliced' },
  { quantity: 0, unit: null, food: null, note: '390g tin green lentils, drained and rinsed', display: '390g tin green lentils, drained and rinsed' },
  { quantity: 0.5, unit: null, food: null, note: 'chestnuts, or 180 g packs chopped', display: '\u00bd chestnuts, or 180 g packs chopped' },
  { quantity: 1, unit: null, food: null, note: 'orange, small, zested and juiced', display: '1 orange, small, zested and juiced' },
  { quantity: 5, unit: gram, food: null, note: 'fresh dill, leaves picked and finely chopped, plus extra sprigs', display: '5 g fresh dill, leaves picked and finely chopped, plus extra sprigs' },
  { quantity: 2, unit: null, food: null, note: 'leftover chicken thighs, see p56', display: '2 leftover chicken thighs, see p56' },
  { quantity: 3, unit: null, food: null, note: 'leftover carrots, halved cooked, see p56', display: '3 leftover carrots, halved cooked, see p56' },
  { quantity: 50, unit: gram, food: null, note: 'mixed salad leaves', display: '50 g mixed salad leaves' },
]

test('food-linked ingredients keep quantity, unit and the note as detail', () => {
  assert.deepEqual(formatIngredientLine(saladIngredients[1]), {
    label: '1 tablespoon Extra virgin Olive Oil',
    detail: 'plus 1 tsp',
  })
  assert.deepEqual(formatIngredientLine(saladIngredients[3]), {
    label: '1 Red Onion',
    detail: 'small, finely sliced',
  })
})

test('food-less ingredients print the quantity exactly once', () => {
  const labels = saladIngredients.map((ingredient) => formatIngredientLine(ingredient).label)

  assert.deepEqual(labels, [
    '2 teaspoon Dijon mustard',
    '1 tablespoon Extra virgin Olive Oil',
    '2 tablespoon Red wine vinegar',
    '1 Red Onion',
    '390g tin green lentils, drained and rinsed',
    '\u00bd chestnuts, or 180 g packs chopped',
    '1 orange, small, zested and juiced',
    '5 g fresh dill, leaves picked and finely chopped, plus extra sprigs',
    '2 leftover chicken thighs, see p56',
    '3 leftover carrots, halved cooked, see p56',
    '50 g mixed salad leaves',
  ])
})

test('a zero quantity is never printed', () => {
  const lentils = formatIngredientLine(saladIngredients[4])
  assert.equal(lentils.label.startsWith('0'), false)
  assert.equal(lentils.detail, '')
})

test('no row repeats its own quantity and unit', () => {
  for (const ingredient of saladIngredients) {
    const { label } = formatIngredientLine(ingredient)
    assert.doesNotMatch(label, /^(\d+(\.\d+)?\s+\S*\s*)\1/, `duplicated prefix in "${label}"`)
  }
})

test('serving scaling applies to the printed quantity only', () => {
  assert.equal(formatIngredientLine(saladIngredients[8], 2).label, '4 leftover chicken thighs, see p56')
  assert.equal(formatIngredientLine(saladIngredients[1], 2).label, '2 tablespoon Extra virgin Olive Oil')
  assert.equal(formatIngredientLine(saladIngredients[9], 2).label, '6 leftover carrots, halved cooked, see p56')
})

test('display-only rows are not prefixed', () => {
  assert.deepEqual(formatIngredientLine({ display: '2 teaspoon Dijon mustard' }), {
    label: '2 teaspoon Dijon mustard',
    detail: '',
  })
})

test('quantities render as glyphs where Mealie does', () => {
  assert.equal(formatQuantityValue(0.5), '\u00bd')
  assert.equal(formatQuantityValue(0.25), '\u00bc')
  assert.equal(formatQuantityValue(1.5), '1\u00bd')
  assert.equal(formatQuantityValue(2), '2')
  assert.equal(formatQuantityValue(1.25), '1\u00bc')
  assert.equal(formatQuantityValue(2.5), '2\u00bd')
})
