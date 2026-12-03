import test from 'node:test'
import assert from 'node:assert/strict'
import {mergeRecognized,recognizeItems} from '../core/recognition.ts'
import {inventory,generate,remaining} from '../supabase/functions/_shared/planner.ts'
import {catalog,fixture} from '../supabase/functions/_shared/catalog.ts'

test('OCR combines package count with net mass and ignores navigation and prices',()=>{
  const items=recognizeItems('Add to cart\n2 × 500 g pasta\nCheckout\n$3.99\n2 × 500 g pasta',[])
  assert.deepEqual(items,[{name:'pasta',count:2,size:500,unit:'g',uncertain:false}])
  assert.equal(inventory(items)['pasta:g'],1_000_000)
})

test('appearance detects a single banana and repeated photos never add its stock twice',()=>{
  const banana=recognizeItems('',[{name:'banana',confidence:0.98,single:true}])
  assert.equal(inventory(mergeRecognized(banana,banana))['banana:each'],1000)
  const unconfirmed=recognizeItems('',[{name:'banana',confidence:0.75,single:false}])
  assert.equal(unconfirmed[0].uncertain,true)
  assert.deepEqual(mergeRecognized(unconfirmed,banana),banana)
})

test('changing household size consumes no cooked stock twice',()=>{
  const stock=inventory(fixture)
  const cooked={recipeId:'egg-tacos',servings:2,cooked:true}
  const left=remaining(stock,[cooked],catalog)
  const rest=generate(left,catalog,1,'dinner')
  assert.ok(rest.length>2)
  assert.ok(rest.every(meal=>meal.recipeId!=='egg-tacos'&&meal.servings===1))
})

test('a one-item online cart with explicitly loose produce confirms one piece',()=>{
  const items=recognizeItems('Cart\n1 item\nGala Apples, each\n$0.57',[])
  assert.equal(inventory(items)['apple:each'],1000)
  assert.deepEqual(generate(inventory(items),catalog,2,'all'),[])
})
