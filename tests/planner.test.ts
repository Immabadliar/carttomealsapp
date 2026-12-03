import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog,fixture} from '../supabase/functions/_shared/catalog.ts'
import {allocation,alternatives,generate,inventory,parseCart,remaining,shortages,subtract} from '../supabase/functions/_shared/planner.ts'
import {demoEnabled} from '../core/demo.ts'

test('fixture reserves three meals and six servings, and cooking/undo preserve quantities', () => {
  const stock = inventory(fixture)
  const meals = generate(stock,catalog,2,'dinner')
  assert.deepEqual(meals.map(meal => meal.recipeId),['egg-tacos','bean-quesadillas','bean-tostadas'])
  assert.equal(meals.reduce((sum,meal) => sum + meal.servings,0),6)
  const cooked = meals.map((meal,i) => ({...meal,cooked:i === 0}))
  const left = remaining(stock,cooked.filter(meal => meal.cooked),catalog)
  assert.equal(left['tortilla:each'],8000)
  assert.equal(left['egg:each'],0)
  assert.deepEqual(shortages(remaining(left,cooked.slice(1),catalog)),[])
  assert.deepEqual(remaining(stock,[],catalog),stock)
  assert.equal(alternatives(stock,meals,2,catalog)[0]?.id,'soft-bean-tacos')
  assert.equal(alternatives(stock,cooked,0,catalog).length,0)
  assert.deepEqual(shortages(subtract(stock,allocation(catalog[0],4))).find(item => item.name === 'egg'),{name:'egg',unit:'each',amount:6})
})
test('capture normalizes measured packs, skips totals and collapses repeated lines', () => {
  const items = parseCart('12 Tortillas\n6 Eggs\n2 x 240 g black beans\n12 tortillas\n2 cans corn\n0.12 kg cheddar\nTotal $9.32')
  assert.equal(items.length,5)
  assert.equal(items[3].uncertain,true)
  assert.deepEqual({...inventory(items)},{'tortilla:each':12000,'egg:each':6000,'beans:g':480000,'cheese:g':120000})
})
test('mass stock cannot satisfy a count or volume requirement', () => {
  const items = parseCart('500 g eggs\n120 ml salsa')
  assert.equal(generate(inventory(items),catalog,2,'dinner').length,0)
})
test('demo requires explicit development mode', () => {
  assert.equal(demoEnabled(false,'1'),false)
  assert.equal(demoEnabled(true,undefined),false)
  assert.equal(demoEnabled(true,'1'),true)
})

test('receipt pack counts and weights preserve precision and preference filters', () => {
  assert.deepEqual({...inventory(parseCart('Eggs 6 ct\nCheddar 4 oz\nBlack beans 480 g'))},
    {'egg:each':6000,'cheese:g':113398,'beans:g':480000})
  assert.equal(generate(inventory(fixture),catalog,2,'dinner',['eggs']).length,2)
})
