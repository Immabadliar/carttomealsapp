import type {PendingAction} from './cloud'
import type {Plan} from './model'
import type {Item,Scope} from '../supabase/functions/_shared/planner'
export type CartDraft={photos:string[];cartId?:string}
export type Workspace={draft?:CartDraft;onboarded:boolean;household:number;scope:Scope;staples:Item[];excluded:string[];plans:Plan[];active?:string;queue:PendingAction[]}
export const emptyWorkspace:Workspace={onboarded:false,household:2,scope:'all',staples:[],excluded:[],plans:[],queue:[]}
const scopes:Scope[]=['all','breakfast','lunch','dinner']
export function readWorkspace(raw:string|null):Workspace{
  let saved:Partial<Workspace>
  try{saved=raw?JSON.parse(raw)??{}:{}}catch{saved={}}
  const plans=Array.isArray(saved.plans)?saved.plans.filter(plan=>plan&&typeof plan.id==='string'):[]
  return {
    onboarded:saved.onboarded===true,
    household:Number.isInteger(saved.household)&&saved.household!>=1&&saved.household!<=12?saved.household!:2,
    scope:scopes.includes(saved.scope!)?saved.scope!:'all',
    staples:Array.isArray(saved.staples)?saved.staples:[],
    excluded:Array.isArray(saved.excluded)?saved.excluded:[],
    draft:Array.isArray(saved.draft?.photos)?{photos:saved.draft.photos.filter(photo=>typeof photo==='string').slice(0,8),cartId:plans.some(plan=>plan.id===saved.draft?.cartId)?saved.draft?.cartId:undefined}:undefined,
    plans,active:plans.some(plan=>plan.id===saved.active)?saved.active:undefined,
    queue:Array.isArray(saved.queue)?saved.queue:[],
  }
}
export function entryScreen(workspace:Workspace,account:boolean,newSignup=false){
  if(account&&newSignup&&!workspace.onboarded)return 'onboarding'
  return workspace.onboarded||account?'capture':'welcome'
}
