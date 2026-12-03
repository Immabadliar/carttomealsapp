import {canonical,parseCart} from '../supabase/functions/_shared/planner.ts'
import {catalog} from '../supabase/functions/_shared/catalog.ts'
import type {Item} from '../supabase/functions/_shared/planner.ts'
export type VisualObservation = {name:string;confidence:number;single:boolean;bounds?:[number,number,number,number]}
const produce = new Set(['apple','banana','avocado','orange','lemon','lime','tomato','potato','carrot','cucumber','broccoli','onion','pear','peach','pineapple','mango','kiwi','bell pepper','zucchini','eggplant','strawberry','blueberry','grapes','corn','lettuce','cabbage','cauliflower'])
const known = new Set([...produce,...catalog.flatMap(recipe=>recipe.ingredients.map(item=>item.name))])
const patterns: [RegExp,string][] = [
  [/\bblack beans?\b|\bpinto beans?\b/,'beans'],[/\b(?:spaghetti|penne|rigatoni|macaroni)\b/,'pasta'],
  [/\b(?:grated|shredded) cheese\b|\bcheddar\b/,'cheese'],[/\bcrushed tomatoes\b/,'crushed tomatoes'],
  [/\btortillas?\b/,'tortilla'],[/\bbananas?\b/,'banana'],[/\bapples?\b/,'apple'],
  [/\beggs?\b/,'egg'],[/\b(?:oats|oatmeal)\b/,'oats'],
]
const knownPatterns=[...known].sort((a,b)=>b.length-a.length).map(name=>[new RegExp('\\b'+name+'s?\\b'),name] as const)
function groceryName(label:string) {
  if(known.has(label))return label
  return patterns.find(([pattern])=>pattern.test(label))?.[1]??knownPatterns.find(([pattern])=>pattern.test(label))?.[1]
}
export function recognizeItems(text:string,visual:VisualObservation[]):Item[] {
  const labels=mergeRecognized([],parseCart(text).flatMap(item=>{
    const name=groceryName(item.name)
    return name?[{...item,name}]:[]
  }))
  // A one-item cart that explicitly sells the sole recognized grocery by the piece can confirm one unit.
  const singleLine=/^\s*1\s+item\s*$/im.test(text)
    && /(?:,\s*each|\bper item)\s*$/im.test(text)
  if(labels.length===1&&singleLine&&labels[0].unit==='each'&&labels[0].uncertain)labels[0]={...labels[0],count:1,size:1,uncertain:false}
  const seen = new Set(labels.map(item=>canonical(item.name)))
  for (const observation of visual) {
    const raw = observation.name.toLowerCase().replaceAll('_',' ')
    const name = canonical(raw==='sweet pepper'?'bell pepper':raw)
    if (!produce.has(name)||seen.has(name)||observation.confidence<0.42) continue
    seen.add(name)
    labels.push({name,unit:'each',count:1,size:1,uncertain:!observation.single||observation.confidence<0.8})
  }
  return labels
}
export function mergeRecognized(existing:Item[],incoming:Item[]):Item[] {
  const result=[...existing]
  for(const item of incoming){
    const index=result.findIndex(old=>canonical(old.name)===canonical(item.name))
    if(index===-1){result.push(item);continue}
    const previous=result[index]
    if(previous.uncertain&&!item.uncertain){result[index]=item;continue}
    if(!previous.uncertain&&!item.uncertain&&previous.unit===item.unit&&item.count*item.size>previous.count*previous.size)result[index]=item
  }
  return result
}
