import {catalog} from '../_shared/catalog.ts'
import {alternatives,canonical,generate,inventory,remaining,shortages} from '../_shared/planner.ts'
import type {Item,Meal,Scope} from '../_shared/planner.ts'
import {db,environment,requester,requireActivePro,RequestError,serve} from '../_shared/http.ts'

type Snapshot = {id:string;name:string;items:Item[];staples:Item[];excluded:string[];meals:Meal[];household:number;scope:Scope;version:number}
const uuid = (value:unknown): value is string => typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)
function int(value:unknown,min:number,max:number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}
function label(value:unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 100 || /[:\u0000-\u001f]/u.test(value)) throw new RequestError('Enter a valid name.')
  return value.trim()
}
function items(value:unknown): Item[] {
  if (!Array.isArray(value) || value.length > 250) throw new RequestError('Cart is too large.')
  return value.map(row => {
    if (!row || !['each','g','ml'].includes(row.unit)) throw new RequestError('Set a valid item unit.')
    const {unit,count,size,uncertain} = row
    if (typeof count !== 'number' || typeof size !== 'number' || !Number.isFinite(count*size) || count <= 0 || size <= 0 || count > 10000 || size > 100000)
      throw new RequestError('Set a valid item quantity.')
    const normalized = {name:label(row.name),unit,count:Number(count.toFixed(4)),size:Number(size.toFixed(4)),uncertain:uncertain === true}
    if (!normalized.count || !normalized.size) throw new RequestError('Item quantity is too small.')
    return normalized
  })
}
serve(async (req,body) => {
  const user = await requester(req)
  const client = db()
  if(body.action!=='list'&&body.action!=='delete')await requireActivePro(client,user.id)
  const {data,error} = await client.rpc('read_plans',{owner:user.id})
  if (error) throw error
  const plans = data as Snapshot[]
  if (body.action === 'list') return plans
  const {id,version,requestId} = body
  if (!uuid(id) || !uuid(requestId) || !int(version,0,2147483646)) throw new RequestError('Invalid plan version or request ID.')
  const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(body))))).map(x=>x.toString(16).padStart(2,'0')).join('')
  const replay = await client.rpc('plan_replay',{owner:user.id,request_id:requestId,fingerprint})
  if (replay.error) throw new RequestError('Request identifier already used.',409)
  if (replay.data) return replay.data
  let snapshot = plans.find(plan => plan.id === id)
  if ((snapshot?.version ?? 0) !== version) throw new RequestError('Plan changed on another device. Refresh and retry.',409)
  if (body.action === 'save') {
    if (snapshot) throw new RequestError('Plan is already saved.',409)
    const raw = body.plan as Record<string,unknown> | undefined
    if (!raw || !int(raw.household,1,12) || !['all','dinner','lunch','breakfast'].includes(String(raw.scope))) throw new RequestError('Set household size and meal scope.')
    const cart = items(raw.items), staples = items(raw.staples)
    if (cart.length + staples.length > 250) throw new RequestError('Cart is too large.')
    const stock = inventory([...cart,...staples])
    // Validate imported allocations against the catalog and cart. The phone cannot grant entitlement or override quantities.
    const proposed = raw.meals
    const scope = raw.scope as Scope
    const excluded=Array.isArray(raw.excluded)?raw.excluded.slice(0,20).map(value=>canonical(label(value))):[]
    const eligible=catalog.filter(recipe=>!recipe.ingredients.some(item=>excluded.includes(canonical(item.name))))
    let meals = generate(stock,eligible,raw.household,scope)
    if (Array.isArray(proposed) && proposed.length <= 40 && proposed.length > 0) {
      meals = proposed.map(meal => {
        if (!meal || !int(meal.servings,1,24) || !eligible.some(r=>r.id===meal.recipeId && (scope==='all'||r.scope===scope)))
          throw new RequestError('Imported meal is unavailable.')
        return {recipeId:meal.recipeId,servings:meal.servings,cooked:meal.cooked === true}
      })
      if (shortages(remaining(stock,meals,catalog)).length) throw new RequestError('Imported plan exceeds the cart.')
    }
    snapshot = {id,version,name:label(raw.name),items:cart,staples,excluded,scope,household:raw.household,meals}
  } else if (!snapshot) throw new RequestError('Plan unavailable.',404)
  else if (body.action === 'rename') snapshot.name = label(body.name)
  else if (body.action === 'household') {
    if (!int(body.household,1,12)) throw new RequestError('Choose between 1 and 12 people.')
    const cooked = snapshot.meals.filter(meal=>meal.cooked)
    const left = remaining(inventory([...snapshot.items,...snapshot.staples]),cooked,catalog)
    snapshot.household = body.household
    snapshot.meals = [...cooked,...generate(left,catalog,body.household,snapshot.scope,snapshot.excluded).slice(0,40-cooked.length)]
  }
  else if (body.action === 'replace-cart') {
    const cart = items(body.items)
    if (cart.length + snapshot.staples.length > 250) throw new RequestError('Cart is too large.')
    const cooked = snapshot.meals.filter(m=>m.cooked)
    const left = remaining(inventory([...cart,...snapshot.staples]),cooked,catalog)
    if (shortages(left).length) throw new RequestError('The edited cart must cover meals already cooked.')
    snapshot.items = cart
    snapshot.meals = [...cooked,...generate(left,catalog,snapshot.household,snapshot.scope,snapshot.excluded).slice(0,40-cooked.length)]
  }
  else if (body.action !== 'delete') {
    const {index} = body
    if (!int(index,0,snapshot.meals.length-1)) throw new RequestError('Meal unavailable.')
    const meal = snapshot.meals[index]
    const stock = inventory([...snapshot.items,...snapshot.staples])
    switch (body.action) {
      case 'cook': meal.cooked = true; break
      case 'undo': meal.cooked = false; break
      case 'portions':
        if (meal.cooked || !int(body.servings,1,24)) throw new RequestError('Enter a valid serving count.')
        meal.servings = body.servings
        break
      case 'swap':
        if (!alternatives(stock,snapshot.meals,index,catalog).some(r=>r.id===body.recipeId && (snapshot!.scope==='all'||r.scope===snapshot!.scope) && !r.ingredients.some(item=>snapshot!.excluded.includes(canonical(item.name))))) throw new RequestError('Swap is unavailable for this cart.')
        meal.recipeId = String(body.recipeId)
        break
      default: throw new RequestError('Unknown action.')
    }
    if (shortages(remaining(stock,snapshot.meals,catalog)).length) throw new RequestError('Cart quantities cannot cover that change.')
  }
  const result = await client.rpc('commit_plan',{owner:user.id,plan_id:id,expected:version,request_id:requestId,fingerprint,environment:environment(),snapshot:body.action==='delete'?null:snapshot})
  if (result.error) {
    if (result.error.code === 'P0001') throw new RequestError(result.error.message,409)
    if (result.error.code === '23505') throw new RequestError('Plan could not be saved. Try again with a new cart.',409)
    throw result.error
  }
  return result.data
})
