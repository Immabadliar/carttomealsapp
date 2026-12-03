export type Unit = 'each' | 'g' | 'ml'
export type Scope = 'all' | 'breakfast' | 'lunch' | 'dinner'
export type Item = { name: string; count: number; size: number; unit: Unit; uncertain?: boolean }
export type Ingredient = { name: string; amount: number; unit: Unit }
export type Recipe = { id: string; name: string; scope: Exclude<Scope, 'all'>; minutes: number; servings: number; ingredients: Ingredient[]; steps: string[] }
export type Meal = { recipeId: string; servings: number; cooked: boolean }
export type Stock = Record<string, number>
const aliases: Record<string,string> = {
  tortillas: 'tortilla', eggs: 'egg', cheeses: 'cheese', 'black beans': 'beans', 'pinto beans': 'beans',
  'flour tortillas': 'tortilla', 'corn tortillas': 'tortilla', 'cheddar cheese': 'cheese', cheddar: 'cheese',
  tomatoes: 'tomato', potatoes: 'potato', apples: 'apple', bananas: 'banana', carrots: 'carrot', onions: 'onion',
}
export function canonical(name: string) {
  const key = name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
  return Object.hasOwn(aliases,key) ? aliases[key] : key
}
// Thousandths of each base unit. Round requirements up and stock down.
export function inventory(items: Item[]): Stock {
  const stock: Stock = Object.create(null)
  for (const item of items) {
    if (item.uncertain || !Number.isFinite(item.count * item.size) || item.count <= 0 || item.size <= 0 || item.count > 10000 || item.size > 100000) continue
    const key = canonical(item.name) + ':' + item.unit
    const packs = BigInt(Math.round(Number(item.count.toFixed(4)) * 10000))
    const packSize = BigInt(Math.round(Number(item.size.toFixed(4)) * 10000))
    stock[key] = (stock[key] ?? 0) + Number(packs * packSize / 100000n)
  }
  return stock
}
export function allocation(recipe: Recipe, servings: number): Stock {
  const result: Stock = Object.create(null)
  for (const item of recipe.ingredients) {
    const key = canonical(item.name) + ':' + item.unit
    result[key] = (result[key] ?? 0) + Math.ceil(item.amount * servings * 1000 / recipe.servings)
  }
  return result
}
export function subtract(stock: Stock, used: Stock): Stock {
  const result = {...stock}
  for (const [key, amount] of Object.entries(used)) result[key] = (result[key] ?? 0) - amount
  return result
}
export function remaining(stock: Stock, meals: Meal[], catalog: Recipe[]): Stock {
  return meals.reduce((left, meal) => {
    const recipe = catalog.find(candidate => candidate.id === meal.recipeId)
    if (!recipe) throw new Error('Recipe unavailable')
    return subtract(left, allocation(recipe, meal.servings))
  }, stock)
}
export function shortages(stock: Stock) {
  return Object.entries(stock).filter(([, quantity]) => quantity < 0).map(([key, quantity]) => {
    const [name, unit] = key.split(':')
    return {name, unit, amount: -quantity / 1000}
  })
}
export function generate(stock: Stock, catalog: Recipe[], servings: number, scope: Scope, excluded: string[] = []): Meal[] {
  const choices = catalog.filter(recipe => (scope === 'all' || recipe.scope === scope)
    && !excluded.some(name => recipe.ingredients.some(item => canonical(item.name) === canonical(name))))
    .map(recipe => ({recipe, cost: allocation(recipe, servings)}))
  let best: Meal[] = []
  let visited = 0
  function search(left: Stock, selected: Meal[], start: number) {
    if (selected.length > best.length) best = selected
    if (++visited >= 4000 || selected.length >= 40) return
    for (let i = start; i < choices.length && visited < 4000; i++) {
      const {recipe, cost} = choices[i]
      const next = subtract(left, cost)
      if (shortages(next).length === 0) search(next, [...selected, {recipeId: recipe.id, servings, cooked: false}], i)
    }
  }
  search(stock, [], 0)
  // Finish greedily if the search budget ended before reaching a complete leaf.
  let left = remaining(stock, best, catalog)
  while (best.length < 40) {
    const next = choices.find(choice => shortages(subtract(left, choice.cost)).length === 0)
    if (!next) break
    best.push({recipeId: next.recipe.id, servings, cooked: false})
    left = subtract(left, next.cost)
  }
  return best
}
export function alternatives(stock: Stock, meals: Meal[], index: number, catalog: Recipe[]) {
  const current = meals[index]
  if (!current || current.cooked) return []
  const budget = remaining(stock, meals.filter((_, position) => index !== position), catalog)
  return catalog.filter(recipe => recipe.id !== current.recipeId && !shortages(subtract(budget, allocation(recipe, current.servings))).length)
}
export const parseCart = (input: string): Item[] => {
  const items = new Map<string, Item>()
  for (const raw of input.slice(0,50000).split(/\r?\n/).slice(0,500)) {
    const line = raw.trim().replace(/\s+/g, ' ').replace(/\s+\$\d+(?:\.\d{2})?$/, '')
    if (!line || !/\p{L}/u.test(line) || /^(subtotal|total|tax|delivery|your cart|checkout|discount)\b/i.test(line)) continue
    const pack = line.match(/^(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)\s*(kg|g|lb|oz|ml|l)\b\s+(.+)$/i)
    const trailing = line.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*(ct|count|each|kg|g|lb|oz|ml|l)\b$/i)
    const measured = line.match(/^(\d+(?:\.\d+)?)\s*(kg|g|lb|oz|ml|l)\b\s+(.+)$/i)
    const counted = line.match(/^(\d+(?:\.\d+)?)\s+(.+)$/)
    const unit = (pack?.[3] ?? measured?.[2] ?? trailing?.[3])?.toLowerCase()
    const name = pack?.[4] ?? measured?.[3] ?? trailing?.[1] ?? counted?.[2] ?? line
    const baseUnit: Unit = unit === 'l' || unit === 'ml' ? 'ml' : /^(kg|g|lb|oz)$/.test(unit ?? '') ? 'g' : 'each'
    const factor = ({kg:1000, lb:453.592, oz:28.3495, l:1000} as Record<string,number>)[unit ?? ''] ?? 1
    const packageOnly = /\b(cans?|packs?|bags?|bottles?|boxes?)\b/i.test(name)
    const item: Item = {
      name: canonical(name), count: Number(pack?.[1] ?? (measured ? 1 : counted?.[1]) ?? 1),
      size: Number(pack?.[2] ?? measured?.[1] ?? trailing?.[2] ?? 1) * factor,
      unit: baseUnit,
      uncertain: !unit && (!counted || packageOnly),
    }
    items.set(JSON.stringify(item), item)
  }
  return [...items.values()].slice(0,250)
}
